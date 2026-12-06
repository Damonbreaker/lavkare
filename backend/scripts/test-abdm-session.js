'use strict';

/**
 * Live ABDM Sandbox Gateway V3 session smoke test.
 * Usage: source .deploy-secrets/lavkare.env && node scripts/test-abdm-session.js
 * Never prints client secrets or access tokens.
 */
const path = require('path');
process.chdir(path.join(__dirname, '..'));

const { getGatewayToken, publicAbdmStatus, isAbdmConfigured } = require('../src/abdmClient');

async function main() {
  const status = publicAbdmStatus();
  console.log('configured=', status.configured, 'env=', status.env, 'gateway=', status.gatewayUrl, 'cmId=', status.cmId);
  if (!isAbdmConfigured()) {
    console.error('FAIL: ABDM_CLIENT_ID / ABDM_CLIENT_SECRET missing');
    process.exit(1);
  }
  const session = await getGatewayToken({ force: true });
  const tokenLen = String(session.accessToken || '').length;
  console.log('tokenActive=', tokenLen > 20, 'tokenLen=', tokenLen, 'cached=', session.cached, 'expiresIn=', session.expiresIn || '');
  if (tokenLen < 20) {
    console.error('FAIL: accessToken missing/short');
    process.exit(1);
  }
  console.log('OK');
}

main().catch((err) => {
  console.error('FAIL', err.message);
  if (err.metaStatus) console.error('metaStatus', err.metaStatus);
  if (err.metaBody) console.error(JSON.stringify(err.metaBody));
  process.exit(1);
});
