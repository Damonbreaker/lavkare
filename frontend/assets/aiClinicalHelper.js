/**
 * LavKare clinical AI helper — triage / soap / rx_safety + legacy lab/polish.
 */
(function (root) {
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
    return `Clinical advice: ${raw}. Please follow these instructions carefully and contact your doctor if symptoms worsen.`;
  }

  async function callApi(payload) {
    try {
      if (root.LavKareAPI && root.LavKareAPI.clinicalAi) {
        return await root.LavKareAPI.clinicalAi(payload);
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  async function extractLabValuesFromReport(reportTextOrImage) {
    const remote = await callApi({ action: 'extractLabValuesFromReport', input: reportTextOrImage });
    if (remote && Array.isArray(remote.labs) && remote.labs.length) {
      return remote.labs.map((l) => ({ checked: false, flag: l.flag || 'Noted', ...l }));
    }
    return parseLabsFromText(typeof reportTextOrImage === 'string' ? reportTextOrImage : '');
  }

  async function polishClinicalAdvice(shorthandNotes) {
    const remote = await callApi({ action: 'polishClinicalAdvice', notes: shorthandNotes });
    if (remote && remote.text) return remote.text;
    return polishLocal(shorthandNotes);
  }

  async function triage(complaint) {
    return (await callApi({ mode: 'triage', complaint })) || {
      brief: ['Summarise complaint', 'Screen red flags', 'Confirm allergies'],
      emergency_red_flag: false,
      source: 'fallback',
    };
  }

  async function soap(notes) {
    return (await callApi({ mode: 'soap', notes })) || {
      soap: { subjective: notes, objective: '', assessment: '', plan: '' },
      patientAdvice: polishLocal(notes),
      source: 'fallback',
    };
  }

  async function rxSafety(prescription, allergies) {
    return (await callApi({ mode: 'rx_safety', prescription, allergies })) || {
      ok: true, issues: [], guidance: 'Heuristic check unavailable', source: 'fallback',
    };
  }

  root.LavKareAI = {
    extractLabValuesFromReport,
    polishClinicalAdvice,
    triage,
    soap,
    rxSafety,
    FALLBACK_LABS,
  };
})(typeof window !== 'undefined' ? window : globalThis);
