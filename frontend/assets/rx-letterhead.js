/**
 * LavKare prescription letterhead — Calm Clinical Luxury (A4 HTML/CSS → PDF).
 * Doctor-first hierarchy; embedded LavKare logo mark only (never the prescriber).
 */
(function (root) {
  const BRAND = (root.LavKareBrand && root.LavKareBrand.COLORS) || {
    teal: '#0D5C5C',
    accent: '#0EA5A4',
    ink: '#0F172A',
    slate: '#475569',
    mint: '#F0F7F7',
    hairline: '#CBD5E1',
    zebra: '#F8FAFC',
  };

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function brandLogo(opts, lh) {
    if (opts && (opts.logoDataUrl || opts.logoUrl)) return opts.logoDataUrl || opts.logoUrl;
    if (lh && lh.logoDataUrl && String(lh.logoDataUrl).includes('data:')) return lh.logoDataUrl;
    if (root.LavKareBrand && typeof root.LavKareBrand.logoUrl === 'function') {
      return root.LavKareBrand.logoUrl(opts || {});
    }
    return '/assets/lavkare-logo-print.png';
  }

  function hasCustomLetterhead(lh) {
    if (!lh || typeof lh !== 'object') return false;
    return !!(lh.customImageDataUrl || lh.headerBannerDataUrl
      || (lh.useCustom && lh.logoDataUrl && !String(lh.logoDataUrl).includes('lavkare-logo')));
  }

  function doctorDisplayName(profile) {
    const n = String(profile.name || profile.signatureName || 'Doctor').trim();
    return /^dr\.?\s/i.test(n) ? n : `Dr. ${n}`;
  }

  function clinicLines(profile) {
    const name = String(profile.clinicName || '').trim();
    const addr = String(profile.clinicAddress || '').trim();
    if (/verified\s*clinic/i.test(name) || /^lavkare$/i.test(name)) return [];
    const out = [];
    if (name) out.push(name);
    if (addr && addr !== name) out.push(addr);
    return out;
  }

  function formatMedicineLabel(m) {
    const brand = String(m.name || m.brandName || '').trim();
    const generic = String(m.generic || m.genericName || '').trim();
    const strength = String(m.strength || '').trim();
    const form = String(m.form || '').trim();
    let title = brand;
    if (generic && brand && generic.toLowerCase() !== brand.toLowerCase()) {
      title = `${brand} (${generic})`;
    } else if (!brand && generic) {
      title = generic;
    }
    const meta = [strength, form].filter(Boolean).join(' ');
    return { title, meta };
  }

  function medsTable(meds) {
    const rows = (meds || []).map((m, i) => {
      const { title, meta } = formatMedicineLabel(m);
      const dose = m.human || [m.freq, m.meal, m.dur].filter(Boolean).join(' · ')
        || [m.dosage, m.timing, m.duration].filter(Boolean).join(' · ')
        || '';
      const notes = m.instructions || m.special || m.notes || '';
      return `<tr>
        <td class="rx-col-num">${i + 1}</td>
        <td class="rx-col-med"><strong>${esc(title)}</strong>${meta ? `<div class="rx-fine">${esc(meta)}</div>` : ''}</td>
        <td class="rx-col-dose">${esc(dose)}</td>
        <td class="rx-col-notes">${esc(notes || '—')}</td>
      </tr>`;
    }).join('') || `<tr><td colspan="4" class="rx-empty">No medicines prescribed</td></tr>`;

    return `<table class="rx-table">
      <colgroup>
        <col class="rx-col-num">
        <col class="rx-col-med">
        <col class="rx-col-dose">
        <col class="rx-col-notes">
      </colgroup>
      <thead><tr><th class="rx-col-num">#</th><th class="rx-col-med">Medicine</th><th class="rx-col-dose">Dosage &amp; Timing</th><th class="rx-col-notes">Notes</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
  }

  function doctorBlock(profile) {
    const p = profile || {};
    const name = doctorDisplayName(p);
    const creds = [p.qualification, p.specialization].filter(Boolean).join(' • ');
    const reg = p.regNo || p.registrationNumber;
    const council = p.registrationCouncil;
    const phone = p.mobile || p.phone;
    const clinics = clinicLines(p);
    return `
      <div class="rx-doc-name">${esc(name)}</div>
      ${creds ? `<div class="rx-doc-meta">${esc(creds)}</div>` : ''}
      ${clinics.map((c) => `<div class="rx-doc-meta">${esc(c)}</div>`).join('')}
      ${reg ? `<div class="rx-doc-meta"><strong>Reg. No. ${esc(reg)}</strong>${council ? ` (${esc(council)})` : ''}</div>` : ''}
      ${phone ? `<div class="rx-doc-meta">Phone: ${esc(phone)}</div>` : ''}
    `;
  }

  /**
   * @param {object} opts
   * @param {object} opts.profile
   * @param {object} opts.rx
   * @param {string} [opts.followUpQrUrl]
   */
  function renderHTML(opts) {
    const profile = opts.profile || {};
    const lh = Object.assign({}, profile.letterhead || {}, opts.letterhead || {});
    const rx = opts.rx || {};
    const custom = hasCustomLetterhead(lh);
    const topPad = Number(lh.topMarginPx != null ? lh.topMarginPx : (custom ? 120 : 8));
    const bottomPad = Number(lh.bottomMarginPx != null ? lh.bottomMarginPx : (custom ? 80 : 8));
    const banner = lh.customImageDataUrl || lh.headerBannerDataUrl || '';
    const logo = brandLogo(opts, custom ? lh : null);
    const signName = doctorDisplayName({ name: lh.signatureName || profile.name });
    const regOnly = profile.regNo || profile.registrationNumber || '';
    const qrSrc = opts.followUpQrUrl || opts.qrDataUrl || lh.followUpQrUrl || '';
    const hideActions = !!(opts && opts.hideActions);

    const header = custom && banner
      ? `<div class="rx-custom-banner" style="background-image:url('${esc(banner)}')"></div>
         <div class="rx-header custom-overlay">
           <div class="rx-header-doc"><div class="rx-accent" aria-hidden="true"></div><div>${doctorBlock(profile)}</div></div>
           <img class="rx-logo" src="${esc(logo)}" alt="LavKare">
         </div>`
      : `<div class="rx-header">
           <div class="rx-header-doc"><div class="rx-accent" aria-hidden="true"></div><div>${doctorBlock(profile)}</div></div>
           <img class="rx-logo" src="${esc(logo)}" alt="LavKare">
         </div>`;

    const qrBlock = qrSrc
      ? `<div class="rx-qr">
           <img src="${esc(qrSrc)}" alt="Follow-up QR">
           <span>Scan for Follow-Up</span>
         </div>`
      : `<div class="rx-qr rx-qr-empty"></div>`;

    return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Prescription — ${esc(signName)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
  @page { size: A4; margin: 10mm 12mm; }
  :root {
    --teal: ${BRAND.teal};
    --accent: ${BRAND.accent};
    --ink: ${BRAND.ink};
    --slate: ${BRAND.slate};
    --mint: ${BRAND.mint};
    --hairline: ${BRAND.hairline};
    --zebra: ${BRAND.zebra};
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: "Plus Jakarta Sans", Inter, system-ui, sans-serif;
    color: var(--ink);
    background: #fff;
    font-size: 12px;
    line-height: 1.4;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .rx-sheet {
    width: 100%;
    max-width: 186mm;
    min-height: 277mm;
    margin: 0 auto;
    padding: ${topPad}px 0 ${bottomPad}px;
    display: flex;
    flex-direction: column;
    page-break-inside: avoid;
  }
  .rx-header {
    display: flex; justify-content: space-between; align-items: flex-start; gap: 14px;
    padding-bottom: 10px; margin-bottom: 10px; border-bottom: 1px solid var(--hairline);
    flex: 0 0 auto;
  }
  .rx-header-doc { display: flex; gap: 10px; align-items: stretch; min-width: 0; flex: 1; }
  .rx-accent {
    width: 3.5px; border-radius: 4px;
    background: linear-gradient(180deg, var(--teal), var(--accent));
    flex: 0 0 auto;
  }
  .rx-logo {
    height: 34px; width: auto; max-width: 42mm;
    object-fit: contain; flex: 0 0 auto; margin-top: 2px; display: block;
  }
  .rx-doc-name {
    font-size: 19px; font-weight: 800; color: var(--teal);
    letter-spacing: -.02em; line-height: 1.15;
  }
  .rx-doc-meta { font-size: 11.5px; color: var(--slate); margin-top: 2px; }
  .rx-custom-banner {
    height: 88px; background-size: cover; background-position: center top;
    border-radius: 10px; margin-bottom: 10px; border: 1px solid var(--hairline);
  }
  .rx-visit {
    display: grid;
    grid-template-columns: minmax(0,1.35fr) minmax(0,0.75fr) minmax(0,0.85fr) minmax(0,1.05fr);
    gap: 8px;
    background: var(--mint);
    border-radius: 10px;
    padding: 10px 12px;
    margin-bottom: 12px;
    flex: 0 0 auto;
  }
  .rx-visit > div { min-width: 0; }
  .rx-visit span {
    display: block; font-size: 9.5px; font-weight: 600; color: var(--slate);
    text-transform: uppercase; letter-spacing: .04em; margin-bottom: 2px;
  }
  .rx-visit strong {
    font-size: 12.5px; font-weight: 700; color: var(--ink);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block;
  }
  .rx-visit .rx-id strong,
  .rx-visit .rx-date strong { white-space: nowrap; }
  .rx-clinical { margin-bottom: 6px; flex: 0 0 auto; }
  .rx-clinical p { margin: 0 0 5px; }
  .rx-label { font-weight: 700; color: var(--teal); }
  .rx-rx {
    margin: 10px 0 6px;
    font-size: 17px; font-weight: 800; color: var(--teal);
    letter-spacing: -.01em; line-height: 1;
    flex: 0 0 auto;
  }
  .rx-table {
    width: 100%; border-collapse: collapse; margin: 0 0 10px;
    table-layout: fixed; flex: 0 0 auto;
  }
  .rx-table col.rx-col-num { width: 5%; }
  .rx-table col.rx-col-med { width: 33%; }
  .rx-table col.rx-col-dose { width: 42%; }
  .rx-table col.rx-col-notes { width: 20%; }
  .rx-table th, .rx-table td {
    border: 1px solid var(--hairline); padding: 8px 9px; vertical-align: top; text-align: left;
  }
  .rx-table th {
    background: var(--mint); font-size: 9.5px; font-weight: 700; text-transform: uppercase;
    letter-spacing: .05em; color: var(--slate);
  }
  .rx-table tbody tr { break-inside: avoid; page-break-inside: avoid; }
  .rx-table tbody tr:nth-child(even) td { background: var(--zebra); }
  .rx-col-num { width: 5%; text-align: center; }
  .rx-col-med { width: 33%; word-break: normal; overflow-wrap: anywhere; }
  .rx-col-dose { width: 42%; }
  .rx-col-notes { width: 20%; }
  .rx-fine { font-size: 10.5px; color: var(--slate); margin-top: 2px; }
  .rx-empty { color: var(--slate); text-align: center; }
  .rx-advice { margin: 8px 0 6px; flex: 0 0 auto; }
  .rx-advice h3, .rx-clinical h3 { margin: 0 0 3px; font-size: 11.5px; color: var(--teal); }
  .rx-advice p { margin: 0; }
  .rx-follow {
    display: inline-flex; align-items: center; gap: 6px; margin-top: 6px;
    background: var(--mint); color: var(--teal); border: 1px solid #c5e0e0;
    border-radius: 999px; padding: 5px 11px; font-size: 11.5px; font-weight: 700;
    flex: 0 0 auto;
  }
  .rx-spacer { flex: 1 1 auto; min-height: 8px; }
  .rx-bottom {
    display: flex; justify-content: space-between; align-items: flex-end; gap: 16px;
    margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--hairline);
    flex: 0 0 auto;
  }
  .rx-qr { text-align: center; width: 28mm; }
  .rx-qr img {
    width: 22mm; height: 22mm; display: block; margin: 0 auto 4px;
    border: 1px solid var(--hairline); border-radius: 8px; padding: 2px; background: #fff;
  }
  .rx-qr span { font-size: 9px; font-weight: 700; color: var(--teal); letter-spacing: .01em; }
  .rx-sign { text-align: right; min-width: 150px; }
  .rx-sign img { height: 40px; max-width: 150px; object-fit: contain; margin-bottom: 4px; }
  .rx-sign strong { display: block; font-size: 12.5px; color: var(--ink); }
  .rx-sign .rx-fine { margin-top: 2px; }
  .rx-actions { display: ${hideActions ? 'none' : 'flex'}; gap: 8px; justify-content: center; margin: 16px 0; }
  .rx-actions button {
    min-height: 44px; border: 0; border-radius: 12px; padding: 0 16px;
    font: inherit; font-weight: 700; background: var(--teal); color: #fff; cursor: pointer;
  }
  @media print {
    .rx-actions { display: none !important; }
    html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
  }
  @media (max-width: 640px) {
    .rx-visit { grid-template-columns: 1fr 1fr; }
    .rx-visit strong { white-space: normal; }
    .rx-header { flex-direction: column-reverse; }
    .rx-bottom { flex-direction: column; align-items: flex-start; }
    .rx-sign { text-align: left; }
  }
</style></head><body>
<article class="rx-sheet">
  ${header}
  <div class="rx-visit">
    <div><span>Patient</span><strong>${esc(rx.patientName || '—')}</strong></div>
    <div><span>Age / Gender</span><strong>${esc(rx.age || '—')} / ${esc(rx.gender || '—')}</strong></div>
    <div class="rx-date"><span>Date</span><strong>${esc(rx.date || '—')}</strong></div>
    <div class="rx-id"><span>Consult ID</span><strong>${esc(rx.consultationId || rx.id || '—')}</strong></div>
  </div>
  <div class="rx-clinical">
    <p><span class="rx-label">Chief Complaints:</span> ${esc(rx.chiefComplaint || '—')}</p>
    ${rx.diagnosis ? `<p><span class="rx-label">Diagnosis:</span> ${esc(rx.diagnosis)}</p>` : ''}
  </div>
  <div class="rx-rx">Rx</div>
  ${medsTable(rx.meds)}
  ${(rx.advice || rx.specialAdvice) ? `<div class="rx-advice"><h3>Advice</h3><p>${esc(rx.advice || rx.specialAdvice)}</p></div>` : ''}
  ${rx.followUp ? `<div class="rx-follow">Next Follow-Up · ${esc(rx.followUp)}</div>` : ''}
  <div class="rx-spacer" aria-hidden="true"></div>
  <div class="rx-bottom">
    ${qrBlock}
    <div class="rx-sign">
      ${lh.signatureDataUrl ? `<img src="${esc(lh.signatureDataUrl)}" alt="Signature"><br>` : '<div style="height:32px"></div>'}
      <strong>${esc(signName)}</strong>
      ${regOnly ? `<div class="rx-fine">${esc(regOnly)}</div>` : ''}
    </div>
  </div>
</article>
${hideActions ? '' : '<div class="rx-actions"><button onclick="window.print()">Print / Save PDF</button></div>'}
</body></html>`;
  }

  function bookingUrl(profile) {
    const p = profile || {};
    if (p.profileUrl) return String(p.profileUrl);
    const u = String(p.username || '').replace(/^@/, '').trim();
    return u ? `https://lavkare.in/d/${encodeURIComponent(u)}` : '';
  }

  async function withFollowUpQr(opts) {
    const next = Object.assign({}, opts || {});
    if (next.followUpQrUrl || next.qrDataUrl) {
      next.followUpQrUrl = next.followUpQrUrl || next.qrDataUrl;
      return next;
    }
    const url = bookingUrl(next.profile || {});
    if (!url) return next;
    if (root.QRCode && typeof root.QRCode.toDataURL === 'function') {
      next.followUpQrUrl = await root.QRCode.toDataURL(url, {
        width: 280,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: BRAND.teal, light: '#FFFFFF' },
      });
    }
    return next;
  }

  function openPrint(opts) {
    const run = async () => {
      const ready = await withFollowUpQr(opts);
      const html = renderHTML(ready);
      const w = root.open('', '_blank');
      if (!w) return false;
      w.document.write(html);
      w.document.close();
      return true;
    };
    const p = run();
    if (p && typeof p.then === 'function') {
      p.catch(() => undefined);
      return true;
    }
    return !!p;
  }

  function previewHTML(opts) {
    const full = renderHTML(opts);
    const match = full.match(/<article[\s\S]*<\/article>/);
    return match ? match[0] : full;
  }

  root.LavKareRxLetterhead = {
    BRAND,
    hasCustomLetterhead,
    renderHTML,
    openPrint,
    previewHTML,
    doctorBlock,
    formatMedicineLabel,
    doctorDisplayName,
    clinicLines,
    bookingUrl,
    withFollowUpQr,
    brandLogo,
  };
})(typeof window !== 'undefined' ? window : globalThis);
