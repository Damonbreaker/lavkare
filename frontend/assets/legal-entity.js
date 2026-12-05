/**
 * LavKare legal entity constants + footer / WhatsApp helpers (shared across portals).
 * Merchant identity strings match payment-gateway KYC (Cashfree / Razorpay / PhonePe).
 */
(function (root) {
  const ENTITY = {
    brand: 'LavKare',
    legalName: 'JATIN PRATAP SINGH',
    proprietorship: 'Operated by JATIN PRATAP SINGH (Sole Proprietorship)',
    udyam: 'UDYAM-UP-29-0271619',
    address: 'L-1206, Urban Royale Aditya World City, Block NH-24, Aditya World City Road, Shahpur Bamheta, Ghaziabad, Uttar Pradesh - 201002',
    officer: 'JATIN PRATAP SINGH',
    phone: '+91 7905104118',
    phoneDigits: '917905104118',
    phoneRaw: '7905104118',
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
      <div>Support Email: <span>jatinpratapsingh123<span>@</span>gmail.com</span></div>
      <div>Support Phone: <span>${esc(ENTITY.phone)}</span> · <span>${esc(ENTITY.phoneRaw)}</span></div>
      <div>Udyam <strong>${esc(ENTITY.udyam)}</strong></div>
      <div>${esc(ENTITY.address)}</div>
      <div>Grievance Officer: ${esc(ENTITY.officer)} · ${esc(ENTITY.sla)}</div>
      <div style="margin-top:8px">
        <a href="/contact">Contact Us</a> ·
        <a href="/terms">Terms &amp; Conditions</a> ·
        <a href="/privacy">Privacy Policy</a> ·
        <a href="/refund">Refund &amp; Cancellation Policy</a> ·
        <a href="/disclaimer">Disclaimer</a>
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
