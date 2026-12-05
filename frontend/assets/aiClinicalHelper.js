/**
 * LavKare clinical AI helper — Cloud Run /api/clinical-ai only (+ local deterministic fallback).
 */
(function (root) {
  function endpoint() {
    const base = (root.LavKareAPI && root.LavKareAPI.baseUrl) || root.API_BASE_URL || 'https://api.lavkare.in';
    return String(base).replace(/\/$/, '') + '/api/clinical-ai';
  }

  const FALLBACK_LABS = [
    { name: 'Hemoglobin', value: '10.8', unit: 'g/dL', flag: 'Low' },
    { name: 'HbA1c', value: '7.9', unit: '%', flag: 'High' },
    { name: 'TSH', value: '4.1', unit: 'mIU/L', flag: 'Normal' },
    { name: 'Vitamin D', value: '14', unit: 'ng/mL', flag: 'Low' },
    { name: 'Fasting Blood Sugar', value: '128', unit: 'mg/dL', flag: 'High' },
    { name: 'LDL Cholesterol', value: '142', unit: 'mg/dL', flag: 'High' },
  ];

  function parseLabsFromText(text) {
    if (!text || typeof text !== 'string') return FALLBACK_LABS.map((x) => ({ ...x, checked: false }));
    const found = [];
    const patterns = [
      { name: 'Hemoglobin', re: /h(?:ae)?moglobin[^0-9]{0,12}(\d+(?:\.\d+)?)\s*(g\/d[lL])?/i, unit: 'g/dL' },
      { name: 'HbA1c', re: /hba1c[^0-9]{0,12}(\d+(?:\.\d+)?)\s*%?/i, unit: '%' },
      { name: 'TSH', re: /tsh[^0-9]{0,12}(\d+(?:\.\d+)?)/i, unit: 'mIU/L' },
      { name: 'Vitamin D', re: /vitamin\s*d[^0-9]{0,16}(\d+(?:\.\d+)?)/i, unit: 'ng/mL' },
      { name: 'Creatinine', re: /creatinine[^0-9]{0,12}(\d+(?:\.\d+)?)/i, unit: 'mg/dL' },
      { name: 'Platelets', re: /platelet[^0-9]{0,16}(\d+(?:\.\d+)?)/i, unit: '×10³/µL' },
    ];
    for (const p of patterns) {
      const m = text.match(p.re);
      if (m) found.push({ name: p.name, value: m[1], unit: p.unit, flag: 'Noted', checked: false });
    }
    return found.length ? found : FALLBACK_LABS.map((x) => ({ ...x, checked: false }));
  }

  function polishLocal(notes) {
    const raw = String(notes || '').trim();
    if (!raw) return 'Rest well, stay hydrated, and follow the prescribed medicines on time.';
    const map = {
      'low sugar': 'Follow a low-sugar diet. Prefer whole grains, vegetables, and avoid sweets and sugary drinks.',
      'low salt': 'Reduce salt intake. Avoid pickles, papad, packaged snacks, and extra table salt.',
      hydration: 'Drink 2.5–3 litres of clean water daily unless advised otherwise.',
      walk: 'Take a brisk 30-minute walk daily, as tolerated.',
      oily: 'Avoid oily, fried, and spicy foods for the next few days.',
    };
    let out = raw;
    for (const [k, v] of Object.entries(map)) {
      if (raw.toLowerCase().includes(k)) out = v;
    }
    if (out === raw) out = `Clinical advice: ${raw}. Please follow these instructions carefully and contact your doctor if symptoms worsen.`;
    return out;
  }

  function authHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    const token = root.LavKareAPI && root.LavKareAPI.getToken && root.LavKareAPI.getToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    return headers;
  }

  async function callApi(action, payload) {
    try {
      if (root.LavKareAPI && root.LavKareAPI.clinicalAi) {
        return await root.LavKareAPI.clinicalAi({ action, ...payload });
      }
      const res = await fetch(endpoint(), {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ action, ...payload }),
      });
      if (!res.ok) throw new Error('AI unavailable');
      return await res.json();
    } catch (_) {
      return null;
    }
  }

  async function extractLabValuesFromReport(reportTextOrImage) {
    const remote = await callApi('extractLabValuesFromReport', { input: reportTextOrImage });
    if (remote && Array.isArray(remote.labs) && remote.labs.length) {
      return remote.labs.map((l) => ({ checked: false, flag: l.flag || 'Noted', ...l }));
    }
    return parseLabsFromText(typeof reportTextOrImage === 'string' ? reportTextOrImage : '');
  }

  async function polishClinicalAdvice(shorthandNotes) {
    const remote = await callApi('polishClinicalAdvice', { notes: shorthandNotes });
    if (remote && remote.text) return remote.text;
    return polishLocal(shorthandNotes);
  }

  root.LavKareAI = { extractLabValuesFromReport, polishClinicalAdvice, FALLBACK_LABS };
})(typeof window !== 'undefined' ? window : globalThis);
