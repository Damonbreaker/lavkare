'use strict';

/** Normalize LavKare usernames: lowercase a-z 0-9 . _ only */
function normalizeUsername(raw) {
  return String(raw || '')
    .replace(/^@/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, '')
    .slice(0, 32);
}

function isValidUsername(username) {
  const u = normalizeUsername(username);
  return u.length >= 3 && u.length <= 32 && /^[a-z0-9][a-z0-9._]*[a-z0-9]$|^[a-z0-9]{3,32}$/.test(u);
}

function suggestUsername(base, takenCheckerSync) {
  const root = normalizeUsername(base) || 'user';
  if (!takenCheckerSync(root) && isValidUsername(root)) return root;
  for (let i = 1; i <= 99; i += 1) {
    const candidate = `${root.slice(0, 28)}${i}`;
    if (!takenCheckerSync(candidate)) return candidate;
  }
  return `${root.slice(0, 24)}${Date.now().toString(36).slice(-4)}`;
}

module.exports = {
  normalizeUsername,
  isValidUsername,
  suggestUsername,
};
