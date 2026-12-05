/**
 * LavKare legal entity constants + footer / WhatsApp helpers (shared across portals).
 */
(function (root) {
  const ENTITY = {
    brand: 'LavKare',
    proprietorship: 'Sole Proprietorship of Jatin Pratap Singh',
    udyam: 'UDYAM-UP-29-0271619',
    address: 'L-1206, Urban Royale Aditya World City, Block NH-24, Aditya World City Road, Shahpur Bamheta, Ghaziabad, Uttar Pradesh - 201002',
    officer: 'Jatin Pratap Singh',
    phone: '+91 7905104118',
    phoneDigits: '917905104118',
    email: 'jatinpratapsingh123@gmail.com',
    sla: 'Acknowledgment within 48 hours · Resolution within 15 working days',
    policyVersion: '2026-04-01',
  };

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function footerHTML(className) {
    const cls = className || 'lk-legal-foot';
    return `<footer class="${cls}">
      <div><strong>${esc(ENTITY.brand)}</strong> — ${esc(ENTITY.proprietorship)}</div>
      <div>Udyam <strong>${esc(ENTITY.udyam)}</strong></div>
      <div>${esc(ENTITY.address)}</div>
      <div>Grievance Officer: ${esc(ENTITY.officer)} · <a href="tel:+917905104118">${esc(ENTITY.phone)}</a> · <a href="mailto:${esc(ENTITY.email)}">${esc(ENTITY.email)}</a></div>
      <div>${esc(ENTITY.sla)}</div>
      <div style="margin-top:6px">
        <a href="/privacy.html">Privacy</a> ·
        <a href="/terms.html">Terms</a> ·
        <a href="/disclaimer.html">Disclaimer</a> ·
        <a href="/refund.html">Refunds</a> ·
        <a href="/contact.html">Contact / Grievance</a>
      </div>
    </footer>`;
  }

  /** Normalise Indian phone to wa.me digits (91XXXXXXXXXX). */
  function waDigits(phone) {
    let d = String(phone || '').replace(/\D/g, '');
    if (d.startsWith('0')) d = d.slice(1);
    if (d.length === 10) d = '91' + d;
    if (d.length === 12 && d.startsWith('91')) return d;
    return d || ENTITY.phoneDigits;
  }

  function waLink(phone, text) {
    return 'https://wa.me/' + waDigits(phone) + '?text=' + encodeURIComponent(text || '');
  }

  function waButton(phone, text, label, className) {
    const href = waLink(phone, text);
    return `<a class="${className || 'dk-btn sm secondary'}" href="${esc(href)}" target="_blank" rel="noopener">${esc(label || 'WhatsApp')}</a>`;
  }

  root.LavKareLegal = { ENTITY, footerHTML, waDigits, waLink, waButton, esc };
})(typeof window !== 'undefined' ? window : globalThis);
