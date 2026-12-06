'use strict';

/**
 * Live Meta WhatsApp Cloud OTP smoke test.
 * Usage: node scripts/test-whatsapp-otp.js [phone]
 * Loads env from process (source .deploy-secrets/lavkare.env first).
 * Never prints access tokens.
 */
const path = require('path');
const phone = process.argv[2] || '+917905104118';

// Ensure config picks up env before requiring modules
process.chdir(path.join(__dirname, '..'));

const { normalizeIndianPhone } = require('../src/phone');
const { isWhatsAppCloudReady, sendWhatsAppOtp } = require('../src/whatsapp');
const {
  WHATSAPP_CLOUD_ENABLED,
  WHATSAPP_PHONE_NUMBER_ID,
  WHATSAPP_OTP_TEMPLATE_NAME,
  WHATSAPP_GRAPH_VERSION,
} = require('../src/config');

async function main() {
  console.log('WHATSAPP_CLOUD_ENABLED=', WHATSAPP_CLOUD_ENABLED);
  console.log('GRAPH=', WHATSAPP_GRAPH_VERSION, 'TEMPLATE=', WHATSAPP_OTP_TEMPLATE_NAME);
  console.log('PHONE_NUMBER_ID set=', !!WHATSAPP_PHONE_NUMBER_ID);
  console.log('ready=', isWhatsAppCloudReady());

  const e164 = normalizeIndianPhone(phone);
  if (!e164) {
    console.error('Invalid phone', phone);
    process.exit(1);
  }
  // Use a throwaway OTP for Meta template delivery check only
  const otp = String(100000 + Math.floor(Math.random() * 900000));
  console.log('Sending OTP template to', e164, '(code not logged)');
  const result = await sendWhatsAppOtp(e164, otp);
  console.log('HTTP', result.status, 'messageId=', result.messageId || '(none)');
  if (!result.messageId) {
    console.error('Expected messages[0].id in Meta response');
    console.error(JSON.stringify(result.body));
    process.exit(1);
  }
  console.log('OK');
}

main().catch((err) => {
  console.error('FAIL', err.message);
  if (err.metaBody) console.error(JSON.stringify(err.metaBody));
  process.exit(1);
});
