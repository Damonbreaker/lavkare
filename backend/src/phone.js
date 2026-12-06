'use strict';

/** Normalize Indian mobile to E.164 (+91XXXXXXXXXX). Returns null if invalid. */
function normalizeIndianPhone(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return `+91${digits}`;
}

/** Digits-only for Meta WhatsApp Cloud API `to` field (e.g. 917905104118). */
function phoneDigitsForWhatsApp(phoneE164) {
  return String(phoneE164 || '').replace(/\D/g, '');
}

function isValidIndianPhone(raw) {
  return !!normalizeIndianPhone(raw);
}

module.exports = {
  normalizeIndianPhone,
  phoneDigitsForWhatsApp,
  isValidIndianPhone,
};
