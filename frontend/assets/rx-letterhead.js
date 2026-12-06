/**
 * LavKare prescription letterhead — Calm Clinical Luxury (A4 print → PDF).
 * Doctor-first hierarchy; LavKare logo mark only (never the prescriber).
 */
(function (root) {
  const BRAND = {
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
    // Never invent "LavKare Verified Clinic" or other filler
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
   * @param {string} [opts.followUpQrUrl] data-URL or absolute URL for booking QR
   */
  function renderHTML(opts) {
    const profile = opts.profile || {};
    const lh = Object.assign({}, profile.letterhead || {}, opts.letterhead || {});
    const rx = opts.rx || {};
    const custom = hasCustomLetterhead(lh);
    const topPad = Number(lh.topMarginPx != null ? lh.topMarginPx : (custom ? 120 : 20));
    const bottomPad = Number(lh.bottomMarginPx != null ? lh.bottomMarginPx : (custom ? 80 : 20));
    const banner = lh.customImageDataUrl || lh.headerBannerDataUrl || '';
    const logo = (custom && !banner && lh.logoDataUrl)
      ? lh.logoDataUrl
      : '/assets/lavkare-logo.png';
    const signName = doctorDisplayName({ name: lh.signatureName || profile.name });
    const regOnly = profile.regNo || profile.registrationNumber || '';
    const qrSrc = opts.followUpQrUrl || opts.qrDataUrl || lh.followUpQrUrl || '';

    const header = custom && banner
      ? `<div class="rx-custom-banner" style="background-image:url('${esc(banner)}')"></div>
         <div class="rx-header custom-overlay">
           <div class="rx-header-doc"><div class="rx-accent"></div><div>${doctorBlock(profile)}</div></div>
           <img class="rx-logo" src="${esc(logo)}" alt="LavKare">
         </div>`
      : `<div class="rx-header">
           <div class="rx-header-doc"><div class="rx-accent"></div><div>${doctorBlock(profile)}</div></div>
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
  @page { size: A4; margin: 12mm; }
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
  body {
    margin: 0;
    font-family: "Plus Jakarta Sans", Inter, system-ui, sans-serif;
    color: var(--ink);
    background: #fff;
    font-size: 12.5px;
    line-height: 1.45;
  }
  .rx-sheet { max-width: 800px; margin: 0 auto; padding: ${topPad}px 8px ${bottomPad}px; }
  .rx-header {
    display: flex; justify-content: space-between; align-items: flex-start; gap: 16px;
    padding-bottom: 14px; margin-bottom: 14px; border-bottom: 1px solid var(--hairline);
  }
  .rx-header-doc { display: flex; gap: 12px; align-items: stretch; min-width: 0; flex: 1; }
  .rx-accent { width: 4px; border-radius: 4px; background: linear-gradient(180deg, var(--teal), var(--accent)); flex: 0 0 auto; }
  .rx-logo { height: 40px; width: auto; object-fit: contain; flex: 0 0 auto; margin-top: 2px; }
  .rx-doc-name { font-size: 20px; font-weight: 800; color: var(--teal); letter-spacing: -.02em; line-height: 1.2; }
  .rx-doc-meta { font-size: 12px; color: var(--slate); margin-top: 2px; }
  .rx-custom-banner {
    height: 96px; background-size: cover; background-position: center top;
    border-radius: 10px; margin-bottom: 12px; border: 1px solid var(--hairline);
  }
  .rx-visit {
    display: grid; grid-template-columns: 1.4fr 0.8fr 0.9fr 1fr; gap: 10px;
    background: var(--mint); border-radius: 12px; padding: 12px 14px; margin-bottom: 14px;
  }
  .rx-visit span { display: block; font-size: 10px; font-weight: 600; color: var(--slate); text-transform: uppercase; letter-spacing: .04em; margin-bottom: 2px; }
  .rx-visit strong { font-size: 13px; font-weight: 700; color: var(--ink); word-break: break-word; }
  .rx-clinical { margin-bottom: 8px; }
  .rx-clinical p { margin: 0 0 6px; }
  .rx-label { font-weight: 700; color: var(--teal); }
  .rx-rx {
    display: inline-flex; align-items: center; gap: 8px; margin: 14px 0 8px;
    font-size: 18px; font-weight: 800; color: var(--teal); letter-spacing: -.01em;
  }
  .rx-rx::before {
    content: ''; width: 8px; height: 8px; border-radius: 50%; background: var(--accent);
  }
  .rx-table { width: 100%; border-collapse: collapse; margin: 0 0 14px; table-layout: fixed; }
  .rx-table th, .rx-table td {
    border: 1px solid var(--hairline); padding: 9px 10px; vertical-align: top; text-align: left;
  }
  .rx-table th {
    background: var(--mint); font-size: 10px; font-weight: 700; text-transform: uppercase;
    letter-spacing: .05em; color: var(--slate);
  }
  .rx-table tbody tr:nth-child(even) td { background: var(--zebra); }
  .rx-col-num { width: 36px; }
  .rx-col-med { width: 32%; }
  .rx-col-dose { width: 38%; }
  .rx-col-notes { width: 22%; }
  .rx-fine { font-size: 11px; color: var(--slate); margin-top: 2px; }
  .rx-empty { color: var(--slate); text-align: center; }
  .rx-advice { margin: 10px 0 8px; }
  .rx-advice h3, .rx-clinical h3 { margin: 0 0 4px; font-size: 12px; color: var(--teal); }
  .rx-advice p { margin: 0; }
  .rx-follow {
    display: inline-flex; align-items: center; gap: 6px; margin-top: 8px;
    background: var(--mint); color: var(--teal); border: 1px solid #c5e0e0;
    border-radius: 999px; padding: 6px 12px; font-size: 12px; font-weight: 700;
  }
  .rx-bottom {
    display: flex; justify-content: space-between; align-items: flex-end; gap: 16px;
    margin-top: 28px; padding-top: 14px; border-top: 1px solid var(--hairline);
  }
  .rx-qr { text-align: center; width: 28mm; }
  .rx-qr img {
    width: 22mm; height: 22mm; display: block; margin: 0 auto 4px;
    border: 1px solid var(--hairline); border-radius: 8px; padding: 2px; background: #fff;
  }
  .rx-qr span { font-size: 9px; font-weight: 700; color: var(--teal); letter-spacing: .01em; }
  .rx-sign { text-align: right; min-width: 160px; }
  .rx-sign img { height: 44px; max-width: 160px; object-fit: contain; margin-bottom: 4px; }
  .rx-sign strong { display: block; font-size: 13px; color: var(--ink); }
  .rx-sign .rx-fine { margin-top: 2px; }
  .rx-actions { display: flex; gap: 8px; justify-content: center; margin: 16px 0; }
  .rx-actions button {
    min-height: 44px; border: 0; border-radius: 12px; padding: 0 16px;
    font: inherit; font-weight: 700; background: var(--teal); color: #fff; cursor: pointer;
  }
  @media print { .rx-actions { display: none !important; } body { background: #fff; } }
  @media (max-width: 640px) {
    .rx-visit { grid-template-columns: 1fr 1fr; }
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
    <div><span>Date</span><strong>${esc(rx.date || '—')}</strong></div>
    <div><span>Consult ID</span><strong>${esc(rx.consultationId || rx.id || '—')}</strong></div>
  </div>
  <div class="rx-clinical">
    <p><span class="rx-label">Chief Complaints:</span> ${esc(rx.chiefComplaint || '—')}</p>
    ${rx.diagnosis ? `<p><span class="rx-label">Diagnosis:</span> ${esc(rx.diagnosis)}</p>` : ''}
  </div>
  <div class="rx-rx">Rx</div>
  ${medsTable(rx.meds)}
  ${(rx.advice || rx.specialAdvice) ? `<div class="rx-advice"><h3>Advice</h3><p>${esc(rx.advice || rx.specialAdvice)}</p></div>` : ''}
  ${rx.followUp ? `<div class="rx-follow">Next Follow-Up · ${esc(rx.followUp)}</div>` : ''}
  <div class="rx-bottom">
    ${qrBlock}
    <div class="rx-sign">
      ${lh.signatureDataUrl ? `<img src="${esc(lh.signatureDataUrl)}" alt="Signature"><br>` : '<div style="height:36px"></div>'}
      <strong>${esc(signName)}</strong>
      ${regOnly ? `<div class="rx-fine">${esc(regOnly)}</div>` : ''}
    </div>
  </div>
</article>
<div class="rx-actions"><button onclick="window.print()">Print / Save PDF</button></div>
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
        errorCorrectionLevel: 'H',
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
  };
})(typeof window !== 'undefined' ? window : globalThis);
