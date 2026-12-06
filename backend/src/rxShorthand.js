'use strict';

const FORM_WORDS = {
  Tab: 'tablet',
  Cap: 'capsule',
  Syp: 'spoonful',
  Inj: 'injection',
  Cream: 'application',
  Drops: 'drops',
};

const MEAL_MAP = {
  AC: 'Before food',
  BF: 'Before food',
  BB: 'Before breakfast',
  PC: 'After food',
  AF: 'After food',
  AB: 'After breakfast',
  HS: 'At bedtime',
  'EMPTY STOMACH': 'Empty stomach',
  EMPTY: 'Empty stomach',
};

const FREQ_ALIAS = {
  OD: '1-0-0',
  QD: '1-0-0',
  BD: '1-0-1',
  BID: '1-0-1',
  TDS: '1-1-1',
  TID: '1-1-1',
  QID: '1-1-1-1',
  HS: '0-0-1',
  SOS: 'SOS',
  STAT: 'STAT',
};

function normalizeFreq(raw) {
  const s = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!s) return '';
  if (FREQ_ALIAS[s]) return FREQ_ALIAS[s];
  if (/^(SOS|STAT)$/.test(s)) return s;
  if (/^(\d+(?:\/\d+)?-){1,3}\d+(?:\/\d+)?$/.test(s) || /^(\d+(?:\/\d+)?-){2}\d+(?:\/\d+)?$/.test(String(raw || '').trim())) {
    return String(raw || '').trim();
  }
  // Accept 1-0-1 style with spaces
  const spaced = String(raw || '').trim().replace(/\s+/g, '');
  if (/^[\d./]+(-[\d./]+){1,3}$/.test(spaced)) return spaced;
  return String(raw || '').trim();
}

function expandFreq(freq, form) {
  const formWord = FORM_WORDS[form] || 'dose';
  const f = normalizeFreq(freq);
  if (!f) return '';
  if (f === 'SOS') return `Take ${formWord} as needed (SOS)`;
  if (f === 'STAT') return `Take ${formWord} immediately (STAT)`;
  const parts = f.split('-').map((p) => p.trim());
  const labels = ['Morning', 'Afternoon', 'Night', 'Night'];
  const bits = [];
  parts.forEach((p, i) => {
    if (!p || p === '0') return;
    const qty = p.includes('/') ? p : (p === '1' ? '1' : p);
    const unit = formWord;
    const label = labels[i] || `Slot ${i + 1}`;
    bits.push(`${qty} ${unit}${Number(qty) === 1 || String(qty).includes('/') ? '' : 's'} in the ${label}`);
  });
  if (!bits.length) return f;
  if (bits.length === 1) return bits[0].replace(' in the ', ' in the ');
  if (bits.length === 2) return `${bits[0]} & ${bits[1].replace(/^.*? in the /, '1 ' + formWord + ' at ')}`.replace('at Morning', 'in the Morning').replace(/1 tablet at Night/, '1 tablet at Night');
  // Cleaner join
  return bits.map((b, idx) => {
    if (idx === 0) return b;
    return b.replace(/^(\d+(?:\/\d+)?) /, '$1 ').replace(' in the ', ' at ');
  }).join(' & ');
}

function expandMeal(meal) {
  const key = String(meal || '').trim().toUpperCase();
  if (!key) return '';
  if (MEAL_MAP[key]) return MEAL_MAP[key];
  if (/empty/i.test(key)) return 'Empty stomach';
  return String(meal || '').trim();
}

function expandDuration(dur) {
  const s = String(dur || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d+)\s*([dwm])(?:ays?|eeks?|onths?)?$/i);
  if (m) {
    const n = Number(m[1]);
    const u = { d: 'day', w: 'week', m: 'month' }[m[2].toLowerCase()];
    return `for ${n} ${u}${n > 1 ? 's' : ''}`;
  }
  if (/^\d+$/.test(s)) return `for ${s} days`;
  return `for ${s}`;
}

/**
 * Parse doctor shorthand into patient-friendly English.
 * Accepts either structured fields or a free-text line like "1-0-1 AF 5d".
 */
function parseShorthand({ freq, meal, duration, form, text } = {}) {
  let f = freq || '';
  let m = meal || '';
  let d = duration || '';
  const formCode = form || 'Tab';

  if (text) {
    const raw = String(text).trim();
    const tokens = raw.split(/[\s,;]+/).filter(Boolean);
    for (const tok of tokens) {
      const up = tok.toUpperCase();
      if (!f && (FREQ_ALIAS[up] || /^[\d./]+(-[\d./]+){1,3}$/.test(tok) || /^(SOS|STAT)$/i.test(tok))) {
        f = tok;
        continue;
      }
      if (!m && (MEAL_MAP[up] || /^(AC|PC|BF|AF|BB|AB|HS)$/i.test(tok) || /empty/i.test(tok))) {
        m = tok;
        continue;
      }
      if (!d && /^\d+\s*[dwm]$/i.test(tok)) {
        d = tok;
      }
    }
  }

  f = normalizeFreq(f);
  const mealTxt = expandMeal(m);
  const durTxt = expandDuration(d);
  const freqTxt = expandFreq(f, formCode);
  const human = [freqTxt, mealTxt, durTxt].filter(Boolean).join(' • ');
  return {
    freq: f,
    meal: mealTxt || String(m || '').trim(),
    duration: d,
    form: formCode,
    human: human || '',
    missingDuration: !d,
    missingFreq: !f,
  };
}

function localSmartInstructions({ meds = [], diagnosis = '', chiefComplaint = '', advice = '' } = {}) {
  const perMed = (Array.isArray(meds) ? meds : []).map((med) => {
    const name = med.name || med.brand_name || med.brand || 'Medicine';
    const parsed = parseShorthand({
      freq: med.freq || med.default_dosage,
      meal: med.meal || med.default_timing,
      duration: med.dur || med.duration || med.default_duration,
      form: med.form,
      text: med.human || med.instructions,
    });
    const tips = [];
    if (parsed.human) tips.push(parsed.human);
    if (/pantoprazole|omeprazole|rabeprazole|esomeprazole/i.test(name)) {
      tips.push('Prefer empty stomach in the morning.');
    }
    if (/azithromycin|antibiotic|cillin|floxacin|cephal/i.test(name)) {
      tips.push('Complete the full course even if you feel better.');
    }
    if (/cetirizine|levocet|fexofenadine|montelukast/i.test(name)) {
      tips.push('May cause sleepiness — avoid driving if drowsy.');
    }
    if (/metformin|glycomet/i.test(name)) {
      tips.push('Take after meals; report persistent stomach upset.');
    }
    if (parsed.missingDuration) tips.push('Duration not set — confirm with your doctor.');
    return {
      medicine: name,
      instructions: tips.join(' ') || 'Take exactly as prescribed.',
      warnings: parsed.missingDuration || parsed.missingFreq
        ? ['Clarify dosage/duration before signing.']
        : [],
    };
  });

  const general = [];
  if (chiefComplaint) general.push(`Regarding “${String(chiefComplaint).slice(0, 80)}”: rest, hydrate, and monitor symptoms.`);
  if (diagnosis) general.push(`Working diagnosis noted: ${String(diagnosis).slice(0, 120)}.`);
  if (advice) general.push(String(advice).slice(0, 400));
  general.push('Seek emergency care (112/108) for sudden worsening, chest pain, severe breathlessness, or uncontrolled bleeding.');
  if (!general.length) general.push('Follow medicines as written and review on the follow-up date.');

  const missing = perMed.flatMap((m) => m.warnings || []);
  return {
    mode: 'smart_instructions',
    perMedicine: perMed,
    generalAdvice: general,
    missingFields: missing,
    source: 'fallback',
  };
}

module.exports = {
  parseShorthand,
  expandFreq,
  expandMeal,
  expandDuration,
  normalizeFreq,
  localSmartInstructions,
  FORM_WORDS,
  MEAL_MAP,
  FREQ_ALIAS,
};
