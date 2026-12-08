const STORAGE_KEY = 'ecopark-study-v2';
const CAPACITY = 24;
const EMISSION_FACTORS = { petrol: 2.31, diesel: 2.68 };
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const slotCatalog = Array.from({ length: CAPACITY }, (_, i) => {
  const row = Math.floor(i / 8), col = i % 8;
  return { id: `A${String(i + 1).padStart(2, '0')}`, type: i < 18 ? 'four' : 'two', distance: 24 + row * 21 + (7 - col) * 5 + (row === 2 ? 13 : 0) };
});

function makeDemoData() {
  const now = Date.now();
  const parked = [
    { slotIndex: 2, registration: 'KA 03 MN 4521', type: 'four', fuel: 'petrol', mileage: 15 },
    { slotIndex: 6, registration: 'KA 05 AB 1736', type: 'four', fuel: 'diesel', mileage: 19 },
    { slotIndex: 10, registration: 'KA 01 CD 8204', type: 'four', fuel: 'petrol', mileage: 16 },
    { slotIndex: 18, registration: 'KA 51 XY 9910', type: 'two', fuel: 'petrol', mileage: 42 },
  ];
  const records = parked.map((vehicle, i) => {
    const slot = slotCatalog[vehicle.slotIndex];
    const distance = slot.distance / 1000;
    return {
      id: `fresh-${i + 1}`, registration: vehicle.registration, type: vehicle.type,
      fuel: vehicle.fuel, mileage: vehicle.mileage, slot: slot.id,
      distanceKm: distance, traditionalKm: distance + 0.16 + i * 0.035,
      enteredAt: now - (i + 1) * 12 * 60000, exitedAt: null, demo: true
    };
  });
  return { records, recommended: null };
}
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) { const data = JSON.parse(raw); if (data && Array.isArray(data.records)) return data; }
  } catch (error) { console.warn('Could not load saved EcoPark data.', error); }
  const data = makeDemoData(); saveState(data); return data;
}
let state = loadState();
let currentFilter = 'all';
let searchTerm = '';
let toastTimer;

function saveState(next = state) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); }
  catch (error) { console.warn('Could not save EcoPark data.', error); }
}
const activeRecords = () => state.records.filter(r => !r.exitedAt);
const usedSlotIds = () => new Set(activeRecords().map(r => r.slot));
const round = (n, digits = 2) => Number(n.toFixed(digits));
function estimates(record) {
  const beforeFuel = record.traditionalKm / record.mileage;
  const afterFuel = record.distanceKm / record.mileage;
  const savedFuel = Math.max(0, beforeFuel - afterFuel);
  const factor = EMISSION_FACTORS[record.fuel] || EMISSION_FACTORS.petrol;
  return { beforeFuel, afterFuel, savedFuel, beforeCo2: beforeFuel * factor, afterCo2: afterFuel * factor, savedCo2: savedFuel * factor, savedKm: Math.max(0, record.traditionalKm - record.distanceKm) };
}
function formatTime(timestamp) {
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
function formatDate(timestamp) {
  const d = new Date(timestamp), today = new Date();
  return d.toDateString() === today.toDateString() ? `Today, ${formatTime(timestamp)}` : d.toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}
function getTotals(records = state.records) {
  return records.reduce((acc, r) => {
    const e = estimates(r); acc.beforeKm += r.traditionalKm; acc.afterKm += r.distanceKm; acc.savedKm += e.savedKm;
    acc.beforeFuel += e.beforeFuel; acc.afterFuel += e.afterFuel; acc.savedFuel += e.savedFuel; acc.beforeCo2 += e.beforeCo2; acc.afterCo2 += e.afterCo2; acc.savedCo2 += e.savedCo2; return acc;
  }, { beforeKm: 0, afterKm: 0, savedKm: 0, beforeFuel: 0, afterFuel: 0, savedFuel: 0, beforeCo2: 0, afterCo2: 0, savedCo2: 0 });
}
function createSlotNode(slot, used, recommended) {
  const record = activeRecords().find(r => r.slot === slot.id);
  const status = record ? 'occupied' : slot.id === recommended ? 'recommended' : 'available';
  const node = document.createElement('button');
  node.className = `slot ${status}`; node.type = 'button'; node.title = record ? `${slot.id} · ${record.registration} · Click to register exit` : `${slot.id} · ${slot.type === 'two' ? 'Two-wheeler' : 'Four-wheeler'} · ${slot.distance} m from entrance`;
  node.innerHTML = `<span class="slot-car">${record ? (record.type === 'two' ? '◉' : '▰') : (status === 'recommended' ? '✦' : '·')}</span><span class="slot-label">${slot.id}</span><span class="slot-kind">${slot.type === 'two' ? '2W' : '4W'}</span>`;
  if (record) node.addEventListener('click', () => exitVehicle(record.id));
  return node;
}
function renderLots() {
  const used = usedSlotIds();
  ['#lot-visual', '#lot-visual-full'].forEach(sel => {
    const host = $(sel); if (!host) return; host.replaceChildren();
    slotCatalog.forEach(slot => host.append(createSlotNode(slot, used, state.recommended)));
  });
  const occupied = used.size;
  $('#nav-occupied').textContent = occupied;
  $('#stat-occupancy').textContent = `${Math.round(occupied / CAPACITY * 100)}%`;
  $('#stat-slots').textContent = `${occupied} / ${CAPACITY} spaces`;
  $('#occupancy-bar').style.width = `${occupied / CAPACITY * 100}%`;
  $('#stat-available').textContent = `${CAPACITY - occupied} spaces available`;
  $('#parking-capacity').textContent = `${occupied} / ${CAPACITY} OCCUPIED`;
  $('#quick-available').textContent = CAPACITY - occupied; $('#quick-occupied').textContent = occupied;
  $('#quick-two').textContent = activeRecords().filter(r => r.type === 'two').length;
  $('#quick-four').textContent = activeRecords().filter(r => r.type === 'four').length;
}
function renderOverview() {
  const totals = getTotals();
  const today = new Date().toDateString();
  $('#stat-today').textContent = state.records.filter(r => new Date(r.enteredAt).toDateString() === today).length;
  $('#stat-fuel').innerHTML = `${round(totals.savedFuel).toFixed(2)} <i>L</i>`;
  $('#stat-co2').innerHTML = `${round(totals.savedCo2).toFixed(2)} <i>kg</i>`;
  renderComparison('#overview-chart', totals.beforeKm, totals.afterKm, 'km');
  const rows = [...state.records].sort((a,b) => (b.exitedAt || b.enteredAt) - (a.exitedAt || a.enteredAt)).slice(0, 5);
  const list = $('#activity-list'); list.replaceChildren(); $('#activity-empty').classList.toggle('hidden', rows.length > 0); list.classList.toggle('hidden', rows.length === 0);
  rows.forEach(r => {
    const exited = Boolean(r.exitedAt), row = document.createElement('div'); row.className = 'activity-row';
    row.innerHTML = `<span class="activity-icon ${exited ? 'exit' : ''}">${exited ? '↙' : '↗'}</span><div class="activity-copy"><b>${escapeHtml(r.registration)}</b><small>${exited ? 'Exited' : 'Parked'} at ${r.slot} · ${r.type === 'two' ? 'Two-wheeler' : 'Four-wheeler'}</small></div><span class="activity-time">${formatTime(exited ? r.exitedAt : r.enteredAt)}</span>`;
    list.append(row);
  });
}
function renderComparison(target, before, after, unit) {
  const max = Math.max(before, after, .01);
  $(target).innerHTML = `<div class="compare-group"><div class="compare-bar traditional" style="height:${Math.max(4,before/max*70)}px" title="Traditional: ${round(before,3)} ${unit}"></div><div class="compare-bar smart" style="height:${Math.max(4,after/max*70)}px" title="Smart: ${round(after,3)} ${unit}"></div><span class="compare-label">Search distance</span></div>`;
}
function renderAnalytics() {
  const records = state.records, t = getTotals(records);
  $('#ana-distance').innerHTML = `${round(t.savedKm,3)} <i>km</i>`;
  $('#ana-fuel').innerHTML = `${round(t.savedFuel).toFixed(2)} <i>L</i>`;
  $('#ana-co2').innerHTML = `${round(t.savedCo2).toFixed(2)} <i>kg</i>`;
  $('#ana-reduction').textContent = t.beforeKm ? `${Math.round(t.savedKm / t.beforeKm * 100)}%` : '—';
  const max = Math.max(t.beforeKm, t.afterKm, .001);
  $('#distance-chart').innerHTML = `<div class="bar-column"><div class="bar traditional" style="height:${Math.max(3,t.beforeKm/max*135)}px"><span class="bar-value">${round(t.beforeKm,2)} km</span></div><div class="bar smart" style="height:${Math.max(3,t.afterKm/max*135)}px"><span class="bar-value">${round(t.afterKm,2)} km</span></div><span class="bar-caption">Search distance</span></div>`;
}
function renderRecords() {
  const query = searchTerm.toLowerCase();
  const filtered = [...state.records].filter(r => currentFilter === 'all' || (currentFilter === 'parked' ? !r.exitedAt : Boolean(r.exitedAt)))
    .filter(r => !query || `${r.registration} ${r.slot} ${r.type} ${r.fuel}`.toLowerCase().includes(query))
    .sort((a,b) => b.enteredAt-a.enteredAt);
  const body = $('#records-body'); body.replaceChildren();
  filtered.forEach(r => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><span class="table-vehicle"><span class="vehicle-badge">${r.type === 'two' ? '◉' : '▰'}</span><b>${escapeHtml(r.registration)}</b></span></td><td>${r.type === 'two' ? 'Two-wheeler' : 'Four-wheeler'} · ${capitalize(r.fuel)}</td><td><span class="slot-tag">${escapeHtml(r.slot)}</span></td><td>${formatDate(r.enteredAt)}</td><td>${round(r.distanceKm,3)} km</td><td><span class="status-tag ${r.exitedAt ? 'exited' : 'parked'}">${r.exitedAt ? 'EXITED' : 'PARKED'}</span></td><td>${r.exitedAt ? '' : `<button class="exit-button" data-exit="${r.id}">Register exit</button>`}</td>`;
    body.append(tr);
  });
  $$('.exit-button', body).forEach(btn => btn.addEventListener('click', () => exitVehicle(btn.dataset.exit)));
  $('#records-empty').classList.toggle('hidden', filtered.length > 0);
  $('.table-scroll').classList.toggle('hidden', filtered.length === 0);
  $('#records-count').textContent = `${filtered.length} ${filtered.length === 1 ? 'record' : 'records'}${query || currentFilter !== 'all' ? ' shown' : ''}`;
}
function render() { renderLots(); renderOverview(); renderAnalytics(); renderRecords(); }
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])); }
function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function showToast(message) {
  $('#toast-message').textContent = message; $('#toast').classList.remove('hidden'); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.add('hidden'), 2800);
}
function showView(view) {
  $$('.view').forEach(section => section.classList.toggle('active', section.id === `view-${view}`));
  $$('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.view === view));
  const labels = { overview:'Overview', parking:'Live parking', analytics:'Impact analytics', experiment:'Experiment lab', records:'Vehicle records' };
  $('#crumb-title').textContent = labels[view] || 'Overview';
  if (location.hash !== `#${view}`) history.replaceState(null, '', `#${view}`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
const STATE_CODES = new Set([
  'AN', 'AP', 'AR', 'AS', 'BR', 'CG', 'CH', 'DD', 'DL', 'DN',
  'GA', 'GJ', 'HP', 'HR', 'JH', 'JK', 'KA', 'KL', 'LA', 'LD',
  'MH', 'ML', 'MN', 'MP', 'MZ', 'NL', 'OD', 'OR', 'PB', 'PY',
  'RJ', 'SK', 'TG', 'TN', 'TR', 'TS', 'UA', 'UK', 'UP', 'WB'
]);

/** Validates an Indian RTO or Bharat (BH) number plate and returns its normalized format, or null if invalid. */
function parseValidRegistration(raw) {
  const compact = String(raw || '').toUpperCase().replace(/[\s-]+/g, '');
  const bhMatch = compact.match(/^(\d{2})BH(?!0000)(\d{4})([A-Z]{1,2})$/);
  if (bhMatch) return `${bhMatch[1]} BH ${bhMatch[2]} ${bhMatch[3]}`;
  const stateMatch = compact.match(/^([A-Z]{2})(0[1-9]|[1-9]\d?)([A-Z]{1,3})(?!0000)(\d{4})$/);
  if (!stateMatch || !STATE_CODES.has(stateMatch[1])) return null;
  if (stateMatch[2].length === 1 && stateMatch[1] !== 'DL') return null;
  return `${stateMatch[1]} ${stateMatch[2]} ${stateMatch[3]} ${stateMatch[4]}`;
}

function clearFormErrors() {
  $('#form-error').classList.add('hidden');
  $('#registration').classList.remove('input-invalid');
  $('#mileage').classList.remove('input-invalid');
}

function openModal() { $('#entry-modal').classList.remove('hidden'); $('#registration').focus(); }
function closeModal() { $('#entry-modal').classList.add('hidden'); $('#entry-form').reset(); clearFormErrors(); }
function findNearestSlot(type) {
  const used = usedSlotIds();
  return slotCatalog.filter(s => s.type === type && !used.has(s.id)).sort((a,b) => a.distance - b.distance)[0];
}
function registerVehicle(event) {
  event.preventDefault();
  clearFormErrors();
  const registration = parseValidRegistration($('#registration').value);
  const type = $('#vehicle-type').value, fuel = $('#fuel-type').value, mileage = Number($('#mileage').value);
  const error = $('#form-error');
  if (!registration) {
    $('#registration').classList.add('input-invalid');
    error.textContent = 'Not valid: enter a valid number plate (e.g. KA 03 MN 4521 or 23 BH 1234 AB).';
    error.classList.remove('hidden');
    $('#registration').focus();
    return;
  }
  if (Number.isNaN(mileage) || mileage <= 0 || mileage > 100) {
    $('#mileage').classList.add('input-invalid');
    error.textContent = 'Not valid: enter a mileage between 1 and 100 km/L.';
    error.classList.remove('hidden');
    $('#mileage').focus();
    return;
  }
  if (activeRecords().some(r => r.registration.toLowerCase() === registration.toLowerCase())) {
    $('#registration').classList.add('input-invalid');
    error.textContent = 'This vehicle is already parked in the lot.';
    error.classList.remove('hidden');
    $('#registration').focus();
    return;
  }
  const slot = findNearestSlot(type);
  if (!slot) { error.textContent = `There are no available ${type === 'two' ? 'two-wheeler' : 'four-wheeler'} spaces right now.`; error.classList.remove('hidden'); return; }
  const distanceKm = slot.distance / 1000;
  const crowding = activeRecords().length / CAPACITY;
  const traditionalKm = Math.max(distanceKm + .075, .22 + crowding * .54 + ((state.records.length % 5) * .025));
  const record = { id: `v-${Date.now()}-${Math.random().toString(16).slice(2,7)}`, registration, type, fuel, mileage, slot: slot.id, distanceKm, traditionalKm, enteredAt: Date.now(), exitedAt: null };
  state.records.push(record); state.recommended = slot.id; saveState(); render(); closeModal(); showView('parking'); showToast(`${registration} assigned to ${slot.id}`);
}
function exitVehicle(id) {
  const record = state.records.find(r => r.id === id && !r.exitedAt); if (!record) return;
  record.exitedAt = Date.now(); state.recommended = null; saveState(); render(); showToast(`${record.registration} checked out · ${record.slot} is available`);
}
function runExperiment() {
  const count = Number($('#vehicle-count').value), occupancy = Number($('.occupancy-option.selected').dataset.occupancy) / 100;
  const baseSmartKm = .19 + occupancy * .075;
  const traditionalKm = .38 + occupancy * .48;
  const smartKm = Math.min(baseSmartKm, traditionalKm);
  const avgMileage = 15, factor = EMISSION_FACTORS.petrol;
  const beforeFuel = count * traditionalKm / avgMileage, afterFuel = count * smartKm / avgMileage;
  const savedFuel = beforeFuel - afterFuel, savedCo2 = savedFuel * factor;
  const reduction = Math.round((traditionalKm - smartKm) / traditionalKm * 100);
  $('#experiment-placeholder').classList.add('hidden'); $('#experiment-output').classList.remove('hidden');
  $('#results-heading').textContent = `${count} vehicles · ${Math.round(occupancy*100)}% occupancy`;
  $('#results-badge').textContent = 'SIMULATION COMPLETE';
  $('#experiment-output').innerHTML = `<div class="results-summary"><div class="result-tile"><span>FUEL SAVED</span><b>${savedFuel.toFixed(2)} L</b><small>estimated per run</small></div><div class="result-tile"><span>CO₂ AVOIDED</span><b>${savedCo2.toFixed(2)} kg</b><small>estimated per run</small></div><div class="result-tile"><span>SEARCH REDUCTION</span><b>${reduction}%</b><small>average distance</small></div></div><div class="result-comparison"><div class="result-row"><span>Traditional</span><div class="result-track"><i style="width:100%"></i></div><b>${traditionalKm.toFixed(2)} km</b></div><div class="result-row smart-row"><span>Smart allocation</span><div class="result-track"><i style="width:${Math.round(smartKm/traditionalKm*100)}%"></i></div><b>${smartKm.toFixed(2)} km</b></div></div><div class="experiment-insight">At ${Math.round(occupancy*100)}% occupancy, smart allocation reduces estimated search distance by <b>${reduction}%</b> across ${count} arrivals.</div>`;
}
function downloadCsv(filename, headers, rows) {
  const quote = v => `"${String(v ?? '').replace(/"/g,'""')}"`;
  const csv = [headers, ...rows].map(row => row.map(quote).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url);
}
function exportRecords() {
  const rows = state.records.map(r => { const e = estimates(r); return [r.registration,r.type,r.fuel,r.mileage,r.slot,new Date(r.enteredAt).toISOString(),r.exitedAt ? new Date(r.exitedAt).toISOString() : '',r.distanceKm,r.traditionalKm,e.afterFuel,e.beforeFuel,e.afterCo2,e.beforeCo2,e.savedFuel,e.savedCo2]; });
  downloadCsv('ecopark-vehicle-records.csv',['Registration','Vehicle type','Fuel','Mileage km/L','Slot','Arrival time','Exit time','Smart search km','Traditional search km','Smart fuel L','Traditional fuel L','Smart CO2 kg','Traditional CO2 kg','Fuel saved L','CO2 avoided kg'],rows);
}
function exportAnalytics() {
  const t = getTotals();
  downloadCsv('ecopark-impact-summary.csv',['Metric','Traditional estimate','Smart estimate','Estimated savings','Unit'],[
    ['Search distance',round(t.beforeKm,4),round(t.afterKm,4),round(t.savedKm,4),'km'],['Fuel consumption',round(t.beforeFuel,4),round(t.afterFuel,4),round(t.savedFuel,4),'L'],['CO2 emissions',round(t.beforeCo2,4),round(t.afterCo2,4),round(t.savedCo2,4),'kg CO2'],['Search distance reduction',t.beforeKm ? round(t.savedKm/t.beforeKm*100,1) : 0,'',t.beforeKm ? round(t.savedKm/t.beforeKm*100,1) : 0,'%']]);
}

$$('.nav-item').forEach(button => button.addEventListener('click', () => showView(button.dataset.view)));
$$('[data-goto]').forEach(button => button.addEventListener('click', () => showView(button.dataset.goto)));
['#open-entry','#open-entry-parking','#activity-entry','#records-entry'].forEach(sel => $(sel).addEventListener('click', openModal));
$('#close-modal').addEventListener('click', closeModal);
$('#entry-modal').addEventListener('click', e => { if (e.target === $('#entry-modal')) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
$('#entry-form').addEventListener('submit', registerVehicle);
['#registration', '#mileage'].forEach(sel => $(sel).addEventListener('input', clearFormErrors));
$('#record-search').addEventListener('input', e => { searchTerm = e.target.value; renderRecords(); });
$$('.filter-tab').forEach(tab => tab.addEventListener('click', () => { currentFilter = tab.dataset.filter; $$('.filter-tab').forEach(t => t.classList.toggle('selected', t === tab)); renderRecords(); }));
$('#vehicle-count').addEventListener('input', e => { $('#vehicle-count-display').textContent = `${e.target.value} vehicles`; });
$$('.occupancy-option').forEach(btn => btn.addEventListener('click', () => { $$('.occupancy-option').forEach(b => b.classList.toggle('selected', b === btn)); }));
$('#run-experiment').addEventListener('click', runExperiment);
$('#export-records').addEventListener('click', exportRecords);
$('#export-analytics').addEventListener('click', exportAnalytics);
const initialView = ['overview','parking','analytics','experiment','records'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
render(); showView(initialView);
