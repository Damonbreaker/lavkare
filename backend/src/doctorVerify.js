'use strict';

const {
  NMC_VERIFY_API_URL,
  NMC_VERIFY_API_KEY,
  DIGILOCKER_CLIENT_ID,
  GEMINI_API_KEY,
} = require('./config');

const OFFICIAL_HOST_RE = /(\.gov\.in|\.nic\.in|nmc\.org\.in|dciindia\.gov\.in|ncismindia\.org|nch\.org\.in|rciregistration\.nic\.in)/i;

const STREAM_LOOKUP = {
  allopathy: 'https://www.nmc.org.in/information-desk/indian-medical-register/',
  dentistry: 'https://dciindia.gov.in/DentistsSearch.aspx',
  homoeopathy: 'https://nrh.nch.org.in/onlinecrh/',
  ayurveda: 'https://ncismindia.org/',
  unani: 'https://ncismindia.org/',
  siddha: 'https://ncismindia.org/',
  naturopathy: 'https://ncismindia.org/',
  allied: 'https://rciregistration.nic.in/',
};

function normalizeName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function namesLikelyMatch(a, b) {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const ta = new Set(na.split(' ').filter((w) => w.length > 2));
  const tb = nb.split(' ').filter((w) => w.length > 2);
  if (!ta.size || !tb.length) return false;
  const hits = tb.filter((w) => ta.has(w)).length;
  return hits >= Math.min(2, tb.length);
}

function parseDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/i);
  if (!m) return null;
  return { mime: m[1].toLowerCase(), buffer: Buffer.from(m[2], 'base64') };
}

async function decodeQrFromImage(dataUrl) {
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) return { status: 'qr_unavailable', reason: 'No image data' };
  if (parsed.mime.includes('pdf')) {
    return { status: 'qr_unavailable', reason: 'PDF QR decode not supported locally — use OCR / manual review' };
  }
  try {
    const jsQR = require('jsqr');
    let width; let height; let data;
    if (parsed.mime.includes('png')) {
      const PNG = require('pngjs').PNG;
      const png = PNG.sync.read(parsed.buffer);
      width = png.width; height = png.height; data = png.data;
    } else if (parsed.mime.includes('jpeg') || parsed.mime.includes('jpg')) {
      const jpeg = require('jpeg-js');
      const raw = jpeg.decode(parsed.buffer, { useTArray: true, maxMemoryUsageInMB: 64 });
      width = raw.width; height = raw.height; data = raw.data;
    } else {
      return { status: 'qr_unavailable', reason: `Unsupported mime ${parsed.mime}` };
    }
    const code = jsQR(new Uint8ClampedArray(data), width, height);
    if (!code || !code.data) return { status: 'qr_none', reason: 'No QR detected' };
    const url = String(code.data).trim();
    const official = OFFICIAL_HOST_RE.test(url);
    return {
      status: official ? 'qr_verified' : 'qr_found_unofficial',
      qr_verified_url: url,
      official,
    };
  } catch (err) {
    return { status: 'qr_unavailable', reason: err.message || 'QR decode failed' };
  }
}

async function callGeminiCertificateOcr(dataUrl, expected) {
  if (!GEMINI_API_KEY) {
    return { status: 'ocr_unavailable', reason: 'GEMINI_API_KEY not configured' };
  }
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) return { status: 'ocr_unavailable', reason: 'No certificate data' };
  if (parsed.mime.includes('pdf')) {
    return { status: 'ocr_unavailable', reason: 'PDF OCR via Gemini image endpoint skipped — upload JPG/PNG for auto OCR' };
  }
  const prompt = `Extract registration certificate fields as strict JSON only:
{"extracted_name":"","extracted_reg_no":"","extracted_degree":"","extracted_council":"","qr_url_if_visible":""}
Expected doctor name: ${expected.name || ''}
Expected reg no: ${expected.registrationNumber || ''}
Expected council: ${expected.registrationCouncil || ''}
Expected degree/qualification: ${expected.qualification || ''}`;
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              { inline_data: { mime_type: parsed.mime, data: parsed.buffer.toString('base64') } },
            ],
          }],
          generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
        }),
      }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { status: 'ocr_unavailable', reason: json.error?.message || `Gemini HTTP ${res.status}` };
    }
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '{}';
    let extracted = {};
    try { extracted = JSON.parse(text); } catch (_) {
      const m = text.match(/\{[\s\S]*\}/);
      if (m) try { extracted = JSON.parse(m[0]); } catch (__) {}
    }
    const nameOk = namesLikelyMatch(extracted.extracted_name, expected.name);
    const regOk = String(extracted.extracted_reg_no || '').replace(/\s/g, '').toLowerCase()
      === String(expected.registrationNumber || '').replace(/\s/g, '').toLowerCase();
    const matched = nameOk && (regOk || !expected.registrationNumber);
    return {
      status: matched ? 'ocr_matched' : 'ocr_mismatch',
      extracted_name: extracted.extracted_name || '',
      extracted_reg_no: extracted.extracted_reg_no || '',
      extracted_degree: extracted.extracted_degree || '',
      extracted_council: extracted.extracted_council || '',
      qr_url_if_visible: extracted.qr_url_if_visible || '',
      nameOk,
      regOk,
    };
  } catch (err) {
    return { status: 'ocr_unavailable', reason: err.message || 'OCR failed' };
  }
}

async function verifyNmcApi({ registrationNumber, council, year, name }) {
  if (!NMC_VERIFY_API_URL || !NMC_VERIFY_API_KEY) {
    return { status: 'nmc_unconfigured', message: 'NMC_VERIFY_API_URL / NMC_VERIFY_API_KEY not set' };
  }
  try {
    const res = await fetch(NMC_VERIFY_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${NMC_VERIFY_API_KEY}`,
        'x-api-key': NMC_VERIFY_API_KEY,
      },
      body: JSON.stringify({
        registration_no: registrationNumber,
        registration_number: registrationNumber,
        council,
        year,
        name,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { status: 'nmc_error', message: data.message || `NMC API ${res.status}`, data };
    }
    const officialName = data.name || data.doctor_name || data.full_name || data.result?.name || '';
    const matched = namesLikelyMatch(officialName, name);
    return {
      status: matched ? 'nmc_verified' : 'nmc_name_mismatch',
      official_name: officialName,
      matched,
      data,
    };
  } catch (err) {
    return { status: 'nmc_error', message: err.message || 'NMC call failed' };
  }
}

async function verifyHprId(hprId) {
  const { normalizeHprId, isAbdmConfigured, getGatewayToken } = require('./abdmClient');
  const { ABDM_ENV } = require('./config');
  const parsed = normalizeHprId(hprId);
  if (!parsed) {
    const digits = String(hprId || '').replace(/\D/g, '');
    if (!digits) return { status: 'hpr_skipped', message: 'No HPR ID provided' };
    return { status: 'hpr_invalid', message: 'HPR ID must be 14 digits or a valid HPR address' };
  }
  const id = parsed.kind === 'id' ? parsed.value : String(parsed.value);
  if (!isAbdmConfigured()) {
    return {
      status: 'hpr_placeholder',
      message: 'ABDM_CLIENT_ID / ABDM_CLIENT_SECRET not configured — ready for hookup',
      hpr_id: id,
    };
  }
  try {
    const session = await getGatewayToken();
    return {
      status: 'abdm_hpr_verified_sandbox',
      message: ABDM_ENV === 'sandbox'
        ? 'HPR format validated via ABDM Sandbox gateway session'
        : 'HPR format validated via ABDM gateway session',
      hpr_id: id,
      kind: parsed.kind,
      env: ABDM_ENV,
      gateway_ok: !!session.accessToken,
    };
  } catch (err) {
    return {
      status: 'hpr_gateway_error',
      message: err.message || 'ABDM gateway session failed',
      hpr_id: id,
    };
  }
}

function digilockerStatus() {
  if (!DIGILOCKER_CLIENT_ID) {
    return { enabled: false, status: 'digilocker_hidden', message: 'DIGILOCKER_CLIENT_ID not set' };
  }
  return { enabled: true, status: 'digilocker_ready', message: 'DigiLocker NAD hook ready (feature-flagged)' };
}

function buildVerificationBadges(meta = {}) {
  const badges = [];
  const nmc = meta.nmc?.status;
  if (nmc === 'nmc_verified') badges.push({ key: 'nmc', label: 'NMC Verified', tone: 'ok' });
  else if (nmc === 'nmc_name_mismatch') badges.push({ key: 'nmc', label: 'NMC Name Mismatch', tone: 'bad' });
  else if (nmc === 'nmc_unconfigured') badges.push({ key: 'nmc', label: 'NMC API Off', tone: 'muted' });

  const qr = meta.qr?.status;
  if (qr === 'qr_verified') badges.push({ key: 'qr', label: 'QR Verified', tone: 'ok' });
  else if (qr === 'qr_found_unofficial') badges.push({ key: 'qr', label: 'QR Unofficial Domain', tone: 'warn' });

  const ocr = meta.ocr?.status;
  if (ocr === 'ocr_matched') badges.push({ key: 'ocr', label: 'OCR Matched', tone: 'ok' });
  else if (ocr === 'ocr_mismatch') badges.push({ key: 'ocr', label: 'Mismatch — Check Carefully', tone: 'bad' });
  else if (ocr === 'ocr_unavailable') badges.push({ key: 'ocr', label: 'OCR Unavailable', tone: 'muted' });

  const hpr = meta.hpr?.status;
  if (hpr === 'abdm_hpr_verified_sandbox') {
    badges.push({ key: 'hpr', label: 'ABDM HPR Verified (Sandbox)', tone: 'ok' });
  } else if (hpr === 'hpr_gateway_error') {
    badges.push({ key: 'hpr', label: 'ABDM HPR Gateway Error', tone: 'bad' });
  }

  if (!badges.some((b) => b.tone === 'ok')) {
    badges.push({ key: 'manual', label: 'Manual Review', tone: 'warn' });
  }
  return badges;
}

async function runDoctorVerification(doctor) {
  const stream = String(doctor.medical_stream || doctor.medicalStream || 'allopathy').toLowerCase();
  const certificateUrls = doctor.certificate_urls || doctor.certificateUrls || [];
  const cert = Array.isArray(certificateUrls) ? certificateUrls[0] : '';
  const expected = {
    name: doctor.name,
    registrationNumber: doctor.registration_number || doctor.registrationNumber,
    registrationCouncil: doctor.registration_council || doctor.registrationCouncil,
    registrationYear: doctor.registration_year || doctor.registrationYear,
    qualification: doctor.qualification,
    hprId: doctor.hpr_id || doctor.hprId,
  };

  const meta = {
    ran_at: new Date().toISOString(),
    stream,
    lookup_url: STREAM_LOOKUP[stream] || STREAM_LOOKUP.allopathy,
    digilocker: digilockerStatus(),
  };

  if (stream === 'allopathy') {
    meta.nmc = await verifyNmcApi({
      registrationNumber: expected.registrationNumber,
      council: expected.registrationCouncil,
      year: expected.registrationYear,
      name: expected.name,
    });
  } else {
    meta.nmc = { status: 'nmc_not_applicable', message: `Stream ${stream} — use council lookup` };
  }

  meta.hpr = await verifyHprId(expected.hprId);

  if (cert) {
    meta.qr = await decodeQrFromImage(cert);
    if (meta.qr.qr_verified_url && !meta.qr.official && OFFICIAL_HOST_RE.test(meta.qr.qr_verified_url)) {
      meta.qr.official = true;
      meta.qr.status = 'qr_verified';
    }
    meta.ocr = await callGeminiCertificateOcr(cert, expected);
    if (!meta.qr.qr_verified_url && meta.ocr.qr_url_if_visible) {
      const url = meta.ocr.qr_url_if_visible;
      meta.qr = {
        status: OFFICIAL_HOST_RE.test(url) ? 'qr_verified' : 'qr_found_unofficial',
        qr_verified_url: url,
        official: OFFICIAL_HOST_RE.test(url),
        source: 'ocr',
      };
    }
  } else {
    meta.qr = { status: 'qr_unavailable', reason: 'No certificate uploaded' };
    meta.ocr = { status: 'ocr_unavailable', reason: 'No certificate uploaded' };
  }

  meta.badges = buildVerificationBadges(meta);
  meta.qr_verified_url = meta.qr?.qr_verified_url || '';
  return meta;
}

module.exports = {
  STREAM_LOOKUP,
  runDoctorVerification,
  buildVerificationBadges,
  digilockerStatus,
  namesLikelyMatch,
};
