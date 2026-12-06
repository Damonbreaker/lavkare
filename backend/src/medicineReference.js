'use strict';

/** Lightweight Indian primary-care medicine reference (fallback when doctor inventory empty). */
const REFERENCE_MEDICINES = [
  { brand_name: 'Dolo', generic_name: 'Paracetamol', strength: '650mg', form: 'Tab', default_dosage: '1-0-1', default_timing: 'AF', default_instructions: 'Do not exceed 3g/day' },
  { brand_name: 'Crocin', generic_name: 'Paracetamol', strength: '500mg', form: 'Tab', default_dosage: '1-0-1', default_timing: 'AF', default_instructions: '' },
  { brand_name: 'Calpol', generic_name: 'Paracetamol', strength: '250mg/5ml', form: 'Syp', default_dosage: '1-0-1', default_timing: 'AF', default_instructions: 'Paediatric dose by weight' },
  { brand_name: 'Azithral', generic_name: 'Azithromycin', strength: '500mg', form: 'Tab', default_dosage: '1-0-0', default_timing: 'AF', default_instructions: 'Usually 3–5 days' },
  { brand_name: 'Augmentin', generic_name: 'Amoxicillin + Clavulanate', strength: '625mg', form: 'Tab', default_dosage: '1-0-1', default_timing: 'AF', default_instructions: '' },
  { brand_name: 'Moxikind-CV', generic_name: 'Amoxicillin + Clavulanate', strength: '625mg', form: 'Tab', default_dosage: '1-0-1', default_timing: 'AF', default_instructions: '' },
  { brand_name: 'Pan', generic_name: 'Pantoprazole', strength: '40mg', form: 'Tab', default_dosage: '1-0-0', default_timing: 'Empty stomach', default_instructions: '30 min before breakfast' },
  { brand_name: 'Pantocid', generic_name: 'Pantoprazole', strength: '40mg', form: 'Tab', default_dosage: '1-0-0', default_timing: 'Empty stomach', default_instructions: '' },
  { brand_name: 'Okacet', generic_name: 'Cetirizine', strength: '10mg', form: 'Tab', default_dosage: '0-0-1', default_timing: 'HS', default_instructions: 'May cause drowsiness' },
  { brand_name: 'Allegra', generic_name: 'Fexofenadine', strength: '120mg', form: 'Tab', default_dosage: '1-0-0', default_timing: 'AF', default_instructions: '' },
  { brand_name: 'Montair', generic_name: 'Montelukast', strength: '10mg', form: 'Tab', default_dosage: '0-0-1', default_timing: 'HS', default_instructions: '' },
  { brand_name: 'ORS', generic_name: 'Oral Rehydration Salts', strength: '1 sachet', form: 'Syp', default_dosage: 'SOS', default_timing: '', default_instructions: 'Dissolve in clean water; sip frequently' },
  { brand_name: 'Electral', generic_name: 'Oral Rehydration Salts', strength: '1 sachet', form: 'Syp', default_dosage: 'SOS', default_timing: '', default_instructions: '' },
  { brand_name: 'Domstal', generic_name: 'Domperidone', strength: '10mg', form: 'Tab', default_dosage: '1-0-1', default_timing: 'BF', default_instructions: '' },
  { brand_name: 'Emeset', generic_name: 'Ondansetron', strength: '4mg', form: 'Tab', default_dosage: '1-0-1', default_timing: 'AF', default_instructions: '' },
  { brand_name: 'Meftal-Spas', generic_name: 'Dicyclomine + Mefenamic acid', strength: '—', form: 'Tab', default_dosage: 'SOS', default_timing: 'AF', default_instructions: 'For abdominal cramps' },
  { brand_name: 'Voveran', generic_name: 'Diclofenac', strength: '50mg', form: 'Tab', default_dosage: '1-0-1', default_timing: 'AF', default_instructions: 'Take after food; short course' },
  { brand_name: 'Zerodol', generic_name: 'Aceclofenac', strength: '100mg', form: 'Tab', default_dosage: '1-0-1', default_timing: 'AF', default_instructions: '' },
  { brand_name: 'Glycomet', generic_name: 'Metformin', strength: '500mg', form: 'Tab', default_dosage: '1-0-1', default_timing: 'AF', default_instructions: '' },
  { brand_name: 'Amlong', generic_name: 'Amlodipine', strength: '5mg', form: 'Tab', default_dosage: '1-0-0', default_timing: 'AF', default_instructions: '' },
  { brand_name: 'Telma', generic_name: 'Telmisartan', strength: '40mg', form: 'Tab', default_dosage: '1-0-0', default_timing: 'AF', default_instructions: '' },
  { brand_name: 'Thyronorm', generic_name: 'Thyroxine', strength: '50mcg', form: 'Tab', default_dosage: '1-0-0', default_timing: 'Empty stomach', default_instructions: 'Take on empty stomach in morning' },
  { brand_name: 'Shelcal', generic_name: 'Calcium + Vitamin D3', strength: '500mg', form: 'Tab', default_dosage: '1-0-0', default_timing: 'AF', default_instructions: '' },
  { brand_name: 'Uprise-D3', generic_name: 'Cholecalciferol', strength: '60k IU', form: 'Cap', default_dosage: '1 weekly', default_timing: 'AF', default_instructions: 'As advised' },
  { brand_name: 'Zincovit', generic_name: 'Multivitamin', strength: '—', form: 'Syp', default_dosage: '1-0-0', default_timing: 'AF', default_instructions: '' },
  { brand_name: 'Asthalin', generic_name: 'Salbutamol', strength: '100mcg', form: 'Drops', default_dosage: 'SOS', default_timing: '', default_instructions: 'Inhaler / nebulisation as taught' },
  { brand_name: 'Duphalac', generic_name: 'Lactulose', strength: '—', form: 'Syp', default_dosage: '0-0-1', default_timing: 'HS', default_instructions: '' },
  { brand_name: 'Sporlac', generic_name: 'Lactic acid bacillus', strength: '—', form: 'Cap', default_dosage: '1-0-1', default_timing: 'AF', default_instructions: '' },
  { brand_name: 'Ciplox', generic_name: 'Ciprofloxacin', strength: '500mg', form: 'Tab', default_dosage: '1-0-1', default_timing: 'AF', default_instructions: '' },
  { brand_name: 'Zanocin', generic_name: 'Ofloxacin', strength: '200mg', form: 'Tab', default_dosage: '1-0-1', default_timing: 'AF', default_instructions: '' },
];

/** Telemedicine-restricted / Schedule X–adjacent heuristic list (NMC TPG 2020 spirit). */
const SCHEDULE_X_PATTERNS = [
  { pattern: /\bmorphine\b/i, reason: 'Narcotic analgesic — not permitted via telemedicine' },
  { pattern: /\bfentanyl\b/i, reason: 'Schedule X / narcotic — prohibited on teleconsult' },
  { pattern: /\bpethidine\b|\bmeperidine\b/i, reason: 'Narcotic — prohibited on teleconsult' },
  { pattern: /\bbuprenorphine\b/i, reason: 'Narcotic / Schedule X — prohibited on teleconsult' },
  { pattern: /\btramadol\b/i, reason: 'Opioid — restricted on teleconsult' },
  { pattern: /\bketamine\b/i, reason: 'Schedule X — prohibited on teleconsult' },
  { pattern: /\balprazolam\b|\bdiazepam\b|\bclonazepam\b|\blorazepam\b|\bnitrazepam\b|\bchlordiazepoxide\b/i, reason: 'Benzodiazepine — telemedicine restrictions apply' },
  { pattern: /\bzolpidem\b|\bzopiclone\b/i, reason: 'Sedative-hypnotic — restricted on teleconsult' },
  { pattern: /\bcodeine\b/i, reason: 'Opioid-containing — restricted on teleconsult' },
  { pattern: /\bphentermine\b|\bmodafinil\b|\bmethylphenidate\b/i, reason: 'CNS stimulant — restricted' },
  { pattern: /\bpentazocine\b|\bdextropropoxyphene\b/i, reason: 'Schedule X opioid — prohibited on teleconsult' },
  { pattern: /\bbarbiturate\b|\bphenobarbitone\b|\bphenobarbital\b/i, reason: 'Barbiturate — restricted on teleconsult' },
];

function checkScheduleX(text) {
  const draft = String(text || '');
  const issues = [];
  for (const p of SCHEDULE_X_PATTERNS) {
    const m = draft.match(p.pattern);
    if (m) issues.push({ drugMatch: m[0], reason: p.reason, severity: 'high' });
  }
  return {
    ok: issues.length === 0,
    issues,
    guidance: issues.length
      ? 'Remove or replace restricted medicines before signing a telemedicine prescription (NMC Telemedicine Practice Guidelines).'
      : 'No Schedule X / narcotic flags detected (heuristic only).',
  };
}

function searchReference(query, limit = 12) {
  const q = String(query || '').trim().toLowerCase();
  if (!q || q.length < 1) return REFERENCE_MEDICINES.slice(0, limit);
  const scored = REFERENCE_MEDICINES.map((m) => {
    const hay = `${m.brand_name} ${m.generic_name} ${m.strength} ${m.form}`.toLowerCase();
    let score = 0;
    if (hay.startsWith(q)) score += 50;
    if (m.brand_name.toLowerCase().startsWith(q)) score += 40;
    if (hay.includes(q)) score += 20;
    q.split(/\s+/).forEach((tok) => { if (tok && hay.includes(tok)) score += 5; });
    return { m, score };
  }).filter((x) => x.score > 0);
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.m);
}

module.exports = {
  REFERENCE_MEDICINES,
  SCHEDULE_X_PATTERNS,
  checkScheduleX,
  searchReference,
};
