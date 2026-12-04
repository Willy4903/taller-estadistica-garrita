/* Vigía Dengue: tablero demostrativo. Todos los datos son sintéticos y deterministas. */
(() => {
'use strict';

// ---------- utilidades ----------
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const fmt = n => Math.round(n).toLocaleString('es-PE');
const fmt1 = n => n.toLocaleString('es-PE', {minimumFractionDigits: 1, maximumFractionDigits: 1});
const pct = n => (n >= 0 ? '+' : '') + fmt1(n * 100) + ' %';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function gauss(r) { const u = r() || 1e-9, v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

// ---------- datos base ----------
// lon, lat aproximados del centro de cada departamento; pop en miles (redondeado); base = vulnerabilidad ilustrativa 0-1
const DEPS = [
  ['TUM','Tumbes',-80.45,-3.75,260,.86],['PIU','Piura',-80.3,-5.2,2100,.9],['LAM','Lambayeque',-79.8,-6.4,1340,.72],
  ['LAL','La Libertad',-78.6,-7.9,2050,.55],['CAJ','Cajamarca',-78.6,-6.4,1460,.44],['AMA','Amazonas',-78.0,-5.3,430,.66],
  ['LOR','Loreto',-74.6,-4.2,1060,.88],['SAM','San Martín',-76.7,-7.0,920,.82],['UCA','Ucayali',-73.9,-9.4,600,.8],
  ['HUC','Huánuco',-75.9,-9.5,780,.5],['ANC','Áncash',-77.6,-9.4,1200,.36],['PAS','Pasco',-75.4,-10.5,280,.28],
  ['LIM','Lima',-76.7,-11.9,10900,.35],['CAL','Callao',-77.4,-12.1,1150,.25],['JUN','Junín',-74.9,-11.6,1380,.52],
  ['HUV','Huancavelica',-75.1,-13.0,370,.06],['ICA','Ica',-75.6,-14.4,990,.46],['AYA','Ayacucho',-74.1,-13.6,670,.3],
  ['APU','Apurímac',-73.0,-14.0,430,.1],['CUS','Cusco',-72.2,-13.0,1360,.42],['MDD','Madre de Dios',-70.5,-12.0,180,.74],
  ['PUN','Puno',-70.0,-15.2,1240,.15],['ARE','Arequipa',-72.4,-15.9,1520,.04],['MOQ','Moquegua',-70.9,-16.9,200,.03],
  ['TAC','Tacna',-70.3,-17.6,380,.02]
].map(([id, name, lon, lat, pop, base], i) => ({id, name, lon, lat, pop, base, i}));

// contorno aproximado del Perú (lon, lat)
const PERU = [[-80.3,-3.4],[-79.9,-4.4],[-79.3,-4.9],[-78.7,-4.6],[-78.4,-3.5],[-77.9,-2.9],[-76.6,-2.6],[-75.6,-1.6],[-75.3,-.9],[-75.2,-.1],
  [-74.4,-.9],[-73.5,-1.4],[-72.9,-2.4],[-71.8,-2.2],[-70.9,-2.3],[-70.1,-2.7],[-70.0,-4.2],[-71.2,-4.5],[-72.9,-5.2],[-73.9,-7.3],[-73.7,-7.9],
  [-74.0,-8.0],[-73.4,-9.0],[-72.4,-9.5],[-72.2,-10.0],[-70.6,-9.5],[-70.6,-11.0],[-69.6,-10.95],[-68.7,-12.5],[-68.9,-13.0],[-68.9,-14.2],
  [-69.4,-15.2],[-69.0,-15.7],[-69.5,-17.5],[-70.4,-18.35],[-71.4,-17.7],[-72.5,-16.7],[-74.0,-15.8],[-75.2,-15.3],[-76.0,-14.0],[-76.3,-13.3],
  [-77.0,-12.2],[-77.7,-11.0],[-78.5,-9.5],[-79.0,-8.3],[-79.6,-7.2],[-80.0,-6.6],[-81.1,-6.0],[-81.3,-4.7],[-80.8,-3.9]];

const LEVELS = [
  {k:4, name:'Muy alto', color:'#ef4444', min:70},
  {k:3, name:'Alto', color:'#f97316', min:50},
  {k:2, name:'Moderado', color:'#eab308', min:30},
  {k:1, name:'Bajo', color:'#22c55e', min:0}
];
const levelOf = s => LEVELS.find(l => s >= l.min);

// semanas: t = 0..99 => SE 1-2025 .. SE 48-2026
const NW = 100;
const weekInfo = t => t < 52 ? {wk: t + 1, yr: 2025} : {wk: t - 51, yr: 2026};
const weekLabel = t => { const w = weekInfo(t); return `SE ${w.wk}-${w.yr}`; };
const weekShort = t => { const w = weekInfo(t); return `${w.wk}/${String(w.yr).slice(2)}`; };
function seasonal(t) {
  const {wk, yr} = weekInfo(t);
  const amp = yr === 2025 ? 1 : .72;
  const peak = yr === 2025 ? 13 : 15;
  return .1 + amp * Math.exp(-((wk - peak) ** 2) / (2 * 6.5 ** 2)) + .17 * Math.exp(-((wk - 52) ** 2) / (2 * 5 ** 2)) + .12 * Math.exp(-((wk + 1) ** 2) / 50);
}
const expected = (d, t) => (d.pop / 100) * 55 * d.base ** 2 * seasonal(t);

// series observadas por departamento
const OBS = DEPS.map(d => {
  const r = rng(1000 + d.i * 97);
  const shift = .85 + r() * .3;
  let e = 0;
  return Array.from({length: NW}, (_, t) => { e = .6 * e + .18 * gauss(r); return Math.max(0, Math.round(expected(d, t) * shift * Math.exp(e))); });
});
const NAT = Array.from({length: NW}, (_, t) => OBS.reduce((s, o) => s + o[t], 0));

// ---------- métricas por semana ----------
function metrics(t) {
  const rows = DEPS.map(d => {
    const o = OBS[d.i];
    const last4 = o.slice(t - 3, t + 1).reduce((a, b) => a + b, 0);
    const prev4 = o.slice(t - 7, t - 3).reduce((a, b) => a + b, 0);
    const inc4 = last4 / (d.pop / 100);
    const trend = prev4 > 0 ? last4 / prev4 - 1 : 0;
    const score = Math.round(100 * (.45 * d.base + .35 * clamp(inc4 / 80, 0, 1) + .2 * clamp((trend + .5), 0, 1)));
    return {d, name: d.name, score, level: levelOf(score), cases: o[t], inc4, trend, pop: d.pop};
  });
  const w = rows.map(r => Math.sqrt(r.pop) * (.5 + r.d.base));
  const nat = Math.round(rows.reduce((s, r, i) => s + r.score * w[i], 0) / w.reduce((a, b) => a + b, 0));
  return {rows, nat};
}

// ---------- pronóstico ----------
function forecast(series, expFn, t, h) {
  // factor de nivel: observado / esperado en las últimas 6 semanas
  let so = 0, se = 0;
  for (let k = t - 5; k <= t; k++) { so += series[k]; se += expFn(k); }
  const lvl = se > 0 ? so / se : 1;
  const out = [];
  for (let k = 1; k <= h; k++) {
    const tt = t + k;
    const s = expFn(tt) * lvl;
    const sd = .1 * Math.sqrt(k) + .04 * k;
    out.push({t: tt, mean: s, lo: s * Math.exp(-1.2816 * sd), hi: s * Math.exp(1.2816 * sd)});
  }
  return out;
}
const expDep = d => k => expected(d, k);
const expNat = k => DEPS.reduce((s, d) => s + expected(d, k), 0);
const labelAny = t => {
  if (t < NW) return weekShort(t);
  const n = t - 52 + 1; return n <= 52 ? `${n}/26` : `${n - 52}/27`;
};
const labelLong = t => {
  if (t < NW) return weekLabel(t);
  const n = t - 52 + 1; return n <= 52 ? `SE ${n}-2026` : `SE ${n - 52}-2027`;
};

// ---------- estado ----------
const state = {t: NW - 1, h: 4, view: 'resumen', dep: 'PIU', shapDep: 'PIU', sort: {k: 'score', dir: -1}, q: ''};
let M = metrics(state.t), Mprev = metrics(state.t - 1);

// ---------- Chart.js ----------
Chart.defaults.color = '#8fa0bb';
Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
Chart.defaults.font.size = 11;
Chart.defaults.borderColor = '#1a2740';
Chart.defaults.plugins.legend.labels.boxWidth = 10;
Chart.defaults.plugins.legend.labels.boxHeight = 10;
Chart.defaults.plugins.tooltip.backgroundColor = '#0b1424';
Chart.defaults.plugins.tooltip.borderColor = '#2a3a59';
Chart.defaults.plugins.tooltip.borderWidth = 1;
Chart.defaults.maintainAspectRatio = false;
const charts = {};
function draw(id, cfg) { if (charts[id]) charts[id].destroy(); charts[id] = new Chart(document.getElementById(id), cfg); }
const PAL = ['#ef4444', '#f97316', '#38bdf8', '#a78bfa', '#22c55e', '#eab308'];

// ---------- KPIs ----------
function kpi(title, value, note, cls, badgeColor) {
  return `<div class="kpi"><span class="badge" style="color:${badgeColor || '#38bdf8'};background:${(badgeColor || '#38bdf8')}22"><i></i></span><h3>${title}</h3><div class="v">${value}</div><p class="${cls || ''}">${note}</p></div>`;
}
const arrow = v => v > 0 ? 'up' : v < 0 ? 'down' : 'flat';

function renderKpis() {
  const t = state.t;
  const lv = levelOf(M.nat), dNat = M.nat - Mprev.nat;
  const c4 = M.rows.filter(r => r.level.k === 4).length, c4p = Mprev.rows.filter(r => r.level.k === 4).length;
  const c3 = M.rows.filter(r => r.level.k === 3).length, c3p = Mprev.rows.filter(r => r.level.k === 3).length;
  const cw = NAT[t], cwp = NAT[t - 1];
  const l4 = NAT.slice(t - 3, t + 1).reduce((a, b) => a + b, 0), p4 = NAT.slice(t - 7, t - 3).reduce((a, b) => a + b, 0);
  const tr = l4 / p4 - 1;
  const sgn = n => (n > 0 ? '+' : '') + n;
  $('#kpis').innerHTML =
    kpi('Riesgo nacional', `${M.nat}<small> /100</small>`, `Nivel ${lv.name.toUpperCase()} · ${sgn(dNat)} vs. semana anterior`, arrow(dNat), lv.color) +
    kpi('Departamentos riesgo muy alto', c4, `De 25 departamentos · ${sgn(c4 - c4p)} vs. SE anterior`, arrow(c4 - c4p), '#ef4444') +
    kpi('Departamentos riesgo alto', c3, `De 25 departamentos · ${sgn(c3 - c3p)} vs. SE anterior`, arrow(c3 - c3p), '#f97316') +
    kpi('Casos de la semana', fmt(cw), `${pct(cw / cwp - 1)} frente a la SE anterior`, arrow(cw - cwp), '#38bdf8') +
    kpi('Tendencia agregada', `${tr >= 0 ? '↑' : '↓'} ${fmt1(Math.abs(tr * 100))} %`, 'Últimas 4 semanas frente a las 4 previas', arrow(tr), tr >= 0 ? '#ef4444' : '#22c55e') +
    kpi('Estado El Niño costero', 'Alerta', 'Escenario ilustrativo, no oficial', 'flat', '#f59e0b');
  $('#resSub').textContent = `Escenario sintético de vigilancia · ${weekLabel(t)}`;
}

// ---------- mapa ----------
const MAP = {x0: -81.6, y0: 0.3, k: 29.5, ox: 8, oy: 8};
const px = lon => MAP.ox + (lon - MAP.x0) * MAP.k;
const py = lat => MAP.oy + (MAP.y0 - lat) * MAP.k;
function renderMap() {
  const svg = $('#map');
  const maxC = Math.max(...M.rows.map(r => r.cases), 1);
  let g = '';
  for (let lat = 0; lat >= -18; lat -= 3) g += `<line class="grat" x1="0" x2="400" y1="${py(lat)}" y2="${py(lat)}"/>`;
  for (let lon = -81; lon <= -69; lon += 3) g += `<line class="grat" y1="0" y2="570" x1="${px(lon)}" x2="${px(lon)}"/>`;
  g += `<polygon class="outline" points="${PERU.map(([a, b]) => `${px(a).toFixed(1)},${py(b).toFixed(1)}`).join(' ')}"/>`;
  g += `<text class="sea" x="${px(-81.3)}" y="${py(-16.8)}">OCÉANO</text><text class="sea" x="${px(-81.3)}" y="${py(-17.4)}">PACÍFICO</text>`;
  const rows = [...M.rows].sort((a, b) => b.cases - a.cases);
  for (const r of rows) {
    const R = 4 + 20 * Math.sqrt(r.cases / maxC);
    g += `<circle data-id="${r.d.id}" cx="${px(r.d.lon)}" cy="${py(r.d.lat)}" r="${R.toFixed(1)}" fill="${r.level.color}" fill-opacity=".82" class="${r.d.id === state.dep ? 'sel' : ''}"/>`;
  }
  for (const r of M.rows) if (r.level.k >= 3 || r.d.pop > 2000) g += `<text x="${px(r.d.lon) + 6}" y="${py(r.d.lat) - 7}">${r.name}</text>`;
  svg.innerHTML = g;
  svg.querySelectorAll('circle').forEach(c => {
    c.addEventListener('mousemove', e => showTip(e, c.dataset.id));
    c.addEventListener('mouseleave', () => { $('#tip').hidden = true; });
    c.addEventListener('click', () => { state.dep = state.shapDep = c.dataset.id; syncDepSelects(); renderMap(); });
  });
}
function showTip(e, id) {
  const r = M.rows.find(x => x.d.id === id), tip = $('#tip'), box = $('.map-wrap').getBoundingClientRect();
  tip.innerHTML = `<h4>${r.name}</h4><span class="lv" style="background:${r.level.color}">${r.level.name.toUpperCase()}</span>
    <dl><dt>Puntaje de riesgo</dt><dd>${r.score}</dd><dt>Casos semana</dt><dd>${fmt(r.cases)}</dd>
    <dt>Incidencia 4s</dt><dd>${fmt1(r.inc4)}</dd><dt>Población (miles)</dt><dd>${fmt(r.pop)}</dd><dt>Tendencia</dt><dd class="${arrow(r.trend)}">${pct(r.trend)}</dd></dl>`;
  tip.hidden = false;
  let x = e.clientX - box.left + 14, y = e.clientY - box.top + 10;
  if (x + 210 > box.width) x -= 230;
  tip.style.left = x + 'px'; tip.style.top = Math.min(y, box.height - 170) + 'px';
}

// ---------- curvas ----------
function renderCurves() {
  const t = state.t, from = t - 25;
  const top = [...M.rows].sort((a, b) => b.score - a.score).slice(0, 4);
  const labels = Array.from({length: 26}, (_, i) => weekShort(from + i));
  draw('cCurves', {type: 'line', data: {labels, datasets: top.map((r, i) => ({
    label: r.name, data: OBS[r.d.i].slice(from, t + 1), borderColor: PAL[i], backgroundColor: PAL[i], borderWidth: 2, pointRadius: 0, tension: .35}))},
    options: {interaction: {mode: 'index', intersect: false}, plugins: {legend: {position: 'bottom'}}, scales: {x: {ticks: {maxTicksLimit: 9}, grid: {display: false}}, y: {beginAtZero: true}}}});
  const ytd = NAT.slice(52, t + 1).reduce((a, b) => a + b, 0);
  const peakIdx = NAT.slice(52, t + 1).reduce((bi, v, i, a) => v > a[bi] ? i : bi, 0);
  const inc = ytd / (DEPS.reduce((s, d) => s + d.pop, 0) / 100);
  $('#miniStats').innerHTML = `<div><span>Acumulado ${weekInfo(t).yr}</span><b>${fmt(ytd)}</b></div>
    <div><span>Incidencia x100 mil</span><b>${fmt1(inc)}</b></div><div><span>Pico del año</span><b>SE ${peakIdx + 1}</b></div>`;
}

// ---------- alertas ----------
function alertsData() {
  return M.rows.filter(r => r.level.k >= 2).sort((a, b) => b.score - a.score).map(r => {
    let act, k;
    if (r.level.k === 4 && r.trend > 0) { act = 'Respuesta inmediata'; k = 4; }
    else if (r.level.k === 4) { act = 'Revisión de campo'; k = 3; }
    else if (r.level.k === 3 && r.trend > .1) { act = 'Seguimiento crítico'; k = 3; }
    else if (r.level.k === 3) { act = 'Vigilancia reforzada'; k = 2; }
    else { act = 'Vigilancia'; k = 1; }
    return {...r, act, k};
  });
}
const ACTIONS = {
  'Respuesta inmediata': 'Activar control vectorial focalizado, búsqueda activa de febriles y comunicación de riesgo en los distritos con mayor incidencia.',
  'Revisión de campo': 'Verificar con levantamiento de índice aédico y revisión de la notificación; mantener la capacidad de atención.',
  'Seguimiento crítico': 'Seguimiento semanal de la curva y preparación de insumos para una respuesta escalonada.',
  'Vigilancia reforzada': 'Mantener la vigilancia y la eliminación de criaderos en viviendas y espacios públicos.',
  'Vigilancia': 'Vigilancia de rutina.'
};
function renderAlerts() {
  const a = alertsData();
  const urgent = a.filter(x => x.k >= 3).length;
  $('#bellCount').textContent = urgent; $('#sideCount').textContent = urgent;
  const li = (x, full) => `<li><span class="d" style="background:${x.level.color}"></span><div class="t"><b>${x.name}</b>
    <span>${full ? 'Nivel ' : ''}${x.level.name.toUpperCase()} · ${x.score} pts · ${pct(x.trend)}${full ? ' en 4 semanas' : ''}</span>
    ${full ? `<p>${fmt(x.cases)} casos en la semana, incidencia de 4 semanas de ${fmt1(x.inc4)} por 100 mil. ${ACTIONS[x.act]}</p>` : `<em class="act act-${x.k}">${x.act}</em>`}</div>
    ${full ? `<span class="act act-${x.k}">${x.act}</span>` : ''}</li>`;
  $('#alertsShort').innerHTML = a.slice(0, 6).map(x => li(x, false)).join('') || '<li>Sin alertas</li>';
  $('#alertsFull').innerHTML = a.map(x => li(x, true)).join('') || '<li>Sin alertas</li>';
}

// ---------- pronóstico nacional (resumen) ----------
function fcChart(id, series, expFn, h, title) {
  const t = state.t, from = t - 25;
  const fc = forecast(series, expFn, t, h);
  const labels = [...Array.from({length: 26}, (_, i) => labelAny(from + i)), ...fc.map(f => labelAny(f.t))];
  const pad = Array(25).fill(null), last = series[t];
  const obs = [...series.slice(from, t + 1), ...Array(h).fill(null)];
  const mean = [...pad, last, ...fc.map(f => f.mean)];
  const lo = [...pad, last, ...fc.map(f => f.lo)];
  const hi = [...pad, last, ...fc.map(f => f.hi)];
  draw(id, {type: 'line', data: {labels, datasets: [
    {label: 'Observado', data: obs, borderColor: '#38bdf8', backgroundColor: '#38bdf8', borderWidth: 2, pointRadius: 0, tension: .3},
    {label: 'Intervalo 80 %', data: hi, borderColor: 'transparent', backgroundColor: '#22c55e22', pointRadius: 0, fill: '+1', tension: .3},
    {label: 'Límite inferior 80 %', data: lo, borderColor: 'transparent', pointRadius: 0, fill: false, tension: .3},
    {label: 'Pronóstico', data: mean, borderColor: '#22c55e', backgroundColor: '#22c55e', borderDash: [6, 4], borderWidth: 2, pointRadius: 0, tension: .3}
  ]}, options: {interaction: {mode: 'index', intersect: false},
    plugins: {legend: {position: 'bottom', labels: {filter: i => !i.text.startsWith('Límite inferior')}},
      tooltip: {callbacks: {label: c => c.raw == null ? null : `${c.dataset.label}: ${fmt(c.raw)}`}}},
    scales: {x: {ticks: {maxTicksLimit: 10}, grid: {display: false}}, y: {beginAtZero: true, ticks: {callback: v => fmt(v)}}}}});
  return fc;
}

// ---------- mundo ----------
const REGIONS = [['Américas', 5.2, '#ef4444'], ['Asia Sudoriental', 1.9, '#f97316'], ['Pacífico Occidental', .95, '#eab308'],
  ['África', .24, '#a78bfa'], ['Mediterráneo Oriental', .17, '#38bdf8'], ['Europa (autóctonos)', .002, '#22c55e']];
const COUNTRIES = [
  ['Brasil','Américas',3150000,213e6,1850,'DENV-1, 2, 3'],['México','Américas',410000,131e6,310,'DENV-2, 3'],
  ['Colombia','Américas',265000,53e6,190,'DENV-1, 2, 3'],['Argentina','Américas',230000,46e6,120,'DENV-1, 2'],
  ['Perú','Américas',0,34.3e6,0,'DENV-1, 2, 3'],['Bangladés','Asia Sudoriental',320000,174e6,560,'DENV-2, 3'],
  ['Indonesia','Asia Sudoriental',280000,281e6,1200,'DENV-1, 2, 3, 4'],['India','Asia Sudoriental',260000,1440e6,380,'DENV-1, 2, 3, 4'],
  ['Vietnam','Pacífico Occidental',240000,101e6,60,'DENV-1, 2'],['Filipinas','Pacífico Occidental',300000,115e6,820,'DENV-1, 2, 3'],
  ['Malasia','Pacífico Occidental',110000,35e6,90,'DENV-1, 2, 3'],['Burkina Faso','África',90000,23e6,430,'DENV-1, 3']
];
function ytdFactor(t) { // fracción del año acumulada según la curva estacional
  const {yr} = weekInfo(t), s0 = yr === 2025 ? 0 : 52;
  let a = 0, b = 0; for (let k = s0; k < s0 + 52; k++) { const v = seasonal(k); b += v; if (k <= t) a += v; } return a / b;
}
function renderWorld() {
  const t = state.t, f = ytdFactor(t);
  const peruYtd = NAT.slice(t < 52 ? 0 : 52, t + 1).reduce((a, b) => a + b, 0);
  const rows = COUNTRIES.map(([n, reg, c, pop, d, sero]) => {
    const cases = n === 'Perú' ? peruYtd : c * f, deaths = n === 'Perú' ? peruYtd * .0009 : d * f;
    return {n, reg, cases, inc: cases / pop * 1e5, deaths, cfr: deaths / cases, sero};
  }).sort((a, b) => b.cases - a.cases);
  const tot = REGIONS.reduce((s, r) => s + r[1], 0) * f * 1e6;
  const deathsTot = tot * .00085;
  $('#worldKpis').innerHTML =
    kpi('Casos en el mundo', `${fmt1(tot / 1e6)}<small> M</small>`, `Acumulado ${weekInfo(t).yr} a ${weekLabel(t)}`, 'flat', '#38bdf8') +
    kpi('Muertes', fmt(deathsTot), `Letalidad ${fmt1(deathsTot / tot * 1000)} por mil casos`, 'flat', '#ef4444') +
    kpi('Países con transmisión', '100+', 'Endemia en zonas tropicales y subtropicales', 'flat', '#f97316') +
    kpi('Peso de las Américas', `${fmt1(REGIONS[0][1] / REGIONS.reduce((s, r) => s + r[1], 0) * 100)} %`, 'Del total mundial notificado', 'flat', '#eab308') +
    kpi('Perú en el ranking', `#${rows.findIndex(r => r.n === 'Perú') + 1}`, `De ${rows.length} países listados`, 'flat', '#22c55e') +
    kpi('Serotipos circulando', '4', 'DENV-1 a DENV-4', 'flat', '#a78bfa');
  draw('cRegions', {type: 'bar', data: {labels: REGIONS.map(r => r[0]), datasets: [{label: 'Millones de casos', data: REGIONS.map(r => +(r[1] * f).toFixed(3)), backgroundColor: REGIONS.map(r => r[2]), borderRadius: 4}]},
    options: {indexAxis: 'y', plugins: {legend: {display: false}, tooltip: {callbacks: {label: c => `${fmt1(c.raw)} M de casos`}}}, scales: {x: {grid: {color: '#1a2740'}}, y: {grid: {display: false}}}}});
  const wk = Array.from({length: 52}, (_, i) => i);
  const scale = 7.5e6 / 52 / 0.4; // miles de casos por semana
  const glob = k => seasonal(k) * scale / 1000;
  const cur = weekInfo(t).yr === 2026 ? wk.map(i => 52 + i <= t ? +(glob(52 + i) * (1 + .05 * Math.sin(i))).toFixed(1) : null) : wk.map(i => i <= t ? +glob(i).toFixed(1) : null);
  const prev = weekInfo(t).yr === 2026 ? wk.map(i => +(glob(i) * (1 + .05 * Math.cos(i))).toFixed(1)) : null;
  draw('cGlobal', {type: 'line', data: {labels: wk.map(i => `SE ${i + 1}`), datasets: [
    {label: `${weekInfo(t).yr}`, data: cur, borderColor: '#22c55e', backgroundColor: '#22c55e', borderWidth: 2, pointRadius: 0, tension: .35},
    ...(prev ? [{label: '2025', data: prev, borderColor: '#64748b', backgroundColor: '#64748b', borderDash: [4, 4], borderWidth: 1.5, pointRadius: 0, tension: .35}] : [])
  ]}, options: {interaction: {mode: 'index', intersect: false}, plugins: {legend: {position: 'bottom'}}, scales: {x: {ticks: {maxTicksLimit: 13}, grid: {display: false}}, y: {beginAtZero: true}}}});
  $('#countryTbl tbody').innerHTML = rows.map((r, i) => `<tr${r.n === 'Perú' ? ' style="background:#0f2a1c"' : ''}><td>${i + 1}</td><td>${r.n}</td><td>${r.reg}</td>
    <td class="num">${fmt(r.cases)}</td><td class="num">${fmt1(r.inc)}</td><td class="num">${fmt(r.deaths)}</td><td class="num">${(r.cfr * 100).toFixed(3)} %</td><td>${r.sero}</td></tr>`).join('');
  // mini mundo en resumen
  draw('cWorldMini', {type: 'bar', data: {labels: REGIONS.slice(0, 5).map(r => r[0]), datasets: [{data: REGIONS.slice(0, 5).map(r => +(r[1] * f).toFixed(3)), backgroundColor: REGIONS.slice(0, 5).map(r => r[2]), borderRadius: 4}]},
    options: {indexAxis: 'y', plugins: {legend: {display: false}, tooltip: {callbacks: {label: c => `${fmt1(c.raw)} M de casos`}}}, scales: {x: {grid: {color: '#1a2740'}}, y: {grid: {display: false}}}}});
}

// ---------- tabla de riesgo ----------
function spark(arr, color) {
  const w = 90, h = 22, m = Math.max(...arr, 1);
  const pts = arr.map((v, i) => `${(i / (arr.length - 1) * w).toFixed(1)},${(h - 2 - v / m * (h - 4)).toFixed(1)}`).join(' ');
  return `<svg class="spark" width="${w}" height="${h}"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.5"/></svg>`;
}
function renderRiskTable() {
  const {k, dir} = state.sort, q = state.q.toLowerCase();
  const val = r => k === 'level' ? r.score : r[k];
  const rows = M.rows.filter(r => r.name.toLowerCase().includes(q))
    .sort((a, b) => (typeof val(a) === 'string' ? val(a).localeCompare(val(b)) : val(a) - val(b)) * dir);
  $('#riskTbl tbody').innerHTML = rows.map(r => `<tr><td>${r.name}</td>
    <td class="num"><span class="bar" style="width:${r.score * .6}px;background:${r.level.color}"></span>${r.score}</td>
    <td><span class="lvl" style="background:${r.level.color}">${r.level.name}</span></td>
    <td class="num">${fmt(r.cases)}</td><td class="num">${fmt1(r.inc4)}</td><td class="num ${arrow(r.trend)}">${pct(r.trend)}</td>
    <td class="num">${fmt(r.pop)}</td><td>${spark(OBS[r.d.i].slice(state.t - 11, state.t + 1), r.level.color)}</td></tr>`).join('');
}

// ---------- vista pronóstico ----------
function renderForecast() {
  const d = DEPS.find(x => x.id === state.dep);
  const fc = fcChart('cFc', OBS[d.i], expDep(d), state.h);
  const tot = fc.reduce((s, f) => s + f.mean, 0), lo = fc.reduce((s, f) => s + f.lo, 0), hi = fc.reduce((s, f) => s + f.hi, 0);
  const last = OBS[d.i].slice(state.t - state.h + 1, state.t + 1).reduce((a, b) => a + b, 0);
  $('#fcKpis').innerHTML =
    kpi(`Casos proyectados (${state.h} semanas)`, fmt(tot), `Intervalo 80 %: ${fmt(lo)} a ${fmt(hi)}`, 'flat', '#22c55e') +
    kpi(`Últimas ${state.h} semanas observadas`, fmt(last), d.name, 'flat', '#38bdf8') +
    kpi('Cambio esperado', pct(tot / Math.max(last, 1) - 1), 'Proyección frente a lo observado', arrow(tot - last), tot > last ? '#ef4444' : '#22c55e');
  $('#fcTbl tbody').innerHTML = fc.map(f => `<tr><td>${labelLong(f.t)}</td><td class="num">${fmt(f.lo)}</td><td class="num"><b>${fmt(f.mean)}</b></td><td class="num">${fmt(f.hi)}</td></tr>`).join('');
}

// ---------- SHAP ----------
const FEATS = ['Temperatura media (rezago 4s)', 'Lluvia acumulada (rezago 6s)', 'Índice aédico', 'Casos de semanas previas', 'Anomalía del mar Niño 1+2', 'Densidad urbana', 'Viviendas sin agua por red', 'Movilidad interprovincial'];
function renderShap() {
  const d = DEPS.find(x => x.id === state.shapDep), r = M.rows.find(x => x.d.id === d.id);
  const g = rng(500 + d.i * 31 + state.t);
  const coastNorth = ['TUM', 'PIU', 'LAM', 'LAL'].includes(d.id);
  let raw = FEATS.map((_, i) => {
    const w = [1.3, 1.1, 1.2, 1.0, coastNorth ? 1.2 : .3, .6, .8, .4][i];
    return w * ((d.base - .4) * 1.6 + (g() - .5) * .9);
  });
  const target = r.score - 40, s = raw.reduce((a, b) => a + b, 0);
  raw = raw.map(v => v + (target - s) / raw.length);
  const items = FEATS.map((f, i) => ({f, v: +raw[i].toFixed(1)})).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  draw('cShap', {type: 'bar', data: {labels: items.map(x => x.f), datasets: [{data: items.map(x => x.v), backgroundColor: items.map(x => x.v >= 0 ? '#ef4444' : '#22c55e'), borderRadius: 3}]},
    options: {indexAxis: 'y', plugins: {legend: {display: false}, tooltip: {callbacks: {label: c => `${c.raw > 0 ? '+' : ''}${fmt1(c.raw)} puntos`}}}, scales: {x: {grid: {color: '#1a2740'}}, y: {grid: {display: false}}}}});
  $('#shapTitle').textContent = `${d.name}: puntaje ${r.score} (${r.level.name.toLowerCase()})`;
  const up = items.filter(x => x.v > 0).slice(0, 2).map(x => x.f.toLowerCase()), dn = items.filter(x => x.v < 0).slice(0, 2).map(x => x.f.toLowerCase());
  $('#shapText').innerHTML = `<p>El modelo parte de un valor base de 40 puntos, que es el puntaje promedio. Cada barra muestra cuántos puntos suma o resta una variable para llegar al puntaje final de ${d.name} (${r.score}).</p>
    <p>${up.length ? `Lo que más empuja el riesgo hacia arriba: ${up.join(' y ')}.` : 'Ninguna variable empuja el riesgo hacia arriba de forma relevante.'} ${dn.length ? `Lo que más lo reduce: ${dn.join(' y ')}.` : ''}</p>
    <p>La suma de todas las contribuciones más el valor base reproduce el puntaje. Esta propiedad de aditividad es la idea central de los valores SHAP. Aquí los valores son sintéticos y sirven para practicar la lectura del gráfico.</p>`;
}

// ---------- simulador ----------
function renderSim() {
  const T = +$('#sT').value, R = +$('#sR').value / 100, C = +$('#sC').value / 100, W = +$('#sW').value / 100;
  $('#oT').textContent = `${T >= 0 ? '+' : ''}${T.toFixed(1)} °C`; $('#oR').textContent = `${R >= 0 ? '+' : ''}${Math.round(R * 100)} %`;
  $('#oC').textContent = `${Math.round(C * 100)} %`; $('#oW').textContent = `${Math.round(W * 100)} %`;
  const mult = Math.exp(.22 * (T - 1)) * (1 + .35 * (R - .2)) * (1 - .55 * (C - .4)) * (1 + .6 * (W - .35));
  const fc = forecast(NAT, expNat, state.t, 8);
  const baseTot = fc.reduce((s, f) => s + f.mean, 0), simTot = baseTot * Math.max(mult, .05);
  const simRows = M.rows.map(r => clamp(Math.round(r.score + 18 * Math.log(Math.max(mult, .05)) * (.4 + r.d.base)), 0, 100));
  const vh = simRows.filter(s => s >= 70).length;
  $('#simKpis').innerHTML =
    kpi('Casos próximas 8 semanas', fmt(simTot), `Línea base: ${fmt(baseTot)} (${pct(simTot / baseTot - 1)})`, arrow(simTot - baseTot), simTot > baseTot ? '#ef4444' : '#22c55e') +
    kpi('Departamentos muy alto', vh, `Hoy: ${M.rows.filter(r => r.level.k === 4).length} de 25`, arrow(vh - M.rows.filter(r => r.level.k === 4).length), '#ef4444');
  draw('cSim', {type: 'line', data: {labels: fc.map(f => labelAny(f.t)), datasets: [
    {label: 'Línea base', data: fc.map(f => Math.round(f.mean)), borderColor: '#64748b', borderDash: [5, 4], borderWidth: 2, pointRadius: 0, tension: .3},
    {label: 'Escenario', data: fc.map(f => Math.round(f.mean * Math.max(mult, .05))), borderColor: '#22c55e', backgroundColor: '#22c55e22', fill: true, borderWidth: 2, pointRadius: 0, tension: .3}
  ]}, options: {interaction: {mode: 'index', intersect: false}, plugins: {legend: {position: 'bottom'}}, scales: {x: {grid: {display: false}}, y: {beginAtZero: true, ticks: {callback: v => fmt(v)}}}}});
}

// ---------- El Niño ----------
function renderNino() {
  const t = state.t, from = Math.max(8, t - 51);
  const g = rng(77);
  const sst = Array.from({length: NW}, (_, k) => { const {wk, yr} = weekInfo(k); return +((yr === 2025 ? .2 : .6) + .7 * Math.sin((wk - 2 + (yr === 2026 ? 52 : 0)) / 18) + (g() - .5) * .25).toFixed(2); });
  const north = ['TUM', 'PIU', 'LAM'].map(id => DEPS.find(d => d.id === id));
  const cases = Array.from({length: NW}, (_, k) => north.reduce((s, d) => s + OBS[d.i][k], 0));
  const labels = Array.from({length: t - from + 1}, (_, i) => weekShort(from + i));
  const cur = sst[t];
  $('#ninoKpis').innerHTML =
    kpi('Anomalía Niño 1+2', `${cur >= 0 ? '+' : ''}${cur.toFixed(2)} °C`, `${weekLabel(t)} (sintético)`, arrow(cur), '#f59e0b') +
    kpi('Estado ilustrativo', 'Alerta', 'Consulte el comunicado oficial vigente del ENFEN', 'flat', '#f59e0b') +
    kpi('Casos costa norte (4s)', fmt(cases.slice(t - 3, t + 1).reduce((a, b) => a + b, 0)), 'Tumbes, Piura y Lambayeque', 'flat', '#ef4444');
  draw('cNino', {type: 'line', data: {labels, datasets: [
    {label: 'Anomalía Niño 1+2 (°C)', data: sst.slice(from, t + 1), borderColor: '#f59e0b', backgroundColor: '#f59e0b', borderWidth: 2, pointRadius: 0, tension: .35, yAxisID: 'y'},
    {type: 'bar', label: 'Casos costa norte', data: cases.slice(from, t + 1), backgroundColor: '#ef444466', yAxisID: 'y1'}
  ]}, options: {interaction: {mode: 'index', intersect: false}, plugins: {legend: {position: 'bottom'}},
    scales: {x: {ticks: {maxTicksLimit: 13}, grid: {display: false}}, y: {position: 'left', title: {display: true, text: '°C'}}, y1: {position: 'right', grid: {display: false}, beginAtZero: true, title: {display: true, text: 'Casos'}}}}});
}

// ---------- orquestación ----------
function syncDepSelects() { $('#depSel').value = state.dep; $('#shapSel').value = state.shapDep; if (state.view === 'pronostico') renderForecast(); if (state.view === 'shap') renderShap(); }
function renderView() {
  const v = state.view;
  if (v === 'resumen') { renderKpis(); renderMap(); renderCurves(); fcChart('cNatFc', NAT, expNat, state.h); renderWorld(); }
  if (v === 'riesgo') renderRiskTable();
  if (v === 'pronostico') renderForecast();
  if (v === 'shap') renderShap();
  if (v === 'mundo') renderWorld();
  if (v === 'simulador') renderSim();
  if (v === 'nino') renderNino();
  renderAlerts();
}
function go(v) {
  state.view = v;
  $$('.side button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  $$('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + v));
  $('#side').classList.remove('open');
  if (location.hash !== '#' + v) history.replaceState(null, '', '#' + v);
  renderView();
  window.scrollTo({top: 0});
}

function init() {
  const ws = $('#weekSel');
  for (let t = NW - 1; t >= 20; t--) ws.insertAdjacentHTML('beforeend', `<option value="${t}">${weekLabel(t)}</option>`);
  ws.value = state.t;
  ws.addEventListener('change', () => { state.t = +ws.value; M = metrics(state.t); Mprev = metrics(state.t - 1); renderView(); });
  const opts = [...DEPS].sort((a, b) => a.name.localeCompare(b.name)).map(d => `<option value="${d.id}">${d.name}</option>`).join('');
  $('#depSel').innerHTML = opts; $('#shapSel').innerHTML = opts;
  $('#depSel').value = state.dep; $('#shapSel').value = state.shapDep;
  $('#depSel').addEventListener('change', e => { state.dep = e.target.value; renderForecast(); });
  $('#shapSel').addEventListener('change', e => { state.shapDep = e.target.value; renderShap(); });
  $$('.horizon button').forEach(b => b.addEventListener('click', () => {
    state.h = +b.dataset.h; $$('.horizon button').forEach(x => x.classList.toggle('on', x === b)); renderView();
  }));
  $$('.side button').forEach(b => b.addEventListener('click', () => go(b.dataset.view)));
  $$('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));
  $('#menuBtn').addEventListener('click', () => $('#side').classList.toggle('open'));
  const print = () => { if (state.view !== 'resumen') go('resumen'); setTimeout(() => window.print(), 300); };
  $('#printBtn').addEventListener('click', print); $('#printBtn2').addEventListener('click', print);
  $('#search').addEventListener('input', e => { state.q = e.target.value; renderRiskTable(); });
  $$('#riskTbl th[data-k]').forEach(th => th.addEventListener('click', () => {
    const k = th.dataset.k; state.sort = {k, dir: state.sort.k === k ? -state.sort.dir : (k === 'name' ? 1 : -1)}; renderRiskTable();
  }));
  ['sT', 'sR', 'sC', 'sW'].forEach(id => $('#' + id).addEventListener('input', renderSim));
  $('#simReset').addEventListener('click', () => { $('#sT').value = 1; $('#sR').value = 20; $('#sC').value = 40; $('#sW').value = 35; renderSim(); });
  const fromHash = () => { const h = location.hash.slice(1); return $('#v-' + h) ? h : 'resumen'; };
  window.addEventListener('hashchange', () => { if (fromHash() !== state.view) go(fromHash()); });
  go(fromHash());
}
init();
})();
