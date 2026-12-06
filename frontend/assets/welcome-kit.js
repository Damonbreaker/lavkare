/**
 * LavKare Doctor Welcome Kit — Calm Clinical Luxury printables.
 * Locked HTML/CSS @page templates (A5 standee, 10× cards, welcome letter).
 */
(function (root) {
  const HINDI_CTA = 'ऑनलाइन परामर्श और अपॉइंटमेंट के लिए स्कैन करें';
  const C = (root.LavKareBrand && root.LavKareBrand.COLORS) || {
    teal: '#0D5C5C',
    accent: '#0EA5A4',
    ink: '#0F172A',
    slate: '#475569',
    mint: '#F0F7F7',
    hairline: '#CBD5E1',
  };
  const TEAL = C.teal;
  const ACCENT = C.accent;
  const INK = C.ink;
  const SLATE = C.slate;
  const MINT = C.mint;
  const HAIRLINE = C.hairline;

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function brandLogo(opts) {
    if (root.LavKareBrand && typeof root.LavKareBrand.logoUrl === 'function') {
      return root.LavKareBrand.logoUrl(opts || {});
    }
    return (opts && (opts.logoDataUrl || opts.logoUrl)) || '/assets/lavkare-logo-print.png';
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
        errorCorrectionLevel: 'M',
        color: { dark: TEAL, light: '#FFFFFF' },
      });
    }
    throw new Error('QRCode library not loaded');
  }

  function printShell(title, pageCss, bodyHtml, opts) {
    const hideActions = !!(opts && opts.hideActions);
    return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Noto+Sans+Devanagari:wght@500;700&display=swap" rel="stylesheet">
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: "Plus Jakarta Sans", Inter, system-ui, sans-serif; color: ${INK}; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .hi { font-family: "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif; }
  .actions { position: sticky; top: 0; z-index: 5; display: ${hideActions ? 'none' : 'flex'}; gap: 8px; flex-wrap: wrap; padding: 10px 12px; background: ${MINT}; border-bottom: 1px solid ${HAIRLINE}; }
  .actions button { min-height: 42px; border: 0; border-radius: 10px; padding: 0 14px; font: inherit; font-weight: 700; background: ${TEAL}; color: #fff; cursor: pointer; }
  ${pageCss}
  @media print {
    .actions { display: none !important; }
    html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
  }
</style></head><body>
${hideActions ? '' : `<div class="actions"><button onclick="window.print()">Print / Save PDF</button><button onclick="window.close()" style="background:${SLATE}">Close</button></div>`}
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
    const logo = brandLogo(opts);
    const profileUrl = opts.profileUrl || d.profileUrl || '';
    const short = shortUrl(profileUrl, d.username);
    const clinic = clinicLabel(d);
    const creds = [d.qualification, d.specialization].filter(Boolean).join(' • ');
    const css = `
      @page { size: 148mm 210mm; margin: 0; }
      .sheet {
        width: 148mm;
        height: 210mm;
        max-height: 210mm;
        margin: 0 auto;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        background: #fff;
        page-break-inside: avoid;
        page-break-after: avoid;
        break-inside: avoid;
        break-after: avoid;
      }
      .head {
        flex: 0 0 28%;
        height: 28%;
        max-height: 28%;
        background: ${TEAL};
        color: #fff;
        padding: 7mm 8mm 5mm;
        text-align: center;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        overflow: hidden;
      }
      .head .name {
        font-size: 22px;
        font-weight: 800;
        letter-spacing: -.03em;
        margin: 0 0 3mm;
        line-height: 1.12;
      }
      .head .creds {
        font-size: 11px;
        font-weight: 500;
        opacity: .94;
        margin: 0 0 2mm;
        line-height: 1.25;
      }
      .head .meta {
        font-size: 11px;
        font-weight: 600;
        opacity: .9;
        margin: 0;
        line-height: 1.25;
      }
      .mid {
        flex: 0 0 50%;
        height: 50%;
        max-height: 50%;
        padding: 4mm 8mm 2mm;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
      }
      .hero {
        width: 100%;
        height: 100%;
        background: #fff;
        border: 1px solid ${HAIRLINE};
        border-radius: 12px;
        box-shadow: 0 6px 18px rgba(13,92,92,.07);
        padding: 4mm 5mm 3.5mm;
        text-align: center;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
      }
      .frame {
        position: relative;
        display: inline-flex;
        padding: 3.5mm;
        margin: 0 auto 3mm;
      }
      .frame::before, .frame::after {
        content: '';
        position: absolute;
        width: 7mm;
        height: 7mm;
        border-color: ${ACCENT};
        border-style: solid;
      }
      .frame::before { top: 0; left: 0; border-width: 1.6px 0 0 1.6px; }
      .frame::after { bottom: 0; right: 0; border-width: 0 1.6px 1.6px 0; }
      .frame img { width: 62mm; height: 62mm; display: block; }
      .cta {
        font-size: 13px;
        font-weight: 800;
        color: ${TEAL};
        margin: 0 0 1.5mm;
        letter-spacing: -.01em;
        line-height: 1.2;
      }
      .cta-hi {
        font-size: 10.5px;
        font-weight: 600;
        color: ${SLATE};
        margin: 0;
        line-height: 1.3;
      }
      .bottom {
        flex: 0 0 22%;
        height: 22%;
        max-height: 22%;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        overflow: hidden;
        padding: 0;
      }
      .steps {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 3mm;
        padding: 2.5mm 6mm 0;
      }
      .step {
        flex: 1;
        max-width: 40mm;
        background: ${MINT};
        border-radius: 999px;
        padding: 2.2mm 2mm;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 1.8mm;
      }
      .step .n {
        width: 5.5mm;
        height: 5.5mm;
        border-radius: 999px;
        background: ${TEAL};
        color: #fff;
        font-size: 9px;
        font-weight: 800;
        display: flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 auto;
      }
      .step .t { font-size: 9px; font-weight: 700; color: ${INK}; white-space: nowrap; }
      .foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 4mm;
        padding: 2.5mm 8mm 4mm;
        border-top: 1px solid ${HAIRLINE};
        margin-top: 2mm;
      }
      .foot img { height: 16px; width: auto; max-width: 48mm; object-fit: contain; display: block; }
      .foot .url { font-size: 10px; font-weight: 700; color: ${TEAL}; white-space: nowrap; }
    `;
    const body = `
      <article class="sheet">
        <header class="head">
          <h1 class="name">${esc(doctorDisplayName(d))}</h1>
          ${creds ? `<p class="creds">${esc(creds)}</p>` : ''}
          <p class="meta">${clinic ? `${esc(clinic)} · ` : ''}Reg. No. ${esc(d.registrationNumber || '—')}</p>
        </header>
        <div class="mid">
          <div class="hero">
            <div class="frame"><img src="${esc(qrUrl)}" alt="Book online QR"></div>
            <p class="cta">Book Online OPD &amp; Follow-Up</p>
            <p class="cta-hi hi">${esc(HINDI_CTA)}</p>
          </div>
        </div>
        <div class="bottom">
          <div class="steps">
            <div class="step"><span class="n">1</span><span class="t">Scan</span></div>
            <div class="step"><span class="n">2</span><span class="t">Pick Slot</span></div>
            <div class="step"><span class="n">3</span><span class="t">Consult &amp; Rx</span></div>
          </div>
          <footer class="foot">
            <img src="${esc(logo)}" alt="LavKare">
            <span class="url">${esc(short)}</span>
          </footer>
        </div>
      </article>`;
    return printShell(`A5 Standee — ${doctorDisplayName(d)}`, css, body, opts);
  }

  function cardsHtml(opts, qrUrl) {
    const d = opts.doctor || {};
    const logo = brandLogo(opts);
    const short = shortUrl(opts.profileUrl || d.profileUrl, d.username);
    const clinic = clinicLabel(d);
    const specialty = d.specialization || d.qualification || '';
    const line2 = [d.qualification, d.specialization].filter(Boolean).join(' • ') || specialty;
    const css = `
      @page { size: A4; margin: 0; }
      .page {
        width: 210mm;
        height: 297mm;
        max-height: 297mm;
        margin: 0 auto;
        padding: 10mm 8mm;
        overflow: hidden;
        page-break-inside: avoid;
        break-inside: avoid;
      }
      .grid {
        width: 100%;
        height: 100%;
        display: grid;
        grid-template-columns: repeat(2, 88mm);
        grid-template-rows: repeat(5, 50mm);
        gap: 6.5mm 10mm;
        justify-content: center;
        align-content: center;
      }
      .card {
        position: relative;
        width: 88mm;
        height: 50mm;
        border: 0.35pt solid ${HAIRLINE};
        border-radius: 1.6mm;
        overflow: hidden;
        display: grid;
        grid-template-columns: 60% 40%;
        background: #fff;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .card .cut-tl, .card .cut-tr, .card .cut-bl, .card .cut-br {
        position: absolute; width: 2.4mm; height: 2.4mm; border-color: ${TEAL}; border-style: solid; z-index: 2;
      }
      .card .cut-tl { top: -0.15mm; left: -0.15mm; border-width: 0.65pt 0 0 0.65pt; }
      .card .cut-tr { top: -0.15mm; right: -0.15mm; border-width: 0.65pt 0.65pt 0 0; }
      .card .cut-bl { bottom: -0.15mm; left: -0.15mm; border-width: 0 0 0.65pt 0.65pt; }
      .card .cut-br { bottom: -0.15mm; right: -0.15mm; border-width: 0 0.65pt 0.65pt 0; }
      .left {
        padding: 4.2mm 3.2mm 3mm;
        display: flex;
        flex-direction: column;
        justify-content: center;
        position: relative;
        min-width: 0;
      }
      .left::before {
        content: '';
        position: absolute;
        top: 0; left: 0; right: 0;
        height: 1.2mm;
        background: ${TEAL};
      }
      .nm {
        font-size: 11px;
        font-weight: 800;
        color: ${TEAL};
        margin: 0 0 1mm;
        line-height: 1.15;
      }
      .sp {
        font-size: 8px;
        color: ${SLATE};
        margin: 0 0 1mm;
        font-weight: 500;
        line-height: 1.25;
      }
      .cl {
        font-size: 8px;
        font-weight: 600;
        color: ${INK};
        margin: 0 0 1.4mm;
      }
      .cta {
        font-size: 8.5px;
        font-weight: 800;
        color: ${TEAL};
        margin: 0 0 1mm;
      }
      .url {
        font-size: 7.5px;
        font-weight: 700;
        color: ${SLATE};
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .right {
        background: ${MINT};
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2mm;
        padding: 2.5mm 2mm 2mm;
      }
      .right img.qr {
        width: 24mm;
        height: 24mm;
        display: block;
        border-radius: 1.4mm;
        background: #fff;
        padding: 1mm;
        border: 1px solid ${HAIRLINE};
      }
      .right img.mark {
        height: 13px;
        width: auto;
        max-width: 30mm;
        object-fit: contain;
        display: block;
      }
    `;
    const card = `
      <div class="card">
        <span class="cut-tl" aria-hidden="true"></span>
        <span class="cut-tr" aria-hidden="true"></span>
        <span class="cut-bl" aria-hidden="true"></span>
        <span class="cut-br" aria-hidden="true"></span>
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
    return printShell(`Patient Cards — ${doctorDisplayName(d)}`, css, body, opts);
  }

  function letterHtml(opts, qrUrl) {
    const d = opts.doctor || {};
    const logo = brandLogo(opts);
    const supportWa = opts.supportWhatsApp || '';
    const supportEmail = opts.supportEmail || 'hello@lavkare.in';
    const short = shortUrl(opts.profileUrl || d.profileUrl, d.username);
    const css = `
      @page { size: A4; margin: 16mm; }
      .letter { max-width: 180mm; margin: 0 auto; padding: 4mm; }
      .brand { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px solid ${HAIRLINE}; }
      .brand img { height: 28px; width: auto; object-fit: contain; }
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
    return printShell(`Welcome — ${doctorDisplayName(d)}`, css, body, opts);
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
    brandLogo,
  };
})(typeof window !== 'undefined' ? window : globalThis);
