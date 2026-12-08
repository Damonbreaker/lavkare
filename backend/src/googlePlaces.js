'use strict';

/**
 * Google Places API (New) client with hard monthly $0 free-tier circuit breaker.
 * API key never leaves the server.
 */
const {
  GOOGLE_PLACES_API_KEY,
  PLACES_MAX_SEARCH_PER_MONTH,
  PLACES_MAX_DETAILS_PER_MONTH,
  PLACES_MAX_PHOTOS_PER_MONTH,
} = require('./config');

const SEARCH_MASK = 'places.id,places.displayName,places.formattedAddress';
const DETAILS_MASK =
  'id,displayName,formattedAddress,nationalPhoneNumber,regularOpeningHours,rating,userRatingCount,reviews,photos,googleMapsUri';

const placeCache = new Map(); // placeId → { expires, data }
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function placesConfigured() {
  return !!String(GOOGLE_PLACES_API_KEY || '').trim();
}

function monthKey(d = new Date()) {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function stripPlaceId(id) {
  return String(id || '').replace(/^places\//, '').trim();
}

function formatTimings(openingHours) {
  const lines = openingHours && Array.isArray(openingHours.weekdayDescriptions)
    ? openingHours.weekdayDescriptions
    : [];
  return lines.filter(Boolean).join('\n');
}

function normalizeReview(r) {
  if (!r || typeof r !== 'object') return null;
  const author = (r.authorAttribution && r.authorAttribution.displayName) || 'Google user';
  const text = (r.text && r.text.text) || (r.originalText && r.originalText.text) || '';
  const mapsUri = (r.authorAttribution && r.authorAttribution.uri) || '';
  return {
    author,
    rating: r.rating != null ? Number(r.rating) : null,
    text: String(text).slice(0, 600),
    relativeTime: r.relativePublishTimeDescription || '',
    googleMapsUri: mapsUri || null,
  };
}

async function googleFetch(url, { method = 'GET', body, fieldMask } = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
  };
  if (fieldMask) headers['X-Goog-FieldMask'] = fieldMask;
  const resp = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (_) { json = { raw: text }; }
  if (!resp.ok) {
    const err = new Error((json && (json.error && json.error.message)) || `Places API ${resp.status}`);
    err.status = resp.status;
    err.payload = json;
    throw err;
  }
  return json;
}

async function resolvePhotoUri(photoName, { maxHeightPx = 800 } = {}) {
  if (!photoName) return null;
  const name = String(photoName).replace(/^\//, '');
  const url =
    `https://places.googleapis.com/v1/${name}/media` +
    `?maxHeightPx=${encodeURIComponent(String(maxHeightPx))}` +
    `&skipHttpRedirect=true`;
  const json = await googleFetch(url, { method: 'GET' });
  return json && json.photoUri ? String(json.photoUri) : null;
}

async function textSearch(query, { consumeQuota }) {
  if (!placesConfigured()) {
    return { available: false, limitReached: false, results: [] };
  }
  const allowed = await consumeQuota('text_search');
  if (!allowed) {
    return { available: false, limitReached: true, results: [] };
  }
  const json = await googleFetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    fieldMask: SEARCH_MASK,
    body: {
      textQuery: String(query || '').trim().slice(0, 200),
      regionCode: 'IN',
      maxResultCount: 5,
      languageCode: 'en',
    },
  });
  const results = (json.places || []).slice(0, 5).map((p) => ({
    placeId: stripPlaceId(p.id),
    name: (p.displayName && p.displayName.text) || '',
    address: p.formattedAddress || '',
  })).filter((r) => r.placeId && r.name);
  return { available: true, limitReached: false, results };
}

async function placeDetails(placeId, { consumeQuota, maxPhotos = 3, useCache = true } = {}) {
  if (!placesConfigured()) {
    return { available: false, limitReached: false, place: null };
  }
  const id = stripPlaceId(placeId);
  if (!id) return { available: true, limitReached: false, place: null };

  if (useCache) {
    const hit = placeCache.get(id);
    if (hit && hit.expires > Date.now()) {
      return { available: true, limitReached: false, place: hit.data, cached: true };
    }
  }

  const allowed = await consumeQuota('place_details');
  if (!allowed) {
    return { available: false, limitReached: true, place: null };
  }

  const json = await googleFetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`, {
    method: 'GET',
    fieldMask: DETAILS_MASK,
  });

  const photoMetas = Array.isArray(json.photos) ? json.photos.slice(0, maxPhotos) : [];
  const photos = [];
  for (const ph of photoMetas) {
    const photoAllowed = await consumeQuota('photo_media');
    if (!photoAllowed) break;
    try {
      const uri = await resolvePhotoUri(ph.name, { maxHeightPx: 800 });
      if (uri) {
        photos.push({
          url: uri,
          attribution: (ph.authorAttributions || [])
            .map((a) => a.displayName)
            .filter(Boolean)
            .join(', '),
        });
      }
    } catch (err) {
      console.warn('[places] photo resolve failed', err.message);
    }
  }

  const reviews = (json.reviews || [])
    .map(normalizeReview)
    .filter(Boolean)
    .slice(0, 5);

  const place = {
    placeId: stripPlaceId(json.id) || id,
    clinicName: (json.displayName && json.displayName.text) || '',
    clinicAddress: json.formattedAddress || '',
    phone: json.nationalPhoneNumber || '',
    clinicTimings: formatTimings(json.regularOpeningHours),
    rating: json.rating != null ? Number(json.rating) : null,
    userRatingCount: json.userRatingCount != null ? Number(json.userRatingCount) : 0,
    googleMapsUri: json.googleMapsUri || '',
    reviews,
    photos,
    attribution: 'Powered by Google',
  };

  placeCache.set(id, { expires: Date.now() + CACHE_TTL_MS, data: place });
  return { available: true, limitReached: false, place, cached: false };
}

/** Public profile helper — cache-first, no photo re-fetch if already cached. */
async function getCachedPlaceForPublic(placeId, consumeQuota) {
  return placeDetails(placeId, { consumeQuota, maxPhotos: 3, useCache: true });
}

module.exports = {
  placesConfigured,
  monthKey,
  textSearch,
  placeDetails,
  getCachedPlaceForPublic,
  stripPlaceId,
  PLACES_MAX_SEARCH_PER_MONTH,
  PLACES_MAX_DETAILS_PER_MONTH,
  PLACES_MAX_PHOTOS_PER_MONTH,
};
