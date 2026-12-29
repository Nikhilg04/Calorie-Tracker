'use strict';
const $ = id => document.getElementById(id);
const KEY = 'fuelbook-v1';
const MAC = ['cal', 'pro', 'carb', 'fat'];
const INPUT = { cal: 'qCal', pro: 'qPro', carb: 'qCarb', fat: 'qFat' };
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : 0; };
const r1 = n => Math.round(n * 10) / 10;
const fmt = n => Math.round(n).toLocaleString();
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---------- saved data ----------
const blank = () => ({ settings: { budget: 0, pro: 0, carb: 0, fat: 0, start: 0, key: '' }, entries: [], meals: [], recents: [] });
// Rebuilds data field by field so a damaged or edited backup can't break the app.
function clean(d) {
  const out = blank(), s = (d && d.settings) || {}, list = a => Array.isArray(a) ? a.filter(x => x && x.name) : [];
  for (const k of ['budget', 'pro', 'carb', 'fat']) out.settings[k] = num(s[k]);
  out.settings.start = Math.min(6, Math.floor(num(s.start)));
  out.settings.key = String(s.key || '');
  const food = f => ({ id: String(f.id || uid()), name: String(f.name).slice(0, 120), cal: num(f.cal), pro: num(f.pro), carb: num(f.carb), fat: num(f.fat),
    basis: f.basis === '100g' ? '100g' : 'serv', servG: num(f.servG), servTxt: String(f.servTxt || '') });
  out.entries = list(d && d.entries).map(e => ({ ...food(e), ts: num(e.ts), amt: num(e.amt) }));
  out.meals = list(d && d.meals).map(food);
  out.recents = list(d && d.recents).map(food).slice(0, 12);
  return out;
}
let state = blank();
try { state = clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { console.error(e); }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
  catch (e) { toast('Could not save on this phone. Storage may be full or blocked.'); return false; }
}

// ---------- weeks (calendar days, so clock changes don't shift them) ----------
function weekStart(ts = Date.now(), plus = 0) {
  const d = new Date(ts); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (d.getDay() - state.settings.start + 7) % 7 + plus * 7);
  return d.getTime();
}
const sum = (list, k) => list.reduce((a, e) => a + e[k], 0);

// ---------- main screen ----------
const amtText = e => e.basis === '100g' ? r1(e.amt) + ' g' : e.amt !== 1 ? '× ' + r1(e.amt) : '';
const macText = e => `${fmt(e.pro)}p · ${fmt(e.carb)}c · ${fmt(e.fat)}f`;
const row = e => `<div class="entry"><div class="en"><div class="nm">${esc(e.name)}</div><div class="mt">${[amtText(e), macText(e)].filter(Boolean).join(' · ')}</div></div><div class="ec">${fmt(e.cal)}</div><button class="x" data-del="${esc(e.id)}" aria-label="Remove ${esc(e.name)}">×</button></div>`;
function render() {
  const s = state.settings, ws = weekStart(), we = weekStart(undefined, 1);
  const desc = [...state.entries].sort((a, b) => b.ts - a.ts);
  const cur = desc.filter(e => e.ts >= ws && e.ts < we), queued = desc.filter(e => e.ts >= we);
  const day = ts => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  $('week').textContent = 'Week of ' + day(ws);

  const eaten = sum(cur, 'cal'), left = s.budget - eaten;
  const over = Math.round(left) < 0;
  $('heroLbl').textContent = !s.budget ? 'Calories this week' : over ? 'Calories over this week' : 'Calories left this week';
  $('remain').textContent = fmt(s.budget ? Math.abs(left) : eaten);
  $('remain').classList.toggle('over', !!s.budget && over);
  const days = Math.max(1, Math.round((we - new Date().setHours(0, 0, 0, 0)) / 864e5));
  $('heroSub').innerHTML = !s.budget ? 'Set a weekly budget in Settings'
    : `<b>${fmt(eaten)}</b> of ${fmt(s.budget)} logged` + (over ? '' : ` · about <b>${fmt(left / days)}</b> a day for ${days} day${days > 1 ? 's' : ''}`);
  $('calBar').style.width = (s.budget ? Math.min(100, eaten / s.budget * 100) : 0) + '%';
  $('calBar').classList.toggle('over', !!s.budget && over);
  $('macros').innerHTML = [['pro', 'Protein'], ['carb', 'Carbs'], ['fat', 'Fat']].map(([k, label]) => {
    const v = sum(cur, k), goal = s[k];
    return `<div class="mcard" style="--c:var(--${k})"><div class="mut">${label}</div><div class="mval">${fmt(v)} g<small>${goal ? 'of ' + fmt(goal) : 'no goal'}</small></div><div class="bar"><i style="width:${goal ? Math.min(100, v / goal * 100) : 0}%"></i></div></div>`;
  }).join('');
  $('chips').innerHTML = state.recents.map((f, i) => `<button class="chip" data-recent="${i}">${esc(f.name)}</button>`).join('');
  $('chips').hidden = !state.recents.length;
  $('entries').innerHTML = cur.map(row).join('') || '<div class="empty">Nothing logged this week yet.</div>';
  $('queueWrap').hidden = !queued.length; $('queue').innerHTML = queued.map(row).join('');

  const weeks = new Map();
  for (const e of desc) if (e.ts < ws) { const w = weekStart(e.ts); weeks.has(w) ? weeks.get(w).push(e) : weeks.set(w, [e]); }
  $('pastWrap').hidden = !weeks.size;
  $('past').innerHTML = [...weeks].slice(0, 26).map(([w, list]) => {
    const c = sum(list, 'cal'), diff = Math.round(c - s.budget);
    const vs = s.budget ? `<span class="${diff > 0 ? 'bad' : 'good'}">${fmt(Math.abs(diff))} ${diff > 0 ? 'over' : 'under'}</span>` : '';
    return `<details><summary class="entry flat"><div class="en"><div class="nm">Week of ${day(w)}</div><div class="mt">${fmt(sum(list, 'pro'))} g protein${vs && ' · ' + vs}</div></div><div class="ec">${fmt(c)}</div></summary>${list.map(row).join('')}</details>`;
  }).join('');
}

// ---------- toast ----------
let toastTimer;
function toast(msg, act, fn) {
  const t = $('toast'), b = $('toastAct');
  $('toastMsg').textContent = msg; b.hidden = !act; b.textContent = act || '';
  b.onclick = () => { hide(); fn(); };
  const hide = () => t.hidePopover ? t.matches(':popover-open') && t.hidePopover() : t.hidden = true;
  hide(); t.showPopover ? t.showPopover() : t.hidden = false; // re-showing keeps it above open sheets
  clearTimeout(toastTimer); toastTimer = setTimeout(hide, 4500);
}
if (!$('toast').showPopover) $('toast').hidden = true;

// ---------- sheets ----------
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => {
  if (e.target === d || e.target.closest('[data-close]')) d.close();
}));

// ---------- log food ----------
let source = ''; const setSource = s => { source = s; };
let mode = 'log', basis = 'serv', serv = { g: 0, txt: '' };
function openLog(food, m = 'log') {
  mode = m;
  $('logTitle').textContent = m === 'meal' ? 'Add a meal' : 'Log food';
  $('logGo').textContent = m === 'meal' ? 'Save meal' : 'Log it';
  $('amtWrap').hidden = m === 'meal';
  $('qName').value = food ? food.name : '';
  $('qNext').checked = $('qSave').checked = false;
  $('results').hidden = true; searchId++;
  resetLookup(); setSource('');
  fill(food || { basis: 'serv' });
  $('mealsDlg').close(); if (!$('logDlg').open) $('logDlg').showModal();
  $('logDlg').scrollTop = 0;
}
function fill(f) {
  basis = f.basis; serv = { g: f.servG || 0, txt: f.servTxt || '' };
  for (const k of MAC) $(INPUT[k]).value = f[k] == null ? '' : r1(f[k]);
  $('qAmt').value = basis === '100g' ? (serv.g ? r1(serv.g) : 100) : 1;
  showBasis();
}
function showBasis() {
  document.querySelectorAll('[data-basis]').forEach(b => b.setAttribute('aria-pressed', b.dataset.basis === basis));
  $('amtLbl').textContent = basis === '100g' ? 'Grams eaten or prepped' : 'Servings eaten or prepped';
  $('servNote').hidden = !serv.g && !source;
  $('servNote').textContent = [serv.g ? `1 serving = ${r1(serv.g)} g${serv.txt ? ` (${serv.txt})` : ''}.` : '', source].filter(Boolean).join(' ');
  preview();
}
const vals = () => Object.fromEntries(MAC.map(k => [k, num($(INPUT[k]).value)]));
const times = () => num($('qAmt').value) / (basis === '100g' ? 100 : 1);
function preview() {
  const v = vals(), t = times();
  $('preview').innerHTML = `Total: <b>${fmt(v.cal * t)} cal</b> · ${fmt(v.pro * t)} g protein · ${fmt(v.carb * t)} g carbs · ${fmt(v.fat * t)} g fat`;
}
$('logForm').addEventListener('input', preview);
document.querySelector('.seg').addEventListener('click', e => {
  const to = e.target.dataset.basis; if (!to || to === basis) return;
  if (serv.g) { // the serving weight is known, so convert instead of relabelling
    const f = to === '100g' ? 100 / serv.g : serv.g / 100, a = num($('qAmt').value);
    for (const k of MAC) if ($(INPUT[k]).value !== '') $(INPUT[k]).value = Math.round(num($(INPUT[k]).value) * f * 100) / 100;
    $('qAmt').value = Math.round((to === '100g' ? a * serv.g : a / serv.g) * 100) / 100;
  } else $('qAmt').value = to === '100g' ? 100 : 1;
  basis = to; showBasis();
});
$('logForm').addEventListener('submit', e => {
  e.preventDefault();
  if (document.activeElement === $('qName') && $('qCal').value === '') return lookup();
  const name = $('qName').value.trim(), v = vals(), amt = num($('qAmt').value);
  if (!name) return toast('Enter a food name');
  if ($('qCal').value.trim() === '') return toast('Enter the calories');
  const food = { id: uid(), name, ...v, basis, servG: serv.g, servTxt: serv.txt };
  if (mode === 'meal') { state.meals.push(food); if (save()) { openMeals(); render(); toast('Meal saved'); } return; }
  if (!amt) return toast('Enter an amount above 0');
  const t = times(), next = $('qNext').checked, total = {};
  for (const k of MAC) total[k] = v[k] * t;
  state.entries.push({ ...food, id: uid(), ...total, amt, ts: next ? weekStart(undefined, 1) + 36e5 : Date.now() });
  state.recents = [food, ...state.recents.filter(x => x.name.toLowerCase() !== name.toLowerCase())].slice(0, 12);
  if ($('qSave').checked) state.meals.push({ ...food, id: uid() });
  const ok = save(); $('logDlg').close(); render();
  if (ok) toast(`${next ? 'Queued for next week' : 'Logged'}: ${fmt(total.cal)} cal`);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
});

// ---------- food lookup (USDA FoodData Central) ----------
let searchId = 0, found = [];
const resetLookup = () => { $('lookup').disabled = $('scan').disabled = false; $('lookup').textContent = 'Look up nutrition'; };
// USDA search values are per 100 g (or 100 ml).
function toFood(f) {
  const get = (...ids) => { for (const id of ids) { const n = (f.foodNutrients || []).find(x => x.nutrientId === id); if (n && n.value != null) return num(n.value); } return null; };
  const cal = get(1008, 2048, 2047); if (cal == null) return null;
  const m = (f.foodMeasures || []).find(x => num(x.gramWeight) && !/not specified/i.test(x.disseminationText || ''));
  const servG = num(f.servingSize) || (m ? num(m.gramWeight) : 0);
  const p = { cal, pro: get(1003) || 0, carb: get(1005) || 0, fat: get(1004) || 0 }, brand = f.brandName || f.brandOwner || '';
  const out = { name: tidy(f.description), brand: tidy(brand), basis: servG ? 'serv' : '100g', servG,
    servTxt: String(f.householdServingFullText || (m && m.disseminationText) || '').toLowerCase() };
  for (const k of MAC) out[k] = servG ? p[k] * servG / 100 : p[k];
  return out;
}
const tidy = s => { s = String(s || '').trim(); return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s(])[a-z]/g, c => c.toUpperCase()) : s; };
async function usda(query, types, all, keep = () => true) {
  const q = new URLSearchParams({ api_key: state.settings.key || 'DEMO_KEY', query, dataType: types, pageSize: 12, requireAllWords: all });
  const res = await fetch('https://api.nal.usda.gov/fdc/v1/foods/search?' + q, { signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined });
  if (!res.ok) throw Object.assign(new Error('lookup'), { status: res.status });
  return ((await res.json()).foods || []).filter(keep).map(toFood).filter(Boolean);
}
async function lookup() {
  const q = $('qName').value.trim(); if (!q) return toast('Enter a food name first');
  const id = ++searchId, box = $('results');
  $('lookup').disabled = $('scan').disabled = true; $('lookup').textContent = 'Looking up…';
  let msg = '';
  try {
    const both = async all => (await Promise.all([usda(q, 'Foundation,SR Legacy,Survey (FNDDS)', all), usda(q, 'Branded', all)])).flat();
    let list = await both(true); if (!list.length) list = await both(false);
    if (id !== searchId) return;
    const seen = new Set();
    found = list.filter(f => { const k = [f.name, f.brand, Math.round(f.cal), r1(f.servG)].join('|').toLowerCase(); return !seen.has(k) && seen.add(k); });
    if (!found.length) msg = 'No matches. Try a simpler name, or type the numbers from the label.';
  } catch (e) {
    if (id !== searchId) return;
    found = [];
    msg = e.status === 429 ? 'Lookup limit reached. ' + (state.settings.key ? 'Try again in an hour.' : 'Add a free USDA key in Settings for more.')
      : e.status === 403 ? 'USDA did not accept the lookup key. Check it in Settings.'
      : navigator.onLine === false ? 'You are offline. Type the numbers in, or try again later.' : 'Lookup failed. Try again, or type the numbers in.';
  }
  resetLookup(); box.hidden = false; box.scrollTop = 0;
  box.innerHTML = msg ? `<p class="note" role="status">${esc(msg)}</p>` : found.map((f, i) =>
    `<button type="button" class="res" data-res="${i}"><div class="nm">${esc(f.name)}</div><div class="mt">${esc([f.brand, `${fmt(f.cal)} cal per ${f.servG ? r1(f.servG) + ' g' : '100 g'}${f.servTxt ? ` (${f.servTxt})` : ''}`, `${r1(f.pro)} g protein`].filter(Boolean).join(' · '))}</div></button>`).join('');
}
$('lookup').onclick = lookup;
$('results').addEventListener('click', e => {
  const b = e.target.closest('[data-res]'); if (!b) return;
  useFood(found[b.dataset.res], '');
});
function useFood(f, from) {
  $('qName').value = (f.brand && !f.name.toLowerCase().includes(f.brand.toLowerCase()) ? f.brand + ' ' : '') + f.name;
  setSource(from); fill(f); $('results').hidden = true;
}

// ---------- barcode scan ----------
let stream = null, scanRun = 0, reader = null;
const FORMATS = ['EAN13', 'EAN8', 'UPCA', 'UPCE'];
function loadReader() { // about 1 MB, so it only loads the first time you scan
  return reader ||= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'zxing.js'; s.onload = ok; s.onerror = no; document.head.append(s);
  }).then(() => ZXingWASM.prepareZXingModule({ overrides: { locateFile: (p, pre) => p.endsWith('.wasm') ? new URL('zxing_reader.wasm', document.baseURI).href : pre + p }, fireImmediately: true }))
    .catch(e => { reader = null; throw e; });
}
function stopCam() {
  scanRun++; if (stream) stream.getTracks().forEach(t => t.stop());
  stream = null; $('video').srcObject = null;
}
async function openScan() {
  $('code').value = ''; $('cam').hidden = false; $('scanMsg').textContent = 'Starting the camera…';
  if (!$('scanDlg').open) $('scanDlg').showModal();
  stopCam(); const run = scanRun;
  let step = 'camera';
  try {
    if (!navigator.mediaDevices) throw 0;
    const cam = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
    if (run !== scanRun) return cam.getTracks().forEach(t => t.stop());
    stream = cam; const v = $('video'); v.srcObject = cam; await v.play();
    step = 'reader'; await loadReader();
    if (run !== scanRun) return;
    $('scanMsg').textContent = 'Hold the barcode inside the box, about a hand away.';
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
    let last = '';
    while (run === scanRun) {
      if (v.videoWidth) {
        const k = Math.min(1, 1280 / v.videoWidth); cv.width = v.videoWidth * k; cv.height = v.videoHeight * k;
        cx.drawImage(v, 0, 0, cv.width, cv.height);
        const hit = (await ZXingWASM.readBarcodes(cx.getImageData(0, 0, cv.width, cv.height), { formats: FORMATS, maxNumberOfSymbols: 1 }))[0];
        if (run !== scanRun) return;
        if (hit && hit.text === last) { $('scanDlg').close(); return findCode(hit.text, hit.format); } // two matching reads in a row
        last = hit ? hit.text : '';
      }
      await new Promise(r => setTimeout(r, 120));
    }
  } catch (e) {
    if (run !== scanRun) return;
    console.error(e); stopCam(); $('cam').hidden = true;
    $('scanMsg').textContent = step === 'reader' ? 'The barcode reader did not load. Check your connection, or type the number below.'
      : e && e.name === 'NotAllowedError' ? 'Camera access is off for Fuelbook. Allow it and try again, or type the number below.'
      : 'The camera is not available. Type the number below.';
  }
}
$('scan').onclick = openScan;
$('scanDlg').addEventListener('close', stopCam);
document.addEventListener('visibilitychange', () => { if (document.hidden && $('scanDlg').open) $('scanDlg').close(); });
$('scanForm').addEventListener('submit', e => {
  e.preventDefault(); const c = $('code').value.replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(c.length)) return toast('Enter all 8, 12 or 13 digits');
  if (!validCode(c) && !(c.length === 8 && validCode(expandE(c)))) return toast('That number has a typo. Check the digits.');
  $('scanDlg').close(); findCode(c, c.length === 8 && !validCode(c) ? 'UPCE' : '');
});
const validCode = c => !!c && [...c].reverse().reduce((a, d, i) => a + d * (i % 2 ? 3 : 1), 0) % 10 === 0;
// Short UPC-E codes stand for a full 12-digit UPC.
function expandE(c) {
  if (c.length !== 8) return c;
  const [n, a, b, d, e, f, x, k] = c;
  return n + (x < 3 ? a + b + x + '0000' + d + e + f : x === '3' ? a + b + d + '00000' + e + f : x === '4' ? a + b + d + e + '00000' + f : a + b + d + e + f + '0000' + x) + k;
}
const bare = c => String(c || '').replace(/\D/g, '').replace(/^0+/, '');
async function usdaCode(code) {
  const b = bare(code), q = [...new Set([12, 13, 14].map(n => b.padStart(n, '0')))].join(' ');
  return (await usda(q, 'Branded', false, f => bare(f.gtinUpc) === b))[0];
}
async function offCode(code) { // Open Food Facts: free, no key needed
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_en,brands,serving_size,serving_quantity,nutriments`, { signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined });
  if (res.status === 404) return; if (!res.ok) throw Object.assign(new Error('lookup'), { status: res.status });
  const p = (await res.json()).product; if (!p) return;
  const n = p.nutriments || {}, g = num(p.serving_quantity), name = p.product_name || p.product_name_en, keys = { cal: 'energy-kcal', pro: 'proteins', carb: 'carbohydrates', fat: 'fat' };
  const suffix = n['energy-kcal_100g'] != null ? '_100g' : n['energy-kcal_serving'] != null ? '_serving' : ''; if (!name || !suffix) return;
  const out = { name: tidy(name), brand: tidy(String(p.brands || '').split(',')[0]), servG: g, servTxt: String(p.serving_size || '').replace(/^\s*[\d.]+\s*(g|ml)\s*$/i, '').replace(/\s*\(?\s*[\d.]+\s*(g|ml)\s*\)?\s*$/i, '').trim(), basis: suffix === '_serving' || g ? 'serv' : '100g' };
  for (const k of MAC) out[k] = num(n[keys[k] + suffix]) * (suffix === '_100g' && g ? g / 100 : 1);
  return out;
}
async function findCode(code, format) {
  if (/UPC-?E/i.test(format)) code = expandE(code);
  const id = ++searchId, box = $('results');
  $('lookup').disabled = $('scan').disabled = true; $('lookup').textContent = 'Looking up…'; box.hidden = true;
  const [u, o] = await Promise.allSettled([usdaCode(code), offCode(code)]);
  if (id !== searchId) return;
  resetLookup();
  const f = u.value || o.value;
  if (f) return useFood(f, `From ${u.value ? 'USDA' : 'Open Food Facts'}. Check it against the label.`);
  const failed = [u, o].filter(x => x.status === 'rejected');
  box.innerHTML = `<p class="note" role="status">${navigator.onLine === false ? 'You are offline. Type the numbers in, or scan again later.'
    : failed.length === 2 ? 'Lookup failed. Try again, or type in the label.'
    : u.status === 'rejected' && !state.settings.key ? 'Not found in Open Food Facts, and the USDA demo key is out of lookups. Add a free USDA key in Settings, or type in the label.'
    : `No match for ${esc(code)}. Type in the label and tick Save as a meal to reuse it.`}</p>`;
  box.hidden = false;
}

// ---------- recents, meals, delete ----------
$('logBtn').onclick = () => { openLog(); $('qName').focus(); };
$('chips').onclick = e => { const b = e.target.closest('[data-recent]'); if (b) openLog(state.recents[b.dataset.recent]); };
function openMeals() {
  $('meals').innerHTML = state.meals.map(m => `<div class="entry"><button class="en" data-meal="${esc(m.id)}"><div class="nm">${esc(m.name)}</div><div class="mt">${fmt(m.cal)} cal per ${m.basis === '100g' ? '100 g' : 'serving'} · ${macText(m)}</div></button><button class="x" data-delmeal="${esc(m.id)}" aria-label="Delete ${esc(m.name)}">×</button></div>`).join('') || '<div class="empty">No saved meals yet.</div>';
  $('logDlg').close(); if (!$('mealsDlg').open) $('mealsDlg').showModal();
}
$('mealsBtn').onclick = openMeals;
$('addMeal').onclick = () => openLog(null, 'meal');
function remove(list, id, after) {
  const i = state[list].findIndex(x => x.id === id); if (i < 0) return;
  const [gone] = state[list].splice(i, 1); save(); after();
  toast('Removed ' + gone.name, 'Undo', () => { state[list].splice(i, 0, gone); save(); after(); });
}
$('meals').onclick = e => {
  const d = e.target.closest('[data-delmeal]'), m = e.target.closest('[data-meal]');
  if (d) remove('meals', d.dataset.delmeal, () => { if ($('mealsDlg').open) openMeals(); });
  else if (m) openLog(state.meals.find(x => x.id === m.dataset.meal));
};
document.addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (b) remove('entries', b.dataset.del, render); });

// ---------- settings and backup ----------
const SET = { sBudget: 'budget', sPro: 'pro', sCarb: 'carb', sFat: 'fat' };
function openSettings() {
  for (const id in SET) $(id).value = state.settings[SET[id]] || '';
  $('sStart').value = state.settings.start; $('sKey').value = state.settings.key;
  $('setDlg').showModal(); $('setDlg').scrollTop = 0;
}
$('gear').onclick = openSettings;
$('setForm').addEventListener('submit', e => {
  e.preventDefault();
  const n = v => num(v.replace(/[,\s]/g, ''));
  if (!n($('sBudget').value)) return toast('Enter your weekly calories');
  for (const id in SET) state.settings[SET[id]] = n($(id).value);
  state.settings.start = +$('sStart').value; state.settings.key = $('sKey').value.trim();
  const ok = save(); $('setDlg').close(); render(); if (ok) toast('Settings saved');
});
$('backup').onclick = async () => {
  const data = { ...state, settings: { ...state.settings, key: '' } }; // the key is private, so it stays out of the file
  const file = new File([JSON.stringify(data)], `fuelbook-backup-${new Date().toLocaleDateString('en-CA')}.json`, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
};
$('restore').onclick = () => $('file').click();
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let next;
  try { const d = JSON.parse(await f.text()); if (!d || !Array.isArray(d.entries)) throw 0; next = clean(d); }
  catch { return toast('That is not a Fuelbook backup file'); }
  if (state.entries.length && !confirm(`Replace the log on this phone with this backup (${next.entries.length} entries)?`)) return;
  const old = state; next.settings.key = state.settings.key; state = next;
  if (!save()) { state = old; return; }
  $('setDlg').close(); render(); toast(`Restored ${state.entries.length} entries`);
};

// ---------- start ----------
render();
const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
$('installTip').hidden = installed || !/iPhone|iPad/.test(navigator.userAgent);
if (!state.settings.budget && $('installTip').hidden) openSettings();
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); }); // roll the week over when reopened
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
