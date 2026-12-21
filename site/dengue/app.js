/* Vigía Dengue: tablero con datos oficiales (CDC Perú, OMS, NOAA, ENFEN, INS).
   Los datos llegan de data/dengue.json, que genera scripts/fetch_dengue.py.
   El índice de riesgo, el pronóstico y el simulador son métodos didácticos del taller, no productos oficiales. */
(() => {
'use strict';

// ---------- utilidades ----------
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const fmt = n => n == null || isNaN(n) ? 's. d.' : Math.round(n).toLocaleString('es-PE');
const fmt1 = n => n == null || isNaN(n) ? 's. d.' : n.toLocaleString('es-PE', {minimumFractionDigits: 1, maximumFractionDigits: 1});
const fmt2 = n => n.toLocaleString('es-PE', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const pct = n => (n >= 0 ? '+' : '') + fmt1(n * 100) + ' %';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const sum = a => a.reduce((s, v) => s + (v || 0), 0);
const fecha = iso => { if (!iso) return 's. d.'; const [y, m, d] = iso.slice(0, 10).split('-'); return d ? `${d}/${m}/${y}` : `${m}/${y}`; };
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

// ---------- geografía (centroides aproximados para el mapa esquemático) ----------
const GEO = {
  TUM: [-80.45, -3.75], PIU: [-80.3, -5.2], LAM: [-79.8, -6.4], LAL: [-78.6, -7.9], CAJ: [-78.6, -6.4], AMA: [-78.0, -5.3],
  LOR: [-74.6, -4.2], SAM: [-76.7, -7.0], UCA: [-73.9, -9.4], HUC: [-75.9, -9.5], ANC: [-77.6, -9.4], PAS: [-75.4, -10.5],
  LIM: [-76.7, -11.9], CAL: [-77.4, -12.1], JUN: [-74.9, -11.6], HUV: [-75.1, -13.0], ICA: [-75.6, -14.4], AYA: [-74.1, -13.6],
  APU: [-73.0, -14.0], CUS: [-72.2, -13.0], MDD: [-70.5, -12.0], PUN: [-70.0, -15.2], ARE: [-72.4, -15.9], MOQ: [-70.9, -16.9],
  TAC: [-70.3, -17.6]
};
const PERU = [[-80.3,-3.4],[-79.9,-4.4],[-79.3,-4.9],[-78.7,-4.6],[-78.4,-3.5],[-77.9,-2.9],[-76.6,-2.6],[-75.6,-1.6],[-75.3,-.9],[-75.2,-.1],
  [-74.4,-.9],[-73.5,-1.4],[-72.9,-2.4],[-71.8,-2.2],[-70.9,-2.3],[-70.1,-2.7],[-70.0,-4.2],[-71.2,-4.5],[-72.9,-5.2],[-73.9,-7.3],[-73.7,-7.9],
  [-74.0,-8.0],[-73.4,-9.0],[-72.4,-9.5],[-72.2,-10.0],[-70.6,-9.5],[-70.6,-11.0],[-69.6,-10.95],[-68.7,-12.5],[-68.9,-13.0],[-68.9,-14.2],
  [-69.4,-15.2],[-69.0,-15.7],[-69.5,-17.5],[-70.4,-18.35],[-71.4,-17.7],[-72.5,-16.7],[-74.0,-15.8],[-75.2,-15.3],[-76.0,-14.0],[-76.3,-13.3],
  [-77.0,-12.2],[-77.7,-11.0],[-78.5,-9.5],[-79.0,-8.3],[-79.6,-7.2],[-80.0,-6.6],[-81.1,-6.0],[-81.3,-4.7],[-80.8,-3.9]];

const LEVELS = [
  {k: 4, name: 'Muy alto', color: '#ef4444', min: 70},
  {k: 3, name: 'Alto', color: '#f97316', min: 50},
  {k: 2, name: 'Moderado', color: '#eab308', min: 30},
  {k: 1, name: 'Bajo', color: '#22c55e', min: 0}
];
const levelOf = s => LEVELS.find(l => s >= l.min);

// ---------- índice de riesgo (método del taller) ----------
// Variables normalizadas a [0, 1] con cortes fijos, para que el puntaje sea comparable entre semanas.
const FEATS = [
  {k: 'inc', w: .45, name: 'Incidencia de 4 semanas', norm: v => clamp(Math.sqrt(v / 400)), txt: v => `${fmt1(v)} por 100 mil`},
  {k: 'trend', w: .20, name: 'Tendencia (4 s frente a 4 s previas)', norm: v => clamp((v + .5) / 1.5), txt: v => pct(v)},
  {k: 'hist', w: .20, name: 'Carga histórica 2021-2025', norm: v => clamp(Math.log10(1 + v) / Math.log10(1001)), txt: v => `${fmt1(v)} por 100 mil al año`},
  {k: 'sev', w: .15, name: 'Proporción con signos de alarma o grave', norm: v => clamp(v / .25), txt: v => `${fmt1(v * 100)} %`}
];
const scoreOf = x => 100 * sum(FEATS.map(f => f.w * f.norm(x[f.k])));

let D, C, WEEKS, DEPS, NATW, NAT, PROFILE, SIGMA, POP_PE;
const state = {i: 14, h: 4, view: 'resumen', dep: 'LAL', shapDep: 'LAL', sort: {k: 'score', dir: -1}, q: ''};
let M, Mprev;

function buildData(d) {
  D = d; C = d.cdc; WEEKS = C.semanas;
  const clin = Object.fromEntries(C.clinica.map(r => [r[0], r]));
  const anual = Object.fromEntries(C.anual.map(r => [r[0], r]));
  DEPS = C.semanal.map(([id, name, s133, w, tot]) => {
    const c = clin[id], a = anual[id];
    const tia = c ? c[3] : 0;
    const pop = tia > 0 ? tot / tia * 1e5 : null;
    return {id, name, s133, w, tot, tia, pop, lon: GEO[id][0], lat: GEO[id][1],
      ss: c ? c[4] : 0, cs: c ? c[5] : 0, grave: c ? c[6] : 0, frel: c ? c[7] : 0, finv: c ? c[8] : 0, fall: c ? c[9] : 0, let: c ? c[10] : 0,
      anual: a ? a[1] : [0, 0, 0, 0, 0], corte: a ? a[2] : [0, 0, 0, 0, 0], sero: (d.ins.serotipos || {})[id] || 's. d.'};
  });
  const T = C.total_clinica;
  POP_PE = C.total_semanal[2] / T[2] * 1e5;
  NATW = {id: 'PER', name: 'Perú', w: C.total_semanal[1], tot: C.total_semanal[2], pop: POP_PE, ss: T[3], cs: T[4], grave: T[5],
    fall: T[8], frel: T[6], finv: T[7], let: T[9], anual: C.total_anual[0]};
  // serie nacional larga: OMS (historia) + CDC (semanas de la sala)
  NAT = d.peru.semanal.map(([y, w, start, c, src]) => ({y, w, start, c, src}));
  // perfil estacional: mediana del cambio logarítmico semanal por SE, 2017-2025, solo pares de semanas
  // consecutivas con dato positivo (2014-2016 tienen conteos bajos y ajustes negativos de la OMS)
  const by = {};
  for (let k = 1; k < NAT.length; k++) {
    const a = NAT[k - 1], b = NAT[k];
    if (b.y >= C.anio) break;
    const cons = (b.y === a.y && b.w === a.w + 1) || (b.y === a.y + 1 && b.w === 1);
    if (a.y < 2017 || !cons || !(a.c > 0) || !(b.c > 0)) continue;
    const wk = Math.min(a.w, 52);
    (by[wk] = by[wk] || []).push(Math.log((b.c + 1) / (a.c + 1)));
  }
  const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
  const raw = Array.from({length: 53}, (_, w) => w === 0 ? 0 : med(by[w] || []));
  PROFILE = raw.map((_, w) => w === 0 ? 0 : (raw[((w + 50) % 52) + 1] + raw[w] + raw[(w % 52) + 1]) / 3);
  const res = [];
  for (const wk in by) for (const v of by[wk]) res.push(v - PROFILE[wk]);
  const mr = med(res);
  SIGMA = 1.4826 * med(res.map(v => Math.abs(v - mr))); // desviación robusta (MAD)
}

function featsOf(o, i) {
  const w = o.w, last4 = sum(w.slice(i - 3, i + 1)), prev4 = sum(w.slice(i - 7, i - 3));
  const pop = o.pop;
  return {
    cases: w[i], last4, prev4,
    inc: pop ? last4 / pop * 1e5 : 0,
    trend: prev4 > 0 ? last4 / prev4 - 1 : (last4 > 0 ? 1 : 0),
    hist: pop ? sum(o.anual) / o.anual.length / pop * 1e5 : 0,
    sev: o.tot > 0 ? (o.cs + o.grave) / o.tot : 0
  };
}
function metrics(i) {
  const rows = DEPS.map(d => { const x = featsOf(d, i), score = Math.round(scoreOf(x)); return {d, name: d.name, ...x, score, level: levelOf(score), pop: d.pop}; });
  const xn = featsOf(NATW, i), nat = Math.round(scoreOf(xn));
  return {rows, nat, xn};
}

// ---------- pronóstico ----------
// log(casos+1) = nivel y pendiente locales (MCO sobre las últimas 6 semanas); la pendiente decae hacia el
// perfil estacional histórico con factor 0,8 por semana. Intervalo lognormal de 80 % con la dispersión
// histórica de los cambios semanales (más ruido de Poisson en series pequeñas).
const PHI = .8, Z80 = 1.2816;
function forecast(series, weeksOf, t, h) {
  const n0 = Math.max(0, t - 5), xs = [], ys = [];
  for (let k = n0; k <= t; k++) { xs.push(k - t); ys.push(Math.log(series[k] + 1)); }
  const mx = sum(xs) / xs.length, my = sum(ys) / ys.length;
  const sxx = sum(xs.map(x => (x - mx) ** 2)), b = sxx > 0 ? sum(xs.map((x, j) => (x - mx) * (ys[j] - my))) / sxx : 0;
  const lvl = my - b * mx, rs = ys.map((y, j) => y - (lvl + b * xs[j]));
  const sLvl = xs.length > 2 ? Math.sqrt(sum(rs.map(r => r * r)) / (xs.length - 2)) : SIGMA;
  const out = [], gs = [];
  let l = lvl, wk = weeksOf(t);
  for (let k = 1; k <= h; k++) {
    const g = PHI ** k * b + (1 - PHI ** k) * PROFILE[Math.min(wk, 52)];
    gs.push(g); l += g; wk = wk >= 52 ? 1 : wk + 1;
    const mean = Math.max(Math.exp(l) - 1, 0);
    const sd = Math.sqrt(SIGMA ** 2 * k + sLvl ** 2 / xs.length + 1 / Math.max(mean, 1));
    out.push({k, wk, mean, lo: Math.max(Math.exp(l - Z80 * sd) - 1, 0), hi: Math.exp(l + Z80 * sd) - 1});
  }
  // intervalo de la suma del horizonte por simulación (semilla fija): las semanas están correlacionadas
  const r = rng(7 + t * 31 + h), tots = [];
  for (let n = 0; n < 2000; n++) {
    let ll = lvl + gauss(r) * sLvl / Math.sqrt(xs.length), tot = 0;
    for (let k = 0; k < h; k++) { ll += gs[k] + gauss(r) * SIGMA; const m = Math.max(Math.exp(ll) - 1, 0); tot += Math.max(m + gauss(r) * Math.sqrt(m), 0); }
    tots.push(tot);
  }
  tots.sort((a, c) => a - c);
  out.sum = {lo: tots[200], hi: tots[1799]};
  return out;
}
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
function gauss(r) { const u = r() || 1e-9, v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
const nextLabel = (yr, wk, k) => { let y = yr, w = wk + k; while (w > 52) { w -= 52; y++; } return {y, w}; };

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
const RCOL = {'Américas': '#ef4444', 'Asia Sudoriental': '#f97316', 'Pacífico Occidental': '#eab308', 'África': '#a78bfa', 'Mediterráneo Oriental': '#38bdf8', 'Europa': '#22c55e'};

function kpi(title, value, note, cls, badgeColor) {
  return `<div class="kpi"><span class="badge" style="color:${badgeColor || '#38bdf8'};background:${(badgeColor || '#38bdf8')}22"><i></i></span><h3>${title}</h3><div class="v">${value}</div><p class="${cls || ''}">${note}</p></div>`;
}
const arrow = v => v > 0 ? 'up' : v < 0 ? 'down' : 'flat';
const seLabel = i => `SE ${WEEKS[i]}-${C.anio}`;

// ---------- resumen ----------
function renderKpis() {
  const i = state.i, lv = levelOf(M.nat), dNat = M.nat - Mprev.nat;
  const c4 = M.rows.filter(r => r.level.k === 4).length, c4p = Mprev.rows.filter(r => r.level.k === 4).length;
  const cw = NATW.w[i], cwp = NATW.w[i - 1];
  const tr = M.xn.trend, sgn = n => (n > 0 ? '+' : '') + n;
  const ytd = sum(NATW.w.slice(0, i + 1)) + C.total_semanal[0];
  const mp = C.mismo_periodo_2025;
  const e = D.enfen;
  $('#kpis').innerHTML =
    kpi('Índice de riesgo nacional', `${M.nat}<small> /100</small>`, `Nivel ${lv.name.toUpperCase()} · ${sgn(dNat)} vs. SE anterior`, arrow(dNat), lv.color) +
    kpi('Casos 2026 acumulados', fmt(ytd), i === WEEKS.length - 1 ? `${fmt2(C.total_clinica[2])} por 100 mil · 2025 a la misma SE: ${fmt(mp.casos)}` : `Hasta la ${seLabel(i)}`, 'up', '#38bdf8') +
    kpi('Casos de la semana', fmt(cw), `${pct(cw / cwp - 1)} frente a la SE anterior`, arrow(cw - cwp), '#38bdf8') +
    kpi('Tendencia nacional', `${tr >= 0 ? '↑' : '↓'} ${fmt1(Math.abs(tr * 100))} %`, 'Últimas 4 semanas frente a las 4 previas', arrow(tr), tr >= 0 ? '#ef4444' : '#22c55e') +
    kpi('Fallecidos 2026', fmt(C.total_clinica[8]), `${C.total_clinica[6]} relacionados y ${C.total_clinica[7]} en investigación · letalidad ${fmt2(C.total_clinica[9])} %`, 'flat', '#ef4444') +
    kpi('Departamentos riesgo muy alto', c4, `De 25 · ${sgn(c4 - c4p)} vs. SE anterior`, arrow(c4 - c4p), '#f97316');
  $('#resSub').textContent = `Datos oficiales a la ${seLabel(i)} · índice, pronóstico y alertas calculados con el método del taller`;
  $('#enfenTxt').innerHTML = `<span class="hl">ENFEN: ${esc(e.estado)}.</span> ${esc(e.detalle)} <a href="${e.url}" target="_blank" rel="noopener">${esc(e.comunicado)}</a> (${fecha(e.fecha)}). Anomalía semanal del mar en Niño 1+2: ${ninoLast()}. <button type="button" class="link" data-go="nino">Ver detalle</button>`;
  $('#enfenTxt [data-go]').addEventListener('click', () => go('nino'));
}
function ninoLast() { const s = D.nino.semanal.at(-1); return `${s[2] >= 0 ? '+' : ''}${fmt1(s[2])} °C (semana centrada el ${fecha(s[0])}, NOAA)`; }

const MAP = {x0: -81.6, y0: 0.3, k: 29.5, ox: 8, oy: 8};
const px = lon => MAP.ox + (lon - MAP.x0) * MAP.k;
const py = lat => MAP.oy + (MAP.y0 - lat) * MAP.k;
function renderMap() {
  const svg = $('#map'), maxC = Math.max(...M.rows.map(r => r.cases), 1);
  let g = '';
  for (let lat = 0; lat >= -18; lat -= 3) g += `<line class="grat" x1="0" x2="400" y1="${py(lat)}" y2="${py(lat)}"/>`;
  for (let lon = -81; lon <= -69; lon += 3) g += `<line class="grat" y1="0" y2="570" x1="${px(lon)}" x2="${px(lon)}"/>`;
  g += `<polygon class="outline" points="${PERU.map(([a, b]) => `${px(a).toFixed(1)},${py(b).toFixed(1)}`).join(' ')}"/>`;
  g += `<text class="sea" x="${px(-81.3)}" y="${py(-16.8)}">OCÉANO</text><text class="sea" x="${px(-81.3)}" y="${py(-17.4)}">PACÍFICO</text>`;
  for (const r of [...M.rows].sort((a, b) => b.cases - a.cases)) {
    const R = r.cases > 0 ? 3 + 21 * Math.sqrt(r.cases / maxC) : 2.5;
    g += `<circle data-id="${r.d.id}" cx="${px(r.d.lon)}" cy="${py(r.d.lat)}" r="${R.toFixed(1)}" fill="${r.level.color}" fill-opacity=".82" class="${r.d.id === state.dep ? 'sel' : ''}"/>`;
  }
  for (const r of M.rows) if (r.level.k >= 3 || r.cases > 500) g += `<text x="${px(r.d.lon) + 6}" y="${py(r.d.lat) - 7}">${r.name}</text>`;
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
    <dl><dt>Índice de riesgo</dt><dd>${r.score}</dd><dt>Casos ${seLabel(state.i)}</dt><dd>${fmt(r.cases)}</dd>
    <dt>Incidencia 4 s</dt><dd>${fmt1(r.inc)}</dd><dt>Acumulado 2026</dt><dd>${fmt(r.d.tot)}</dd><dt>Fallecidos</dt><dd>${r.d.fall}</dd>
    <dt>Tendencia</dt><dd class="${arrow(r.trend)}">${pct(r.trend)}</dd></dl>`;
  tip.hidden = false;
  let x = e.clientX - box.left + 14, y = e.clientY - box.top + 10;
  if (x + 210 > box.width) x -= 230;
  tip.style.left = x + 'px'; tip.style.top = Math.min(y, box.height - 190) + 'px';
}

function renderCurves() {
  const i = state.i, top = [...M.rows].sort((a, b) => b.score - a.score || b.cases - a.cases).slice(0, 4);
  draw('cCurves', {type: 'line', data: {labels: WEEKS.slice(0, i + 1).map(String), datasets: top.map((r, k) => ({
    label: r.name, data: r.d.w.slice(0, i + 1), borderColor: PAL[k], backgroundColor: PAL[k], borderWidth: 2, pointRadius: 0, tension: .3}))},
    options: {interaction: {mode: 'index', intersect: false}, plugins: {legend: {position: 'bottom'}, tooltip: {callbacks: {title: c => `SE ${c[0].label}-${C.anio}`}}}, scales: {x: {grid: {display: false}, title: {display: true, text: `Semana epidemiológica ${C.anio}`}}, y: {beginAtZero: true, ticks: {callback: v => fmt(v)}}}}});
  const peakIdx = NATW.w.slice(0, i + 1).reduce((bi, v, k, a) => v > a[bi] ? k : bi, 0);
  $('#miniStats').innerHTML = `<div><span>Distritos con casos</span><b>${C.distritos.acumulado}</b></div>
    <div><span>Dengue grave 2026</span><b>${fmt(C.total_clinica[5])}</b></div><div><span>Pico SE 34-${WEEKS[i]}</span><b>SE ${WEEKS[peakIdx]}</b></div>`;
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
  'Respuesta inmediata': 'Prioridad para control vectorial focalizado, búsqueda activa de febriles y comunicación de riesgo en los distritos con mayor incidencia.',
  'Revisión de campo': 'Verificar con índice aédico y revisión de la notificación; mantener la capacidad de atención.',
  'Seguimiento crítico': 'Seguimiento semanal de la curva y preparación de insumos para una respuesta escalonada.',
  'Vigilancia reforzada': 'Mantener la vigilancia y la eliminación de criaderos en viviendas y espacios públicos.',
  'Vigilancia': 'Vigilancia de rutina.'
};
function renderAlerts() {
  const a = alertsData(), urgent = a.filter(x => x.k >= 3).length;
  $('#bellCount').textContent = urgent; $('#sideCount').textContent = urgent;
  const li = (x, full) => `<li><span class="d" style="background:${x.level.color}"></span><div class="t"><b>${x.name}</b>
    <span>${full ? 'Nivel ' : ''}${x.level.name.toUpperCase()} · ${x.score} pts · ${pct(x.trend)}${full ? ' en 4 semanas' : ''}</span>
    ${full ? `<p>${fmt(x.cases)} casos en la ${seLabel(state.i)}, incidencia de 4 semanas de ${fmt1(x.inc)} por 100 mil, ${fmt(x.d.tot)} casos y ${x.d.fall} fallecidos en 2026. ${ACTIONS[x.act]}</p>` : `<em class="act act-${x.k}">${x.act}</em>`}</div>
    ${full ? `<span class="act act-${x.k}">${x.act}</span>` : ''}</li>`;
  $('#alertsShort').innerHTML = a.slice(0, 6).map(x => li(x, false)).join('') || '<li>Sin alertas</li>';
  $('#alertsFull').innerHTML = a.map(x => li(x, true)).join('') || '<li>Sin alertas</li>';
}

// ---------- gráfico de pronóstico ----------
// Serie de trabajo: nacional (OMS + CDC, larga) o departamental (CDC, SE 34 a 48).
function seriesFor(id) {
  if (id === 'PER') {
    const off = NAT.length - WEEKS.length; // las últimas 15 semanas de NAT son las del CDC
    return {vals: NAT.map(r => r.c), t: off + state.i, wkOf: k => NAT[k].w, lab: k => `${NAT[k].w}/${String(NAT[k].y).slice(2)}`, name: 'Perú', min: 0};
  }
  const d = DEPS.find(x => x.id === id);
  return {vals: d.w, t: state.i, wkOf: k => WEEKS[k], lab: k => `${WEEKS[k]}/${String(C.anio).slice(2)}`, name: d.name, min: 0};
}
function fcChart(canvas, id, h) {
  const S = seriesFor(id), t = S.t, from = Math.max(0, t - 25);
  const fc = forecast(S.vals, S.wkOf, t, h);
  const lastWk = S.wkOf(t);
  const labF = fc.map(f => { const n = nextLabel(C.anio, lastWk, f.k); return `${n.w}/${String(n.y).slice(2)}`; });
  const labels = [...Array.from({length: t - from + 1}, (_, k) => S.lab(from + k)), ...labF];
  const nObs = t - from + 1, pad = Array(nObs - 1).fill(null), last = S.vals[t];
  const after = S.vals.slice(t + 1, t + 1 + h);
  draw(canvas, {type: 'line', data: {labels, datasets: [
    {label: 'Observado', data: [...S.vals.slice(from, t + 1), ...Array(h).fill(null)], borderColor: '#38bdf8', backgroundColor: '#38bdf8', borderWidth: 2, pointRadius: 0, tension: .3},
    {label: 'Intervalo 80 %', data: [...pad, last, ...fc.map(f => f.hi)], borderColor: 'transparent', backgroundColor: '#22c55e22', pointRadius: 0, fill: '+1', tension: .3},
    {label: 'Límite inferior 80 %', data: [...pad, last, ...fc.map(f => f.lo)], borderColor: 'transparent', pointRadius: 0, fill: false, tension: .3},
    {label: 'Pronóstico', data: [...pad, last, ...fc.map(f => f.mean)], borderColor: '#22c55e', backgroundColor: '#22c55e', borderDash: [6, 4], borderWidth: 2, pointRadius: 0, tension: .3},
    ...(after.length ? [{label: 'Observado después del corte', data: [...pad, last, ...after], borderColor: '#e2e8f0', backgroundColor: '#e2e8f0', borderWidth: 1.5, pointRadius: 2, borderDash: [2, 3], tension: .3}] : [])
  ]}, options: {interaction: {mode: 'index', intersect: false},
    plugins: {legend: {position: 'bottom', labels: {filter: i => !i.text.startsWith('Límite inferior')}},
      tooltip: {callbacks: {label: c => c.raw == null ? null : `${c.dataset.label}: ${fmt(c.raw)}`}}},
    scales: {x: {ticks: {maxTicksLimit: 10}, grid: {display: false}}, y: {beginAtZero: true, ticks: {callback: v => fmt(v)}}}}});
  return {fc, S, lastWk, after};
}
// validación retrospectiva: pronóstico emitido h semanas antes del corte frente a lo observado
function backtest(id, h) {
  const S = seriesFor(id), o = S.t - h;
  if (o < 3 || S.vals.slice(o + 1, o + 1 + h).some(v => v == null)) return null;
  const fc = forecast(S.vals, S.wkOf, o, h), obs = S.vals.slice(o + 1, o + 1 + h);
  const ape = obs.map((v, k) => Math.abs(fc[k].mean - v) / Math.max(v, 1));
  const cov = obs.filter((v, k) => v >= fc[k].lo && v <= fc[k].hi).length;
  return {from: S.lab(o), mape: sum(ape) / ape.length, cov, n: obs.length};
}

function renderForecast() {
  const id = state.dep, {fc, S, lastWk, after} = fcChart('cFc', id, state.h);
  const tot = sum(fc.map(f => f.mean)), lo = fc.sum.lo, hi = fc.sum.hi;
  const last = sum(S.vals.slice(Math.max(0, S.t - state.h + 1), S.t + 1));
  const bt = backtest(id, state.h);
  $('#fcKpis').innerHTML =
    kpi(`Casos proyectados (${state.h} semanas)`, fmt(tot), `Intervalo de 80 % de la suma: ${fmt(lo)} a ${fmt(hi)}`, 'flat', '#22c55e') +
    kpi(`Últimas ${state.h} semanas observadas`, fmt(last), `${S.name} · hasta la ${seLabel(state.i)}`, 'flat', '#38bdf8') +
    kpi('Validación retrospectiva', bt ? `${fmt1(bt.mape * 100)} %` : 's. d.', bt ? `MAPE del pronóstico emitido en la SE ${bt.from}; ${bt.cov} de ${bt.n} semanas dentro del intervalo` : 'Serie corta para validar este horizonte', 'flat', '#a78bfa');
  $('#fcTbl tbody').innerHTML = fc.map((f, k) => { const n = nextLabel(C.anio, lastWk, f.k);
    return `<tr><td>SE ${n.w}-${n.y}</td><td class="num">${fmt(f.lo)}</td><td class="num"><b>${fmt(f.mean)}</b></td><td class="num">${fmt(f.hi)}</td><td class="num">${after[k] != null ? fmt(after[k]) : '·'}</td></tr>`; }).join('');
}

// ---------- explicabilidad ----------
// El índice es lineal en variables normalizadas: con las 25 regiones como distribución de referencia,
// el valor SHAP exacto de cada variable es w·(x − media), y la base es el puntaje medio.
function renderShap() {
  const d = DEPS.find(x => x.id === state.shapDep), r = M.rows.find(x => x.d.id === d.id);
  const means = FEATS.map(f => sum(M.rows.map(q => f.norm(q[f.k]))) / M.rows.length);
  const base = 100 * sum(FEATS.map((f, k) => f.w * means[k]));
  const items = FEATS.map((f, k) => ({f: f.name, v: 100 * f.w * (f.norm(r[f.k]) - means[k]), raw: f.txt(r[f.k])})).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  draw('cShap', {type: 'bar', data: {labels: items.map(x => x.f), datasets: [{data: items.map(x => +x.v.toFixed(2)), backgroundColor: items.map(x => x.v >= 0 ? '#ef4444' : '#22c55e'), borderRadius: 3}]},
    options: {indexAxis: 'y', plugins: {legend: {display: false}, tooltip: {callbacks: {label: c => `${c.raw > 0 ? '+' : ''}${fmt1(c.raw)} puntos · valor: ${items[c.dataIndex].raw}`}}}, scales: {x: {grid: {color: '#1a2740'}}, y: {grid: {display: false}}}}});
  $('#shapTitle').textContent = `${d.name}: índice ${r.score} (${r.level.name.toLowerCase()}) en la ${seLabel(state.i)}`;
  $('#shapBase').textContent = `Valor base (promedio de los 25 departamentos): ${fmt1(base)} puntos. Barras rojas suben el índice; verdes lo bajan.`;
  const up = items.filter(x => x.v > 0).slice(0, 2).map(x => x.f.toLowerCase()), dn = items.filter(x => x.v < 0).slice(0, 2).map(x => x.f.toLowerCase());
  $('#shapText').innerHTML = `<p>Valores observados de ${d.name}: ${items.map(x => `${x.f.toLowerCase()} ${x.raw}`).join('; ')}.</p>
    <p>${up.length ? `Lo que más eleva el índice frente al promedio: ${up.join(' y ')}.` : 'Ninguna variable eleva el índice frente al promedio.'} ${dn.length ? `Lo que más lo reduce: ${dn.join(' y ')}.` : ''}</p>
    <p>Como el índice es una suma ponderada de variables normalizadas, estas contribuciones son los valores SHAP exactos con los 25 departamentos como distribución de referencia: w × (x − media). Base más contribuciones reproduce el índice (${fmt1(base + sum(items.map(x => x.v)))} frente a ${r.score} tras redondeo).</p>`;
}

// ---------- mundo ----------
function renderWorld() {
  const W = D.mundo, y = W.anio;
  const tot = sum(W.regiones.map(r => r.casos)), dead = sum(W.regiones.map(r => r.muertes)), prev = sum(W.regiones.map(r => r.casos_prev));
  const am = W.regiones.find(r => r.id === 'AMR');
  const rank = W.paises.findIndex(p => p.iso3 === 'PER') + 1, pe = W.paises.find(p => p.iso3 === 'PER');
  const rev = D.fuentes.oms_mundo ? fecha(D.fuentes.oms_mundo.revisado) : 's. d.';
  $('#worldKpis').innerHTML =
    kpi(`Casos notificados ${y}`, `${fmt2(tot / 1e6)}<small> M</small>`, `OMS, consulta del ${rev}; ${y - 1} completo: ${fmt2(prev / 1e6)} M`, 'flat', '#38bdf8') +
    kpi('Muertes notificadas', fmt(dead), `${fmt2(dead / tot * 1000)} por mil casos notificados`, 'flat', '#ef4444') +
    kpi('Países con casos', W.n_paises, `Con al menos un caso notificado en ${y}`, 'flat', '#f97316') +
    kpi('Peso de las Américas', `${fmt1(am.casos / tot * 100)} %`, 'Del total notificado a la OMS', 'flat', '#eab308') +
    kpi('Perú en la OMS', rank ? `#${rank}` : 's. d.', pe ? `${fmt(pe.casos)} casos a la SE ${D.peru.ultima_se_oms}; CDC: ${fmt(C.total_semanal[2])} a la SE ${C.se}` : '', 'flat', '#22c55e') +
    kpi('Serotipos en el Perú', (D.peru.serotipos_oms || []).length ? 'DENV ' + D.peru.serotipos_oms.join(', ') : 's. d.', 'INS: predomina DENV-3 en 2026', 'flat', '#a78bfa');
  draw('cRegions', {type: 'bar', data: {labels: W.regiones.map(r => r.nombre), datasets: [
    {label: String(y), data: W.regiones.map(r => r.casos), backgroundColor: W.regiones.map(r => RCOL[r.nombre] || '#38bdf8'), borderRadius: 4},
    {label: `${y - 1} (año completo)`, data: W.regiones.map(r => r.casos_prev), backgroundColor: '#64748b88', borderRadius: 4}]},
    options: {indexAxis: 'y', plugins: {legend: {position: 'bottom'}, tooltip: {callbacks: {label: c => `${c.dataset.label}: ${fmt(c.raw)} casos`}}},
      scales: {x: {type: 'logarithmic', grid: {color: '#1a2740'}, ticks: {callback: v => [1e2, 1e3, 1e4, 1e5, 1e6, 1e7].includes(v) ? fmt(v) : ''}}, y: {grid: {display: false}}}}});
  const MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
  draw('cGlobal', {type: 'line', data: {labels: MES, datasets: [
    {label: String(y), data: W.meses[y].map(v => v == null ? null : v / 1000), borderColor: '#22c55e', backgroundColor: '#22c55e', borderWidth: 2, pointRadius: 2, tension: .3},
    {label: String(y - 1), data: W.meses[y - 1].map(v => v == null ? null : v / 1000), borderColor: '#64748b', backgroundColor: '#64748b', borderDash: [4, 4], borderWidth: 1.5, pointRadius: 0, tension: .3}
  ]}, options: {interaction: {mode: 'index', intersect: false}, plugins: {legend: {position: 'bottom'}, tooltip: {callbacks: {label: c => `${c.dataset.label}: ${fmt1(c.raw)} mil casos`}}},
    scales: {x: {grid: {display: false}}, y: {beginAtZero: true, title: {display: true, text: 'Miles de casos'}}}}});
  $('#countryTbl tbody').innerHTML = W.paises.slice(0, 20).map((p, k) => `<tr${p.iso3 === 'PER' ? ' class="me"' : ''}><td>${k + 1}</td><td>${esc(p.nombre)}</td><td>${p.region}</td>
    <td class="num">${fmt(p.casos)}</td><td class="num">${p.poblacion ? fmt1(p.casos / p.poblacion * 1e5) : 's. d.'}</td><td class="num">${fmt(p.muertes)}</td>
    <td class="num">${p.casos ? fmt2(p.muertes / p.casos * 100) + ' %' : 's. d.'}</td><td>${p.serotipos.length ? p.serotipos.map(s => 'DENV-' + s).join(', ') : 's. d.'}</td><td>${fecha(p.ultimo_dato)}</td></tr>`).join('');
  draw('cWorldMini', {type: 'bar', data: {labels: W.regiones.slice(0, 5).map(r => r.nombre), datasets: [{data: W.regiones.slice(0, 5).map(r => +(r.casos / 1e6).toFixed(3)), backgroundColor: W.regiones.slice(0, 5).map(r => RCOL[r.nombre]), borderRadius: 4}]},
    options: {indexAxis: 'y', plugins: {legend: {display: false}, tooltip: {callbacks: {label: c => `${fmt2(c.raw)} M de casos`}}}, scales: {x: {grid: {color: '#1a2740'}}, y: {grid: {display: false}}}}});
}

// ---------- tabla de riesgo ----------
function spark(arr, color) {
  const w = 90, h = 22, m = Math.max(...arr, 1);
  const pts = arr.map((v, i) => `${(i / (arr.length - 1) * w).toFixed(1)},${(h - 2 - v / m * (h - 4)).toFixed(1)}`).join(' ');
  return `<svg class="spark" width="${w}" height="${h}"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.5"/></svg>`;
}
function renderRiskTable() {
  const {k, dir} = state.sort, q = state.q.toLowerCase();
  const val = r => k === 'level' ? r.score : k === 'tot' ? r.d.tot : k === 'tia' ? r.d.tia : k === 'fall' ? r.d.fall : r[k];
  const rows = M.rows.filter(r => r.name.toLowerCase().includes(q))
    .sort((a, b) => (typeof val(a) === 'string' ? val(a).localeCompare(val(b)) : val(a) - val(b)) * dir);
  $('#riskTbl tbody').innerHTML = rows.map(r => `<tr><td>${r.name}</td>
    <td class="num"><span class="bar" style="width:${r.score * .6}px;background:${r.level.color}"></span>${r.score}</td>
    <td><span class="lvl" style="background:${r.level.color}">${r.level.name}</span></td>
    <td class="num">${fmt(r.cases)}</td><td class="num">${fmt1(r.inc)}</td><td class="num ${arrow(r.trend)}">${pct(r.trend)}</td>
    <td class="num">${fmt(r.d.tot)}</td><td class="num">${r.d.tia ? fmt1(r.d.tia) : '0'}</td><td class="num">${r.d.fall}</td>
    <td class="sero">${esc(r.d.sero)}</td><td>${spark(r.d.w.slice(0, state.i + 1), r.level.color)}</td></tr>`).join('');
  $('#riskNote').textContent = `Semana: ${seLabel(state.i)}. Casos por semana de inicio de síntomas según la sala situacional; las últimas semanas pueden crecer con la notificación tardía.`;
}

// ---------- simulador ----------
function renderSim() {
  const T = +$('#sT').value, R = +$('#sR').value / 100, Cv = +$('#sC').value / 100, Wv = +$('#sW').value / 100;
  $('#oT').textContent = `${T >= 0 ? '+' : ''}${T.toFixed(1)} °C`; $('#oR').textContent = `${R >= 0 ? '+' : ''}${Math.round(R * 100)} %`;
  $('#oC').textContent = `${Math.round(Cv * 100)} %`; $('#oW').textContent = `${Math.round(Wv * 100)} %`;
  const mult = Math.max(Math.exp(.22 * (T - 1)) * (1 + .35 * (R - .2)) * (1 - .55 * (Cv - .4)) * (1 + .6 * (Wv - .35)), .05);
  const S = seriesFor('PER'), fc = forecast(S.vals, S.wkOf, S.t, 8), lastWk = S.wkOf(S.t);
  const baseTot = sum(fc.map(f => f.mean)), simTot = baseTot * mult;
  const simRows = M.rows.map(r => Math.round(scoreOf({...r, inc: r.inc * mult})));
  const vh = simRows.filter(s => s >= 70).length, vh0 = M.rows.filter(r => r.level.k === 4).length;
  $('#simKpis').innerHTML =
    kpi('Casos próximas 8 semanas', fmt(simTot), `Línea base (pronóstico nacional): ${fmt(baseTot)} (${pct(simTot / baseTot - 1)})`, arrow(simTot - baseTot), simTot > baseTot ? '#ef4444' : '#22c55e') +
    kpi('Departamentos muy alto', vh, `Hoy: ${vh0} de 25 (la incidencia se escala por el multiplicador)`, arrow(vh - vh0), '#ef4444');
  draw('cSim', {type: 'line', data: {labels: fc.map(f => { const n = nextLabel(C.anio, lastWk, f.k); return `${n.w}/${String(n.y).slice(2)}`; }), datasets: [
    {label: 'Línea base', data: fc.map(f => Math.round(f.mean)), borderColor: '#64748b', borderDash: [5, 4], borderWidth: 2, pointRadius: 0, tension: .3},
    {label: 'Escenario', data: fc.map(f => Math.round(f.mean * mult)), borderColor: '#22c55e', backgroundColor: '#22c55e22', fill: true, borderWidth: 2, pointRadius: 0, tension: .3}
  ]}, options: {interaction: {mode: 'index', intersect: false}, plugins: {legend: {position: 'bottom'}}, scales: {x: {grid: {display: false}}, y: {beginAtZero: true, ticks: {callback: v => fmt(v)}}}}});
}

// ---------- El Niño ----------
function renderNino() {
  const sem = D.nino.semanal, mens = D.nino.mensual, e = D.enfen;
  const byDate = Object.fromEntries(sem.map(s => [s[0], s[2]]));
  const rows = NAT.filter(r => r.y >= 2014);
  const ssta = rows.map(r => { for (let k = 0; k < 7; k++) { const v = byDate[addDays(r.start, k)]; if (v != null) return v; } return null; });
  const last = sem.at(-1), lm = mens.at(-1);
  const peakYear = [2017, 2023].map(y => { const m = mens.filter(x => x[0].startsWith(y + '-')); return {y, max: Math.max(...m.map(x => x[2]))}; });
  const north = ['TUM', 'PIU', 'LAM'].map(id => DEPS.find(d => d.id === id));
  const n4 = sum(north.map(d => sum(d.w.slice(state.i - 3, state.i + 1))));
  $('#ninoKpis').innerHTML =
    kpi('Anomalía Niño 1+2 (semanal)', `${last[2] >= 0 ? '+' : ''}${fmt1(last[2])} °C`, `Semana centrada el ${fecha(last[0])} · TSM ${fmt1(last[1])} °C · NOAA`, arrow(last[2]), '#f59e0b') +
    kpi('Anomalía Niño 1+2 (mensual)', `${lm[2] >= 0 ? '+' : ''}${fmt2(lm[2])} °C`, `${fecha(lm[0])} · máximos mensuales: 2017 ${fmt2(peakYear[0].max)} °C, 2023 ${fmt2(peakYear[1].max)} °C`, arrow(lm[2]), '#f59e0b') +
    kpi('Estado oficial ENFEN', esc(e.estado.replace(' de El Niño costero', '')), `${esc(e.comunicado)} · ${fecha(e.fecha)} · próximo: ${fecha(e.proximo)}`, 'flat', '#ef4444') +
    kpi('Casos costa norte (4 s)', fmt(n4), `Tumbes, Piura y Lambayeque a la ${seLabel(state.i)}`, 'flat', '#ef4444');
  draw('cNino', {type: 'bar', data: {labels: rows.map(r => `SE ${r.w}-${r.y}`), datasets: [
    {type: 'line', label: 'Anomalía Niño 1+2 (°C)', data: ssta, borderColor: '#f59e0b', backgroundColor: '#f59e0b', borderWidth: 1.6, pointRadius: 0, tension: .2, yAxisID: 'y', spanGaps: true},
    {label: 'Casos de dengue en el Perú por semana', data: rows.map(r => r.c), backgroundColor: rows.map(r => r.src === 'CDC' ? '#ef4444cc' : '#ef444466'), yAxisID: 'y1', barPercentage: 1, categoryPercentage: 1}
  ]}, options: {interaction: {mode: 'index', intersect: false}, plugins: {legend: {position: 'bottom'}, tooltip: {callbacks: {label: c => c.raw == null ? null : c.datasetIndex === 0 ? `Anomalía: ${fmt1(c.raw)} °C` : `Casos: ${fmt(c.raw)} (${rows[c.dataIndex].src})`}}},
    scales: {x: {ticks: {maxTicksLimit: 14, callback: function (v) { const r = rows[v]; return r && r.w === 1 ? String(r.y) : (r ? '' : ''); }, autoSkip: false}, grid: {display: false}},
      y: {position: 'left', title: {display: true, text: '°C'}}, y1: {position: 'right', grid: {display: false}, beginAtZero: true, title: {display: true, text: 'Casos'}, ticks: {callback: v => fmt(v)}}}}});
  $('#enfenBox').innerHTML = `<p><b>${esc(e.comunicado)} (${fecha(e.fecha)}):</b> ${esc(e.estado)}. ${esc(e.detalle)} <a href="${e.url}" target="_blank" rel="noopener">Ver comunicado</a>.</p><p class="muted">${esc(e.verificacion)}</p>`;
}

// ---------- orquestación ----------
function syncDepSelects() { $('#depSel').value = state.dep; $('#shapSel').value = state.shapDep; if (state.view === 'pronostico') renderForecast(); if (state.view === 'shap') renderShap(); }
function renderView() {
  const v = state.view;
  if (v === 'resumen') { renderKpis(); renderMap(); renderCurves(); fcChart('cNatFc', 'PER', state.h); renderWorld(); }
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
function setWeek(i) { state.i = i; M = metrics(i); Mprev = metrics(i - 1); }

function renderSources() {
  const f = D.fuentes, cd = D.cdc;
  $('#srcLine').innerHTML = `<strong>Datos oficiales.</strong> <span>Perú: <a href="${cd.url}" target="_blank" rel="noopener">sala situacional del CDC-MINSA</a> hasta la SE ${cd.se}-${cd.anio} (PDF del ${fecha(cd.fecha_pdf)}). Mundo y serie histórica: <a href="${D.fuentes.oms_mundo?.tablero || '#'}" target="_blank" rel="noopener">OMS</a> (consulta del ${fecha(f.oms_mundo?.revisado)}). Mar: <a href="${f.noaa?.url || '#'}" target="_blank" rel="noopener">NOAA CPC</a>. Clima: ENFEN. El índice de riesgo, el pronóstico, las alertas y el simulador son métodos didácticos del taller, no productos oficiales.</span>`;
  if (D.cdc_nuevo) $('#srcLine').insertAdjacentHTML('beforeend', ` <span class="warn">El CDC ya publicó la SE ${D.cdc_disponible.se}-${D.cdc_disponible.anio}; las cifras departamentales se actualizarán al transcribirla.</span>`);
  $('#chipCut').textContent = `DATOS OFICIALES · SE ${cd.se}-${cd.anio}`;
  $('#footSrc').textContent = `Vigía Dengue · CDC Perú SE ${cd.se}-${cd.anio}, OMS, NOAA, ENFEN, INS · actualizado el ${fecha(D.generado)} · Taller de Estadística Aplicada`;
}

function init() {
  setWeek(WEEKS.length - 1);
  renderSources();
  const ws = $('#weekSel');
  for (let i = WEEKS.length - 1; i >= 7; i--) ws.insertAdjacentHTML('beforeend', `<option value="${i}">${seLabel(i)}</option>`);
  ws.value = state.i;
  ws.addEventListener('change', () => { setWeek(+ws.value); renderView(); });
  const opts = [...DEPS].sort((a, b) => a.name.localeCompare(b.name)).map(d => `<option value="${d.id}">${d.name}</option>`).join('');
  $('#depSel').innerHTML = `<option value="PER">Perú (nacional)</option>` + opts; $('#shapSel').innerHTML = opts;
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

fetch('data/dengue.json?v=' + (document.documentElement.dataset.v || Date.now()))
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(d => { buildData(d); init(); })
  .catch(err => { $('#srcLine').innerHTML = `<strong>No se pudieron cargar los datos.</strong> <span>${esc(err.message)}. Recargue la página.</span>`; });
})();
