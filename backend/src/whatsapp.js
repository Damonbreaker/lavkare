'use strict';

const {
  WHATSAPP_CLOUD_ENABLED,
  WHATSAPP_GRAPH_VERSION,
  WHATSAPP_PHONE_NUMBER_ID,
  WHATSAPP_ACCESS_TOKEN,
  WHATSAPP_OTP_TEMPLATE_NAME,
  WHATSAPP_OTP_TEMPLATE_LANG,
} = require('./config');
const { phoneDigitsForWhatsApp } = require('./phone');

function isWhatsAppCloudReady() {
  return WHATSAPP_CLOUD_ENABLED
    && !!WHATSAPP_PHONE_NUMBER_ID
    && !!WHATSAPP_ACCESS_TOKEN;
}

/**
 * Send OTP via Meta WhatsApp Cloud API authentication template.
 * @returns {{ ok: boolean, messageId?: string, status: number, body: object }}
 */
async function sendWhatsAppOtp(phoneE164, otpCode) {
  if (!isWhatsAppCloudReady()) {
    const err = new Error('WhatsApp Cloud OTP is not enabled or credentials are missing');
    err.status = 503;
    throw err;
  }
  const to = phoneDigitsForWhatsApp(phoneE164);
  if (!to) {
    const err = new Error('Invalid phone for WhatsApp');
    err.status = 400;
    throw err;
  }
  const url = `https://graph.facebook.com/${WHATSAPP_GRAPH_VERSION}/${WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const payload = {
    messaging_product: 'whatsapp',
    to,
    type: 'template',
    template: {
      name: WHATSAPP_OTP_TEMPLATE_NAME,
      language: { code: WHATSAPP_OTP_TEMPLATE_LANG },
      components: [
        { type: 'body', parameters: [{ type: 'text', text: String(otpCode) }] },
        {
          type: 'button',
          sub_type: 'url',
          index: '0',
          parameters: [{ type: 'text', text: String(otpCode) }],
        },
      ],
    },
  };

  let res;
  let body = {};
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${WHATSAPP_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    body = await res.json().catch(() => ({}));
  } catch (err) {
    console.error('[whatsapp] network error', err.message || err);
    const e = new Error('Failed to reach WhatsApp Cloud API');
    e.status = 502;
    throw e;
  }

  if (!res.ok) {
    console.error('[whatsapp] Meta API error', res.status, JSON.stringify(body));
    const code = body?.error?.code;
    const details = body?.error?.error_data?.details || '';
    let metaMsg = body?.error?.message || body?.error?.error_user_msg || `WhatsApp API HTTP ${res.status}`;
    if (code === 132001) {
      metaMsg = `WhatsApp template missing or language mismatch (${WHATSAPP_OTP_TEMPLATE_NAME} / ${WHATSAPP_OTP_TEMPLATE_LANG}). Approve it in Meta Business Manager. ${details || metaMsg}`;
    }
    const e = new Error(code ? `${metaMsg} (code ${code})` : metaMsg);
    e.status = 502;
    e.metaStatus = res.status;
    e.metaBody = body;
    throw e;
  }

  const messageId = body?.messages?.[0]?.id || '';
  console.log('[whatsapp] OTP sent', { to: to.slice(0, 4) + '****', status: res.status, messageId });
  return { ok: true, messageId, status: res.status, body };
}

module.exports = {
  isWhatsAppCloudReady,
  sendWhatsAppOtp,
};
