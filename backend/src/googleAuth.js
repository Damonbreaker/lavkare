'use strict';

const { OAuth2Client } = require('google-auth-library');
const { GOOGLE_CLIENT_ID } = require('./config');

let client = null;

function googleAuthConfigured() {
  return !!String(GOOGLE_CLIENT_ID || '').trim();
}

function getClient() {
  if (!googleAuthConfigured()) return null;
  if (!client) client = new OAuth2Client(GOOGLE_CLIENT_ID);
  return client;
}

/**
 * Verify Google Identity Services ID token (credential JWT).
 * @returns {{ sub, email, emailVerified, name, picture }}
 */
async function verifyGoogleIdToken(credential) {
  const oauth = getClient();
  if (!oauth) {
    const err = new Error('Google Sign-In is not configured');
    err.status = 503;
    err.available = false;
    throw err;
  }
  const token = String(credential || '').trim();
  if (!token) {
    const err = new Error('Google credential is required');
    err.status = 400;
    throw err;
  }
  const ticket = await oauth.verifyIdToken({
    idToken: token,
    audience: GOOGLE_CLIENT_ID,
  });
  const payload = ticket.getPayload() || {};
  if (!payload.sub) {
    const err = new Error('Invalid Google token');
    err.status = 401;
    throw err;
  }
  if (payload.email_verified === false) {
    const err = new Error('Google email is not verified');
    err.status = 401;
    throw err;
  }
  return {
    sub: String(payload.sub),
    email: String(payload.email || '').trim().toLowerCase(),
    emailVerified: payload.email_verified !== false,
    name: String(payload.name || '').trim(),
    picture: String(payload.picture || '').trim(),
  };
}

module.exports = {
  googleAuthConfigured,
  verifyGoogleIdToken,
};
