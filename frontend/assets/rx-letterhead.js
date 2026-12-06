/**
 * NMC-oriented LavKare prescription letterhead renderer (HTML print → PDF).
 * Auto-detects custom doctor letterhead vs default LavKare template.
 */
(function (root) {
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function hasCustomLetterhead(lh) {
    if (!lh || typeof lh !== 'object') return false;
    return !!(lh.customImageDataUrl || lh.headerBannerDataUrl || (lh.useCustom && lh.logoDataUrl && !String(lh.logoDataUrl).includes('lavkare-logo')));
  }

  function doctorBlock(profile) {
    const p = profile || {};
    const lines = [
      p.name ? `<div class="rx-doc-name">${esc(p.name)}</div>` : '',
      [p.qualification, p.specialization].filter(Boolean).map(esc).join(' · '),
      p.clinicName || '',
      p.clinicAddress || '',
      p.mobile || p.phone ? `Phone: ${esc(p.mobile || p.phone)}` : '',
      (p.regNo || p.registrationNumber)
        ? `<strong>Reg. No. ${esc(p.regNo || p.registrationNumber)}</strong>${p.registrationCouncil ? ` · ${esc(p.registrationCouncil)}` : ''}`
        : '',
    ].filter(Boolean);
    return lines.map((l, i) => (i === 0 ? l : `<div class="rx-doc-meta">${l}</div>`)).join('');
  }

  function medsTable(meds) {
    const rows = (meds || []).map((m, i) => `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${esc(m.name || m.brandName || '')}</strong>
          ${m.generic || m.genericName ? `<div class="rx-fine">(${esc(m.generic || m.genericName)})</div>` : ''}
          <div>${esc(m.strength || '')} ${esc(m.form || '')}</div>
        </td>
        <td>${esc(m.human || [m.freq, m.meal, m.dur].filter(Boolean).join(' · '))}</td>
        <td>${esc(m.instructions || m.special || '')}</td>
      </tr>`).join('') || `<tr><td colspan="4">No medicines prescribed</td></tr>`;
    return `<table class="rx-table"><thead><tr><th>#</th><th>Medicine</th><th>Dose / Timing</th><th>Special advice</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  /**
   * @param {object} opts
   * @param {object} opts.profile doctor profile
   * @param {object} opts.rx prescription payload
   */
  function renderHTML(opts) {
    const profile = opts.profile || {};
    const lh = Object.assign({}, profile.letterhead || {}, opts.letterhead || {});
    const rx = opts.rx || {};
    const custom = hasCustomLetterhead(lh);
    const topPad = Number(lh.topMarginPx != null ? lh.topMarginPx : (custom ? 120 : 24));
    const bottomPad = Number(lh.bottomMarginPx != null ? lh.bottomMarginPx : (custom ? 80 : 48));
    const banner = lh.customImageDataUrl || lh.headerBannerDataUrl || '';
    const logo = custom && !banner
      ? (lh.logoDataUrl || '')
      : '/assets/lavkare-logo.png';
    const footer = `Digital consultation facilitated by LavKare (lavkare.in) • Prescribed independently by ${esc(profile.name || 'Doctor')}, Reg. No. ${esc(profile.regNo || profile.registrationNumber || '—')}`;

    const header = custom && banner
      ? `<div class="rx-custom-banner" style="background-image:url('${esc(banner)}')"></div>
         <div class="rx-doc-overlay">${doctorBlock(profile)}</div>`
      : `<div class="rx-header ${custom ? 'custom' : 'default'}">
           <img class="rx-logo" src="${esc(logo || '/assets/lavkare-logo.png')}" alt="LavKare">
           <div class="rx-header-text">${doctorBlock(profile)}</div>
         </div>`;

    return `<!doctype html><html><head><meta charset="utf-8"><title>Prescription — LavKare</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { margin:0; font-family: "DM Sans", system-ui, sans-serif; color:#0F172A; background:#fff; font-size:13px; line-height:1.45; }
  .rx-sheet { max-width:800px; margin:0 auto; padding:${topPad}px 16px ${bottomPad}px; position:relative; }
  .rx-header { display:flex; gap:14px; align-items:flex-start; border-bottom:2px solid #0B6E79; padding-bottom:12px; margin-bottom:12px; }
  .rx-logo { height:52px; width:auto; object-fit:contain; }
  .rx-doc-name { font-size:18px; font-weight:800; color:#0A5A63; letter-spacing:-.02em; }
  .rx-doc-meta { font-size:12px; color:rgba(15,23,42,.72); }
  .rx-custom-banner { height:110px; background-size:cover; background-position:center top; border-radius:8px; margin-bottom:10px; border:1px solid rgba(15,23,42,.08); }
  .rx-meta { display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; font-size:12px; margin-bottom:10px; }
  .rx-patient { background:#F1F5F7; border-radius:10px; padding:10px 12px; margin-bottom:12px; }
  .rx-patient strong { font-size:15px; }
  .rx-table { width:100%; border-collapse:collapse; margin:8px 0 14px; }
  .rx-table th, .rx-table td { border:1px solid rgba(15,23,42,.12); padding:8px; vertical-align:top; text-align:left; }
  .rx-table th { background:#E8F4F5; font-size:11px; text-transform:uppercase; letter-spacing:.04em; }
  .rx-fine { font-size:11px; color:rgba(15,23,42,.62); }
  h3 { margin:14px 0 6px; font-size:13px; color:#0A5A63; }
  .rx-sign { margin-top:28px; text-align:right; }
  .rx-sign img { height:48px; max-width:180px; object-fit:contain; }
  .rx-footer { margin-top:24px; padding-top:10px; border-top:1px solid rgba(15,23,42,.12); font-size:10px; color:rgba(15,23,42,.55); text-align:center; }
  .rx-actions { display:flex; gap:8px; justify-content:center; margin:16px 0; }
  .rx-actions button { min-height:44px; border:0; border-radius:12px; padding:0 16px; font:inherit; font-weight:700; background:#0B6E79; color:#fff; cursor:pointer; }
  @media print { .rx-actions { display:none !important; } body { background:#fff; } }
  @media (max-width:640px) {
    .rx-sheet { padding:16px 12px 32px; }
    .rx-table { font-size:12px; }
    .rx-header { flex-direction:column; }
  }
</style></head><body>
<article class="rx-sheet">
  ${header}
  <div class="rx-meta">
    <span><strong>Date:</strong> ${esc(rx.date || '')}</span>
    <span><strong>Consultation ID:</strong> ${esc(rx.consultationId || rx.id || '')}</span>
  </div>
  <div class="rx-patient">
    <strong>${esc(rx.patientName || '')}</strong>
    · Age ${esc(rx.age || '—')} · ${esc(rx.gender || '—')}<br>
    <span class="rx-fine"><strong>Chief complaints:</strong> ${esc(rx.chiefComplaint || '—')}</span>
  </div>
  ${rx.diagnosis ? `<h3>Diagnosis</h3><p>${esc(rx.diagnosis)}</p>` : ''}
  <h3>Medicines (℞)</h3>
  ${medsTable(rx.meds)}
  ${rx.advice || rx.specialAdvice ? `<h3>Special Advice</h3><p>${esc(rx.advice || rx.specialAdvice)}</p>` : ''}
  ${rx.followUp ? `<p><strong>Follow-up:</strong> ${esc(rx.followUp)}</p>` : ''}
  <div class="rx-sign">
    ${lh.signatureDataUrl ? `<img src="${esc(lh.signatureDataUrl)}" alt="Signature"><br>` : ''}
    <strong>${esc(lh.signatureName || profile.name || 'Doctor')}</strong><br>
    <span class="rx-fine">${esc(profile.qualification || '')}${profile.regNo || profile.registrationNumber ? ` · Reg. No. ${esc(profile.regNo || profile.registrationNumber)}` : ''}</span>
  </div>
  <div class="rx-footer">${footer}</div>
</article>
<div class="rx-actions"><button onclick="window.print()">Print / Save PDF</button></div>
</body></html>`;
  }

  function openPrint(opts) {
    const html = renderHTML(opts);
    const w = root.open('', '_blank');
    if (!w) return false;
    w.document.write(html);
    w.document.close();
    return true;
  }

  function previewHTML(opts) {
    // Compact embeddable fragment (no full document) for in-app preview
    const full = renderHTML(opts);
    const match = full.match(/<article[\s\S]*<\/article>/);
    return match ? match[0] : full;
  }

  root.LavKareRxLetterhead = {
    hasCustomLetterhead,
    renderHTML,
    openPrint,
    previewHTML,
    doctorBlock,
  };
})(typeof window !== 'undefined' ? window : globalThis);
