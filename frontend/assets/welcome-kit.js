/**
 * LavKare Doctor Welcome Kit — Calm Clinical Luxury printables.
 * A5 standee, 10× patient cards, welcome letter, high-res QR.
 */
(function (root) {
  const HINDI_CTA = 'ऑनलाइन परामर्श और अपॉइंटमेंट के लिए स्कैन करें';
  const TEAL = '#0D5C5C';
  const ACCENT = '#0EA5A4';
  const INK = '#0F172A';
  const SLATE = '#475569';
  const MINT = '#F0F7F7';
  const HAIRLINE = '#CBD5E1';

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

  function clinicLabel(d) {
    const name = String(d.clinicName || '').trim();
    if (!name || /verified\s*clinic/i.test(name) || /^lavkare$/i.test(name)) return '';
    return name;
  }

  async function qrDataUrl(text, size) {
    const payload = String(text || '');
    if (root.QRCode && typeof root.QRCode.toDataURL === 'function') {
      return root.QRCode.toDataURL(payload, {
        width: size || 768,
        margin: 1,
        errorCorrectionLevel: 'H',
        color: { dark: TEAL, light: '#FFFFFF' },
      });
    }
    throw new Error('QRCode library not loaded');
  }

  function printShell(title, pageCss, bodyHtml) {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Noto+Sans+Devanagari:wght@500;700&display=swap" rel="stylesheet">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Plus Jakarta Sans", Inter, system-ui, sans-serif; color: ${INK}; background: #fff; }
  .hi { font-family: "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif; }
  .actions { position: sticky; top: 0; z-index: 5; display: flex; gap: 8px; flex-wrap: wrap; padding: 10px 12px; background: ${MINT}; border-bottom: 1px solid ${HAIRLINE}; }
  .actions button { min-height: 42px; border: 0; border-radius: 10px; padding: 0 14px; font: inherit; font-weight: 700; background: ${TEAL}; color: #fff; cursor: pointer; }
  ${pageCss}
  @media print { .actions { display: none !important; } body { background: #fff; } }
</style></head><body>
<div class="actions"><button onclick="window.print()">Print / Save PDF</button><button onclick="window.close()" style="background:${SLATE}">Close</button></div>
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
    const clinic = clinicLabel(d);
    const creds = [d.qualification, d.specialization].filter(Boolean).join(' • ');
    const css = `
      @page { size: 148mm 210mm; margin: 0; }
      .sheet {
        width: 148mm; min-height: 210mm; margin: 0 auto; display: flex; flex-direction: column;
        background: #fff; overflow: hidden;
      }
      .head {
        background: ${TEAL}; color: #fff; padding: 14mm 10mm 12mm; text-align: center;
        min-height: 62mm; display: flex; flex-direction: column; justify-content: center;
      }
      .head .name { font-size: 26px; font-weight: 800; letter-spacing: -.03em; margin: 0 0 6px; line-height: 1.15; }
      .head .creds { font-size: 12px; font-weight: 500; opacity: .92; margin: 0 0 4px; }
      .head .meta { font-size: 12px; font-weight: 600; opacity: .88; margin: 0; }
      .body { flex: 1; padding: 8mm 10mm 6mm; display: flex; flex-direction: column; align-items: center; }
      .hero {
        width: 100%; background: #fff; border: 1px solid ${HAIRLINE}; border-radius: 16px;
        box-shadow: 0 10px 28px rgba(13,92,92,.08); padding: 8mm 6mm 7mm; text-align: center;
      }
      .frame {
        position: relative; display: inline-block; padding: 5mm; margin: 0 auto 5mm;
      }
      .frame::before, .frame::after {
        content: ''; position: absolute; width: 10mm; height: 10mm; border-color: ${ACCENT}; border-style: solid;
      }
      .frame::before { top: 0; left: 0; border-width: 2px 0 0 2px; }
      .frame::after { bottom: 0; right: 0; border-width: 0 2px 2px 0; }
      .frame img { width: 75mm; height: 75mm; display: block; }
      .cta { font-size: 15px; font-weight: 800; color: ${TEAL}; margin: 0 0 4px; letter-spacing: -.01em; }
      .cta-hi { font-size: 12px; font-weight: 600; color: ${SLATE}; margin: 0; }
      .steps {
        width: 100%; display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm;
        margin: 7mm 0 0; text-align: center;
      }
      .step { background: ${MINT}; border-radius: 12px; padding: 3.5mm 2mm; }
      .step .n {
        width: 7mm; height: 7mm; margin: 0 auto 2mm; border-radius: 999px; background: ${TEAL}; color: #fff;
        font-size: 10px; font-weight: 800; display: flex; align-items: center; justify-content: center;
      }
      .step .t { font-size: 10px; font-weight: 700; color: ${INK}; }
      .foot {
        margin-top: auto; display: flex; align-items: center; justify-content: space-between;
        padding: 5mm 10mm 7mm; border-top: 1px solid ${HAIRLINE};
      }
      .foot img { height: 22px; width: auto; }
      .foot .url { font-size: 11px; font-weight: 700; color: ${TEAL}; }
    `;
    const body = `
      <article class="sheet">
        <header class="head">
          <h1 class="name">${esc(doctorDisplayName(d))}</h1>
          ${creds ? `<p class="creds">${esc(creds)}</p>` : ''}
          <p class="meta">${clinic ? `${esc(clinic)} · ` : ''}Reg. No. ${esc(d.registrationNumber || '—')}</p>
        </header>
        <div class="body">
          <div class="hero">
            <div class="frame"><img src="${esc(qrUrl)}" alt="Book online QR"></div>
            <p class="cta">Book Online OPD &amp; Follow-Up</p>
            <p class="cta-hi hi">${esc(HINDI_CTA)}</p>
          </div>
          <div class="steps">
            <div class="step"><div class="n">1</div><div class="t">Scan</div></div>
            <div class="step"><div class="n">2</div><div class="t">Pick Slot</div></div>
            <div class="step"><div class="n">3</div><div class="t">Consult &amp; Rx</div></div>
          </div>
        </div>
        <footer class="foot">
          <img src="${esc(logo)}" alt="LavKare">
          <span class="url">${esc(short)}</span>
        </footer>
      </article>`;
    return printShell(`A5 Standee — ${doctorDisplayName(d)}`, css, body);
  }

  function cardsHtml(opts, qrUrl) {
    const d = opts.doctor || {};
    const logo = opts.logoUrl || '/assets/lavkare-logo.png';
    const short = shortUrl(opts.profileUrl || d.profileUrl, d.username);
    const clinic = clinicLabel(d);
    const line2 = [d.qualification, d.specialization].filter(Boolean).join(' • ')
      || d.specialization || d.qualification || '';
    const css = `
      @page { size: A4; margin: 8mm; }
      .page { width: 194mm; margin: 0 auto; }
      .grid {
        display: grid; grid-template-columns: repeat(2, 89mm); grid-template-rows: repeat(5, 51mm);
        gap: 4mm; justify-content: space-between;
      }
      .card {
        position: relative; border: 0.35pt solid ${HAIRLINE}; border-radius: 2mm; overflow: hidden;
        display: grid; grid-template-columns: 60% 40%; background: #fff;
      }
      .card::before, .card::after { content: ''; position: absolute; width: 2.2mm; height: 2.2mm; border-color: ${TEAL}; border-style: solid; }
      .card::before { top: -0.2mm; left: -0.2mm; border-width: 0.7pt 0 0 0.7pt; }
      .card::after { bottom: -0.2mm; right: -0.2mm; border-width: 0 0.7pt 0.7pt 0; }
      .left { padding: 4mm 3.2mm 2.5mm; display: flex; flex-direction: column; justify-content: center; position: relative; overflow: visible; }
      .left::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1.1mm; background: ${TEAL}; }
      .nm { font-size: 10.5px; font-weight: 800; color: ${TEAL}; margin: 0 0 0.8mm; line-height: 1.15; }
      .sp { font-size: 8px; color: ${SLATE}; margin: 0 0 1mm; font-weight: 500; line-height: 1.25; }
      .cl { font-size: 8px; font-weight: 600; color: ${INK}; margin: 0 0 1.2mm; }
      .cta { font-size: 8px; font-weight: 800; color: ${TEAL}; margin: 0 0 0.8mm; }
      .url { font-size: 7px; font-weight: 700; color: ${SLATE}; }
      .right {
        background: ${MINT}; display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 1.5mm; padding: 2mm;
      }
      .right img.qr { width: 28mm; height: 28mm; display: block; border-radius: 1.5mm; background: #fff; padding: 1mm; }
      .right img.mark { height: 8px; width: auto; opacity: .9; }
    `;
    const card = `
      <div class="card">
        <div class="left">
          <p class="nm">${esc(doctorDisplayName(d))}</p>
          ${line2 ? `<p class="sp">${esc(line2)}</p>` : ''}
          ${clinic ? `<p class="cl">${esc(clinic)}</p>` : ''}
          <p class="cta">Scan to Book Follow-Up</p>
          <p class="url">${esc(short)}</p>
        </div>
        <div class="right">
          <img class="qr" src="${esc(qrUrl)}" alt="QR">
          <img class="mark" src="${esc(logo)}" alt="LavKare">
        </div>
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
      .letter { max-width: 180mm; margin: 0 auto; padding: 4mm; }
      .brand { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px solid ${HAIRLINE}; }
      .brand img { height: 34px; }
      .brand strong { color: ${TEAL}; font-size: 15px; }
      h1 { font-size: 22px; margin: 0 0 10px; color: ${TEAL}; letter-spacing: -.02em; }
      p { font-size: 13px; line-height: 1.55; color: ${INK}; }
      .steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 18px 0; }
      .step { border: 1px solid ${HAIRLINE}; border-radius: 14px; padding: 14px; background: ${MINT}; }
      .step b { display: block; color: ${TEAL}; margin-bottom: 6px; font-size: 13px; }
      .step span { font-size: 12px; color: ${SLATE}; }
      .qr { display: flex; gap: 14px; align-items: center; margin-top: 16px; padding: 14px; background: #fff; border: 1px solid ${HAIRLINE}; border-radius: 14px; }
      .qr img { width: 28mm; height: 28mm; border-radius: 8px; }
      @media (max-width: 640px) { .steps { grid-template-columns: 1fr; } }
    `;
    const body = `
      <article class="letter">
        <div class="brand"><img src="${esc(logo)}" alt="LavKare"><strong>Welcome to LavKare</strong></div>
        <h1>Dear ${esc(doctorDisplayName(d))},</h1>
        <p>Your profile is live for online OPD and follow-ups. Patients book and pay on LavKare; you consult, prescribe on your letterhead, and track payouts consultation-by-consultation.</p>
        <p>Public booking link: <strong>${esc(short)}</strong></p>
        <div class="steps">
          <div class="step"><b>1. Check Booking</b><span>Review today's queue and payment status.</span></div>
          <div class="step"><b>2. Start Video</b><span>Join split-screen consult with minimizable PiP.</span></div>
          <div class="step"><b>3. Prescribe &amp; Earn</b><span>Issue Rx, then track net share in Earnings.</span></div>
        </div>
        <div class="qr">
          <img src="${esc(qrUrl)}" alt="Profile QR">
          <div>
            <strong style="color:${TEAL}">Clinic reception QR</strong>
            <p style="margin:4px 0 0;font-size:12px;color:${SLATE}">Print the A5 standee and patient cards from the coordinator Welcome Kit. Support: WhatsApp ${esc(supportWa || '—')} · ${esc(supportEmail)}</p>
          </div>
        </div>
      </article>`;
    return printShell(`Welcome — ${doctorDisplayName(d)}`, css, body);
  }

  async function resolveQr(opts) {
    if (opts.qrDataUrl) return opts.qrDataUrl;
    const url = opts.profileUrl || (opts.doctor && opts.doctor.profileUrl) || '';
    if (opts.qrPngUrl && !(root.QRCode && root.QRCode.toDataURL)) return opts.qrPngUrl;
    try {
      return await qrDataUrl(url, opts.qrSize || 768);
    } catch (_) {
      if (opts.qrPngUrl) return opts.qrPngUrl;
      throw _;
    }
  }

  async function openStandee(opts) {
    return openHtml(standeeHtml(opts, await resolveQr(opts)));
  }
  async function openCards(opts) {
    return openHtml(cardsHtml(opts, await resolveQr(opts)));
  }
  async function openLetter(opts) {
    return openHtml(letterHtml(opts, await resolveQr(opts)));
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
      `Welcome to LavKare — your doctor profile is live.\n` +
      `Patients can book here: ${profileUrl}\n\n` +
      `Your virtual Welcome Kit (A5 standee, patient QR cards, quick-start):\n${shareUrl}\n\n` +
      `Next: set Online OPD fee + UPI/bank payout in Profile.\n\n` +
      `— Team LavKare`
    );
  }

  function waMeUrl(mobile, text) {
    const digits = String(mobile || '').replace(/\D/g, '');
    const phone = digits.length === 10 ? `91${digits}` : digits;
    return `https://wa.me/${phone}?text=${encodeURIComponent(text || '')}`;
  }

  function previewStandeeFragment(opts, qrUrl) {
    const d = opts.doctor || {};
    const clinic = clinicLabel(d);
    return `
      <div style="max-width:280px;margin:0 auto;border-radius:16px;overflow:hidden;border:1px solid ${HAIRLINE};background:#fff;box-shadow:0 8px 24px rgba(13,92,92,.08)">
        <div style="background:${TEAL};color:#fff;padding:16px 14px;text-align:center">
          <div style="font-weight:800;font-size:16px">${esc(doctorDisplayName(d))}</div>
          <div style="font-size:11px;opacity:.9;margin-top:4px">${esc([d.qualification, d.specialization].filter(Boolean).join(' • '))}</div>
          ${clinic ? `<div style="font-size:11px;margin-top:4px;opacity:.85">${esc(clinic)}</div>` : ''}
        </div>
        <div style="padding:14px;text-align:center">
          <img src="${esc(qrUrl)}" alt="QR" style="width:150px;height:150px;border-radius:10px;border:1px solid ${HAIRLINE}">
          <div style="font-size:12px;font-weight:800;color:${TEAL};margin-top:10px">Book Online OPD &amp; Follow-Up</div>
          <div class="hi" style="font-size:11px;color:${SLATE};margin-top:4px">${esc(HINDI_CTA)}</div>
        </div>
      </div>`;
  }

  root.LavKareWelcomeKit = {
    HINDI_CTA,
    doctorDisplayName,
    clinicLabel,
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
    standeeHtml,
    cardsHtml,
    letterHtml,
  };
})(typeof window !== 'undefined' ? window : globalThis);
