#!/usr/bin/env node
/**
 * Regenerate Dr. Ananya Mehra sample print PDFs via headless Chromium.
 * Zero paid APIs — uses local Chrome --print-to-pdf + pdftoppm QA.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { spawnSync } from 'child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const demos = __dirname;
const require = createRequire(path.join(root, 'backend/package.json'));
const QRCode = require('qrcode');

function loadIife(rel) {
  const code = fs.readFileSync(path.join(root, rel), 'utf8');
  // Attach to globalThis (modules use window || globalThis)
  // eslint-disable-next-line no-eval
  eval(code);
}

loadIife('frontend/assets/lavkare-brand.js');
loadIife('frontend/assets/welcome-kit.js');
loadIife('frontend/assets/rx-letterhead.js');

const WK = globalThis.LavKareWelcomeKit;
const RX = globalThis.LavKareRxLetterhead;
const Brand = globalThis.LavKareBrand;

const doctor = {
  name: 'Ananya Mehra',
  qualification: 'MBBS, MD (Medicine)',
  specialization: 'General Physician',
  registrationNumber: 'DMC-28491',
  username: 'dr.ananya',
  profileUrl: 'https://lavkare.in/d/dr.ananya',
  mobile: '+91 9810000001',
  clinicName: '',
};

const profile = {
  name: 'Ananya Mehra',
  qualification: 'MBBS, MD (Medicine)',
  specialization: 'General Physician',
  regNo: 'DMC-28491',
  registrationNumber: 'DMC-28491',
  registrationCouncil: 'Delhi Medical Council',
  mobile: '+91 9810000001',
  username: 'dr.ananya',
  profileUrl: 'https://lavkare.in/d/dr.ananya',
  clinicName: '',
};

const chrome =
  ['google-chrome-stable', 'google-chrome', 'chromium-browser', 'chromium']
    .map((c) => {
      const r = spawnSync('which', [c], { encoding: 'utf8' });
      return r.status === 0 ? r.stdout.trim() : '';
    })
    .find(Boolean);

if (!chrome) {
  console.error('No Chrome/Chromium found');
  process.exit(1);
}

async function main() {
  const profileUrl = 'https://lavkare.in/d/dr.ananya';
  const qrStandee = await QRCode.toDataURL(profileUrl, {
    width: 768,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#0D5C5C', light: '#FFFFFF' },
  });
  const qrCards = await QRCode.toDataURL(profileUrl, {
    width: 512,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#0D5C5C', light: '#FFFFFF' },
  });
  const qrRx = await QRCode.toDataURL(profileUrl, {
    width: 280,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#0D5C5C', light: '#FFFFFF' },
  });

  fs.writeFileSync(path.join(demos, 'dr-ananya-booking-qr.png'), Buffer.from(qrStandee.split(',')[1], 'base64'));

  const kitOpts = {
    doctor,
    profileUrl,
    logoDataUrl: Brand.LOGO_DATA_URL,
    hideActions: true,
  };

  const standeeHtml = WK.standeeHtml(kitOpts, qrStandee);
  const cardsHtml = WK.cardsHtml(kitOpts, qrCards);
  const rxHtml = RX.renderHTML({
    profile,
    logoDataUrl: Brand.LOGO_DATA_URL,
    followUpQrUrl: qrRx,
    hideActions: true,
    rx: {
      patientName: 'Priya Sharma',
      age: '32',
      gender: 'Female',
      date: '6 Dec 2026',
      consultationId: 'LK-DEMO-ANANYA-001',
      chiefComplaint: 'Fever, body ache, mild cough for 2 days',
      diagnosis: 'Viral upper respiratory infection (clinical)',
      advice: 'Rest, warm fluids, and monitor temperature. Return sooner if fever persists beyond 3 days, breathing difficulty, or chest pain.',
      followUp: '13 Dec 2026',
      meds: [
        {
          name: 'Dolo 650',
          generic: 'Paracetamol',
          strength: '650mg',
          form: 'Tab',
          human: '1 tablet in the Morning & 1 tablet at Night · After food · for 5 days',
          notes: 'For fever / pain',
        },
        {
          name: 'Pantocid 40',
          generic: 'Pantoprazole',
          strength: '40mg',
          form: 'Tab',
          human: '1 tablet in the Morning · Empty stomach · for 5 days',
          notes: '—',
        },
        {
          name: 'Cetirizine',
          generic: 'Cetirizine',
          strength: '10mg',
          form: 'Tab',
          human: '1 tablet at Night · After food · for 5 days',
          notes: 'May cause drowsiness',
        },
      ],
    },
  });

  const files = [
    { html: 'dr-ananya-a5-standee.html', pdf: 'Dr-Ananya-Mehra-A5-Standee.pdf', content: standeeHtml, paper: 'A5' },
    { html: 'dr-ananya-patient-cards.html', pdf: 'Dr-Ananya-Mehra-Patient-Cards-10x.pdf', content: cardsHtml, paper: 'A4' },
    { html: 'dr-ananya-prescription.html', pdf: 'Dr-Ananya-Mehra-Prescription-Sample.pdf', content: rxHtml, paper: 'A4' },
  ];

  for (const f of files) {
    const htmlPath = path.join(demos, f.html);
    fs.writeFileSync(htmlPath, f.content);
    const pdfPath = path.join(demos, f.pdf);
    const args = [
      '--headless=new',
      '--disable-gpu',
      '--no-pdf-header-footer',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--run-all-compositor-stages-before-draw',
      '--virtual-time-budget=8000',
      `--print-to-pdf=${pdfPath}`,
      pathToFileUrl(htmlPath),
    ];
    const r = spawnSync(chrome, args, { encoding: 'utf8', timeout: 60000 });
    if (r.status !== 0) {
      console.error('Chrome failed for', f.pdf, r.stderr || r.stdout);
      process.exit(1);
    }
    console.log('Wrote', f.pdf);
  }

  // Visual QA: page counts + PNG renders
  const qaDir = path.join(demos, 'qa');
  fs.mkdirSync(qaDir, { recursive: true });
  for (const f of files) {
    const pdfPath = path.join(demos, f.pdf);
    const info = spawnSync('pdfinfo', [pdfPath], { encoding: 'utf8' });
    const pages = /Pages:\s+(\d+)/.exec(info.stdout || '');
    const n = pages ? Number(pages[1]) : -1;
    console.log(`${f.pdf}: pages=${n}`);
    if (n !== 1) {
      console.error(`FAIL: ${f.pdf} must be exactly 1 page (got ${n})`);
      process.exit(2);
    }
    const prefix = path.join(qaDir, f.pdf.replace(/\.pdf$/, ''));
    spawnSync('pdftoppm', ['-png', '-r', '150', pdfPath, prefix], { encoding: 'utf8' });
  }

  // Quick text checks
  const rxText = spawnSync('pdftotext', ['-layout', path.join(demos, 'Dr-Ananya-Mehra-Prescription-Sample.pdf'), '-'], { encoding: 'utf8' }).stdout || '';
  for (const bad of ['Lavkare', 'Verified Clinic', 'Medicines (Px)', 'Cetirizine (Cetirizine)', 'lavkare.in']) {
    if (rxText.includes(bad)) {
      console.error('FAIL prescription contains forbidden text:', bad);
      process.exit(3);
    }
  }
  if (!rxText.includes('Rx') || !rxText.includes('Scan for Follow-Up')) {
    console.error('FAIL prescription missing Rx or follow-up caption');
    process.exit(3);
  }
  console.log('QA OK — all 3 PDFs are 1 page; PNGs in demos/qa/');
}

function pathToFileUrl(p) {
  return 'file://' + path.resolve(p);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
