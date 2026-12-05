
/* =========================================================
   Helpers
   ========================================================= */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = p => p + Math.random().toString(36).slice(2, 8);
const TODAY = new Date(); TODAY.setHours(0,0,0,0);
const iso = d => d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
const addDays = n => { const d = new Date(TODAY); d.setDate(d.getDate()+n); return d; };
const todayISO = iso(TODAY);
const fmtDate = s => { const d = new Date(s+'T00:00'); const diff = Math.round((d-TODAY)/864e5);
  if (diff===0) return 'Today'; if (diff===1) return 'Tomorrow'; if (diff===-1) return 'Yesterday';
  return d.toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'}); };
const fmtLong = s => new Date(s+'T00:00').toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
const fmtTime = t => { let [h,m] = t.split(':').map(Number); const ap = h>=12?'PM':'AM'; h = h%12||12; return h+':'+String(m).padStart(2,'0')+' '+ap; };
const nowTime = () => new Date().toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'});
const fmtSize = b => b>1e6 ? (b/1e6).toFixed(1)+' MB' : Math.max(1,Math.round(b/1e3))+' KB';
const meetCode = () => { const a='abcdefghijkmnopqrstuvwxyz'; const r=n=>Array.from({length:n},()=>a[Math.floor(Math.random()*a.length)]).join(''); return `meet.google.com/${r(3)}-${r(4)}-${r(3)}`; };
const hash = s => { let h=0; for (const c of s) h=(h*31+c.charCodeAt(0))|0; return Math.abs(h); };
const greet = () => { const h=new Date().getHours(); return h<12?'Good morning':h<17?'Good afternoon':'Good evening'; };

/* Icons (SF-Symbol-like strokes) */
const P = {
  chevL:'<path d="M15 18l-6-6 6-6"/>', chevR:'<path d="M9 6l6 6-6 6"/>',
  home:'<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  cal:'<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  person:'<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1.2-3.6 3.6-5.5 6.5-5.5s5.3 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.7.7 2.9 2.4 3.5 5.2"/>',
  video:'<rect x="2.5" y="6" width="13" height="12" rx="3"/><path d="M15.5 10.5l6-3.5v10l-6-3.5z"/>',
  pin:'<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  star:'<path fill="currentColor" stroke="none" d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/>',
  check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  doc:'<path d="M14 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z"/><path d="M14 2.5V8h5.5M8.5 13h7M8.5 17h5"/>',
  upload:'<path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  download:'<path d="M12 4v12M7 11l5 5 5-5M4 18v1a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1"/>',
  clip:'<path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/>',
  send:'<path d="M12 19V5M6 11l6-6 6 6"/>',
  chat:'<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', x:'<path d="M6 6l12 12M18 6L6 18"/>',
  phone:'<path d="M5 3h3l2 5-2.5 1.5a11 11 0 0 0 5 5L14 12l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
  flask:'<path d="M9 3h6M10 3v6L4.6 18.4A1.8 1.8 0 0 0 6.2 21h11.6a1.8 1.8 0 0 0 1.6-2.6L14 9V3M7 15h10"/>',
  pill:'<path d="M10.5 3.5a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7-7z"/><path d="M7 7l7 7"/>',
  shield:'<path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  sparkle:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  grid:'<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  card:'<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 10h19M6.5 15h4"/>',
  alert:'<path d="M12 3.5L2.5 20h19z"/><path d="M12 10v4.5M12 17.5v.3"/>',
  ext:'<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  pulse:'<path d="M3 12.5h4l2.2-5.5 4.3 10 2.3-4.5H21"/>',
  trash:'<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  eye:'<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
const LOGO = `<svg width="24" height="24" viewBox="0 0 120 150" aria-hidden="true"><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path stroke="#E85A6B" stroke-width="11" d="M60 48 C58 30 46 20 32 20 C17 20 8 33 8 48 C8 62 16 74 28 88 C38 100 50 112 58 122"/><path stroke="#E85A6B" stroke-width="11" d="M60 48 C62 30 74 20 88 20 C103 20 112 33 112 48 C112 58 108 68 100 78"/><path stroke="#0D8A8A" stroke-width="11" d="M100 78 C90 92 76 104 62 112 C58 114 58 118 58 122"/><path stroke="#0D8A8A" stroke-width="11" d="M58 122 L58 128"/><circle cx="58" cy="136" r="13" stroke="#0D8A8A" stroke-width="11" fill="none"/><circle cx="58" cy="136" r="4.8" fill="#0D8A8A"/><path stroke="#E85A6B" stroke-width="7.5" d="M26 56 L40 56 L46 40 L54 76 L62 44 L68 56 L94 56"/></g></svg>`;
const ic = (n, s=20, w=1.9) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
const av = (ini, hue, s=48) => `<span class="av" style="width:${s}px;height:${s}px;background:${hue};font-size:${Math.round(s*0.34)}px">${esc(ini)}</span>`;
const verified = (s=16) => `<span class="verified" title="Registration verified"><svg width="${s}" height="${s}" viewBox="0 0 24 24" role="img" aria-label="Registration verified"><path fill="currentColor" d="M12 1.8l2.4 1.8 3-.2 1 2.8 2.6 1.6-.7 2.9 1.2 2.7-2.3 1.9-.4 3-3 .6-1.7 2.5-2.9-1-2.8 1-1.7-2.5-3-.6-.4-3-2.3-1.9 1.2-2.7-.7-2.9 2.6-1.6 1-2.8 3 .2z"/><path d="M8 12.3l2.6 2.6 5.4-5.6" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
const statusBadge = st => ({upcoming:'<span class="badge b-tint">Upcoming</span>', completed:'<span class="badge b-green">Completed</span>', cancelled:'<span class="badge b-red">Cancelled</span>'}[st] || '');

let toastT;
function toast(msg){ const t=$('#toast'); t.innerHTML = `<span style="color:var(--green)">${ic('check',18,2.4)}</span>${esc(msg)}`; t.classList.add('show'); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove('show'), 2600); }

/* =========================================================
   Demo data (all fictional)
   ========================================================= */
const DOCTORS = [
  {id:'ananya', name:'Dr. Ananya Rao', ini:'AR', spec:'General Physician', years:9, rating:4.8, reviews:212, langs:['English','Hindi'], fee:500, modes:['online','clinic'], reg:'DMC 84213', council:'Delhi Medical Council', deg:'MBBS, MD (General Medicine)', clinic:'Hauz Khas Family Clinic, Aurobindo Marg', about:'Family physician for fevers, infections, BP and diabetes follow-ups. Usually starts with a video consult and sees you in clinic if needed.', treats:['fever','cold','cough','headache','infection','bp','diabetes','throat'], hue:'#BFE8E2', email:'ananya.rao@gmail.com'},
  {id:'karthik', name:'Dr. Karthik Menon', ini:'KM', spec:'General Physician', years:14, rating:4.7, reviews:389, langs:['English','Malayalam'], fee:600, modes:['online','clinic'], reg:'DMC 61077', council:'Delhi Medical Council', deg:'MBBS, DNB (Family Medicine)', clinic:'Green Park Health Centre, Green Park Main', about:'Adult medicine with a focus on respiratory infections, allergies and lifestyle conditions.', treats:['fever','cough','cold','flu','fatigue','weak','viral','throat'], hue:'#D9D5F5', email:'karthik.menon@gmail.com'},
  {id:'sneha', name:'Dr. Sneha Iyer', ini:'SI', spec:'ENT Specialist', years:7, rating:4.6, reviews:98, langs:['English','Hindi'], fee:700, modes:['clinic','online'], reg:'DMC 90412', council:'Delhi Medical Council', deg:'MBBS, MS (ENT)', clinic:'Iyer ENT Care, Malviya Nagar', about:'Ear, nose and throat specialist — sinus problems, ear pain, tonsils and voice issues.', treats:['sinus','ear','nose','runny','throat','congestion','tonsil'], hue:'#F7DCC6', email:'sneha.iyer@gmail.com'},
  {id:'farah', name:'Dr. Farah Siddiqui', ini:'FS', spec:'Dermatologist', years:11, rating:4.9, reviews:540, langs:['English','Hindi','Urdu'], fee:800, modes:['online','clinic'], reg:'DMC 72290', council:'Delhi Medical Council', deg:'MBBS, MD (Dermatology)', clinic:'Clear Skin Clinic, Defence Colony', about:'Skin, hair and nail conditions — acne, eczema, rashes and hair fall.', treats:['skin','rash','acne','itch','pimple','hair fall','eczema'], hue:'#F5D3E3', email:'farah.s@gmail.com'},
  {id:'vikram', name:'Dr. Vikram Nair', ini:'VN', spec:'Orthopedic Surgeon', years:16, rating:4.6, reviews:301, langs:['English','Hindi'], fee:900, modes:['clinic','online'], reg:'DMC 55018', council:'Delhi Medical Council', deg:'MBBS, MS (Orthopaedics)', clinic:'Nair Bone & Joint Centre, Saket', about:'Joint pain, back and neck problems, sports injuries and fractures.', treats:['knee','back pain','joint','sprain','shoulder','neck pain','bone'], hue:'#D6E8F7', email:'vikram.nair@gmail.com'},
  {id:'lakshmi', name:'Dr. Lakshmi Pillai', ini:'LP', spec:'Pediatrician', years:12, rating:4.9, reviews:610, langs:['English','Hindi','Punjabi'], fee:600, modes:['online','clinic'], reg:'DMC 66731', council:'Delhi Medical Council', deg:'MBBS, MD (Paediatrics)', clinic:'Little Steps Children’s Clinic, Vasant Kunj', about:'Children from newborns to teens — fevers, growth, vaccinations and feeding.', treats:['child','baby','kid','fever','infant','toddler'], hue:'#FFF0C2', email:'lakshmi.p@gmail.com'},
  {id:'arjun', name:'Dr. Arjun Bose', ini:'AB', spec:'Psychiatrist', years:8, rating:4.8, reviews:176, langs:['English','Bengali','Hindi'], fee:1000, modes:['online'], reg:'WBMC 70112', council:'West Bengal Medical Council', deg:'MBBS, MD (Psychiatry)', clinic:'Online only', about:'Anxiety, low mood, sleep problems and stress. Video consults only.', treats:['anxiety','stress','sleep','depress','panic','mood','insomnia'], hue:'#D2EFD9', email:'arjun.bose@gmail.com'},
  {id:'meenal', name:'Dr. Meenal Kulkarni', ini:'MK', spec:'Gynecologist', years:13, rating:4.7, reviews:422, langs:['English','Marathi','Hindi'], fee:800, modes:['online','clinic'], reg:'DMC 63305', council:'Delhi Medical Council', deg:'MBBS, MS (Obstetrics & Gynaecology)', clinic:'Women’s Health Clinic, Lajpat Nagar', about:'Periods, PCOS, pregnancy care and general women’s health.', treats:['period','pregnan','pcos','pcod','menstrua'], hue:'#FCD9D3', email:'meenal.k@gmail.com'},
  {id:'rohan', name:'Dr. Rohan Das', ini:'RD', spec:'Gastroenterologist', years:10, rating:4.5, reviews:150, langs:['English','Hindi'], fee:900, modes:['online','clinic'], reg:'DMC 78840', council:'Delhi Medical Council', deg:'MBBS, MD, DM (Gastroenterology)', clinic:'Digestive Care Centre, Rajouri Garden', about:'Acidity, stomach pain, IBS, liver and digestion problems.', treats:['stomach','acidity','gas','vomit','diarrh','constipation','bloat','indigestion'], hue:'#E3DCCB', email:'rohan.das@gmail.com'},
];
const PATIENTS = {
  priya:{name:'Priya Sharma', ini:'PS', age:29, sex:'F', email:'priya.sharma@gmail.com', hue:'#CFE3FF'},
  meera:{name:'Meera Krishnan', ini:'MK', age:34, sex:'F', hue:'#FFE1CC'},
  rahul:{name:'Rahul Verma', ini:'RV', age:52, sex:'M', hue:'#DDEBC8'},
  sanjay:{name:'Sanjay Gupta', ini:'SG', age:47, sex:'M', hue:'#E5D9F7'},
  kamla:{name:'Kamla Devi', ini:'KD', age:62, sex:'F', hue:'#F3E3C3'},
  arif:{name:'Arif Khan', ini:'AK', age:38, sex:'M', hue:'#D3E6F7'},
  harpreet:{name:'Harpreet Kaur', ini:'HK', age:45, sex:'F', hue:'#E8D5F2'},
};
const RULES = [
  {spec:'General Physician', words:['fever','cold','cough','flu','body ache','fatigue','tired','weak','headache','bp','blood pressure','sugar','diabetes','viral','throat']},
  {spec:'ENT Specialist', words:['sinus','ear','nose','runny','tonsil','congestion','hearing','blocked nose']},
  {spec:'Dermatologist', words:['skin','rash','acne','itch','pimple','hair fall','eczema']},
  {spec:'Orthopedic Surgeon', words:['knee','back pain','joint','bone','sprain','shoulder','neck pain','fracture']},
  {spec:'Pediatrician', words:['child','baby','kid','infant','toddler','my son','my daughter']},
  {spec:'Psychiatrist', words:['anxiety','anxious','stress','sleep','depress','panic','mood','insomnia']},
  {spec:'Gynecologist', words:['period','pregnan','pcos','pcod','menstrua']},
  {spec:'Gastroenterologist', words:['stomach','acidity','gas','vomit','diarrh','constipation','bloat','loose motion','indigestion']},
];
const RED_FLAGS = ['chest pain','chest tightness','can\'t breathe','cannot breathe','can’t breathe','trouble breathing','difficulty breathing','shortness of breath','breathless','unconscious','fainted','seizure','stroke','face drooping','heavy bleeding','severe bleeding','coughing blood','vomiting blood'];
const COMMON_TESTS = ['Complete Blood Count (CBC)','C-Reactive Protein (CRP)','Dengue NS1 antigen','Malaria antigen','Widal test','Thyroid profile (T3, T4, TSH)','HbA1c','Fasting blood sugar','Lipid profile','Liver function test','Kidney function test','Vitamin D','Vitamin B12','Urine routine','Chest X-ray'];
const FREQS = ['1-0-0','0-1-0','0-0-1','1-0-1','1-1-1','1-1-1-1','SOS'];
const BASE_SLOTS = ['09:00','09:30','10:00','10:30','11:00','11:30','12:00','12:30','16:00','16:30','17:00','17:30','18:00','18:30','19:00','19:30'];

/* =========================================================
   State
   ========================================================= */
const S = {
  view: window.LK_VIEW || 'patient',
  p:{ tab:'home', stack:[], sheet:null, query:"I've had fever and a runny nose for 3 days, with a mild headache in the evenings.",
      mode:'online', triage:null, docId:null, date:todayISO, slot:null, bookMode:'online', shareNote:true, consent:true,
      search:'', visitsSeg:'upcoming', recFilter:'all', todayOnly:false, reschedule:null },
  d:{ doc:'ananya', tab:'today', stack:[], sheet:null, slotDraft:{s:'09:00', e:'13:00', all:false}, drafts:{}, rxEdit:{}, testSel:{}, testNote:{}, customTest:'' },
  chat:{},
  booked:{},
  appts:[
    {id:'a1', patient:'priya', doc:'karthik', date:iso(addDays(-3)), time:'18:00', mode:'online', status:'completed',
     note:'Dry cough and sore throat for a week, worse at night.', meet:'meet.google.com/kqv-ptrz-hmw',
     rx:{dx:'Upper respiratory tract infection (likely viral)', meds:[
        {name:'Paracetamol 650 mg', dose:'1 tablet', freq:'SOS', days:'3 days', note:'Only if fever above 100°F'},
        {name:'Levocetirizine 5 mg', dose:'1 tablet', freq:'0-0-1', days:'5 days', note:'At bedtime'},
        {name:'Steam inhalation', dose:'10 minutes', freq:'1-0-1', days:'5 days', note:''}],
        advice:'Warm fluids and rest. Avoid cold drinks. Message me if the fever lasts more than 3 days.', followUp:'7', sentAt:iso(addDays(-3)), file:null},
     tests:[{name:'Complete Blood Count (CBC)', status:'pending', fileId:null},{name:'C-Reactive Protein (CRP)', status:'uploaded', fileId:'f1'}],
     testNote:'No fasting needed. Upload the reports here when ready.',
     messages:[
       {from:'system', text:'Video consult completed'},
       {from:'doctor', text:'Hi Priya, I’ve sent your prescription and two blood tests. Upload the reports here once you have them.', time:'6:24 PM'},
       {from:'patient', text:'Thank you, doctor. CRP report is uploaded; CBC by tomorrow.', time:'Yesterday'},
       {from:'system', text:'Priya uploaded CRP_report.pdf'}]},
    {id:'a2', patient:'rahul', doc:'ananya', date:todayISO, time:'09:30', mode:'clinic', status:'completed', note:'BP follow-up. Home readings around 140/90 this week.', rx:null, tests:[], messages:[], source:'online', token:1, qs:'done'},
    {id:'w1', patient:'kamla', doc:'ananya', date:todayISO, time:'10:00', mode:'clinic', status:'completed', source:'walkin', token:2, qs:'done', note:'Knee pain and BP check.', rx:null, tests:[], messages:[{from:'system', text:'Walk-in added by front desk'}]},
    {id:'a3', patient:'meera', doc:'ananya', date:todayISO, time:'11:00', mode:'online', status:'upcoming', note:'Sore throat and mild fever since yesterday. No cough. Temperature log attached.', meet:'meet.google.com/xrd-mbtq-wfa', rx:null, tests:[], source:'online', token:3, qs:'now', startedAt:Date.now()-8*60000,
     messages:[{from:'system', text:'Appointment booked'},{from:'patient', text:'Hello doctor, I’ve attached my temperature readings.', time:'8:12 AM', fileId:'f2'}]},
    {id:'w2', patient:'arif', doc:'ananya', date:todayISO, time:'11:30', mode:'clinic', status:'upcoming', source:'walkin', token:4, qs:'arrived', checkedBy:'desk', note:'Fever since 2 days, body ache.', rx:null, tests:[], messages:[{from:'system', text:'Walk-in added by front desk'}]},
    {id:'a6', patient:'priya', doc:'ananya', date:todayISO, time:'12:00', mode:'clinic', status:'upcoming', source:'online', token:5, qs:'expected', note:'Follow-up: still a mild cough and tiredness after last week\u2019s cold.', rx:null, tests:[], messages:[{from:'system', text:'Appointment booked'}]},
    {id:'w3', patient:'harpreet', doc:'ananya', date:todayISO, time:'12:30', mode:'clinic', status:'upcoming', source:'walkin', token:6, qs:'arrived', checkedBy:'desk', note:'Thyroid report review.', rx:null, tests:[], messages:[{from:'system', text:'Walk-in added by front desk'}]},
    {id:'a4', patient:'sanjay', doc:'ananya', date:todayISO, time:'16:30', mode:'clinic', status:'upcoming', source:'online', token:7, qs:'expected', note:'Diabetes review. HbA1c report attached.', rx:null, tests:[], messages:[{from:'system', text:'Appointment booked'}]},
    {id:'a5', patient:'meera', doc:'ananya', date:iso(addDays(2)), time:'10:00', mode:'online', status:'upcoming', note:'Follow-up on throat infection.', meet:'meet.google.com/pqe-hwzn-cbt', rx:null, tests:[], messages:[]},
  ],
  files:[
    {id:'f1', name:'CRP_report.pdf', size:182000, kind:'lab', by:'patient', patient:'priya', appt:'a1', url:null, date:iso(addDays(-2))},
    {id:'f2', name:'Temperature_log.pdf', size:64000, kind:'other', by:'patient', patient:'meera', appt:'a3', url:null, date:todayISO},
    {id:'f3', name:'HbA1c_report.pdf', size:221000, kind:'lab', by:'patient', patient:'sanjay', appt:'a4', url:null, date:iso(addDays(-1))},
    {id:'f4', name:'Blood_test_Aug_2026.pdf', size:340000, kind:'lab', by:'patient', patient:'priya', appt:null, url:null, date:'2026-08-14'},
  ],
  ob:{ step:0, name:'Dr. Kavya Reddy', spec:'General Physician', years:'6', langs:'English, Hindi', deg:'MBBS, MD (General Medicine)',
       reg:'', council:'Delhi Medical Council', regYear:'2018', certUploaded:false, online:true, clinic:true, fee:'500',
       clinicAddr:'', gcal:false, slot:'20', submitted:false },
  avail:{ days:Object.fromEntries(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d => [d, {on:d!=='Sun', ranges: d==='Sat' ? [['10:00','13:00']] : d==='Sun' ? [] : [['09:00','13:00'],['16:00','19:30']]}])), slot:'30', buffer:'5', window:'14' },
  admin:{ sel:'q1', queue:[
    {id:'q1', name:'Dr. Nikhil Joshi', spec:'Cardiologist', council:'Maharashtra Medical Council', reg:'MMC 2014/04/1188', degree:'MBBS, MD, DM (Cardiology)', submitted:'2 hours ago', status:'pending', docs:['Registration_certificate.pdf','DM_degree.pdf','Photo_ID_masked.pdf'], checks:{}},
    {id:'q2', name:'Dr. Ritu Agarwal', spec:'Dermatologist', council:'Delhi Medical Council', reg:'DMC/R/19832', degree:'MBBS, MD (Dermatology)', submitted:'Yesterday', status:'info', docs:['Registration_certificate.jpg','MD_degree.pdf'], checks:{}, note:'Certificate photo is blurry — asked for a clearer scan.'},
    {id:'q3', name:'Dr. Sameer Khan', spec:'Pediatrician', council:'Karnataka Medical Council', reg:'KMC 77120', degree:'MBBS, DCH', submitted:'2 days ago', status:'pending', docs:['Registration_certificate.pdf','DCH_diploma.pdf','Photo_ID_masked.pdf'], checks:{}},
    {id:'q4', name:'Dr. Ananya Rao', spec:'General Physician', council:'Delhi Medical Council', reg:'DMC 84213', degree:'MBBS, MD (General Medicine)', submitted:'Oct 2026', status:'approved', docs:['Registration_certificate.pdf','MD_degree.pdf'], checks:{reg:true,name:true,cert:true,id:true}},
  ]},
  q:{}, qTok:{['ananya|'+todayISO]:7},
  f:{ auth:'linked', staff:'Ramesh Kumar', phone:'+91 98111 22233', otp:'', code:'', tab:'queue', sheet:null, form:{name:'', phone:'', age:'', sex:'F', reason:'', slot:null} },
  fd:{ doc:'ananya', status:'in', lateBy:15, avg:10, sms:true, limit:'25', delayOpen:false, delayDraft:15 },
  pendingUpload:null, refocus:null, scrollBottom:null,
};
S.appts.forEach(a => { if (a.status!=='cancelled') (S.booked[a.doc+'|'+a.date] ||= []).push(a.time); });

const A = id => S.appts.find(a => a.id===id);
const DOC = id => DOCTORS.find(d => d.id===id);
const PAT = id => PATIENTS[id];
const F = id => S.files.find(f => f.id===id);
const firstName = d => d.name.replace('Dr. ','').split(' ')[0];

function setPath(path, val){ const ks = path.split('.'); let o = S; for (let i=0;i<ks.length-1;i++){ o = o[ks[i]]; if (o==null) return; } o[ks[ks.length-1]] = val; }

/* =========================================================
   Matching (stand-in for the LLM triage step)
   ========================================================= */
function triage(text){
  const t = ' ' + text.toLowerCase() + ' ';
  const red = RED_FLAGS.filter(w => t.includes(w));
  const test = w => new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).test(t);
  const scores = RULES.map(r => ({spec:r.spec, hits:r.words.filter(test)})).filter(x => x.hits.length).sort((a,b) => b.hits.length - a.hits.length);
  const dur = (t.match(/(\d+)\s*(day|days|week|weeks|month|months)/) || [])[0];
  return { red, top: scores[0]?.spec || 'General Physician', also: scores[1]?.spec || null, hits:[...new Set(scores.flatMap(s => s.hits))], dur };
}
const dayCount = (doc, day) => S.appts.filter(a => a.doc===doc && a.date===day && a.status!=='cancelled').length;
const dayFull = (doc, day) => doc===S.fd.doc && +S.fd.limit > 0 && dayCount(doc, day) >= +S.fd.limit;
function slotsFor(doc, day){
  if (dayFull(doc, day)) return [];
  const taken = S.booked[doc+'|'+day] || []; const now = new Date();
  return BASE_SLOTS.filter(t => {
    if (hash(doc+day+t) % 3 === 0) return false;
    if (taken.includes(t)) return false;
    if (day===todayISO){ const [h,m]=t.split(':').map(Number); if (h*60+m <= now.getHours()*60+now.getMinutes()+30) return false; }
    return true; });
}
const next7 = () => Array.from({length:7}, (_,i) => iso(addDays(i)));
function nextSlot(doc){ for (const d of next7()){ const s = slotsFor(doc,d); if (s.length) return {date:d, time:s[0]}; } return null; }
function matchList(){
  const tr = S.p.triage; let list = DOCTORS.filter(d => d.spec===tr.top || d.spec===tr.also);
  if (S.p.mode!=='any') list = list.filter(d => d.modes.includes(S.p.mode));
  if (S.p.todayOnly) list = list.filter(d => slotsFor(d.id, todayISO).length);
  return list.sort((a,b) => (a.spec===tr.top?0:1)-(b.spec===tr.top?0:1) || b.rating-a.rating);
}

/* =========================================================
   PATIENT APP
   ========================================================= */
const myAppts = () => S.appts.filter(a => a.patient==='priya');
const upcomingMine = () => myAppts().filter(a => a.status==='upcoming').sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time));
const pendingTests = () => myAppts().flatMap(a => (a.tests||[]).map((t,i) => ({a, t, i}))).filter(x => x.t.status==='pending');

function statusBar(){
  return `<div class="topfade"></div><div class="island"></div><div class="statusbar"><span>9:41</span><span class="sicons">
    <svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true"><rect x="0" y="8" width="3" height="4" rx="1" fill="currentColor"/><rect x="5" y="5.5" width="3" height="6.5" rx="1" fill="currentColor"/><rect x="10" y="3" width="3" height="9" rx="1" fill="currentColor"/><rect x="15" y="0" width="3" height="12" rx="1" fill="currentColor"/></svg>
    <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true"><path d="M8 11.5l2.4-2.8a3.5 3.5 0 0 0-4.8 0z M8 2a10 10 0 0 1 7 2.8l-1.5 1.6a8 8 0 0 0-11 0L1 4.8A10 10 0 0 1 8 2z M8 5.6a6.4 6.4 0 0 1 4.4 1.7L11 8.9a4.4 4.4 0 0 0-6 0L3.6 7.3A6.4 6.4 0 0 1 8 5.6z" fill="currentColor"/></svg>
    <svg width="27" height="13" viewBox="0 0 27 13" aria-hidden="true"><rect x=".5" y=".5" width="23" height="12" rx="3.8" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="18" height="9" rx="2.5" fill="currentColor"/><rect x="24.5" y="4.5" width="2" height="4" rx="1" fill="currentColor" opacity=".45"/></svg>
  </span></div>`;
}
const pnav = (title, right='') => `<div class="pnav"><button class="circle glass" data-act="pback" aria-label="Back">${ic('chevL',22,2.2)}</button><h2>${title}</h2>${right || '<span class="spacer"></span>'}</div>`;

function apptCardP(a){
  const d = DOC(a.doc);
  return `<button class="card glass" data-act="openvisit" data-id="${a.id}" style="display:flex; gap:12px; align-items:center; width:100%; text-align:left; border-radius:24px">
    ${av(d.ini, d.hue, 50)}
    <span style="flex:1; min-width:0">
      <span class="between"><span class="h3 ellipsis" style="font-size:16px">${esc(d.name)}</span>${statusBadge(a.status)}</span>
      <span class="small muted" style="display:block; margin-top:3px">${esc(d.spec)}</span>
      <span class="small" style="display:flex; gap:6px; align-items:center; margin-top:6px; font-weight:650">${ic(a.mode==='online'?'video':'pin',16)} ${fmtDate(a.date)}, ${fmtTime(a.time)} · ${a.mode==='online'?'Google Meet':'In clinic'}</span>
    </span>${ic('chevR',18)}</button>`;
}

function pHome(){
  const up = upcomingMine()[0]; const todo = pendingTests();
  const chipsList = [['Fever','fever'],['Skin rash','skin rash'],['Stomach pain','stomach pain'],['Back pain','back pain'],['Child unwell','my child is unwell'],['Anxiety / sleep','anxiety and poor sleep']];
  return `
  <div class="lt-row"><div><div class="eyebrow">${greet()}, Priya</div><h1 class="lt">Find care</h1></div>
    <button class="circle glass" data-act="ptab" data-v="profile" aria-label="Your profile" style="font-weight:750; font-size:14px">PS</button></div>
  ${upcomingMine().filter(x => x.date===todayISO && x.mode==='clinic').map(x => liveQueueHTML(x)).join('')}
  <section class="card glass searchcard stack" style="gap:10px; margin-bottom:12px">
    <label for="docsearch" class="h3" style="color:#fff">Search your doctor</label>
    <div class="searchbar" role="search">
      <span style="color:var(--tint-2)">${ic('search',20,2.2)}</span>
      <input id="docsearch" type="search" placeholder="Name, specialty or area" value="${esc(S.p.search)}" data-bind="p.search" data-live="docsearch" autocomplete="off">
      ${S.p.search ? `<button class="circle" style="width:36px; height:36px; border:0; background:rgba(120,120,128,.18)" data-act="clearsearch" aria-label="Clear search">${ic('x',16,2.4)}</button>` : ''}
    </div>
    <div id="docsearch-results">${searchResultsHTML()}</div>
  </section>
  <section class="card glass stack">
    <label for="pq" class="h3">What’s bothering you?</label>
    <textarea id="pq" class="field" rows="4" data-bind="p.query" placeholder="Describe your symptoms in your own words — what, since when, how bad">${esc(S.p.query)}</textarea>
    <div class="chips">${chipsList.map(([l,v]) => `<button class="chip" data-act="addchip" data-v="${v}">${ic('plus',14,2.4)}${l}</button>`).join('')}</div>
    <p class="label-sm" style="margin-top:4px">How would you like to consult?</p>
    <div class="seg full" role="group" aria-label="Consultation type">${[['online','Online'],['clinic','In clinic'],['any','Either']].map(([v,l]) => `<button aria-pressed="${S.p.mode===v}" data-act="pmode" data-v="${v}">${l}</button>`).join('')}</div>
    <div class="row" style="padding:2px 2px"><span class="muted">${ic('pin',18)}</span><span style="flex:1"><span class="small muted">Near</span><br><b style="font-size:15px">Hauz Khas, New Delhi</b></span><button class="link" data-act="soon">Change</button></div>
    <button class="btn primary block" data-act="find">${ic('sparkle',20)} Find the right doctor</button>
    <p class="fine">We only use this to suggest the right kind of doctor. It isn’t a diagnosis. In an emergency, call 112.</p>
  </section>
  ${up ? `<h2 class="sec-title">Upcoming <button class="link" data-act="ptab" data-v="visits">See all</button></h2>${apptCardP(up)}` : ''}
  ${todo.length ? `<h2 class="sec-title">Pending actions</h2><div class="list glass">${todo.map(x => `
    <div class="li"><span class="iconbox" style="background:var(--amber-soft); color:var(--amber)">${ic('flask',20)}</span>
      <span class="grow"><span class="t" style="display:block">Upload ${esc(x.t.name.replace(/\s*\(.*\)/,''))} result</span><span class="s">Requested by ${esc(DOC(x.a.doc).name)}</span></span>
      <button class="btn tinted sm" data-act="upload" data-target="test" data-appt="${x.a.id}" data-test="${x.i}">${ic('upload',16)} PDF</button></div>`).join('')}</div>` : ''}
  `;
}

const area = d => d.clinic.split(',').pop().trim();
function searchResultsHTML(){
  const q = (S.p.search||'').trim().toLowerCase(); if (!q) return '';
  const res = DOCTORS.filter(d => [d.name, d.spec, d.clinic, d.langs.join(' ')].join(' ').toLowerCase().includes(q)).slice(0,5);
  if (!res.length) return `<p class="small muted" style="margin:2px 6px">No doctors match “${esc(S.p.search.trim())}”. Try a name, specialty or area.</p>`;
  return `<div class="list" style="background:rgba(255,255,255,.6)">${res.map(d => { const ns = nextSlot(d.id);
    return `<button class="li" data-act="opendoc" data-id="${d.id}">${av(d.ini,d.hue,40)}
      <span class="grow"><span class="row" style="gap:5px"><span class="t ellipsis">${esc(d.name)}</span>${verified(14)}</span>
      <span class="s" style="display:block">${esc(d.spec)} · ${esc(area(d))}</span>
      <span class="s" style="display:flex; gap:4px; align-items:center"><span class="star">${ic('star',12)}</span>${d.rating} · ${ns ? 'Next: '+fmtDate(ns.date)+', '+fmtTime(ns.time) : 'No slots this week'}</span></span>${ic('chevR',18)}</button>`; }).join('')}</div>`;
}

function pMatches(){
  const tr = S.p.triage; const list = matchList();
  return `${pnav('Doctors for you')}
  <section class="card glass stack" style="gap:8px">
    <span class="badge b-tint" style="align-self:flex-start">${ic('sparkle',14)} Suggested specialty</span>
    <div style="font-size:26px; font-weight:800; letter-spacing:-.02em">${esc(tr.top)}</div>
    ${tr.also ? `<div class="small" style="color:var(--label2)">Also a good fit: <b>${esc(tr.also)}</b></div>` : ''}
    <div class="chips" style="margin-top:2px">${tr.hits.map(h => `<span class="badge b-grey">${esc(h)}</span>`).join('')}${tr.dur ? `<span class="badge b-grey">${esc(tr.dur)}</span>` : ''}</div>
    <button class="link" data-act="pback" style="align-self:flex-start">Edit what I wrote</button>
  </section>
  <div class="hscroll" style="margin-top:14px">
    ${[['online','Online'],['clinic','In clinic'],['any','Any type']].map(([v,l]) => `<button class="chip ${S.p.mode===v?'on':''}" data-act="pmode" data-v="${v}">${l}</button>`).join('')}
    <button class="chip ${S.p.todayOnly?'on':''}" data-act="ptoday">Available today</button>
  </div>
  <p class="small muted" style="margin:12px 4px 10px">${list.length} verified doctor${list.length===1?'':'s'} near Hauz Khas · best match first</p>
  <div class="stack">
  ${list.length ? list.map(d => {
    const ns = nextSlot(d.id); const overlap = d.treats.filter(w => tr.hits.includes(w));
    return `<button class="card glass" data-act="opendoc" data-id="${d.id}" style="text-align:left; width:100%; display:flex; flex-direction:column; gap:12px">
      <span class="row" style="align-items:flex-start">${av(d.ini,d.hue,54)}
        <span style="flex:1; min-width:0"><span class="row" style="gap:6px"><span class="h3" style="font-size:16px">${esc(d.name)}</span>${verified()}</span>
        <span class="small muted" style="display:block; margin-top:2px">${esc(d.spec)} · ${d.years} yrs</span>
        <span class="small" style="display:flex; align-items:center; gap:4px; margin-top:3px"><span class="star">${ic('star',14)}</span><b>${d.rating}</b><span class="muted">(${d.reviews}) · ${d.langs.slice(0,2).join(', ')}</span></span></span></span>
      <span class="small" style="background:rgba(255,255,255,.6); border-radius:12px; padding:8px 10px; color:var(--label2)">${overlap.length ? `Why matched: sees patients for ${esc(overlap.slice(0,3).join(', '))}` : `Why matched: ${esc(d.spec)} — fits your description`}</span>
      <span class="between"><span><span class="small muted">Next available</span><br><b style="color:var(--tint-2)">${ns ? fmtDate(ns.date)+', '+fmtTime(ns.time) : 'No slots this week'}</b></span>
        <span style="text-align:right"><span class="small muted">${d.modes.map(m => m==='online'?'Online':'Clinic').join(' · ')}</span><br><b>₹${d.fee}</b></span></span>
    </button>`; }).join('')
  : `<div class="card glass empty">${ic('search',28)}<b style="color:var(--label)">No doctors match these filters</b><button class="btn tinted sm" data-act="pmode" data-v="any">Show all consultation types</button></div>`}
  </div>`;
}

function pDoctor(){
  const d = DOC(S.p.docId); const days = next7(); const slots = slotsFor(d.id, S.p.date);
  const am = slots.filter(t => +t.slice(0,2) < 13), pm = slots.filter(t => +t.slice(0,2) >= 13);
  const slotBtns = arr => arr.map(t => `<button class="slot ${S.p.slot===t?'on':''}" data-act="pslot" data-v="${t}" aria-pressed="${S.p.slot===t}">${fmtTime(t)}</button>`).join('');
  return `${pnav(S.p.reschedule ? 'Reschedule' : '', `<button class="circle glass" data-act="soon" aria-label="Share">${ic('ext',20)}</button>`)}
  <section class="card glass" style="text-align:center; display:flex; flex-direction:column; align-items:center; gap:6px; padding-top:20px">
    ${av(d.ini, d.hue, 84)}
    <div class="row" style="gap:6px; margin-top:6px"><span style="font-size:22px; font-weight:800; letter-spacing:-.01em">${esc(d.name)}</span>${verified(20)}</div>
    <div class="small muted">${esc(d.spec)} · ${esc(d.deg)}</div>
    <span class="badge b-green" style="margin-top:4px">${ic('shield',14)} Registration verified · ${esc(d.reg)}</span>
    <div style="display:grid; grid-template-columns:repeat(3,1fr); width:100%; margin-top:12px; gap:8px">
      ${[[d.years+' yrs','Experience'],['★ '+d.rating,'Rating'],[d.reviews,'Reviews']].map(([n,l]) => `<div style="background:rgba(255,255,255,.55); border-radius:16px; padding:10px 4px"><div style="font-weight:800; font-size:17px">${n}</div><div class="small muted">${l}</div></div>`).join('')}
    </div>
  </section>
  <p style="margin:14px 6px 0; font-size:15px; line-height:1.5; color:var(--label2)">${esc(d.about)}</p>
  <p class="small muted" style="margin:6px 6px 0">Speaks ${d.langs.join(', ')}</p>
  ${d.modes.length>1 ? `<h2 class="sec-title">Consultation</h2><div class="seg full" role="group" aria-label="Consultation type">${d.modes.map(m => `<button aria-pressed="${S.p.bookMode===m}" data-act="pbookmode" data-v="${m}">${m==='online'?'Video · Google Meet':'In clinic'}</button>`).join('')}</div>` : `<h2 class="sec-title">Consultation</h2><span class="badge b-tint">${d.modes[0]==='online'?'Video consults only':'In-clinic only'}</span>`}
  ${S.p.bookMode==='clinic' ? `<div class="card glass row" style="margin-top:10px; padding:12px 14px">${ic('pin',20)}<span class="small" style="flex:1">${esc(d.clinic)}</span><button class="link" data-act="soon">Map</button></div>` : ''}
  <h2 class="sec-title">Pick a day</h2>
  <div class="hscroll">${days.map(day => { const dt = new Date(day+'T00:00'); const n = slotsFor(d.id, day).length;
    return `<button class="daypill ${S.p.date===day?'on':''}" data-act="pdate" data-v="${day}" ${n?'':'disabled'} aria-pressed="${S.p.date===day}"><span class="dn">${day===todayISO?'Today':dt.toLocaleDateString('en-IN',{weekday:'short'})}</span><span class="dd">${dt.getDate()}</span><span class="dn">${n?n+' slots':'Full'}</span></button>`; }).join('')}</div>
  <h2 class="sec-title">Available times</h2>
  ${slots.length ? `${am.length?`<p class="label-sm" style="margin:0 4px 8px">Morning</p><div class="slots">${slotBtns(am)}</div>`:''}${pm.length?`<p class="label-sm" style="margin:14px 4px 8px">Evening</p><div class="slots">${slotBtns(pm)}</div>`:''}` : `<div class="card glass empty" style="padding:24px">No times left on this day.</div>`}
  <div class="card glass row" style="margin-top:16px; padding:12px 14px">${ic('card',20)}<span class="small" style="flex:1"><b>Consultation fee ₹${d.fee}</b><br><span class="muted">Paid to the doctor directly. LavKare charges you nothing.</span></span></div>`;
}

function pBooked(){
  const a = A(S.p.stack.at(-1).id); const d = DOC(a.doc);
  return `<div style="height:20px"></div>
  <div style="display:flex; flex-direction:column; align-items:center; text-align:center; gap:8px; margin-top:10px">
    <div class="glass" style="width:96px; height:96px; border-radius:50%; display:flex; align-items:center; justify-content:center; color:var(--green); animation:pop .5s ease">${ic('check',48,2.6)}</div>
    <h1 class="lt" style="font-size:30px; margin-top:8px">${S.p.lastWasReschedule ? 'Rescheduled' : 'You’re booked'}</h1>
    <p class="muted" style="margin:0; font-size:15px">${esc(d.name)} · ${fmtDate(a.date)}, ${fmtTime(a.time)}</p>
  </div>
  <section class="card glass stack" style="margin-top:20px">
    <div class="row">${av(d.ini,d.hue,46)}<span style="flex:1"><b>${esc(d.name)}</b><br><span class="small muted">${esc(d.spec)}</span></span></div>
    ${a.mode==='online' ? `
      <div style="background:rgba(255,255,255,.65); border-radius:16px; padding:12px 14px" class="between"><span><span class="small muted">Google Meet link</span><br><b style="font-size:14px">${a.meet}</b></span><button class="circle glass" data-act="copymeet" data-id="${a.id}" aria-label="Copy Meet link">${ic('copy',18)}</button></div>
      <button class="btn primary block" data-act="joinmeet" data-id="${a.id}">${ic('video',20)} Join Google Meet</button>`
    : `<div class="row small" style="background:rgba(255,255,255,.65); border-radius:16px; padding:12px 14px">${ic('pin',20)}<span>${esc(d.clinic)}</span></div>`}
    <div class="stack" style="gap:8px; margin-top:2px">
      ${[['cal','Added to your Google Calendar'],['chat','Invite with details sent to '+PAT('priya').email],['check','On '+firstName(d)+'’s calendar too — no action needed']].map(([i,t]) => `<div class="row small" style="gap:10px"><span style="color:var(--green)">${ic(i,18)}</span>${esc(t)}</div>`).join('')}
    </div>
  </section>
  <section class="card glass stack" style="margin-top:12px">
    <b>Help the doctor prepare</b>
    <p class="fine" style="font-size:13px">Add old prescriptions, lab reports (PDF) or photos. Only ${esc(d.name)} can see them.</p>
    <button class="btn glassy" data-act="upload" data-target="visit" data-appt="${a.id}">${ic('upload',18)} Upload reports or photos</button>
  </section>
  <div class="stack" style="margin-top:14px">
    <button class="btn primary block" data-act="openvisit" data-id="${a.id}" data-replace="1">View appointment</button>
    <button class="btn glassy block" data-act="pgohome">Done</button>
  </div>`;
}

function fileRowP(f, extra=''){
  return `<div class="li"><span class="iconbox" style="background:var(--tint-soft); color:var(--tint-2)">${ic('doc',20)}</span>
    <span class="grow"><span class="t ellipsis" style="display:block">${esc(f.name)}</span><span class="s">${f.by==='doctor'?'From doctor':'Uploaded by you'} · ${fmtDate(f.date)} · ${fmtSize(f.size)}</span></span>
    ${extra}<button class="circle glass" data-act="viewfile" data-id="${f.id}" aria-label="Open ${esc(f.name)}">${ic('eye',18)}</button></div>`;
}

function pVisit(){
  const a = A(S.p.stack.at(-1).id); const d = DOC(a.doc);
  const files = S.files.filter(f => f.appt===a.id && f.kind!=='rx' && !(a.tests||[]).some(t => t.fileId===f.id));
  const unread = (a.messages||[]).filter(m => m.from==='doctor').length;
  const inQ = ['arrived','now'].includes(a.qs);
  return `${pnav('Appointment')}
  ${liveQueueHTML(a, true)}
  <section class="card glass stack">
    <div class="row">${av(d.ini,d.hue,54)}<span style="flex:1; min-width:0"><span class="row" style="gap:6px"><b style="font-size:17px">${esc(d.name)}</b>${verified()}</span><span class="small muted">${esc(d.spec)}</span></span>${statusBadge(a.status)}</div>
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px">
      <div style="background:rgba(255,255,255,.6); border-radius:16px; padding:10px 12px"><span class="small muted">When</span><br><b>${fmtDate(a.date)}, ${fmtTime(a.time)}</b></div>
      <div style="background:rgba(255,255,255,.6); border-radius:16px; padding:10px 12px"><span class="small muted">Where</span><br><b>${a.mode==='online'?'Google Meet':'In clinic'}</b></div>
    </div>
    ${a.status==='upcoming' ? (a.mode==='online' ? `<button class="btn primary block" data-act="joinmeet" data-id="${a.id}">${ic('video',20)} Join Google Meet</button>` : `<button class="btn primary block" data-act="soon">${ic('pin',20)} Get directions</button>`) : ''}
    <div style="display:grid; grid-template-columns:repeat(${a.status==='upcoming' && !inQ ? 3 : 2},1fr); gap:8px">
      <button class="btn glassy" data-act="openchat" data-id="${a.id}" style="padding:0 8px">${ic('chat',18)} Message</button>
      ${a.status==='upcoming' && inQ ? `<button class="btn glassy" data-act="soon" style="padding:0 8px" disabled title="You\u2019ve checked in">${ic('check',18)} Checked in</button>` : a.status==='upcoming' ? `<button class="btn glassy" data-act="reschedule" data-id="${a.id}" style="padding:0 8px">${ic('clock',18)} Move</button><button class="btn danger" data-act="cancelappt" data-id="${a.id}" style="padding:0 8px">Cancel</button>` : `<button class="btn glassy" data-act="opendoc" data-id="${d.id}" style="padding:0 8px">${ic('cal',18)} Book again</button>`}
    </div>
  </section>


  <h2 class="sec-title">Prescription</h2>
  ${a.rx ? `<button class="card glass" data-act="openrx" data-id="${a.id}" style="display:flex; gap:12px; align-items:center; width:100%; text-align:left">
      <span class="iconbox" style="background:var(--green-soft); color:var(--green); width:46px; height:46px; border-radius:14px">${ic('pill',24)}</span>
      <span style="flex:1; min-width:0"><b style="display:block">${a.rx.file && !a.rx.meds.length ? 'Prescription (PDF)' : esc(a.rx.dx || 'Prescription')}</b><span class="small muted">${a.rx.meds.length ? a.rx.meds.length+' medicine'+(a.rx.meds.length>1?'s':'')+' · ' : ''}Sent ${fmtDate(a.rx.sentAt)}</span></span>${ic('chevR',18)}</button>
      ${a.rx.followUp ? `<div class="card glass between" style="margin-top:10px; padding:12px 14px"><span class="small"><b>Follow-up in ${a.rx.followUp} days</b><br><span class="muted">Suggested by ${esc(firstName(d))}</span></span><button class="btn tinted sm" data-act="opendoc" data-id="${d.id}">Book</button></div>` : ''}`
  : `<div class="card glass small muted">${a.status==='upcoming' ? 'Your prescription will show up here after the consultation.' : 'No prescription for this visit.'}</div>`}

  <h2 class="sec-title">Tests suggested</h2>
  ${(a.tests||[]).length ? `<div class="list glass">${a.tests.map((t,i) => `<div class="li"><span class="iconbox" style="background:${t.status==='uploaded'?'var(--green-soft)':'var(--amber-soft)'}; color:${t.status==='uploaded'?'var(--green)':'var(--amber)'}">${ic('flask',20)}</span>
      <span class="grow"><span class="t" style="display:block">${esc(t.name)}</span><span class="s">${t.status==='uploaded' ? 'Result shared with doctor' : 'Waiting for your result'}</span></span>
      ${t.status==='uploaded' ? `<button class="circle glass" data-act="viewfile" data-id="${t.fileId}" aria-label="View result">${ic('eye',18)}</button>` : `<button class="btn tinted sm" data-act="upload" data-target="test" data-appt="${a.id}" data-test="${i}">${ic('upload',16)} Upload</button>`}</div>`).join('')}</div>
      ${a.testNote ? `<p class="fine" style="margin:8px 6px 0; font-size:13px">Doctor’s note: ${esc(a.testNote)}</p>` : ''}`
  : `<div class="card glass small muted">No tests suggested yet.</div>`}

  ${a.note ? `<h2 class="sec-title">Reason for visit</h2><div class="card glass" style="font-size:15px; line-height:1.5; color:var(--label2)">“${esc(a.note)}”</div>` : ''}

  <h2 class="sec-title">Shared with doctor <button class="link" data-act="upload" data-target="visit" data-appt="${a.id}">${ic('plus',14,2.4)} Add</button></h2>
  ${files.length ? `<div class="list glass">${files.map(f => fileRowP(f)).join('')}</div>` : `<button class="card glass" data-act="upload" data-target="visit" data-appt="${a.id}" style="width:100%; display:flex; flex-direction:column; align-items:center; gap:6px; padding:22px; border-style:dashed; border-color:rgba(11,110,121,.35)">${ic('upload',24)}<b>Upload a PDF or photo</b><span class="small muted">Lab reports, old prescriptions, scans</span></button>`}`;
}

function pChat(){
  const a = A(S.p.stack.at(-1).id); const d = DOC(a.doc); const key = 'p'+a.id;
  return `<div class="pnav"><button class="circle glass" data-act="pback" aria-label="Back">${ic('chevL',22,2.2)}</button>
    <span style="flex:1; display:flex; flex-direction:column; align-items:center">${av(d.ini,d.hue,34)}<b style="font-size:13px; margin-top:2px">${esc(d.name)}</b></span>
    <button class="circle glass" data-act="${a.mode==='online'&&a.status==='upcoming'?'joinmeet':'soon'}" data-id="${a.id}" aria-label="Video call">${ic('video',20)}</button></div>
  <p class="fine" style="text-align:center; margin:4px 20px 12px">Messages are linked to this appointment (${fmtDate(a.date)}). For emergencies, call 112.</p>
  <div class="thread">${chatHTML(a, 'patient')}</div>`;
}
function chatHTML(a, me){
  return (a.messages||[]).map(m => {
    if (m.from==='system') return `<div class="sysmsg">${esc(m.text)}</div>`;
    const f = m.fileId ? F(m.fileId) : null;
    return `<div class="bubble ${m.from===me?'me':'them'}">${m.text?esc(m.text):''}${f ? `<button class="filepill" data-act="viewfile" data-id="${f.id}">${ic('doc',18)}<span class="ellipsis">${esc(f.name)}</span></button>` : ''}<span class="time">${esc(m.time||'')}</span></div>`;
  }).join('') || `<div class="sysmsg">No messages yet — say hello.</div>`;
}

function pRx(){
  const a = A(S.p.stack.at(-1).id); const d = DOC(a.doc); const p = PAT(a.patient); const rx = a.rx;
  return `${pnav('Prescription', `<button class="circle glass" data-act="printrx" data-id="${a.id}" aria-label="Download PDF">${ic('download',20)}</button>`)}
  <section class="card glass-strong glass stack" style="gap:14px">
    <div class="between" style="align-items:flex-start"><span><b style="font-size:17px">${esc(d.name)}</b><br><span class="small muted">${esc(d.deg)}<br>Reg. ${esc(d.reg)}</span></span><span class="logo">${LOGO}</span></div>
    <div style="height:1px; background:var(--sep)"></div>
    <div class="between small"><span><span class="muted">Patient</span><br><b>${esc(p.name)}, ${p.age}${p.sex}</b></span><span style="text-align:right"><span class="muted">Date</span><br><b>${fmtDate(rx.sentAt)}</b></span></div>
    ${rx.dx ? `<div><span class="label-sm">Diagnosis</span><div style="font-weight:650; margin-top:4px">${esc(rx.dx)}</div></div>` : ''}
    ${rx.meds.length ? `<div class="stack" style="gap:8px"><span class="label-sm">Medicines</span>
      ${rx.meds.map((m,i) => `<div style="background:rgba(255,255,255,.7); border-radius:16px; padding:12px 14px"><div class="between"><b>${i+1}. ${esc(m.name)}</b><span class="badge b-tint">${esc(m.freq)}</span></div><div class="small muted" style="margin-top:4px">${esc(m.dose)} · ${esc(m.days)}${m.note?' · '+esc(m.note):''}</div></div>`).join('')}
      <p class="fine">1-0-1 means morning – afternoon – night. SOS means only when needed.</p></div>` : ''}
    ${rx.file ? `<button class="btn glassy" data-act="viewfile" data-id="${rx.file}">${ic('doc',18)} Open prescription PDF</button>` : ''}
    ${rx.advice ? `<div><span class="label-sm">Advice</span><p style="margin:4px 0 0; font-size:15px; line-height:1.5">${esc(rx.advice)}</p></div>` : ''}
    ${rx.followUp ? `<div class="small"><b>Follow-up:</b> in ${rx.followUp} days</div>` : ''}
  </section>
  <div class="stack" style="margin-top:14px"><button class="btn primary block" data-act="printrx" data-id="${a.id}">${ic('download',20)} Download PDF</button>
  <button class="btn glassy block" data-act="openchat" data-id="${a.id}">${ic('chat',18)} Ask the doctor a question</button></div>`;
}

function pVisits(){
  const list = myAppts().filter(a => S.p.visitsSeg==='upcoming' ? a.status==='upcoming' : a.status!=='upcoming').sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time) * (S.p.visitsSeg==='upcoming'?1:-1));
  return `<div class="lt-row"><h1 class="lt">Visits</h1></div>
  <div class="seg full" role="group" aria-label="Filter visits" style="margin-bottom:14px">${[['upcoming','Upcoming'],['past','Past']].map(([v,l]) => `<button aria-pressed="${S.p.visitsSeg===v}" data-act="pvseg" data-v="${v}">${l}</button>`).join('')}</div>
  <div class="stack">${list.length ? list.map(apptCardP).join('') : `<div class="card glass empty">${ic('cal',28)}<b style="color:var(--label)">Nothing here yet</b><button class="btn tinted sm" data-act="ptab" data-v="home">Find a doctor</button></div>`}</div>`;
}

function pRecords(){
  const up = upcomingMine()[0];
  const rxItems = myAppts().filter(a => a.rx).map(a => ({type:'rx', a}));
  const fileItems = S.files.filter(f => f.patient==='priya').map(f => ({type:'file', f}));
  let items = [...rxItems, ...fileItems];
  if (S.p.recFilter==='rx') items = items.filter(x => x.type==='rx' || x.f?.kind==='rx');
  if (S.p.recFilter==='lab') items = items.filter(x => x.f?.kind==='lab');
  if (S.p.recFilter==='mine') items = items.filter(x => x.f?.by==='patient');
  return `<div class="lt-row"><h1 class="lt">Records</h1><button class="btn primary sm" data-act="upload" data-target="records">${ic('upload',16)} Upload</button></div>
  <p class="fine" style="margin:-6px 4px 12px; font-size:13px">Your prescriptions and reports in one place. PDFs and photos are fine.</p>
  <div class="hscroll" style="margin-bottom:12px">${[['all','All'],['rx','Prescriptions'],['lab','Lab reports'],['mine','Uploaded by me']].map(([v,l]) => `<button class="chip ${S.p.recFilter===v?'on':''}" data-act="precf" data-v="${v}">${l}</button>`).join('')}</div>
  ${items.length ? `<div class="list glass">${items.map(x => x.type==='rx'
    ? `<button class="li" data-act="openrx" data-id="${x.a.id}"><span class="iconbox" style="background:var(--green-soft); color:var(--green)">${ic('pill',20)}</span><span class="grow"><span class="t ellipsis" style="display:block">Prescription — ${esc(x.a.rx.dx || 'PDF')}</span><span class="s">${esc(DOC(x.a.doc).name)} · ${fmtDate(x.a.rx.sentAt)}</span></span>${ic('chevR',18)}</button>`
    : fileRowP(x.f, (!x.f.appt && up) ? `<button class="btn tinted sm" data-act="sharefile" data-id="${x.f.id}" title="Share with ${esc(DOC(up.doc).name)}">Share</button>` : '')).join('')}</div>`
  : `<div class="card glass empty">${ic('folder',28)}<b style="color:var(--label)">No records in this view</b></div>`}`;
}

function pProfile(){
  const p = PAT('priya');
  const rows = [['person','Personal details','29 · Female'],['users','Family members','Add someone you book for'],['cal','Google account','Connected — calendar invites'],['shield','Privacy & consent','Who can see your records'],['gear','Language','English']];
  return `<div class="lt-row"><h1 class="lt">Profile</h1></div>
  <section class="card glass row" style="gap:14px">${av(p.ini,p.hue,64)}<span><b style="font-size:19px">${esc(p.name)}</b><br><span class="small muted">${esc(p.email)}</span></span></section>
  <div class="list glass" style="margin-top:14px">${rows.map(([i,t,s]) => `<button class="li" data-act="soon"><span class="iconbox" style="background:var(--tint-soft); color:var(--tint-2)">${ic(i,20)}</span><span class="grow"><span class="t" style="display:block">${t}</span><span class="s">${s}</span></span>${ic('chevR',18)}</button>`).join('')}</div>
  <button class="btn glassy block" style="margin-top:16px; color:var(--red)" data-act="resetdemo">Reset demo data</button>
  <p class="fine" style="margin:16px 6px">LavKare is a booking platform. Doctors are independent, registered practitioners verified by our team.</p>`;
}

function pSheet(){
  const sh = S.p.sheet; if (!sh) return '';
  if (sh.type==='emergency') return `<div class="sheet-wrap" data-act="closesheet" data-self="1"><div class="sheet glass" role="dialog" aria-modal="true" aria-label="Urgent care">
    <div class="grabber"></div>
    <div style="display:flex; flex-direction:column; align-items:center; text-align:center; gap:8px">
      <span style="width:64px; height:64px; border-radius:50%; background:var(--red-soft); color:var(--red); display:flex; align-items:center; justify-content:center">${ic('alert',32,2.2)}</span>
      <h2 style="margin:6px 0 0; font-size:22px; font-weight:800">This may need urgent care</h2>
      <p style="margin:0; color:var(--label2); font-size:15px; line-height:1.5">You mentioned <b>${esc(S.p.triage.red.join(', '))}</b>. Please don’t wait for an appointment. Call emergency services or go to the nearest emergency room.</p>
    </div>
    <div class="stack" style="margin-top:18px">
      <a class="btn block" href="tel:112" style="background:#D70015; color:#fff">${ic('phone',20)} Call 112</a>
      <button class="btn glassy block" data-act="soon">${ic('pin',18)} Nearest emergency rooms</button>
      <button class="link" data-act="ignorered" style="align-self:center">It’s not an emergency — continue</button>
    </div></div></div>`;
  if (sh.type==='confirm'){
    const d = DOC(S.p.docId);
    return `<div class="sheet-wrap" data-act="closesheet" data-self="1"><div class="sheet glass" role="dialog" aria-modal="true" aria-label="Confirm appointment">
    <div class="grabber"></div>
    <div class="between"><h2 style="margin:0; font-size:22px; font-weight:800">${S.p.reschedule?'Confirm new time':'Confirm appointment'}</h2><button class="circle glass" data-act="closesheet" aria-label="Close">${ic('x',18)}</button></div>
    <div class="list" style="background:rgba(255,255,255,.6); margin-top:14px">
      <div class="li">${av(d.ini,d.hue,40)}<span class="grow"><span class="t">${esc(d.name)}</span><span class="s" style="display:block">${esc(d.spec)}</span></span></div>
      <div class="li"><span class="iconbox" style="background:var(--tint-soft); color:var(--tint-2)">${ic('cal',20)}</span><span class="grow"><span class="t">${fmtLong(S.p.date)}</span><span class="s" style="display:block">${fmtTime(S.p.slot)}</span></span></div>
      <div class="li"><span class="iconbox" style="background:var(--tint-soft); color:var(--tint-2)">${ic(S.p.bookMode==='online'?'video':'pin',20)}</span><span class="grow"><span class="t">${S.p.bookMode==='online'?'Video consult on Google Meet':'In clinic'}</span><span class="s" style="display:block">${S.p.bookMode==='online'?'Link sent after booking':esc(d.clinic)}</span></span></div>
      <div class="li"><span class="iconbox" style="background:var(--tint-soft); color:var(--tint-2)">${ic('card',20)}</span><span class="grow"><span class="t">₹${d.fee} consultation fee</span><span class="s" style="display:block">Pay the doctor directly</span></span></div>
    </div>
    ${S.p.reschedule ? '' : `<div class="between" style="margin-top:14px; gap:14px"><span class="small"><b>Share my description</b><br><span class="muted">So the doctor can prepare</span></span><label class="switch"><input type="checkbox" data-bind="p.shareNote" ${S.p.shareNote?'checked':''} aria-label="Share my description with the doctor"><span></span></label></div>`}
    ${S.p.bookMode==='online' && !S.p.reschedule ? `<label class="row small" style="margin-top:14px; align-items:flex-start; gap:10px"><input type="checkbox" data-bind="p.consent" data-rerender ${S.p.consent?'checked':''} style="width:22px; height:22px; margin:0; accent-color:var(--tint)"><span>I agree to a teleconsultation with ${esc(d.name)} and accept LavKare’s terms and privacy policy.</span></label>` : ''}
    <button class="btn primary block" style="margin-top:18px" data-act="confirmbook" ${S.p.bookMode==='online' && !S.p.consent && !S.p.reschedule ? 'disabled' : ''}>${S.p.reschedule?'Move appointment':'Confirm booking'}</button>
    <p class="fine" style="text-align:center; margin-top:10px">We’ll add it to your Google Calendar and the doctor’s.</p>
    </div></div>`;
  }
  return '';
}

function renderPatient(){
  const el = $('#pScreen'); const top = S.p.stack.at(-1); const scr = top ? top.s : S.p.tab;
  const key = top ? JSON.stringify(top) : S.p.tab;
  const prev = el.querySelector('.pscroll'); const prevTop = prev ? prev.scrollTop : 0; const sameKey = el.dataset.key===key;
  const body = ({home:pHome, matches:pMatches, doctor:pDoctor, booked:pBooked, visit:pVisit, chat:pChat, rx:pRx, visits:pVisits, records:pRecords, profile:pProfile}[scr])();
  let bottom = '';
  if (!top){
    const todo = pendingTests().length;
    bottom = `<nav class="tabbar glass" aria-label="Tabs">${[['home','home','Home'],['visits','cal','Visits'],['records','folder','Records'],['profile','person','Profile']].map(([v,i,l]) =>
      `<button class="tab" data-act="ptab" data-v="${v}" ${S.p.tab===v?'aria-current="page"':''}>${ic(i,24)}${l}${v==='records'&&todo?`<span class="dot" aria-label="${todo} pending">${todo}</span>`:''}</button>`).join('')}</nav>`;
  } else if (scr==='doctor'){
    const d = DOC(S.p.docId);
    bottom = `<div class="bottombar glass"><span style="flex:1; min-width:0"><b>₹${d.fee}</b><br><span class="small muted ellipsis">${S.p.slot ? fmtDate(S.p.date)+', '+fmtTime(S.p.slot) : 'Pick a time'}</span></span><button class="btn primary" data-act="pbook" ${S.p.slot?'':'disabled'} style="min-height:50px; padding:0 24px">${S.p.reschedule?'Move here':'Book'}</button></div>`;
  } else if (scr==='chat'){
    const a = A(top.id); const k = 'p'+a.id;
    bottom = !canMessage(a) ? `<div class="composer glass" style="padding:12px 16px"><span class="small muted" style="line-height:1.4">${ic('clock',15)} You can message ${esc(DOC(a.doc).name)} after your first visit is complete.</span></div>` : `<div class="composer glass"><button class="circle" style="border:0; background:rgba(120,120,128,.14)" data-act="upload" data-target="chat" data-by="patient" data-appt="${a.id}" aria-label="Attach a file">${ic('clip',20)}</button>
      <input id="chat-patient" placeholder="Message" value="${esc(S.chat[k]||'')}" data-bind="chat.${k}" data-enter="sendchat" data-side="patient" data-appt="${a.id}" aria-label="Message">
      <button class="circle" style="border:0; background:var(--tint); color:#fff" data-act="sendchat" data-side="patient" data-appt="${a.id}" aria-label="Send">${ic('send',20,2.4)}</button></div>`;
  }
  el.innerHTML = statusBar() + `<div class="pscroll ${scr==='chat'?'chatpad':''}">${body}</div>` + bottom + pSheet() + '<div class="homebar"></div>';
  const sc = el.querySelector('.pscroll');
  if (scr==='chat') sc.scrollTop = sc.scrollHeight; else if (sameKey) sc.scrollTop = prevTop;
  el.dataset.key = key;
}

/* =========================================================
   DOCTOR APP (mobile)
   ========================================================= */
function getDraft(id){
  const a = A(id);
  if (!S.d.drafts[id]) S.d.drafts[id] = a.rx && a.rx.meds.length ? JSON.parse(JSON.stringify({dx:a.rx.dx, meds:a.rx.meds, advice:a.rx.advice, followUp:a.rx.followUp}))
    : {dx:'', meds:[{name:'', dose:'1 tablet', freq:'1-0-1', days:'5 days', note:'After food'}], advice:'', followUp:'5'};
  return S.d.drafts[id];
}
const gLogo = (s=26) => `<svg width="${s}" height="${s}" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.8 6C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.8-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.8 6C6.6 42.6 14.6 48 24 48z"/></svg>`;
const dAppts = () => S.appts.filter(a => a.doc===S.d.doc && a.status!=='cancelled').sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time));
const needsReply = a => { const m = (a.messages||[]).filter(x => x.from!=='system'); return m.length && m.at(-1).from==='patient'; };
const dnav = (title, right='') => `<div class="pnav"><button class="circle glass" data-act="dback" aria-label="Back">${ic('chevL',22,2.2)}</button><h2>${title}</h2>${right || '<span class="spacer"></span>'}</div>`;
const tparts = t => fmtTime(t).split(' ');

function dApptCard(a){
  const p = PAT(a.patient); const nf = S.files.filter(f => f.appt===a.id && f.by==='patient').length; const [hm, ap] = tparts(a.time);
  return `<button class="card glass" data-act="dopen" data-s="appt" data-id="${a.id}" style="display:flex; gap:12px; align-items:center; width:100%; text-align:left; padding:14px">
    <span style="width:56px; flex:none; text-align:center; border-right:1px solid var(--sep); padding-right:10px"><b style="font-size:17px; display:block">${hm}</b><span class="small muted">${a.date===todayISO ? ap : fmtDate(a.date).replace(/,.*/, '')}</span></span>
    <span style="flex:1; min-width:0">
      <span class="row" style="gap:6px"><b class="ellipsis" style="font-size:16px">${esc(p.name)}</b><span class="muted" style="display:inline-flex">${ic(a.mode==='online'?'video':'pin',16)}</span></span>
      <span class="small muted ellipsis" style="display:block; margin-top:2px">${esc(a.note || 'No description shared')}</span>
      <span class="row" style="gap:6px; margin-top:7px; flex-wrap:wrap">${a.token && a.date===todayISO ? `<span class="badge b-grey">Token ${a.token}</span>` : ""}${a.source==='walkin' ? '<span class="badge b-amber">Walk-in</span>' : ''}${a.qs==='now' ? '<span class="badge b-tint">With you</span>' : a.qs==='arrived' ? '<span class="badge b-green">Waiting</span>' : statusBadge(a.status)}${needsReply(a) ? '<span class="badge b-amber">New message</span>' : ''}${nf ? `<span class="badge b-grey">${nf} file${nf>1?'s':''}</span>` : ''}</span>
    </span>${ic('chevR',18)}</button>`;
}

function dToday(){
  const doc = DOC(S.d.doc); const all = dAppts();
  const today = all.filter(a => a.date===todayISO); const later = all.filter(a => a.date>todayISO);
  const next = today.find(a => a.status==='upcoming');
  const reports = S.files.filter(f => f.by==='patient' && all.some(a => a.id===f.appt)).length;
  return `<div class="lt-row"><div><div class="eyebrow">${greet()}, Dr. ${esc(firstName(doc))}</div><h1 class="lt">Today</h1></div>
    <button class="circle glass" data-act="dtabbar" data-v="profile" aria-label="Your profile" style="font-weight:750; font-size:14px">${esc(doc.ini)}</button></div>
  <div class="row small" style="gap:6px; margin:-6px 4px 14px; color:var(--green); font-weight:650">${ic('cal',16)} Synced with Google Calendar</div>
  <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:10px">
    ${[[today.length,'Today'],[today.filter(a=>a.mode==='online').length,'Video'],[reports,'Reports']].map(([n,l]) => `<div class="stat glass" style="padding:12px 14px; border-radius:20px"><div class="n" style="font-size:24px">${n}</div><div class="l">${l}</div></div>`).join('')}
  </div>
  ${(() => { const nowQ = qNow(doc.id); const nxQ = qNext(doc.id);
    const P_ = x => `<div class="row">${av(PAT(x.patient).ini, PAT(x.patient).hue, 44)}<span style="flex:1; min-width:0"><b style="font-size:17px">${esc(PAT(x.patient).name)}</b><br><span class="small ellipsis" style="opacity:.9; display:block">${esc(x.note || '')}</span></span></div>`;
    const W = 'background:#fff; color:var(--tint-2)', G = 'background:rgba(255,255,255,.22); color:#fff';
    if (nowQ && nowQ.mode==='online') return `<section class="card glass searchcard stack" style="margin-top:14px; gap:10px">
      <span class="small" style="font-weight:700; opacity:.9">ON VIDEO CALL · TOKEN ${nowQ.token}</span>${P_(nowQ)}
      <div style="display:grid; grid-template-columns:1fr 1.3fr; gap:8px"><button class="btn" style="${G}" data-act="joinmeet" data-id="${nowQ.id}">${ic('video',18)} Meet</button><button class="btn" style="${W}" data-act="dendcall" data-id="${nowQ.id}">Ended early · done</button></div>
      <span class="small" style="opacity:.9">${ic('clock',14)} Completes automatically at ${clock(slotEnd(nowQ))}, when the ${S.avail.slot}-min slot ends.</span></section>`;
    if (nowQ) return `<section class="card glass searchcard stack" style="margin-top:14px; gap:10px">
      <span class="small" style="font-weight:700; opacity:.9">WITH YOU NOW · TOKEN ${nowQ.token}</span>${P_(nowQ)}
      <div class="two"><button class="btn" style="${G}" data-act="dopen" data-s="appt" data-id="${nowQ.id}">Open</button><button class="btn" style="${W}" data-act="dcomplete" data-id="${nowQ.id}">${ic('check',18)} Mark done</button></div>
      <span class="small" style="opacity:.9">Your front desk sends in the next patient${nxQ ? ` (token ${nxQ.token})` : ''}.</span></section>`;
    if (nxQ) return `<section class="card glass searchcard stack" style="margin-top:14px; gap:10px">
      <span class="small" style="font-weight:700; opacity:.9">NEXT · TOKEN ${nxQ.token}${nxQ.mode==='online' ? ' · VIDEO' : ''}</span>${P_(nxQ)}
      ${nxQ.mode==='online' ? `<div class="two"><button class="btn" style="${W}" data-act="dstartvideo" data-id="${nxQ.id}">${ic('video',18)} Start call</button><button class="btn" style="${G}" data-act="dopen" data-s="appt" data-id="${nxQ.id}">Open</button></div>`
        : `<span class="small" style="opacity:.9">${nxQ.qs==='arrived' ? 'Waiting at the clinic' : 'Not arrived yet'} — your front desk will send them in.</span>`}</section>`;
    return ''; })()}
  <h2 class="sec-title">Schedule</h2>
  <div class="stack">${today.length ? today.map(dApptCard).join('') : `<div class="card glass empty" style="padding:24px">${ic('cal',26)}<span>No appointments today</span></div>`}</div>
  ${later.length ? `<h2 class="sec-title">Coming up</h2><div class="stack">${later.map(dApptCard).join('')}</div>` : ''}`;
}

function dAppt(a){
  const p = PAT(a.patient); const files = S.files.filter(f => f.appt===a.id && f.by==='patient');
  const msgs = (a.messages||[]).filter(m => m.from!=='system').length;
  const tiles = [
    ['rx','pill','Prescription', a.rx ? 'Sent ✓' : 'Write', a.rx ? 'var(--green)' : 'var(--tint-2)'],
    ['tests','flask','Tests', (a.tests||[]).length ? `${a.tests.filter(t=>t.status==='uploaded').length}/${a.tests.length} results in` : 'Suggest', 'var(--tint-2)'],
    ['chat','chat','Chat', needsReply(a) ? 'New message' : msgs ? msgs+' messages' : 'Start', needsReply(a) ? 'var(--amber)' : 'var(--tint-2)'],
    ['records','doc','Records', files.length ? files.length+' shared' : 'None yet', 'var(--tint-2)'],
  ];
  return `${dnav('Appointment')}
  <section class="card glass stack">
    <div class="row">${av(p.ini,p.hue,54)}<span style="flex:1; min-width:0"><b style="font-size:18px">${esc(p.name)}</b><br><span class="small muted">${p.age} · ${p.sex==='F'?'Female':'Male'}</span></span>${statusBadge(a.status)}</div>
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px">
      <div style="background:rgba(255,255,255,.6); border-radius:16px; padding:10px 12px"><span class="small muted">When</span><br><b>${fmtDate(a.date)}, ${fmtTime(a.time)}</b></div>
      <div style="background:rgba(255,255,255,.6); border-radius:16px; padding:10px 12px"><span class="small muted">Where</span><br><b>${a.mode==='online'?'Google Meet':'In clinic'}</b></div>
    </div>
    ${a.status==='upcoming' ? `<div style="display:grid; grid-template-columns:${a.mode==='online'?'1.4fr 1fr':'1fr'}; gap:8px">
      ${a.mode==='online' ? `<button class="btn primary" data-act="joinmeet" data-id="${a.id}">${ic('video',18)} Join Meet</button>` : ''}
      <button class="btn glassy" data-act="dcomplete" data-id="${a.id}">${ic('check',18)} Mark done</button></div>` : ''}
  </section>
  <h2 class="sec-title">Patient’s note</h2>
  <div class="card glass" style="font-size:15px; line-height:1.5; color:var(--label2)">“${esc(a.note || 'Not shared')}”</div>
  <h2 class="sec-title">Actions</h2>
  <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px">
    ${tiles.map(([s,i,l,sub,c]) => `<button class="card glass" data-act="dopen" data-s="${s}" data-id="${a.id}" style="display:flex; flex-direction:column; align-items:flex-start; gap:10px; text-align:left; min-height:104px">
      <span class="iconbox" style="background:var(--tint-soft); color:var(--tint-2)">${ic(i,20)}</span>
      <span><b style="display:block; font-size:16px">${l}</b><span class="small" style="color:${c}; font-weight:650">${sub}</span></span></button>`).join('')}
  </div>`;
}

function dRxScreen(a){
  const p = PAT(a.patient);
  if (a.rx && !S.d.rxEdit[a.id]){
    const rx = a.rx;
    return `${dnav('Prescription')}
    <span class="badge b-green" style="margin:0 4px 12px">${ic('check',14,2.4)} Sent to ${esc(p.name.split(' ')[0])} · ${fmtDate(rx.sentAt)}</span>
    <section class="card glass stack" style="gap:12px">
      ${rx.dx ? `<div><span class="label-sm">Diagnosis</span><div style="font-weight:650; margin-top:4px">${esc(rx.dx)}</div></div>` : ''}
      ${rx.meds.map((m,i) => `<div style="background:rgba(255,255,255,.7); border-radius:16px; padding:12px 14px"><div class="between"><b>${i+1}. ${esc(m.name)}</b><span class="badge b-tint">${esc(m.freq)}</span></div><div class="small muted" style="margin-top:4px">${esc(m.dose)} · ${esc(m.days)}${m.note?' · '+esc(m.note):''}</div></div>`).join('')}
      ${rx.file ? `<button class="btn glassy" data-act="viewfile" data-id="${rx.file}">${ic('doc',18)} Uploaded prescription PDF</button>` : ''}
      ${rx.advice ? `<div><span class="label-sm">Advice</span><p style="margin:4px 0 0; line-height:1.5">${esc(rx.advice)}</p></div>` : ''}
      ${rx.followUp ? `<div class="small"><b>Follow-up:</b> in ${rx.followUp} days</div>` : ''}
    </section>
    <div class="stack" style="margin-top:14px"><button class="btn glassy block" data-act="printrx" data-id="${a.id}">${ic('download',18)} Download PDF</button><button class="btn tinted block" data-act="rxedit" data-id="${a.id}">Edit & resend</button></div>`;
  }
  const dr = getDraft(a.id); const base = `d.drafts.${a.id}`;
  return `${dnav('Prescription')}
  <p class="small muted" style="margin:0 4px 12px">For ${esc(p.name)}, ${p.age}${p.sex}</p>
  <div class="stack">
    <label class="fl">Diagnosis / notes<input class="field" data-bind="${base}.dx" value="${esc(dr.dx)}" placeholder="e.g. Acute pharyngitis"></label>
    <div class="between" style="margin-top:4px"><span class="label-sm">Medicines</span><button class="link" data-act="addmed" data-id="${a.id}">${ic('plus',14,2.4)} Add</button></div>
    ${dr.meds.map((m,i) => `<div class="card glass stack" style="gap:8px; padding:12px">
      <div class="row" style="gap:8px"><input class="field" aria-label="Medicine name and strength" placeholder="Medicine & strength" data-bind="${base}.meds.${i}.name" value="${esc(m.name)}"><button class="circle glass" style="width:40px; height:40px" data-act="rmmed" data-id="${a.id}" data-i="${i}" aria-label="Remove medicine">${ic('trash',17)}</button></div>
      <div class="two"><input class="field" aria-label="Dose" placeholder="Dose" data-bind="${base}.meds.${i}.dose" value="${esc(m.dose)}"><select class="field" aria-label="When to take" data-bind="${base}.meds.${i}.freq">${FREQS.map(f => `<option ${m.freq===f?'selected':''}>${f}</option>`).join('')}</select></div>
      <div class="two"><input class="field" aria-label="Duration" placeholder="Duration" data-bind="${base}.meds.${i}.days" value="${esc(m.days)}"><input class="field" aria-label="Instructions" placeholder="e.g. After food" data-bind="${base}.meds.${i}.note" value="${esc(m.note)}"></div>
    </div>`).join('')}
    <label class="fl">Advice<textarea class="field" rows="3" data-bind="${base}.advice" placeholder="Diet, rest, warning signs">${esc(dr.advice)}</textarea></label>
    <span class="label-sm">Follow-up</span>
    <div class="chips">${[['','None'],['3','3 days'],['5','5 days'],['7','1 week'],['14','2 weeks']].map(([v,l]) => `<button class="chip ${dr.followUp===v?'on':''}" data-act="rxfu" data-id="${a.id}" data-v="${v}">${l}</button>`).join('')}</div>
    <button class="btn glassy" data-act="upload" data-target="rx-pdf" data-by="doctor" data-appt="${a.id}" style="margin-top:6px">${ic('upload',18)} Upload a prescription PDF instead</button>
  </div>`;
}

function dTestsScreen(a){
  const sel = S.d.testSel[a.id] ||= {}; const already = (a.tests||[]).map(t => t.name);
  return `${dnav('Tests')}
  ${(a.tests||[]).length ? `<span class="label-sm" style="margin:0 4px">Already suggested</span><div class="list glass" style="margin:8px 0 16px">${a.tests.map(t => `<div class="li"><span class="iconbox" style="background:${t.status==='uploaded'?'var(--green-soft)':'var(--amber-soft)'}; color:${t.status==='uploaded'?'var(--green)':'var(--amber)'}">${ic('flask',20)}</span><span class="grow"><span class="t" style="display:block">${esc(t.name)}</span><span class="s">${t.status==='uploaded'?'Result uploaded':'Waiting for patient'}</span></span>${t.status==='uploaded'?`<button class="circle glass" data-act="viewfile" data-id="${t.fileId}" aria-label="View result">${ic('eye',18)}</button>`:''}</div>`).join('')}</div>` : ''}
  <span class="label-sm" style="margin:0 4px">Pick tests to suggest</span>
  <div class="chips" style="margin:8px 0 12px">${COMMON_TESTS.filter(t => !already.includes(t)).map(t => `<button class="chip ${sel[t]?'on':''}" data-act="toggletest" data-id="${a.id}" data-v="${esc(t)}" aria-pressed="${!!sel[t]}">${esc(t)}</button>`).join('')}
    ${Object.keys(sel).filter(t => !COMMON_TESTS.includes(t) && sel[t]).map(t => `<button class="chip on" data-act="toggletest" data-id="${a.id}" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>
  <div class="row" style="gap:8px"><input class="field" placeholder="Another test" data-bind="d.customTest" value="${esc(S.d.customTest)}" data-enter="addcustomtest" data-id="${a.id}" aria-label="Custom test name"><button class="btn glassy" data-act="addcustomtest" data-id="${a.id}">Add</button></div>
  <label class="fl" style="margin-top:12px">Note for the patient<input class="field" data-bind="d.testNote.${a.id}" value="${esc(S.d.testNote[a.id] ?? 'Fasting not needed. Upload the PDF reports here when ready.')}"></label>`;
}

function dChat(a){
  const p = PAT(a.patient);
  return `<div class="pnav"><button class="circle glass" data-act="dback" aria-label="Back">${ic('chevL',22,2.2)}</button>
    <span style="flex:1; display:flex; flex-direction:column; align-items:center">${av(p.ini,p.hue,34)}<b style="font-size:13px; margin-top:2px">${esc(p.name)}</b></span>
    <button class="circle glass" data-act="${a.mode==='online'&&a.status==='upcoming'?'joinmeet':'soon'}" data-id="${a.id}" aria-label="Video call">${ic('video',20)}</button></div>
  <div class="thread" style="margin-top:8px">${chatHTML(a,'doctor')}</div>
  <div class="hscroll" style="margin-top:14px">${['Please upload your latest reports.','I’ve sent your prescription.','Join the call when you’re ready.','Rest well and stay hydrated.'].map(q => `<button class="chip" data-act="quickreply" data-appt="${a.id}" data-v="${esc(q)}">${esc(q)}</button>`).join('')}</div>`;
}

function dRecords(a){
  const files = S.files.filter(f => f.appt===a.id);
  const earlier = S.files.filter(f => f.patient===a.patient && f.appt && f.appt!==a.id && A(f.appt)?.doc===a.doc);
  const row = f => `<div class="li"><span class="iconbox" style="background:var(--tint-soft); color:var(--tint-2)">${ic('doc',20)}</span><span class="grow"><span class="t ellipsis" style="display:block">${esc(f.name)}</span><span class="s">${f.by==='doctor'?'From you':'From patient'} · ${fmtDate(f.date)} · ${fmtSize(f.size)}</span></span><button class="circle glass" data-act="viewfile" data-id="${f.id}" aria-label="Open ${esc(f.name)}">${ic('eye',18)}</button></div>`;
  return `${dnav('Records')}
  ${files.length ? `<div class="list glass">${files.map(row).join('')}</div>` : `<div class="card glass empty">${ic('folder',28)}<span>Nothing shared for this visit yet.</span><button class="btn tinted sm" data-act="quickreply" data-appt="${a.id}" data-v="Please upload your latest reports.">Ask patient to upload</button></div>`}
  ${earlier.length ? `<h2 class="sec-title">Earlier visits</h2><div class="list glass">${earlier.map(row).join('')}</div>` : ''}`;
}

function dMessages(){
  const convos = dAppts().filter(a => (a.messages||[]).some(m => m.from!=='system')).sort((a,b) => (needsReply(b)?1:0)-(needsReply(a)?1:0));
  return `<div class="lt-row"><h1 class="lt">Messages</h1></div>
  ${convos.length ? `<div class="list glass">${convos.map(a => { const p = PAT(a.patient); const last = a.messages.filter(m => m.from!=='system').at(-1);
    return `<button class="li" data-act="dopen" data-s="chat" data-id="${a.id}">${av(p.ini,p.hue,46)}<span class="grow"><span class="between"><span class="t">${esc(p.name)}</span><span class="s">${esc(last.time||'')}</span></span><span class="s ellipsis" style="display:block; ${needsReply(a)?'color:var(--label); font-weight:650':''}">${last.from==='doctor'?'You: ':''}${last.fileId?'📎 '+esc(F(last.fileId)?.name||'File'):esc(last.text)}</span></span>${needsReply(a)?'<span style="width:10px; height:10px; border-radius:5px; background:var(--tint); flex:none" aria-label="Unread"></span>':''}</button>`; }).join('')}</div>`
  : `<div class="card glass empty">${ic('chat',28)}<span>No conversations yet</span></div>`}`;
}

const TIME_OPTS = Array.from({length:33}, (_,i) => { const m = 6*60 + i*30; return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'); });
const shortT = t => fmtTime(t).replace(':00','');
function dHours(){
  const av_ = S.avail; const doc = DOC(S.d.doc);
  return `<div class="lt-row"><h1 class="lt">Hours</h1></div>
  <section class="card glass row" style="gap:12px">
    <span class="iconbox" style="width:46px; height:46px; border-radius:14px; background:#fff">${gLogo()}</span>
    <span style="flex:1; min-width:0"><b>Google Calendar</b><br><span class="small muted ellipsis" style="display:block">${esc(doc.email||'')}</span></span><span class="badge b-green">Connected</span>
  </section>
  <p class="fine" style="margin:8px 6px 0; font-size:13px">Patients can book inside these time slots. Busy times on your calendar are blocked automatically.</p>
  <h2 class="sec-title">Weekly time slots</h2>
  <div class="list glass">${Object.entries(av_.days).map(([day,o]) => `
    <div style="padding:12px 14px; border-bottom:1px solid var(--sep)">
      <div class="between"><b style="font-size:16px">${day}</b>
        <label class="switch"><input type="checkbox" data-bind="avail.days.${day}.on" data-rerender ${o.on?'checked':''} aria-label="Available on ${day}"><span></span></label></div>
      ${o.on ? `<div class="chips" style="margin-top:10px">
          ${o.ranges.map((r,i) => `<span class="chip" style="background:var(--tint-soft); color:var(--tint-2); border-color:transparent; padding-right:4px">${shortT(r[0])} – ${shortT(r[1])}
            <button class="circle" style="width:26px; height:26px; border:0; background:rgba(255,255,255,.7)" data-act="slotrm" data-day="${day}" data-i="${i}" aria-label="Remove ${shortT(r[0])} to ${shortT(r[1])} on ${day}">${ic('x',13,2.6)}</button></span>`).join('')}
          <button class="chip" data-act="slotadd" data-day="${day}">${ic('plus',14,2.4)} Add slot</button></div>`
        : `<p class="small muted" style="margin:6px 0 0">Not available</p>`}
    </div>`).join('')}</div>
  <h2 class="sec-title">Appointment length</h2>
  <div class="seg full">${['15','20','30','45'].map(v => `<button aria-pressed="${av_.slot===v}" data-act="availslot" data-v="${v}">${v} min</button>`).join('')}</div>
  <div class="two" style="margin-top:14px">
    <label class="fl">Gap between visits<select class="field" data-bind="avail.buffer">${['0','5','10','15'].map(v => `<option value="${v}" ${av_.buffer===v?'selected':''}>${v} min</option>`).join('')}</select></label>
    <label class="fl">Book ahead up to<select class="field" data-bind="avail.window">${['7','14','30'].map(v => `<option value="${v}" ${av_.window===v?'selected':''}>${v} days</option>`).join('')}</select></label>
  </div>
  <button class="btn primary block" style="margin-top:18px" data-act="saved">Save</button>`;
}
function dSheet(){
  const sh = S.d.sheet; if (!sh) return '';
  const dr = S.d.slotDraft;
  return `<div class="sheet-wrap" data-act="dclosesheet" data-self="1"><div class="sheet glass" role="dialog" aria-modal="true" aria-label="Add time slot">
    <div class="grabber"></div>
    <div class="between"><h2 style="margin:0; font-size:22px; font-weight:800">Add slot · ${sh.day}</h2><button class="circle glass" data-act="dclosesheet" aria-label="Close">${ic('x',18)}</button></div>
    <p class="label-sm" style="margin:16px 0 8px">Quick pick</p>
    <div class="chips">${[['09:00','13:00','Morning'],['14:00','17:00','Afternoon'],['17:00','20:00','Evening'],['09:00','18:00','Full day']].map(([a,b,l]) => `<button class="chip ${dr.s===a&&dr.e===b?'on':''}" data-act="slotpreset" data-s="${a}" data-e="${b}">${l} · ${shortT(a)}–${shortT(b)}</button>`).join('')}</div>
    <div class="two" style="margin-top:16px">
      <label class="fl">From<select class="field" data-bind="d.slotDraft.s" data-rerender>${TIME_OPTS.map(t => `<option value="${t}" ${dr.s===t?'selected':''}>${fmtTime(t)}</option>`).join('')}</select></label>
      <label class="fl">To<select class="field" data-bind="d.slotDraft.e" data-rerender>${TIME_OPTS.map(t => `<option value="${t}" ${dr.e===t?'selected':''}>${fmtTime(t)}</option>`).join('')}</select></label>
    </div>
    <div class="between" style="margin-top:16px"><span class="small"><b>Add to every working day</b><br><span class="muted">Same slot on all days you’re available</span></span>
      <label class="switch"><input type="checkbox" data-bind="d.slotDraft.all" ${dr.all?'checked':''} aria-label="Add to every working day"><span></span></label></div>
    <button class="btn primary block" style="margin-top:20px" data-act="slotsave">Add ${shortT(dr.s)} – ${shortT(dr.e)}</button>
  </div></div>`;
}
function dProfile(){
  const doc = DOC(S.d.doc);
  return `<div class="lt-row"><h1 class="lt">Profile</h1></div>
  <section class="card glass" style="display:flex; flex-direction:column; align-items:center; text-align:center; gap:6px; padding-top:20px">
    ${av(doc.ini,doc.hue,76)}
    <div class="row" style="gap:6px; margin-top:4px"><b style="font-size:20px">${esc(doc.name)}</b>${verified(18)}</div>
    <span class="small muted">${esc(doc.spec)} · ${esc(doc.deg)}</span>
    <span class="badge b-green" style="margin-top:4px">${ic('shield',14)} Verified · ${esc(doc.reg)}</span>
    <div style="display:grid; grid-template-columns:repeat(3,1fr); width:100%; gap:8px; margin-top:10px">
      ${[['★ '+doc.rating,'Rating'],[doc.reviews,'Reviews'],['₹'+doc.fee,'Fee']].map(([n,l]) => `<div style="background:rgba(255,255,255,.55); border-radius:16px; padding:10px 4px"><b style="font-size:16px">${n}</b><div class="small muted">${l}</div></div>`).join('')}
    </div>
  </section>
  <div class="list glass" style="margin-top:14px">
    ${[['person','Edit public profile','Photo, about, languages, clinic','soon'],['users','Front desk code','Link your clinic assistant','fdcode'],['card','Subscription','Billing not live yet','sub'],['sparkle','Onboarding preview','What a new doctor sees','onboard'],['clock','Hours & calendar','Google Calendar connected','hours']].map(([i,t,s,go]) =>
      `<button class="li" ${go==='soon'?'data-act="soon"':go==='hours'?'data-act="dtabbar" data-v="hours"':`data-act="dopen" data-s="${go}"`}><span class="iconbox" style="background:var(--tint-soft); color:var(--tint-2)">${ic(i,20)}</span><span class="grow"><span class="t" style="display:block">${t}</span><span class="s">${s}</span></span>${ic('chevR',18)}</button>`).join('')}
  </div>
  <label class="fl" style="margin:16px 4px 0">Demo: signed in as
    <select class="field" data-act-change="switchdoc">${DOCTORS.map(d => `<option value="${d.id}" ${d.id===doc.id?'selected':''}>${esc(d.name)} · ${esc(d.spec)}</option>`).join('')}</select></label>
  <button class="btn glassy block" style="margin-top:16px; color:var(--red)" data-act="resetdemo">Reset demo data</button>`;
}

function dSub(){
  return `${dnav('Subscription')}
  <section class="card glass stack" style="padding:20px">
    <span class="badge b-amber" style="align-self:flex-start">Billing not live yet</span>
    <div style="font-size:22px; font-weight:800">[PLAN NAME]</div>
    <div style="font-size:17px; font-weight:700; color:var(--tint-2)">₹[PRICE] / month</div>
    <p class="muted" style="margin:0; line-height:1.5">One flat monthly fee. No commission on appointments; patients pay you directly.</p>
    <div class="stack" style="gap:8px">${['Unlimited bookings & patient chat','Google Calendar + Meet on every booking','Digital prescriptions & test requests','Patient record sharing (PDFs, photos)','Verified badge on your profile'].map(t => `<div class="row small" style="gap:10px"><span style="color:var(--green)">${ic('check',18,2.4)}</span>${t}</div>`).join('')}</div>
    <button class="btn primary block" disabled>Payments coming soon</button>
  </section>`;
}

const OB_STEPS = ['Profile','Registration','Practice & fee','Calendar','Review'];
function dOnboard(){
  const o = S.ob;
  if (o.submitted) return `${dnav('Onboarding')}
    <div class="card glass empty" style="padding:36px 20px"><span style="width:72px; height:72px; border-radius:50%; background:var(--green-soft); color:var(--green); display:flex; align-items:center; justify-content:center; animation:pop .5s">${ic('check',36,2.6)}</span>
    <b style="color:var(--label); font-size:19px">Submitted for verification</b><span style="line-height:1.5">We check your registration with ${esc(o.council)}, usually within a day. Your profile goes live once approved.</span>
    <span class="small" style="margin-top:6px">The LavKare team will review it.</span><button class="link" data-act="obreset">Restart preview</button></div>`;
  const F_ = [
    () => `<label class="fl">Full name<input class="field" data-bind="ob.name" value="${esc(o.name)}"></label>
      <label class="fl">Specialty<select class="field" data-bind="ob.spec">${[...new Set(DOCTORS.map(d=>d.spec)),'Cardiologist','Neurologist','Dentist','Ophthalmologist'].map(s => `<option ${o.spec===s?'selected':''}>${s}</option>`).join('')}</select></label>
      <label class="fl">Qualifications<input class="field" data-bind="ob.deg" value="${esc(o.deg)}"></label>
      <div class="two"><label class="fl">Experience (yrs)<input class="field" type="number" min="0" data-bind="ob.years" value="${esc(o.years)}"></label><label class="fl">Languages<input class="field" data-bind="ob.langs" value="${esc(o.langs)}"></label></div>
      <button class="btn glassy" data-act="soon">${ic('upload',18)} Add profile photo</button>`,
    () => `<p class="small muted" style="margin:0; line-height:1.5">We verify every doctor against the medical council register before the profile goes live.</p>
      <label class="fl">Registration number<input class="field" data-bind="ob.reg" value="${esc(o.reg)}" placeholder="As printed on your certificate"></label>
      <label class="fl">Medical council<select class="field" data-bind="ob.council">${['Delhi Medical Council','Karnataka Medical Council','Maharashtra Medical Council','Tamil Nadu Medical Council','West Bengal Medical Council','Telangana State Medical Council','National Medical Commission'].map(c => `<option ${o.council===c?'selected':''}>${c}</option>`).join('')}</select></label>
      <label class="fl">Year of registration<input class="field" type="number" data-bind="ob.regYear" value="${esc(o.regYear)}"></label>
      <button class="btn ${o.certUploaded?'tinted':'glassy'}" data-act="obcert">${ic(o.certUploaded?'check':'upload',18)} ${o.certUploaded?'Registration_certificate.pdf':'Upload certificate (PDF or photo)'}</button>`,
    () => `<div class="list" style="background:rgba(255,255,255,.6)">
        <div class="li"><span class="grow t">Video consults (Meet)</span><label class="switch"><input type="checkbox" data-bind="ob.online" ${o.online?'checked':''} aria-label="Video consults"><span></span></label></div>
        <div class="li"><span class="grow t">In-clinic visits</span><label class="switch"><input type="checkbox" data-bind="ob.clinic" ${o.clinic?'checked':''} aria-label="In-clinic visits"><span></span></label></div></div>
      <label class="fl">Consultation fee (₹)<input class="field" type="number" data-bind="ob.fee" value="${esc(o.fee)}"></label>
      <p class="fine">Patients pay you directly. LavKare takes no commission.</p>
      <label class="fl">Clinic address<input class="field" data-bind="ob.clinicAddr" value="${esc(o.clinicAddr)}" placeholder="Clinic, street, area, city"></label>`,
    () => `<section class="card stack" style="background:rgba(255,255,255,.65); align-items:center; text-align:center; padding:22px">
        <span class="iconbox" style="width:56px; height:56px; border-radius:16px; background:#fff">${gLogo(30)}</span>
        <b>${o.gcal ? 'Google Calendar connected' : 'Connect Google Calendar'}</b>
        <span class="small muted" style="line-height:1.5">${o.gcal ? 'kavya.reddy@gmail.com' : 'One-time sign-in. We only read busy times and add booked appointments with a Meet link.'}</span>
        ${o.gcal ? '<span class="badge b-green">'+ic('check',14,2.4)+' Connected</span>' : `<button class="btn primary" data-act="obgcal">Connect with Google</button>`}</section>
      <label class="fl">Appointment length<select class="field" data-bind="ob.slot">${['15','20','30'].map(v => `<option value="${v}" ${o.slot===v?'selected':''}>${v} minutes</option>`).join('')}</select></label>`,
    () => `<div class="list" style="background:rgba(255,255,255,.65)">${[['Name',o.name],['Specialty',o.spec+' · '+o.years+' yrs'],['Registration',o.reg||'— missing —'],['Council',o.council],['Certificate',o.certUploaded?'Uploaded':'— missing —'],['Consults',[o.online&&'Video',o.clinic&&'Clinic'].filter(Boolean).join(' · ')+' · ₹'+o.fee],['Calendar',o.gcal?'Connected':'— not connected —']].map(([k,v]) => `<div class="li"><span class="small muted" style="width:96px; flex:none">${k}</span><b style="flex:1; ${String(v).includes('—')?'color:var(--red)':''}">${esc(v)}</b></div>`).join('')}</div>
      <label class="row small" style="gap:10px; align-items:flex-start"><input type="checkbox" checked style="width:20px; height:20px; margin:0; accent-color:var(--tint)"><span>I confirm these details are correct and I follow the Telemedicine Practice Guidelines.</span></label>`,
  ];
  return `${dnav('Onboarding')}
  <div style="display:grid; grid-template-columns:repeat(5,1fr); gap:5px; margin:0 4px 8px">${OB_STEPS.map((_,i) => `<span style="height:5px; border-radius:3px; background:${i<=o.step?'var(--tint)':'rgba(120,120,128,.22)'}"></span>`).join('')}</div>
  <p class="small muted" style="margin:0 4px">Step ${o.step+1} of 5</p>
  <h1 class="lt" style="font-size:28px; margin:2px 4px 14px">${OB_STEPS[o.step]}</h1>
  <div class="stack">${F_[o.step]()}</div>`;
}

function renderDoctor(){
  const el = $('#dScreen'); const top = S.d.stack.at(-1); const scr = top ? top.s : S.d.tab;
  const key = top ? JSON.stringify(top) : S.d.tab;
  const prev = el.querySelector('.pscroll'); const prevTop = prev ? prev.scrollTop : 0; const sameKey = el.dataset.key===key;
  const a = top?.id ? A(top.id) : null;
  const body = ({today:dToday, messages:dMessages, hours:dHours, profile:dProfile, sub:dSub, onboard:dOnboard,
    fdcode:dFdCode, appt:()=>dAppt(a), rx:()=>dRxScreen(a), tests:()=>dTestsScreen(a), chat:()=>dChat(a), records:()=>dRecords(a)}[scr])();
  let bottom = '';
  if (!top){
    const unread = dAppts().filter(needsReply).length; const upc = dAppts().filter(x => x.date===todayISO && x.status==='upcoming').length;
    bottom = `<nav class="tabbar glass" aria-label="Tabs">${[['today','cal','Today',upc],['messages','chat','Messages',unread],['hours','clock','Hours',0],['profile','person','Profile',0]].map(([v,i,l,n]) =>
      `<button class="tab" data-act="dtabbar" data-v="${v}" ${S.d.tab===v?'aria-current="page"':''}>${ic(i,24)}${l}${n?`<span class="dot" aria-label="${n}">${n}</span>`:''}</button>`).join('')}</nav>`;
  } else if (scr==='rx' && !(a.rx && !S.d.rxEdit[a.id])){
    bottom = `<div class="bottombar glass" style="padding:8px; gap:8px"><button class="btn glassy" style="flex:1; min-height:50px" data-act="previewrx" data-id="${a.id}">${ic('eye',18)} Preview</button><button class="btn primary" style="flex:1.5; min-height:50px" data-act="sendrx" data-id="${a.id}">${ic('send',18,2.4)} Send</button></div>`;
  } else if (scr==='tests'){
    const n = Object.values(S.d.testSel[a.id]||{}).filter(Boolean).length;
    bottom = `<div class="bottombar glass" style="padding:8px"><button class="btn primary block" data-act="sendtests" data-id="${a.id}" ${n?'':'disabled'}>${ic('send',18,2.4)} ${n ? `Send ${n} test${n>1?'s':''} to patient` : 'Pick tests to send'}</button></div>`;
  } else if (scr==='chat'){
    const k = 'd'+a.id;
    bottom = `<div class="composer glass"><button class="circle" style="border:0; background:rgba(120,120,128,.14)" data-act="upload" data-target="chat" data-by="doctor" data-appt="${a.id}" aria-label="Attach a file">${ic('clip',20)}</button>
      <input id="chat-doctor" placeholder="Message" value="${esc(S.chat[k]||'')}" data-bind="chat.${k}" data-enter="sendchat" data-side="doctor" data-appt="${a.id}" aria-label="Message">
      <button class="circle" style="border:0; background:var(--tint); color:#fff" data-act="sendchat" data-side="doctor" data-appt="${a.id}" aria-label="Send">${ic('send',20,2.4)}</button></div>`;
  } else if (scr==='onboard' && !S.ob.submitted){
    bottom = `<div class="bottombar glass" style="padding:8px; gap:8px">${S.ob.step>0?`<button class="btn glassy" style="flex:1; min-height:50px" data-act="obprev">Back</button>`:''}<button class="btn primary" style="flex:2; min-height:50px" data-act="${S.ob.step<4?'obnext':'obsubmit'}">${S.ob.step<4?'Continue':'Submit for verification'}</button></div>`;
  }
  el.innerHTML = statusBar() + `<div class="pscroll ${scr==='chat'?'chatpad':''}">${body}</div>` + bottom + dSheet() + '<div class="homebar"></div>';
  const sc = el.querySelector('.pscroll');
  if (scr==='chat') sc.scrollTop = sc.scrollHeight; else if (sameKey) sc.scrollTop = prevTop;
  el.dataset.key = key;
}

/* =========================================================
   FRONT DESK (clinic assistant) — one shared queue per doctor per day
   ========================================================= */
const FD_CODES = {}; DOCTORS.forEach(d => { FD_CODES[d.id] = 'LK-' + d.ini + (hash(d.id+'fd') % 9000 + 1000) + '-' + 'QWERTYUPKMNZ'[hash(d.id) % 12]; });
const PHONES = {priya:'+919810000012', meera:'+919810000034', rahul:'+919810000056', sanjay:'+919810000078', kamla:'+919810000091', arif:'+919810000023', harpreet:'+919810000045'};
const phoneOf = a => PATIENTS[a.patient].phone || PHONES[a.patient] || '';
const prettyPhone = n => n ? n.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2') : '';

function qOrder(doc){
  const key = doc+'|'+todayISO;
  const list = S.appts.filter(a => a.doc===doc && a.date===todayISO && a.status!=='cancelled');
  let ord = (S.q[key] || []).filter(id => list.some(a => a.id===id));
  list.filter(a => !ord.includes(a.id)).sort((x,y) => (x.time||'99').localeCompare(y.time||'99')).forEach(a => {
    if (!a.time){ ord.push(a.id); return; }
    const i = ord.findIndex(id => { const t = A(id).time; return t && t > a.time && !['done','now'].includes(A(id).qs); });
    i < 0 ? ord.push(a.id) : ord.splice(i, 0, a.id);
  });
  S.q[key] = ord;
  list.forEach(a => {
    if (!a.token) a.token = (S.qTok[key] = (S.qTok[key] || 0) + 1);
    if (!a.qs) a.qs = a.status==='completed' ? 'done' : a.source==='walkin' ? 'arrived' : 'expected';
  });
  return ord;
}
const qList = doc => qOrder(doc).map(A);
const qActive = x => ['now','arrived','expected'].includes(x.qs);
const qNow = doc => qList(doc).find(x => x.qs==='now');
const qNext = doc => qList(doc).find(x => x.qs==='arrived' || (x.qs==='expected' && x.mode==='online')) || qList(doc).find(x => x.qs==='expected');
function qAhead(a){ const l = qList(a.doc); const i = l.indexOf(a); return l.slice(0, i).filter(x => ['arrived','expected'].includes(x.qs)).length; }
const qWait = a => Math.max(0, (qAhead(a) + (qNow(a.doc) ? 1 : 0)) * S.fd.avg + (S.fd.status==='late' ? +S.fd.lateBy : 0));
const slotEnd = a => (a.startedAt || Date.now()) + (+S.avail.slot) * 60000;
const clock = ms => new Date(ms).toLocaleTimeString('en-IN', {hour:'numeric', minute:'2-digit'});
const srcBadge = a => a.source==='walkin' ? '<span class="badge b-amber">Walk-in</span>' : a.mode==='online' ? `<span class="badge b-tint">${ic('video',12)} Video</span>` : '<span class="badge b-tint">Booked</span>';
const qsBadge = a => ({expected:'<span class="badge b-grey">Not arrived</span>', arrived:'<span class="badge b-green">Checked in</span>', now:'<span class="badge b-tint">With doctor</span>', done:'<span class="badge b-grey">Done</span>', skipped:'<span class="badge b-red">No-show</span>'}[a.qs] || '');
const tokenBubble = (a, s=44, on=false) => `<span style="width:${s}px; height:${s}px; border-radius:${s/2.6}px; flex:none; display:flex; flex-direction:column; align-items:center; justify-content:center; background:${on?'#fff':'var(--tint-soft)'}; color:var(--tint-2); line-height:1"><span style="font-size:${Math.round(s*0.2)}px; font-weight:700; opacity:.8">TOKEN</span><b style="font-size:${Math.round(s*0.42)}px">${a.token}</b></span>`;
const docStatusText = () => ({in:'Doctor is in the clinic', break:'Doctor is on a short break', late:`Doctor is running ~${S.fd.lateBy} min late`}[S.fd.status]);

/* queue transitions shared by doctor app, front desk and the auto-end timer */
function setNow(a){ a.qs = 'now'; a.startedAt = Date.now(); addMsg(a, {from:'system', text:`Token ${a.token} called in`}); }
function finishVisit(a, why){
  a.qs = 'done'; a.status = 'completed'; addMsg(a, {from:'system', text: why || 'Consultation completed'});
  const nx = qNext(a.doc);
  if (a.mode==='online' && nx && nx.mode==='online' && !qNow(a.doc)){ setNow(nx); return `Next video call (token ${nx.token}) started`; }
  return nx ? `Token ${nx.token} is next — front desk will send them in` : 'No one else in the queue';
}
setInterval(() => { let changed = false;
  S.appts.filter(a => a.qs==='now' && a.mode==='online' && a.startedAt && Date.now() >= slotEnd(a)).forEach(a => { const m = finishVisit(a, 'Video call ended at the end of its slot'); toast(`Token ${a.token}'s video slot ended · ${m}`); changed = true; });
  if (changed) render(); }, 10000);

/* ---------- patient side: live queue card ---------- */
function liveQueueHTML(a, inVisit=false){
  if (!(a.date===todayISO && a.mode==='clinic' && a.status==='upcoming')) return '';
  qOrder(a.doc); const d = DOC(a.doc); const now = qNow(a.doc); const ahead = qAhead(a); const wait = qWait(a);
  const head = `<div class="between"><span class="small" style="font-weight:700; opacity:.92">LIVE QUEUE · ${esc(d.name.toUpperCase())}</span><span class="small" style="display:inline-flex; align-items:center; gap:6px; font-weight:650"><span style="width:8px; height:8px; border-radius:4px; background:#7CF0B0"></span>Live</span></div>`;
  let inner;
  if (a.qs==='now') inner = `${head}<b style="font-size:22px">It’s your turn — please go in</b><span class="small" style="opacity:.9">Token ${a.token} · ${esc(d.name)} is ready to see you.</span>`;
  else if (a.qs==='skipped') inner = `${head}<b style="font-size:18px">You missed your turn (token ${a.token})</b><span class="small" style="opacity:.9">Please speak to the front desk.</span>`;
  else inner = `${head}
    <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; text-align:center">
      ${[['Your token',a.token],['Now inside',now?now.token:'—'],['Before you',ahead]].map(([l,v]) => `<span style="background:rgba(255,255,255,.18); border-radius:16px; padding:10px 4px"><span class="small" style="opacity:.85; display:block">${l}</span><b style="font-size:26px">${v}</b></span>`).join('')}
    </div>
    <span class="small" style="line-height:1.45">${ahead===0 ? `<b>You’re next</b> — about ${wait} min. Please be at the clinic.` : `About <b>${wait} min</b> to your turn. ${ahead<=2 ? 'Time to head over.' : 'Leave home when 2 are waiting before you.'}`}${S.fd.status!=='in' ? `<br><span style="opacity:.9">${ic('clock',14)} ${docStatusText()}</span>` : ''}</span>
    ${inVisit ? checkinControls(a) : `<span class="between small" style="background:rgba(255,255,255,.16); border-radius:12px; padding:8px 12px; font-weight:650">${a.qs==='arrived' ? `${ic('check',16,2.4)} Checked in` : 'Not checked in yet · tap to check in'}${ic('chevR',16)}</span>`}`;
  return inVisit ? `<section class="card glass searchcard stack" style="gap:12px; margin-bottom:12px">${inner}</section>`
    : `<button class="card glass searchcard stack" data-act="openvisit" data-id="${a.id}" style="gap:12px; margin-bottom:12px; width:100%; text-align:left" aria-label="Live queue for ${esc(d.name)}. Open appointment details">${inner}</button>`;
}
function checkinControls(a){
  if (a.qs==='expected') return `<button class="btn" style="background:#fff; color:var(--tint-2); min-height:48px" data-act="selfcheckin" data-id="${a.id}">${ic('pin',18)} I’ve reached the clinic — check in</button>`;
  if (a.qs==='arrived' && a.checkedBy==='patient') return `<div class="between" style="background:rgba(255,255,255,.16); border-radius:14px; padding:6px 6px 6px 12px"><span class="small" style="font-weight:650">${ic('check',16,2.4)} You checked in</span><button class="btn sm" style="background:rgba(255,255,255,.9); color:var(--tint-2)" data-act="selfundo" data-id="${a.id}">Undo check-in</button></div>`;
  if (a.qs==='arrived') return `<div class="small" style="background:rgba(255,255,255,.16); border-radius:14px; padding:10px 12px; line-height:1.4"><b>${ic('check',16,2.4)} Checked in by the front desk</b><br><span style="opacity:.9">Only the front desk can undo this.</span></div>`;
  return '';
}
const canMessage = a => S.appts.some(x => x.patient===a.patient && x.doc===a.doc && x.status==='completed');

/* ---------- front desk: sign in & link ---------- */
function fLogin(){
  const f = S.f; const hero = `<div style="display:flex; flex-direction:column; align-items:center; text-align:center; gap:8px; margin:26px 0 20px">
    <span class="logo" style="width:64px; height:64px; border-radius:20px">${LOGO.replace('width="24" height="24"','width="40" height="40"')}</span>
    <span style="font-size:13px; font-weight:700; letter-spacing:.08em; color:var(--label3)">LUVKARE · FRONT DESK</span></div>`;
  if (f.auth==='phone') return `${hero}
    <h1 class="lt" style="font-size:28px; margin:0 4px 6px">Sign in</h1>
    <p class="small muted" style="margin:0 4px 16px; line-height:1.5">For clinic staff who manage a doctor’s queue.</p>
    <div class="stack"><label class="fl">Your name<input class="field" data-bind="f.staff" value="${esc(f.staff)}" placeholder="Full name"></label>
    <label class="fl">Mobile number<input class="field" type="tel" data-bind="f.phone" value="${esc(f.phone)}" placeholder="10-digit mobile number"></label></div>`;
  if (f.auth==='otp') return `${hero}
    <h1 class="lt" style="font-size:28px; margin:0 4px 6px">Enter OTP</h1>
    <p class="small muted" style="margin:0 4px 16px">Sent to ${esc(f.phone)}. <button class="link" data-act="fauthback">Change</button></p>
    <input class="field" inputmode="numeric" maxlength="6" data-bind="f.otp" value="${esc(f.otp)}" placeholder="6-digit code" style="font-size:24px; letter-spacing:.4em; text-align:center" aria-label="One-time password">
    <p class="fine" style="margin:10px 4px 0">Demo: just tap Verify — no OTP needed.</p>`;
  return `${hero}
    <h1 class="lt" style="font-size:28px; margin:0 4px 6px">Link to your doctor</h1>
    <p class="small muted" style="margin:0 4px 16px; line-height:1.5">Ask the doctor for their front desk code. Doctors find it in LavKare → Profile → Front desk code.</p>
    <input class="field" data-bind="f.code" value="${esc(f.code)}" placeholder="LK-XX0000-X" style="font-size:20px; letter-spacing:.12em; text-align:center; text-transform:uppercase" aria-label="Front desk code" autocapitalize="characters">
    <p class="fine" style="margin:10px 4px 0">Demo: Dr. Ananya\u2019s code is filled in — just tap Link.</p>`;
}

function delayControl(){
  const fd = S.fd; const late = fd.status==='late';
  const panel = fd.delayOpen ? `<div class="card glass stack" style="margin-top:8px; gap:12px; padding:14px; animation:fade .2s ease">
      <span class="label-sm">How late is the doctor running?</span>
      <div class="row" style="justify-content:center; gap:18px">
        <button class="circle glass" style="width:52px; height:52px; font-size:26px; font-weight:600" data-act="fdelaystep" data-v="-5" aria-label="5 minutes less">−</button>
        <span style="min-width:110px; text-align:center"><b style="font-size:40px; letter-spacing:-.02em">${fd.delayDraft}</b><span class="muted" style="font-weight:650"> min</span></span>
        <button class="circle glass" style="width:52px; height:52px; font-size:26px; font-weight:600" data-act="fdelaystep" data-v="5" aria-label="5 minutes more">+</button>
      </div>
      <div class="chips" style="justify-content:center">${[10,15,20,30,45,60].map(m => `<button class="chip ${fd.delayDraft===m?'on':''}" data-act="fdelaychip" data-v="${m}">${m} min</button>`).join('')}</div>
      <p class="fine" style="text-align:center">Waiting patients get an SMS and see the delay in their live queue.</p>
      <div class="two"><button class="btn glassy" data-act="fdelaycancel">Cancel</button><button class="btn primary" data-act="fdelayapply">Apply delay</button></div>
    </div>` : '';
  if (late) return `<div style="margin-bottom:12px"><div class="card glass between" style="padding:10px 10px 10px 14px; background:var(--amber-soft); border-color:rgba(230,150,0,.35)">
      <span class="small" style="color:var(--amber)"><b style="font-size:15px">Running ${fd.lateBy} min late</b><br>Patients notified</span>
      <span class="row" style="gap:6px"><button class="btn glassy sm" data-act="fdelayopen">Edit</button><button class="btn primary sm" data-act="fontime">On time</button></span></div>${panel}</div>`;
  return `<div style="margin-bottom:12px"><div class="card glass between" style="padding:10px 10px 10px 14px">
      <span class="row small" style="gap:8px; font-weight:650"><span style="width:9px; height:9px; border-radius:5px; background:#34A853"></span>Doctor on time</span>
      <button class="btn sm" style="background:var(--amber-soft); color:var(--amber)" data-act="fdelayopen" aria-expanded="${fd.delayOpen}">${ic('clock',16)} Delay ${ic(fd.delayOpen?'chevL':'chevR',14,2.4).replace('<svg','<svg style="transform:rotate(90deg)"')}</button></div>${panel}</div>`;
}

/* ---------- front desk: queue ---------- */
function fQueue(){
  const doc = DOC(S.fd.doc); const l = qList(doc.id); const now = qNow(doc.id); const next = qNext(doc.id);
  const waiting = l.filter(x => x.qs==='arrived').length, notArr = l.filter(x => x.qs==='expected').length, done = l.filter(x => x.qs==='done').length;
  const rest = l.filter(x => x!==now && x!==next && qActive(x)); const closed = l.filter(x => ['done','skipped'].includes(x.qs));
  const row = x => { const p = PAT(x.patient); return `<button class="li" data-act="fentry" data-id="${x.id}" style="${x.qs==='done'?'opacity:.6':''}">${tokenBubble(x,42)}
    <span class="grow"><span class="row" style="gap:6px"><span class="t ellipsis">${esc(p.name)}</span>${srcBadge(x)}</span>
    <span class="s ellipsis" style="display:block">${x.time ? fmtTime(x.time)+' · ' : ''}${esc(x.note||'')}</span></span>${qsBadge(x)}</button>`; };
  const tel = x => `<a class="btn glassy" href="tel:${phoneOf(x)}" data-act="fcall" data-id="${x.id}" style="padding:0 10px">${ic('phone',17)} Call</a>`;
  return `<div class="lt-row"><div><div class="eyebrow">${esc(doc.name)} · ${esc(doc.clinic.split(',')[0])}</div><h1 class="lt">Queue</h1></div></div>
  ${(() => { const tot = l.length, lim = +S.fd.limit, online = l.filter(x => x.source!=='walkin').length, walk = tot - online, full = dayFull(doc.id, todayISO);
    const pct = lim ? Math.min(100, Math.round(tot/lim*100)) : 0;
    return `<section class="card glass stack" style="gap:10px; margin-bottom:12px">
      <div class="between"><span class="label-sm">TODAY’S PATIENTS</span>${full ? '<span class="badge b-red">Limit reached</span>' : lim ? `<span class="badge b-green">${lim - tot} spots left</span>` : '<span class="badge b-grey">No limit</span>'}</div>
      <div class="row" style="align-items:baseline; gap:6px"><b style="font-size:34px; letter-spacing:-.02em">${tot}</b><span class="muted" style="font-weight:600">${lim ? 'of '+lim+' patients' : 'patients'}</span></div>
      ${lim ? `<div style="height:8px; border-radius:4px; background:rgba(120,120,128,.18); overflow:hidden"><div style="height:100%; width:${pct}%; border-radius:4px; background:${full ? '#D70015' : pct>=80 ? '#E39B00' : 'var(--tint)'}"></div></div>` : ''}
      <div class="chips">${[['Booked online',online],['Walk-ins',walk],['Seen',done],['Waiting',waiting],['Not arrived',notArr]].map(([t,n]) => `<span class="badge b-grey" style="padding:5px 10px; font-size:12.5px">${t} <b style="margin-left:3px">${n}</b></span>`).join('')}</div>
      ${full ? '<span class="small" style="color:var(--red)">Online booking for today is closed. Walk-ins can still be added over the limit.</span>' : ''}
    </section>`; })()}
  ${S.fd.status==='break' ? `<div class="card glass between" style="margin-bottom:12px; padding:12px 14px; border-color:rgba(255,170,0,.45)"><span class="small"><b>Doctor on break</b><br><span class="muted">Patients see this in their live queue</span></span><button class="btn tinted sm" data-act="fdbreak" data-v="0">End break</button></div>`
    : delayControl()}
  <section class="card glass searchcard stack" style="gap:12px">
    <span class="small" style="font-weight:700; opacity:.9">WITH ${esc(doc.name.toUpperCase())} NOW</span>
    ${now ? `<div class="row">${tokenBubble(now,56,true)}<span style="flex:1; min-width:0"><b style="font-size:19px">${esc(PAT(now.patient).name)}</b><br><span class="small ellipsis" style="opacity:.9; display:block">${esc(now.note||'')}</span></span></div>` : `<b style="font-size:18px">Doctor is free</b>`}
    ${now && now.mode==='online'
      ? `<span class="small" style="background:rgba(255,255,255,.16); border-radius:12px; padding:10px 12px; line-height:1.4">${ic('video',15)} On a video call · ends automatically at <b>${clock(slotEnd(now))}</b>, or earlier if the doctor finishes.</span>`
      : `<button class="btn" style="background:#fff; color:var(--tint-2); min-height:50px" data-act="fdnext">${ic('check',18,2.4)} ${now ? 'Done · send in next' : 'Send in next patient'}</button>`}
  </section>
  ${next ? `<section class="card glass stack" style="margin-top:12px; gap:10px">
    <span class="label-sm">UP NEXT</span>
    <div class="row">${tokenBubble(next,48)}<span style="flex:1; min-width:0"><span class="row" style="gap:6px"><b style="font-size:17px">${esc(PAT(next.patient).name)}</b>${srcBadge(next)}</span><span class="small muted">${next.time ? fmtTime(next.time)+' · ' : ''}${next.qs==='arrived' ? 'Checked in' : next.mode==='online' ? 'Joins on video' : 'Not arrived yet'}</span></span></div>
    <div style="display:grid; grid-template-columns:1.2fr 1fr 1fr; gap:8px">
      ${next.qs==='expected' && next.mode!=='online' ? `<button class="btn tinted" data-act="fcheckin" data-id="${next.id}" style="padding:0 10px">${ic('check',17)} Check in</button>` : `<button class="btn tinted" data-act="fdsendin" data-id="${next.id}" style="padding:0 10px">Send in</button>`}
      ${tel(next)}
      <button class="btn glassy" data-act="fnotify" data-id="${next.id}" style="padding:0 10px">${ic('chat',17)} SMS</button></div>
  </section>` : ''}
  <h2 class="sec-title">In line <span class="small muted" style="font-weight:600">online + walk-ins</span></h2>
  ${rest.length ? `<div class="list glass">${rest.map(row).join('')}</div>` : `<div class="card glass small muted">No one else in line.</div>`}
  ${closed.length ? `<h2 class="sec-title">Seen & no-shows</h2><div class="list glass">${closed.map(row).join('')}</div>` : ''}`;
}

function fWalkin(){
  const f = S.f.form; const doc = DOC(S.fd.doc); const free = slotsFor(doc.id, todayISO).slice(0,4);
  const nextTok = (S.qTok[doc.id+'|'+todayISO] || 0) + 1;
  return `<div class="lt-row"><div><div class="eyebrow">Walk-in patient</div><h1 class="lt">Add to queue</h1></div></div>
  <section class="card glass stack">
    <label class="fl">Patient name<input class="field" data-bind="f.form.name" value="${esc(f.name)}" placeholder="Full name"></label>
    <label class="fl">Mobile number<input class="field" type="tel" data-bind="f.form.phone" value="${esc(f.phone)}" placeholder="For token & queue updates by SMS"></label>
    <div class="two"><label class="fl">Age<input class="field" type="number" min="0" data-bind="f.form.age" value="${esc(f.age)}"></label>
      <div class="fl">Sex<div class="seg full" role="group" aria-label="Sex">${[['F','F'],['M','M'],['O','Other']].map(([v,t]) => `<button aria-pressed="${f.sex===v}" data-act="fsex" data-v="${v}">${t}</button>`).join('')}</div></div></div>
    <label class="fl">Reason for visit<textarea class="field" rows="2" data-bind="f.form.reason" placeholder="e.g. Fever since 2 days">${esc(f.reason)}</textarea></label>
  </section>
  <h2 class="sec-title">When</h2>
  <p class="fine" style="margin:-4px 6px 10px; font-size:13px">Picking a time blocks it, so online patients can’t book the same slot.</p>
  <div class="chips">${free.map(t => `<button class="chip ${f.slot===t?'on':''}" data-act="fslot" data-v="${t}">${fmtTime(t)}</button>`).join('')}
    <button class="chip ${f.slot===''||f.slot===null?'on':''}" data-act="fslot" data-v="">End of queue</button></div>
  ${!free.length ? `<p class="small muted" style="margin:8px 6px 0">No free times left today. The patient joins at the end of the queue.</p>` : ''}
  ${dayFull(doc.id, todayISO) ? `<div class="card glass small" style="margin-top:16px; padding:12px 14px; background:var(--amber-soft); color:var(--amber); border-color:transparent"><b>Daily limit reached (${dayCount(doc.id, todayISO)}/${S.fd.limit}).</b> You can still add this patient if the doctor agrees.</div>` : ''}
  <button class="btn ${dayFull(doc.id, todayISO) ? 'glassy' : 'primary'} block" style="margin-top:${dayFull(doc.id, todayISO) ? 10 : 18}px" data-act="faddwalkin">${ic('plus',18,2.4)} ${dayFull(doc.id, todayISO) ? 'Add over limit' : 'Add to queue'} · Token ${nextTok}</button>`;
}

function fSettings(){
  const doc = DOC(S.fd.doc);
  return `<div class="lt-row"><h1 class="lt">Settings</h1></div>
  <section class="card glass row" style="gap:12px">${av(doc.ini,doc.hue,50)}<span style="flex:1; min-width:0"><span class="small muted">Linked to</span><br><b style="font-size:16px">${esc(doc.name)}</b><br><span class="small muted ellipsis" style="display:block">${esc(doc.clinic)}</span></span><span class="badge b-green">Linked</span></section>
  <h2 class="sec-title">Doctor status</h2>
  <div class="list glass">
    <div class="li"><span class="grow"><span class="t" style="display:block">Doctor on break</span><span class="s">Pauses the queue and tells waiting patients</span></span><label class="switch"><input type="checkbox" data-act-change="fbreak" ${S.fd.status==='break'?'checked':''} aria-label="Doctor on break"><span></span></label></div>
    <div class="li"><span class="grow"><span class="t" style="display:block">Daily patient limit</span><span class="s">Online booking closes for the day when reached</span></span><select class="field" style="width:120px" data-bind="fd.limit" data-rerender>${[['0','No limit'],['10','10'],['15','15'],['20','20'],['25','25'],['30','30'],['40','40'],['50','50']].map(([v,t]) => `<option value="${v}" ${String(S.fd.limit)===v?'selected':''}>${t}</option>`).join('')}</select></div>
    <div class="li"><span class="grow"><span class="t" style="display:block">Average time per patient</span><span class="s">Used for patients’ wait estimates</span></span><select class="field" style="width:110px" data-bind="fd.avg" data-rerender>${['5','10','15','20'].map(v => `<option value="${v}" ${String(S.fd.avg)===v?'selected':''}>${v} min</option>`).join('')}</select></div>
  </div>
  <h2 class="sec-title">Patient updates</h2>
  <div class="list glass">
    <div class="li"><span class="grow"><span class="t" style="display:block">SMS when their turn is near</span><span class="s">Sent automatically when 2 are before them</span></span><label class="switch"><input type="checkbox" data-bind="fd.sms" ${S.fd.sms?'checked':''} aria-label="Automatic SMS"><span></span></label></div>
    <div class="li"><span class="grow"><span class="t" style="display:block">Waiting-room TV display</span><span class="s">Show “now seeing” on a clinic screen</span></span><span class="badge b-grey">Coming soon</span></div>
  </div>
  <h2 class="sec-title">Account</h2>
  <div class="list glass">
    <div class="li"><span class="iconbox" style="background:var(--tint-soft); color:var(--tint-2)">${ic('person',20)}</span><span class="grow"><span class="t" style="display:block">${esc(S.f.staff || 'Front desk')}</span><span class="s">${esc(S.f.phone)}</span></span></div>
    <button class="li" data-act="resetdemo"><span class="iconbox" style="background:var(--tint-soft); color:var(--tint-2)">${ic('clock',18)}</span><span class="grow t">Reset demo data</span></button>
    <button class="li" data-act="funlink" style="color:var(--red)"><span class="iconbox" style="background:var(--red-soft); color:var(--red)">${ic('x',18)}</span><span class="grow t">Sign out</span></button>
  </div>`;
}

function fSheet(){
  const sh = S.f.sheet; if (!sh) return '';
  const a = A(sh.id); const p = PAT(a.patient); const l = qOrder(a.doc); const i = l.indexOf(a.id);
  const opts = [];
  if (a.qs==='expected' && a.mode!=='online') opts.push(['fcheckin','check','Check in (patient has arrived)']);
  if (a.qs==='arrived' && a.source!=='walkin') opts.push(['fundo','x',`Undo check-in${a.checkedBy==='patient' ? ' (patient checked in)' : ''}`]);
  if (['expected','arrived'].includes(a.qs)) opts.push(['fdsendin','chevR','Send in now']);
  if (qActive(a) && a.qs!=='now' && i>0) opts.push(['fup','send','Move up']);
  if (qActive(a) && a.qs!=='now' && i<l.length-1) opts.push(['fdown','download','Move down']);
  if (['expected','arrived'].includes(a.qs)) opts.push(['fnotify','chat','SMS: “your turn is near”']);
  if (['expected','arrived'].includes(a.qs)) opts.push(['fskip','x','Mark as no-show']);
  if (a.qs==='skipped') opts.push(['frestore','plus','Put back in line']);
  if (a.source==='walkin' && a.qs!=='done') opts.push(['fremove','trash','Remove walk-in']);
  const red = act => act==='fskip' || act==='fremove';
  return `<div class="sheet-wrap" data-act="fclosesheet" data-self="1"><div class="sheet glass" role="dialog" aria-modal="true" aria-label="Token ${a.token}">
    <div class="grabber"></div>
    <div class="row">${tokenBubble(a,54)}<span style="flex:1; min-width:0"><b style="font-size:19px">${esc(p.name)}</b><br><span class="small muted">${p.age?p.age+' · ':''}${a.time?fmtTime(a.time)+' · ':''}${a.source==='walkin'?'Walk-in':'Booked on LavKare'}</span></span>${qsBadge(a)}</div>
    ${a.note ? `<p class="small" style="margin:12px 2px 0; color:var(--label2)">“${esc(a.note)}”</p>` : ''}
    ${phoneOf(a) ? `<a class="btn primary block" style="margin-top:14px" href="tel:${phoneOf(a)}" data-act="fcall" data-id="${a.id}">${ic('phone',18)} Call ${esc(p.name.split(' ')[0])} · ${prettyPhone(phoneOf(a))}</a>` : ''}
    <div class="list" style="background:rgba(255,255,255,.65); margin-top:12px">${opts.map(([act,i_,t]) => `<button class="li" data-act="${act}" data-id="${a.id}" style="${red(act)?'color:var(--red)':''}"><span class="iconbox" style="background:${red(act)?'var(--red-soft)':'var(--tint-soft)'}; color:${red(act)?'var(--red)':'var(--tint-2)'}">${ic(i_,18)}</span><span class="grow t">${t}</span></button>`).join('') || '<div class="li muted">Nothing to change — already seen.</div>'}</div>
    <button class="btn glassy block" style="margin-top:12px" data-act="fclosesheet">Close</button>
  </div></div>`;
}

function renderFront(){
  const el = $('#fScreen'); const linked = S.f.auth==='linked'; const scr = linked ? S.f.tab : 'login:'+S.f.auth; const key = scr;
  const prev = el.querySelector('.pscroll'); const prevTop = prev ? prev.scrollTop : 0; const sameKey = el.dataset.key===key;
  const body = linked ? ({queue:fQueue, walkin:fWalkin, settings:fSettings}[S.f.tab])() : fLogin();
  let bottom;
  if (linked){
    const waiting = qList(S.fd.doc).filter(x => x.qs==='arrived').length;
    bottom = `<nav class="tabbar glass" aria-label="Tabs">${[['queue','users','Queue',waiting],['walkin','plus','Walk-in',0],['settings','gear','Settings',0]].map(([v,i,l,n]) =>
      `<button class="tab" data-act="ftab" data-v="${v}" ${S.f.tab===v?'aria-current="page"':''}>${ic(i,24)}${l}${n?`<span class="dot" aria-label="${n} waiting">${n}</span>`:''}</button>`).join('')}</nav>`;
  } else {
    const lbl = {phone:'Send OTP', otp:'Verify', code:'Link to doctor'}[S.f.auth];
    bottom = `<div class="bottombar glass" style="padding:8px"><button class="btn primary block" data-act="fauthnext">${lbl}</button></div>`;
  }
  el.innerHTML = statusBar() + `<div class="pscroll">${body}</div>` + bottom + (linked ? fSheet() : '') + '<div class="homebar"></div>';
  if (sameKey) el.querySelector('.pscroll').scrollTop = prevTop;
  el.dataset.key = key;
}

/* ---------- doctor app: front desk code ---------- */
function dFdCode(){
  const doc = DOC(S.d.doc); const code = FD_CODES[doc.id]; const linked = S.f.auth==='linked' && S.fd.doc===doc.id;
  return `${dnav('Front desk code')}
  <p class="small muted" style="margin:0 6px 14px; line-height:1.5">Give this code to your clinic assistant. They enter it once in the LavKare front desk app to manage your queue and walk-ins.</p>
  <section class="card glass" style="text-align:center; padding:26px 16px">
    <span class="label-sm">YOUR CODE</span>
    <div style="font-size:30px; font-weight:800; letter-spacing:.12em; margin:10px 0 4px; font-variant-numeric:tabular-nums">${code}</div>
    <span class="small muted">Stays the same until you reset it</span>
    <div class="two" style="margin-top:16px"><button class="btn glassy" data-act="fdcopy">${ic('copy',18)} Copy</button><button class="btn primary" data-act="fdshare">${ic('ext',18)} Share</button></div>
  </section>
  <h2 class="sec-title">Linked front desk</h2>
  ${linked ? `<div class="list glass"><div class="li"><span class="iconbox" style="background:var(--tint-soft); color:var(--tint-2)">${ic('person',20)}</span><span class="grow"><span class="t" style="display:block">${esc(S.f.staff || 'Front desk')}</span><span class="s">${esc(S.f.phone)} · linked today</span></span><button class="btn danger sm" data-act="fdrevoke">Remove</button></div></div>`
    : `<div class="card glass small muted">No one is linked yet.</div>`}
  <button class="btn glassy block" style="margin-top:16px; color:var(--red)" data-act="fdreset">Reset code</button>
  <p class="fine" style="margin:8px 6px 0">Resetting makes the old code stop working and signs out anyone linked with it.</p>`;
}

const FACT = {
  /* sign in & link */
  fauthnext: () => { const f = S.f;
    if (f.auth==='phone'){ if (!f.staff.trim()) f.staff = 'Ramesh Kumar'; if (!f.phone.trim()) f.phone = '+91 98111 22233'; f.auth = 'otp'; }
    else if (f.auth==='otp'){ f.auth = 'code'; if (!f.code.trim()) f.code = FD_CODES.ananya; }
    else { const c = f.code.trim().toUpperCase(); const docId = Object.keys(FD_CODES).find(k => FD_CODES[k]===c) || 'ananya';
      S.fd.doc = docId; f.auth = 'linked'; f.tab = 'queue'; toast('Linked to '+DOC(docId).name); }
    render(); },
  fauthback: () => { S.f.auth = 'phone'; render(); },
  funlink: () => { S.f.auth = 'phone'; S.f.otp = ''; S.f.code = ''; S.f.sheet = null; toast('Signed out'); render(); },
  fdcopy: () => { navigator.clipboard?.writeText(FD_CODES[S.d.doc]).catch(()=>{}); toast('Code copied'); },
  fdshare: () => toast('Would open the share sheet (WhatsApp, SMS…)'),
  fdrevoke: () => { S.f.auth = 'code'; S.f.code = ''; toast('Front desk access removed'); render(); },
  fdreset: () => { const d = DOC(S.d.doc); FD_CODES[d.id] = 'LK-' + d.ini + (Math.floor(Math.random()*9000)+1000) + '-' + 'QWERTYUPKMNZ'[Math.floor(Math.random()*12)];
    if (S.fd.doc===d.id && S.f.auth==='linked'){ S.f.auth = 'code'; S.f.code = ''; } toast('New code created · old code no longer works'); render(); },
  /* queue */
  ftab: d => { S.f.tab = d.v; S.f.sheet = null; render(); },
  fentry: d => { S.f.sheet = {id:d.id}; render(); },
  fclosesheet: (d, el, e) => { if (d.self && e.target !== el) return; S.f.sheet = null; render(); },
  fdelayopen: () => { S.fd.delayOpen = !S.fd.delayOpen; if (S.fd.delayOpen) S.fd.delayDraft = S.fd.status==='late' ? +S.fd.lateBy : 15; render(); },
  fdelaystep: d => { S.fd.delayDraft = Math.min(180, Math.max(5, S.fd.delayDraft + +d.v)); render(); },
  fdelaychip: d => { S.fd.delayDraft = +d.v; render(); },
  fdelaycancel: () => { S.fd.delayOpen = false; render(); },
  fdelayapply: () => { S.fd.lateBy = S.fd.delayDraft; S.fd.status = 'late'; S.fd.delayOpen = false; toast(`Delay of ${S.fd.lateBy} min sent to waiting patients`); render(); },
  fontime: () => { S.fd.status = 'in'; S.fd.delayOpen = false; toast('Back on time · queue continues as normal'); render(); },
  fdbreak: d => { S.fd.status = d.v==='1' ? 'break' : 'in'; toast(d.v==='1' ? 'Break started · patients notified' : 'Break ended · queue resumed'); render(); },
  fdnext: () => { const doc = S.fd.doc; const cur = qNow(doc); let msg = '';
    if (cur){ cur.qs = 'done'; cur.status = 'completed'; addMsg(cur, {from:'system', text:'Consultation completed'}); }
    const nx = qNext(doc);
    if (nx && (nx.qs==='arrived' || nx.mode==='online')){ setNow(nx); msg = `Token ${nx.token} · ${PAT(nx.patient).name} — please go in`; }
    else msg = nx ? `Token ${nx.token} hasn’t arrived — check them in or send someone else` : 'Queue is empty';
    toast(msg); render(); },
  fdsendin: d => { const a = A(d.id); const cur = qNow(a.doc); if (cur && cur!==a) cur.qs = 'arrived';
    const ord = qOrder(a.doc); ord.splice(ord.indexOf(a.id),1); const ci = cur ? ord.indexOf(cur.id) : -1; ord.splice(ci+1, 0, a.id);
    setNow(a); S.f.sheet = null; toast(`Token ${a.token} sent in`); render(); },
  fcheckin: d => { const a = A(d.id); a.qs = 'arrived'; a.checkedBy = 'desk'; addMsg(a, {from:'system', text:'Checked in at the front desk'}); S.f.sheet = null; toast(`Token ${a.token} checked in`); render(); },
  fundo: d => { const a = A(d.id); a.qs = 'expected'; a.checkedBy = null; addMsg(a, {from:'system', text:'Check-in undone by the front desk'}); S.f.sheet = null; toast(`Token ${a.token} check-in undone`); render(); },
  selfcheckin: d => { const a = A(d.id); a.qs = 'arrived'; a.checkedBy = 'patient'; addMsg(a, {from:'system', text:'Patient checked in from the app'}); toast('Checked in · front desk notified'); render(); },
  selfundo: d => { const a = A(d.id); if (a.checkedBy!=='patient') return; a.qs = 'expected'; a.checkedBy = null; addMsg(a, {from:'system', text:'Patient undid their check-in'}); toast('Check-in undone'); render(); },
  fup: d => { const ord = qOrder(A(d.id).doc); const i = ord.indexOf(d.id); if (i>0 && !['done','now'].includes(A(ord[i-1]).qs)){ [ord[i-1],ord[i]] = [ord[i],ord[i-1]]; } render(); },
  fdown: d => { const ord = qOrder(A(d.id).doc); const i = ord.indexOf(d.id); if (i<ord.length-1){ [ord[i+1],ord[i]] = [ord[i],ord[i+1]]; } render(); },
  fcall: (d, el, e) => { const a = A(d.id); toast(`Calling ${PAT(a.patient).name.split(' ')[0]} · ${prettyPhone(phoneOf(a))}`); },
  fnotify: d => { const a = A(d.id); toast(`SMS sent to ${PAT(a.patient).name.split(' ')[0]}: your turn is near`); },
  fskip: d => { const a = A(d.id); a.qs = 'skipped'; S.f.sheet = null; toast(`Token ${a.token} marked no-show`); render(); },
  frestore: d => { const a = A(d.id); a.qs = 'arrived'; a.checkedBy = 'desk'; S.f.sheet = null; toast(`Token ${a.token} back in line`); render(); },
  fremove: d => { const a = A(d.id); a.status = 'cancelled'; const b = S.booked[a.doc+'|'+a.date] || []; if (a.time && b.includes(a.time)) b.splice(b.indexOf(a.time),1); S.f.sheet = null; toast(`Token ${a.token} removed`); render(); },
  fsex: d => { S.f.form.sex = d.v; render(); },
  fslot: d => { S.f.form.slot = d.v; render(); },
  faddwalkin: () => { const f = S.f.form; const doc = S.fd.doc;
    if (!f.name.trim()){ toast('Add the patient’s name'); return; }
    const pid = uid('w'); const nm = f.name.trim(); const digits = f.phone.replace(/\D/g,'');
    PATIENTS[pid] = {name:nm, ini:nm.split(/\s+/).map(w => w[0]).join('').slice(0,2).toUpperCase(), age:f.age||'', sex:f.sex==='O'?'':f.sex, hue:['#F3E3C3','#D3E6F7','#E8D5F2','#D7F0DD'][Object.keys(PATIENTS).length%4], phone: digits.length>=10 ? '+91'+digits.slice(-10) : ''};
    const time = f.slot || '';
    const a = {id:uid('a'), patient:pid, doc, date:todayISO, time, mode:'clinic', status:'upcoming', source:'walkin', note:f.reason.trim(), rx:null, tests:[], qs:'arrived', checkedBy:'desk', messages:[{from:'system', text:'Walk-in added by front desk'}]};
    S.appts.push(a); if (time) (S.booked[doc+'|'+todayISO] ||= []).push(time);
    qOrder(doc);
    S.f.form = {name:'', phone:'', age:'', sex:'F', reason:'', slot:null}; S.f.tab = 'queue';
    toast(`Token ${a.token} · ${nm}${digits ? ' · SMS sent' : ''}${time ? ' · '+fmtTime(time)+' blocked online' : ''}`); render(); },
  /* doctor */
  dendcall: d => { const a = A(d.id); const m = finishVisit(a, 'Video call ended early by the doctor'); toast('Call ended · '+m); render(); },
  dstartvideo: d => { const a = A(d.id); setNow(a); toast(`Video call with token ${a.token} started`); render(); },
};
const FCHANGE = {
  fbreak: el => { S.fd.status = el.checked ? 'break' : 'in'; toast(el.checked ? 'Break started · patients notified' : 'Break ended · queue resumed'); render(); },
};

/* =========================================================
   Render + actions
   ========================================================= */
function render(){
  ({patient:renderPatient, doctor:renderDoctor, frontdesk:renderFront}[S.view] || renderPatient)();
  if (S.refocus){ const f = document.getElementById(S.refocus); if (f){ f.focus(); const v=f.value; f.value=''; f.value=v; } S.refocus = null; }
  if (!render.quiet) saveDemo();
}

function addMsg(a, msg){ (a.messages ||= []).push(msg); }
function pushP(s){ S.p.stack.push(s); }

const ACT = {
  view: d => { S.view = d.v; render(); window.scrollTo({top:0, behavior:'smooth'}); },
  soon: () => toast('Not part of this demo yet'),
  saved: () => toast('Availability saved · calendar updated'),

  /* patient */
  ptab: d => { S.p.tab = d.v; S.p.stack = []; S.p.sheet = null; render(); },
  pback: () => { S.p.stack.pop(); if (!S.p.stack.some(s => s.s==='doctor')) S.p.reschedule = null; render(); },
  pgohome: () => { S.p.stack = []; S.p.tab = 'home'; render(); },
  addchip: d => { const q = S.p.query.trim(); S.p.query = q ? q.replace(/[.\s]*$/,'') + ', ' + d.v : d.v[0].toUpperCase()+d.v.slice(1); render(); },
  pmode: d => { S.p.mode = d.v; render(); },
  clearsearch: () => { S.p.search = ''; S.refocus = 'docsearch'; render(); },
  ptoday: () => { S.p.todayOnly = !S.p.todayOnly; render(); },
  find: () => { if (!S.p.query.trim()){ toast('Tell us a little about what’s wrong first'); return; }
    S.p.triage = triage(S.p.query); if (S.p.triage.red.length){ S.p.sheet = {type:'emergency'}; render(); return; }
    pushP({s:'matches'}); render(); },
  ignorered: () => { S.p.sheet = null; pushP({s:'matches'}); render(); },
  closesheet: (d, el, e) => { if (d.self && e.target !== el) return; S.p.sheet = null; render(); },
  opendoc: d => { const doc = DOC(d.id); S.p.docId = d.id; const ns = nextSlot(d.id); S.p.date = ns ? ns.date : todayISO; S.p.slot = null;
    S.p.bookMode = doc.modes.includes(S.p.mode) ? S.p.mode : doc.modes[0]; pushP({s:'doctor', id:d.id}); render(); },
  pdate: d => { S.p.date = d.v; S.p.slot = null; render(); },
  pslot: d => { S.p.slot = d.v; render(); },
  pbookmode: d => { S.p.bookMode = d.v; render(); },
  pbook: () => { if (!S.p.slot) return; S.p.sheet = {type:'confirm'}; render(); },
  confirmbook: () => {
    const doc = DOC(S.p.docId); let a;
    if (S.p.reschedule){
      a = A(S.p.reschedule); const old = S.booked[a.doc+'|'+a.date] || []; old.splice(old.indexOf(a.time),1);
      const was = fmtDate(a.date)+', '+fmtTime(a.time);
      a.date = S.p.date; a.time = S.p.slot; a.mode = S.p.bookMode; if (a.mode==='online' && !a.meet) a.meet = meetCode();
      addMsg(a, {from:'system', text:`Rescheduled from ${was} to ${fmtDate(a.date)}, ${fmtTime(a.time)}`});
      S.p.lastWasReschedule = true;
    } else {
      a = {id:uid('a'), patient:'priya', doc:doc.id, date:S.p.date, time:S.p.slot, mode:S.p.bookMode, status:'upcoming',
           note:S.p.shareNote ? S.p.query.trim() : '', meet:S.p.bookMode==='online' ? meetCode() : null, rx:null, tests:[],
           messages:[{from:'system', text:`Booked for ${fmtDate(S.p.date)}, ${fmtTime(S.p.slot)}`}]};
      S.appts.push(a); S.p.lastWasReschedule = false;
    }
    (S.booked[a.doc+'|'+a.date] ||= []).push(a.time);
    S.p.sheet = null; S.p.reschedule = null; S.p.stack = [{s:'booked', id:a.id}];
    S.d.doc = a.doc; S.d.tab = 'today'; S.d.stack = [{s:'appt', id:a.id}];
    toast(S.p.lastWasReschedule ? 'Moved · both calendars updated' : 'Booked · added to Google Calendar');
    render();
  },
  openvisit: d => { if (d.replace) S.p.stack = [{s:'visit', id:d.id}]; else pushP({s:'visit', id:d.id}); render(); },
  openchat: d => { pushP({s:'chat', id:d.id}); S.refocus = 'chat-patient'; render(); },
  openrx: d => { pushP({s:'rx', id:d.id}); render(); },
  pvseg: d => { S.p.visitsSeg = d.v; render(); },
  precf: d => { S.p.recFilter = d.v; render(); },
  reschedule: d => { const a = A(d.id); S.p.reschedule = a.id; ACT.opendoc({id:a.doc}); S.p.bookMode = a.mode; render(); toast('Pick a new time'); },
  cancelappt: d => { const a = A(d.id); a.status = 'cancelled'; const b = S.booked[a.doc+'|'+a.date] || []; b.splice(b.indexOf(a.time),1);
    addMsg(a, {from:'system', text:'Appointment cancelled by patient'}); toast('Cancelled · removed from both calendars'); render(); },
  copymeet: d => { const a = A(d.id); navigator.clipboard?.writeText('https://'+a.meet).catch(()=>{}); toast('Meet link copied'); },
  joinmeet: d => { const a = A(d.id); toast('Would open '+a.meet); },
  sharefile: d => { const up = upcomingMine()[0]; const f = F(d.id); if (!up) return; f.appt = up.id; addMsg(up, {from:'system', text:`Priya shared ${f.name}`}); toast('Shared with '+DOC(up.doc).name); render(); },
  printrx: d => printRx(d.id, false),

  /* chat */
  sendchat: d => { const a = A(d.appt); const k = (d.side==='patient'?'p':'d')+a.id; const text = (S.chat[k]||'').trim(); if (!text) return;
    addMsg(a, {from:d.side, text, time:nowTime()}); S.chat[k] = ''; S.refocus = 'chat-'+d.side; render(); },
  quickreply: d => { const a = A(d.appt); addMsg(a, {from:'doctor', text:d.v, time:nowTime()}); const top = S.d.stack.at(-1); if (!top || top.s!=='chat' || top.id!==a.id) S.d.stack.push({s:'chat', id:a.id}); toast('Message sent'); render(); },

  /* uploads */
  upload: d => { S.pendingUpload = {target:d.target, appt:d.appt||null, test:d.test!=null?+d.test:null, by:d.by||'patient'}; $('#fileInput').click(); },
  viewfile: d => { const f = F(d.id); if (!f) return; if (f.url) window.open(f.url, '_blank'); else toast('Sample file — upload your own PDF to open it'); },

  /* doctor */
  dtabbar: d => { S.d.tab = d.v; S.d.stack = []; S.d.sheet = null; render(); },
  dback: () => { S.d.stack.pop(); render(); },
  dopen: d => { S.d.stack.push({s:d.s, id:d.id}); if (d.s==='chat') S.refocus = 'chat-doctor'; render(); },
  slotadd: d => { S.d.sheet = {type:'slot', day:d.day}; S.d.slotDraft = {s:'09:00', e:'13:00', all:false}; render(); },
  slotrm: d => { S.avail.days[d.day].ranges.splice(+d.i,1); render(); },
  slotpreset: d => { S.d.slotDraft.s = d.s; S.d.slotDraft.e = d.e; render(); },
  dclosesheet: (d, el, e) => { if (d.self && e.target !== el) return; S.d.sheet = null; render(); },
  slotsave: () => { const {s:st, e:en, all} = S.d.slotDraft; if (en <= st){ toast('End time must be after start time'); return; }
    const days = all ? Object.keys(S.avail.days).filter(k => S.avail.days[k].on) : [S.d.sheet.day]; let added = 0;
    days.forEach(k => { const r = S.avail.days[k].ranges; if (r.some(([a,b]) => st < b && en > a)) return; r.push([st,en]); r.sort((x,y) => x[0].localeCompare(y[0])); added++; });
    S.d.sheet = null; toast(added ? `Added ${shortT(st)} – ${shortT(en)}${all?' to '+added+' days':''}` : 'Overlaps an existing slot'); render(); },
  rxfu: d => { getDraft(d.id).followUp = d.v; render(); },
  dcomplete: d => { const a = A(d.id); a.status = 'completed'; a.qs = 'done'; addMsg(a, {from:'system', text:'Consultation completed'}); toast('Marked as completed'); render(); },
  addmed: d => { getDraft(d.id).meds.push({name:'', dose:'1 tablet', freq:'1-0-1', days:'5 days', note:''}); render(); },
  rmmed: d => { const dr = getDraft(d.id); dr.meds.splice(+d.i,1); if (!dr.meds.length) dr.meds.push({name:'', dose:'1 tablet', freq:'1-0-1', days:'5 days', note:''}); render(); },
  rxedit: d => { S.d.rxEdit[d.id] = true; delete S.d.drafts[d.id]; render(); },
  previewrx: d => printRx(d.id, true),
  sendrx: d => { const a = A(d.id); const dr = getDraft(d.id); const meds = dr.meds.filter(m => m.name.trim());
    if (!meds.length && !dr.dx.trim()){ toast('Add a diagnosis or at least one medicine'); return; }
    a.rx = {dx:dr.dx.trim(), meds:JSON.parse(JSON.stringify(meds)), advice:dr.advice.trim(), followUp:dr.followUp, sentAt:todayISO, file:a.rx?.file||null};
    S.d.rxEdit[d.id] = false; addMsg(a, {from:'system', text:`${DOC(a.doc).name} sent a prescription`});
    toast('Prescription sent to '+PAT(a.patient).name.split(' ')[0]); render(); },
  toggletest: d => { const s = S.d.testSel[d.id] ||= {}; s[d.v] = !s[d.v]; render(); },
  addcustomtest: d => { const t = S.d.customTest.trim(); if (!t) return; (S.d.testSel[d.id] ||= {})[t] = true; S.d.customTest = ''; render(); },
  sendtests: d => { const a = A(d.id); const s = S.d.testSel[d.id] || {}; const names = Object.keys(s).filter(k => s[k]);
    if (!names.length){ toast('Pick at least one test'); return; }
    a.tests = [...(a.tests||[]), ...names.map(n => ({name:n, status:'pending', fileId:null}))];
    a.testNote = S.d.testNote[d.id] ?? 'Fasting not needed. Upload the PDF reports here when ready.';
    S.d.testSel[d.id] = {}; addMsg(a, {from:'system', text:`${DOC(a.doc).name} suggested ${names.length} test${names.length>1?'s':''}`});
    toast(names.length+' test'+(names.length>1?'s':'')+' sent'); render(); },
  availslot: d => { S.avail.slot = d.v; render(); },

  /* onboarding */
  obstep: d => { S.ob.step = +d.v; render(); },
  obnext: () => { S.ob.step = Math.min(4, S.ob.step+1); render(); },
  obprev: () => { S.ob.step = Math.max(0, S.ob.step-1); render(); },
  obcert: () => { S.ob.certUploaded = true; toast('Certificate attached'); render(); },
  obgcal: () => { S.ob.gcal = true; toast('Google sign-in would open here · connected'); render(); },
  obsubmit: () => { const o = S.ob; if (!o.reg.trim()){ S.ob.step = 1; toast('Add your registration number first'); render(); return; }
    const id = uid('q'); S.admin.queue.unshift({id, name:o.name, spec:o.spec, council:o.council, reg:o.reg, degree:o.deg, submitted:'Just now', status:'pending', docs:o.certUploaded?['Registration_certificate.pdf','Photo_ID_masked.pdf']:['Photo_ID_masked.pdf'], checks:{}});
    S.admin.sel = id; o.submitted = true; toast('Submitted · now in the admin queue'); render(); },
  obreset: () => { S.ob.submitted = false; S.ob.step = 0; render(); },

  /* admin */
  asel: d => { S.admin.sel = d.id; render(); },
  astatus: d => { const x = S.admin.queue.find(q => q.id===d.id); x.status = d.v; if (d.v==='info') x.note = 'Asked the doctor for a clearer certificate scan.'; else delete x.note;
    toast({approved:x.name+' is now live', info:'Request sent to '+x.name, rejected:x.name+' rejected'}[d.v]); render(); },
};
Object.assign(ACT, FACT);
Object.assign(ACT, FACT);
const CHANGE = {
  switchdoc: el => { S.d.doc = el.value; S.d.stack = []; render(); },
  acheck: el => { const x = S.admin.queue.find(q => q.id===el.dataset.id); x.checks[el.dataset.k] = el.checked; render(); },
};
Object.assign(CHANGE, FCHANGE);

document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (!el || el.disabled) return; const fn = ACT[el.dataset.act]; if (fn) fn(el.dataset, el, e); });
document.addEventListener('input', e => { const b = e.target.dataset?.bind; if (b && e.target.type!=='checkbox') setPath(b, e.target.value);
  if (e.target.dataset?.live==='docsearch'){ $('#docsearch-results').innerHTML = searchResultsHTML();
    const bar = e.target.parentElement; const has = !!e.target.value; const btn = bar.querySelector('[data-act=clearsearch]');
    if (has && !btn) bar.insertAdjacentHTML('beforeend', `<button class="circle" style="width:36px; height:36px; border:0; background:rgba(120,120,128,.18)" data-act="clearsearch" aria-label="Clear search">${ic('x',16,2.4)}</button>`);
    if (!has && btn) btn.remove(); } });
document.addEventListener('change', e => { const t = e.target;
  if (t.dataset.bind){ setPath(t.dataset.bind, t.type==='checkbox' ? t.checked : t.value); if (t.dataset.rerender!==undefined) render(); }
  if (t.dataset.actChange) CHANGE[t.dataset.actChange](t); });
document.addEventListener('keydown', e => { const t = e.target; if (e.key==='Enter' && t.dataset?.enter){ e.preventDefault(); setPath(t.dataset.bind || 'pendingUpload', t.value); ACT[t.dataset.enter](t.dataset, t, e); } });

$('#fileInput').addEventListener('change', () => {
  const inp = $('#fileInput'); const files = [...inp.files]; const u = S.pendingUpload; inp.value = '';
  if (!files.length || !u) return;
  const a = u.appt ? A(u.appt) : null; const pid = a ? a.patient : 'priya';
  files.forEach(file => {
    const rec = {id:uid('f'), name:file.name, size:file.size, kind:u.target==='test'?'lab':u.target==='rx-pdf'?'rx':'other', by:u.by, patient:pid, appt:a?a.id:null, url:URL.createObjectURL(file), date:todayISO};
    if (u.target==='records' && /report|lab|test|blood|cbc|scan/i.test(file.name)) rec.kind = 'lab';
    S.files.push(rec);
    if (u.target==='test' && a){ const t = a.tests[u.test]; t.status = 'uploaded'; t.fileId = rec.id; addMsg(a, {from:'system', text:`${PAT(pid).name.split(' ')[0]} uploaded the ${t.name} result`}); }
    else if (u.target==='rx-pdf' && a){ a.rx = a.rx || {dx:'', meds:[], advice:'', followUp:'', sentAt:todayISO, file:null}; a.rx.file = rec.id; a.rx.sentAt = todayISO; S.d.rxEdit[a.id] = false; addMsg(a, {from:'system', text:`${DOC(a.doc).name} uploaded a prescription PDF`}); }
    else if (u.target==='chat' && a){ addMsg(a, {from:u.by, text:'', time:nowTime(), fileId:rec.id}); }
    else if (u.target==='visit' && a){ addMsg(a, {from:'system', text:`${PAT(pid).name.split(' ')[0]} shared ${file.name}`}); }
  });
  toast(files.length>1 ? files.length+' files uploaded' : 'Uploaded '+files[0].name);
  S.pendingUpload = null; render();
});

/* Prescription PDF (print to PDF) */
function printRx(id, draft){
  const a = A(id); const d = DOC(a.doc); const p = PAT(a.patient);
  const rx = draft ? {...getDraft(id), sentAt:todayISO} : a.rx;
  if (!draft && rx.file && !rx.meds.length){ ACT.viewfile({id:rx.file}); return; }
  $('#print-area').innerHTML = `
    <div style="display:flex; justify-content:space-between; border-bottom:2px solid #0B6E79; padding-bottom:12px">
      <div><div style="font-size:22px; font-weight:800">${esc(d.name)}</div><div>${esc(d.deg)}</div><div>Reg. ${esc(d.reg)} · ${esc(d.council)}</div></div>
      <div style="text-align:right"><div style="font-weight:800; font-size:18px"><span style="color:#E23D5B">Luv</span><span style="color:#0B6E79">Kare</span></div><div>${esc(d.clinic)}</div></div></div>
    <p style="margin:14px 0"><b>Patient:</b> ${esc(p.name)}, ${p.age}${p.sex} &nbsp; · &nbsp; <b>Date:</b> ${fmtLong(rx.sentAt)} &nbsp; · &nbsp; <b>Consult:</b> ${a.mode==='online'?'Video (teleconsultation)':'In clinic'}</p>
    ${rx.dx ? `<p><b>Diagnosis:</b> ${esc(rx.dx)}</p>` : ''}
    <div style="font-size:26px; font-weight:800; margin:10px 0">℞</div>
    <table><thead><tr><th>#</th><th>Medicine</th><th>Dose</th><th>When</th><th>Duration</th><th>Instructions</th></tr></thead>
    <tbody>${rx.meds.filter(m=>m.name).map((m,i) => `<tr><td>${i+1}</td><td><b>${esc(m.name)}</b></td><td>${esc(m.dose)}</td><td>${esc(m.freq)}</td><td>${esc(m.days)}</td><td>${esc(m.note)}</td></tr>`).join('')}</tbody></table>
    ${rx.advice ? `<p style="margin-top:16px"><b>Advice:</b> ${esc(rx.advice)}</p>` : ''}
    ${rx.followUp ? `<p><b>Follow-up:</b> in ${rx.followUp} days</p>` : ''}
    ${(a.tests||[]).length ? `<p><b>Tests advised:</b> ${a.tests.map(t=>esc(t.name)).join(', ')}</p>` : ''}
    <div style="margin-top:48px; display:flex; justify-content:space-between; align-items:flex-end"><small>1-0-1 = morning – afternoon – night · SOS = only when needed</small><div style="text-align:center"><div style="border-top:1px solid #000; width:200px; padding-top:4px">${esc(d.name)}</div></div></div>`;
  toast(draft ? 'Opening preview — choose “Save as PDF”' : 'Choose “Save as PDF” to download');
  setTimeout(() => window.print(), 250);
}


/* ---------- demo persistence (this browser only) ---------- */
const STORE_KEY = 'lavkare-demo-v1';
function snapshot(){
  const fd = {...S.fd, delayOpen:false};
  return JSON.stringify({day:todayISO, appts:S.appts, files:S.files.map(f => ({...f, url:null})), booked:S.booked, q:S.q, qTok:S.qTok, chat:S.chat,
    avail:S.avail, ob:S.ob, fd, fauth:{auth:S.f.auth, staff:S.f.staff, phone:S.f.phone}, patients:PATIENTS, codes:FD_CODES});
}
let lastSaved = '';
function saveDemo(){ try { const s = snapshot(); if (s !== lastSaved){ lastSaved = s; localStorage.setItem(STORE_KEY, s); } } catch(e){} }
function applyDemo(raw){
  try { const o = JSON.parse(raw); if (!o || o.day !== todayISO) return false;
    const urls = Object.fromEntries(S.files.filter(f => f.url).map(f => [f.id, f.url]));
    Object.assign(S, {appts:o.appts, booked:o.booked, q:o.q, qTok:o.qTok, chat:o.chat, avail:o.avail, ob:o.ob});
    S.files = o.files.map(f => ({...f, url: urls[f.id] || null}));
    Object.assign(S.fd, o.fd); Object.assign(S.f, o.fauth); Object.assign(PATIENTS, o.patients); Object.assign(FD_CODES, o.codes);
    lastSaved = raw; return true; } catch(e){ return false; }
}
try { const raw = localStorage.getItem(STORE_KEY); if (raw) applyDemo(raw); } catch(e){}
window.addEventListener('storage', e => { if (e.key===STORE_KEY && e.newValue && applyDemo(e.newValue)){ render.quiet = true; render(); render.quiet = false; } });
ACT.resetdemo = () => { if (!confirmReset()) return; try { localStorage.removeItem(STORE_KEY); } catch(e){} location.reload(); };
function confirmReset(){ return S.resetArmed ? true : (S.resetArmed = true, toast('Tap again to reset all demo data'), setTimeout(() => S.resetArmed = false, 3000), false); }

render();
