/**
 * LavKare Doctor Welcome Kit — print-ready A5 standee, A4 patient cards,
 * welcome letter, and high-res QR (coordinator + share-token pages).
 * Uses QRCode (CDN/global) when available; falls back to API PNG.
 */
(function (root) {
  const HINDI_CTA = 'ऑनलाइन परामर्श और अपॉइंटमेंट बुक करने के लिए स्कैन करें';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function shortUrl(profileUrl, username) {
    if (username) return `lavkare.in/d/${String(username).replace(/^@/, '')}`;
    try {
      const u = new URL(profileUrl);
      return `${u.host}${u.pathname}`.replace(/\/$/, '');
    } catch (_) {
      return String(profileUrl || 'lavkare.in').replace(/^https?:\/\//, '');
    }
  }

  function doctorDisplayName(d) {
    const n = String(d.name || 'Doctor').trim();
    return /^dr\.?\s/i.test(n) ? n : `Dr. ${n}`;
  }

  async function qrDataUrl(text, size) {
    const payload = String(text || '');
    if (root.QRCode && typeof root.QRCode.toDataURL === 'function') {
      return root.QRCode.toDataURL(payload, {
        width: size || 512,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#0A5A63', light: '#FFFFFF' },
      });
    }
    // Fallback: remote API PNG if qrPngUrl provided on opts later — caller may pass dataUrl
    throw new Error('QRCode library not loaded');
  }

  function printShell(title, pageCss, bodyHtml) {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;600;700;800&family=Noto+Sans+Devanagari:wght@500;700&display=swap" rel="stylesheet">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Noto Sans", system-ui, sans-serif; color: #0F172A; background: #fff; }
  .hi { font-family: "Noto Sans Devanagari", "Noto Sans", sans-serif; }
  .actions { position: sticky; top: 0; z-index: 5; display: flex; gap: 8px; flex-wrap: wrap; padding: 10px 12px; background: #F1F5F7; border-bottom: 1px solid rgba(15,23,42,.1); }
  .actions button { min-height: 42px; border: 0; border-radius: 10px; padding: 0 14px; font: inherit; font-weight: 700; background: #0B6E79; color: #fff; cursor: pointer; }
  ${pageCss}
  @media print {
    .actions { display: none !important; }
    body { background: #fff; }
  }
</style></head><body>
<div class="actions"><button onclick="window.print()">Print / Save PDF</button><button onclick="window.close()" style="background:#64748B">Close</button></div>
${bodyHtml}
</body></html>`;
  }

  function openHtml(html) {
    const w = root.open('', '_blank');
    if (!w) return false;
    w.document.write(html);
    w.document.close();
    return true;
  }

  function standeeHtml(opts, qrUrl) {
    const d = opts.doctor || {};
    const logo = opts.logoUrl || '/assets/lavkare-logo.png';
    const profileUrl = opts.profileUrl || d.profileUrl || '';
    const short = shortUrl(profileUrl, d.username);
    const css = `
      @page { size: 148mm 210mm; margin: 10mm; }
      .sheet { width: 128mm; min-height: 190mm; margin: 12px auto; padding: 10mm 8mm; border: 1px solid rgba(15,23,42,.08); display: flex; flex-direction: column; align-items: center; text-align: center; }
      .name { font-size: 22px; font-weight: 800; color: #0A5A63; letter-spacing: -.02em; margin: 0 0 4px; }
      .creds { font-size: 12px; color: rgba(15,23,42,.75); margin: 0 0 2px; }
      .reg { font-size: 12px; font-weight: 700; margin: 6px 0 2px; }
      .clinic { font-size: 13px; font-weight: 600; margin: 0 0 10px; }
      .qr-wrap { padding: 8px; border: 2px solid #0B6E79; border-radius: 12px; background: #fff; }
      .qr-wrap img { width: 58mm; height: 58mm; display: block; }
      .cta { margin: 12px 0 2px; font-size: 14px; font-weight: 800; color: #0A5A63; }
      .cta-hi { margin: 0 0 12px; font-size: 12px; color: rgba(15,23,42,.8); font-weight: 600; }
      .steps { width: 100%; display: grid; gap: 4px; font-size: 11px; color: rgba(15,23,42,.78); text-align: left; margin: 0 0 14px; }
      .foot { margin-top: auto; width: 100%; border-top: 1px solid rgba(11,110,121,.25); padding-top: 8px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .foot img { height: 22px; width: auto; }
      .foot .url { font-size: 11px; font-weight: 700; color: #0A5A63; }
    `;
    const body = `
      <article class="sheet">
        <h1 class="name">${esc(doctorDisplayName(d))}</h1>
        <p class="creds">${esc([d.qualification, d.specialization].filter(Boolean).join(' • ') || '—')}</p>
        <p class="reg">Reg. No: ${esc(d.registrationNumber || '—')}</p>
        <p class="clinic">${esc(d.clinicName || 'LavKare Clinic')}</p>
        <div class="qr-wrap"><img src="${esc(qrUrl)}" alt="Book online QR"></div>
        <p class="cta">Scan to Book Online OPD &amp; Follow-Up</p>
        <p class="cta-hi hi">${esc(HINDI_CTA)}</p>
        <div class="steps">
          <div>1. Scan &amp; View Timings</div>
          <div>2. Book &amp; Pay Online</div>
          <div>3. Get Digital Prescription</div>
        </div>
        <div class="foot">
          <img src="${esc(logo)}" alt="LavKare">
          <span class="url">${esc(short)}</span>
        </div>
      </article>`;
    return printShell(`A5 Standee — ${doctorDisplayName(d)}`, css, body);
  }

  function cardsHtml(opts, qrUrl) {
    const d = opts.doctor || {};
    const short = shortUrl(opts.profileUrl || d.profileUrl, d.username);
    const css = `
      @page { size: A4; margin: 8mm; }
      .page { width: 194mm; margin: 8px auto; }
      .grid { display: grid; grid-template-columns: repeat(2, 89mm); grid-template-rows: repeat(5, 51mm); gap: 4mm; justify-content: space-between; }
      .card { position: relative; border: 0.4pt dashed rgba(15,23,42,.35); padding: 3.5mm; display: grid; grid-template-columns: 1fr 28mm; gap: 3mm; align-items: center; overflow: hidden; }
      .card::before, .card::after { content: ''; position: absolute; width: 2mm; height: 2mm; border-color: #0B6E79; border-style: solid; }
      .card::before { top: 0; left: 0; border-width: 0.6pt 0 0 0.6pt; }
      .card::after { bottom: 0; right: 0; border-width: 0 0.6pt 0.6pt 0; }
      .nm { font-size: 11px; font-weight: 800; color: #0A5A63; margin: 0 0 2px; }
      .sp { font-size: 9px; color: rgba(15,23,42,.75); margin: 0 0 2px; }
      .cl { font-size: 9px; font-weight: 600; margin: 0 0 4px; }
      .url { font-size: 8px; font-weight: 700; color: #0A5A63; }
      .card img { width: 26mm; height: 26mm; display: block; }
    `;
    const card = `
      <div class="card">
        <div>
          <p class="nm">${esc(doctorDisplayName(d))}</p>
          <p class="sp">${esc(d.specialization || d.qualification || '')}</p>
          <p class="cl">${esc(d.clinicName || '')}</p>
          <p class="url">${esc(short)}</p>
        </div>
        <img src="${esc(qrUrl)}" alt="QR">
      </div>`;
    const body = `<div class="page"><div class="grid">${Array.from({ length: 10 }, () => card).join('')}</div></div>`;
    return printShell(`Patient Cards — ${doctorDisplayName(d)}`, css, body);
  }

  function letterHtml(opts, qrUrl) {
    const d = opts.doctor || {};
    const logo = opts.logoUrl || '/assets/lavkare-logo.png';
    const supportWa = opts.supportWhatsApp || '';
    const supportEmail = opts.supportEmail || 'hello@lavkare.in';
    const short = shortUrl(opts.profileUrl || d.profileUrl, d.username);
    const css = `
      @page { size: A4; margin: 16mm; }
      .letter { max-width: 180mm; margin: 12px auto; padding: 8mm; }
      .brand { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
      .brand img { height: 36px; }
      h1 { font-size: 22px; margin: 0 0 8px; color: #0A5A63; }
      p { font-size: 13px; line-height: 1.55; }
      .steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 18px 0; }
      .step { border: 1px solid rgba(11,110,121,.25); border-radius: 12px; padding: 12px; }
      .step b { display: block; color: #0A5A63; margin-bottom: 6px; }
      .qr { display: flex; gap: 14px; align-items: center; margin-top: 16px; padding: 12px; background: #F1F5F7; border-radius: 12px; }
      .qr img { width: 28mm; height: 28mm; }
      @media (max-width: 640px) { .steps { grid-template-columns: 1fr; } }
    `;
    const body = `
      <article class="letter">
        <div class="brand"><img src="${esc(logo)}" alt="LavKare"><strong>Welcome to LavKare</strong></div>
        <h1>Dear ${esc(doctorDisplayName(d))},</h1>
        <p>Welcome aboard. Your verified LavKare profile is live for patients to book online OPD and follow-ups with zero front-desk hassle. Prescriptions use your letterhead (LavKare or custom), and payouts are tracked consultation-by-consultation.</p>
        <p>Your public booking link: <strong>${esc(short)}</strong></p>
        <div class="steps">
          <div class="step"><b>1. Check Booking</b>Open the doctor workspace to review today's queue and payment status.</div>
          <div class="step"><b>2. Start Video</b>Join the split-screen consultation (minimizable PiP) when the patient is ready.</div>
          <div class="step"><b>3. Prescribe &amp; Earn</b>Generate the Rx, then track Gross → Platform fee → Net in Earnings.</div>
        </div>
        <div class="qr">
          <img src="${esc(qrUrl)}" alt="Profile QR">
          <div>
            <strong>Clinic reception QR</strong>
            <p style="margin:4px 0 0">Print the A5 standee and patient cards from the coordinator Welcome Kit panel. Support: WhatsApp ${esc(supportWa || '—')} · ${esc(supportEmail)}</p>
          </div>
        </div>
      </article>`;
    return printShell(`Welcome — ${doctorDisplayName(d)}`, css, body);
  }

  async function resolveQr(opts) {
    if (opts.qrDataUrl) return opts.qrDataUrl;
    const url = opts.profileUrl || (opts.doctor && opts.doctor.profileUrl) || '';
    if (opts.qrPngUrl && !(root.QRCode && root.QRCode.toDataURL)) {
      return opts.qrPngUrl;
    }
    try {
      return await qrDataUrl(url, opts.qrSize || 768);
    } catch (_) {
      if (opts.qrPngUrl) return opts.qrPngUrl;
      throw _;
    }
  }

  async function openStandee(opts) {
    const qr = await resolveQr(opts);
    return openHtml(standeeHtml(opts, qr));
  }

  async function openCards(opts) {
    const qr = await resolveQr(opts);
    return openHtml(cardsHtml(opts, qr));
  }

  async function openLetter(opts) {
    const qr = await resolveQr(opts);
    return openHtml(letterHtml(opts, qr));
  }

  async function downloadQrPng(opts, filename) {
    const qr = await resolveQr({ ...opts, qrSize: 1024 });
    const a = document.createElement('a');
    a.href = qr;
    a.download = filename || `lavkare-${(opts.doctor && opts.doctor.username) || 'doctor'}-qr.png`;
    a.click();
    return true;
  }

  function whatsAppMessage(opts) {
    const d = opts.doctor || {};
    const shareUrl = opts.shareUrl || '';
    const profileUrl = opts.profileUrl || d.profileUrl || '';
    return (
      `Namaste ${doctorDisplayName(d)},\n\n` +
      `Welcome to LavKare — your verified doctor profile is live.\n` +
      `Patients can book here: ${profileUrl}\n\n` +
      `Your virtual Welcome Kit (A5 reception standee, patient QR cards, quick-start guide):\n${shareUrl}\n\n` +
      `Setup tips: set Online OPD fee + UPI/bank payout in Profile, then you're ready for consultations.\n\n` +
      `— Team LavKare (lavkare.in)`
    );
  }

  function waMeUrl(mobile, text) {
    const digits = String(mobile || '').replace(/\D/g, '');
    const phone = digits.length === 10 ? `91${digits}` : digits;
    return `https://wa.me/${phone}?text=${encodeURIComponent(text || '')}`;
  }

  function previewStandeeFragment(opts, qrUrl) {
    const d = opts.doctor || {};
    return `
      <div style="max-width:280px;margin:0 auto;padding:14px;border:1px solid rgba(15,23,42,.12);border-radius:14px;text-align:center;background:#fff">
        <div style="font-weight:800;color:#0A5A63;font-size:16px">${esc(doctorDisplayName(d))}</div>
        <div style="font-size:11px;color:rgba(15,23,42,.7);margin:4px 0">${esc([d.qualification, d.specialization].filter(Boolean).join(' • '))}</div>
        <div style="font-size:11px;font-weight:700;margin-bottom:8px">Reg. No: ${esc(d.registrationNumber || '—')}</div>
        <img src="${esc(qrUrl)}" alt="QR" style="width:160px;height:160px;border:2px solid #0B6E79;border-radius:10px;padding:6px">
        <div style="font-size:12px;font-weight:800;color:#0A5A63;margin-top:8px">Scan to Book Online OPD</div>
        <div class="hi" style="font-size:11px;margin-top:4px">${esc(HINDI_CTA)}</div>
        <div style="font-size:10px;margin-top:8px;font-weight:700">${esc(shortUrl(opts.profileUrl || d.profileUrl, d.username))}</div>
      </div>`;
  }

  root.LavKareWelcomeKit = {
    HINDI_CTA,
    doctorDisplayName,
    shortUrl,
    qrDataUrl,
    openStandee,
    openCards,
    openLetter,
    downloadQrPng,
    whatsAppMessage,
    waMeUrl,
    previewStandeeFragment,
    resolveQr,
  };
})(typeof window !== 'undefined' ? window : globalThis);
