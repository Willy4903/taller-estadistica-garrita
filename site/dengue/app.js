/* Vigía Dengue: tablero con datos reales.
 * Perú: CDC-MINSA (sala situacional, casos confirmados y probables por semana y departamento).
 * Mundo: OMS (vigilancia mundial validada). Clima: NOAA (Niño 1+2) y ENFEN (estado oficial).
 * Los cálculos propios (índice de riesgo, pronóstico, alertas, simulador) se indican como tales en la página. */
(() => {
'use strict';

// ---------- utilidades ----------
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const ok = n => n != null && isFinite(n);
const fmt = n => !ok(n) ? 's. d.' : Math.round(n).toLocaleString('es-PE');
const fmt1 = n => !ok(n) ? 's. d.' : n.toLocaleString('es-PE', {minimumFractionDigits: 1, maximumFractionDigits: 1});
const fmt2 = n => !ok(n) ? 's. d.' : n.toLocaleString('es-PE', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const pct = n => !ok(n) ? 's. d.' : (n >= 0 ? '+' : '') + fmt1(n * 100) + ' %';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sum = a => a.reduce((s, v) => s + v, 0);
const dmy = iso => { if (!iso) return 's. d.'; const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();

// Coordenadas aproximadas del centro de cada departamento para el mapa esquemático
const GEO = [
  ['TUM','Tumbes',-80.45,-3.75],['PIU','Piura',-80.3,-5.2],['LAM','Lambayeque',-79.8,-6.4],['LAL','La Libertad',-78.6,-7.9],
  ['CAJ','Cajamarca',-78.6,-6.4],['AMA','Amazonas',-78.0,-5.3],['LOR','Loreto',-74.6,-4.2],['SAM','San Martín',-76.7,-7.0],
  ['UCA','Ucayali',-73.9,-9.4],['HUC','Huánuco',-75.9,-9.5],['ANC','Áncash',-77.6,-9.4],['PAS','Pasco',-75.4,-10.5],
  ['LIM','Lima',-76.7,-11.9],['CAL','Callao',-77.4,-12.1],['JUN','Junín',-74.9,-11.6],['HUV','Huancavelica',-75.1,-13.0],
  ['ICA','Ica',-75.6,-14.4],['AYA','Ayacucho',-74.1,-13.6],['APU','Apurímac',-73.0,-14.0],['CUS','Cusco',-72.2,-13.0],
  ['MDD','Madre de Dios',-70.5,-12.0],['PUN','Puno',-70.0,-15.2],['ARE','Arequipa',-72.4,-15.9],['MOQ','Moquegua',-70.9,-16.9],
  ['TAC','Tacna',-70.3,-17.6]
];
const PERU = [[-80.3,-3.4],[-79.9,-4.4],[-79.3,-4.9],[-78.7,-4.6],[-78.4,-3.5],[-77.9,-2.9],[-76.6,-2.6],[-75.6,-1.6],[-75.3,-.9],[-75.2,-.1],
  [-74.4,-.9],[-73.5,-1.4],[-72.9,-2.4],[-71.8,-2.2],[-70.9,-2.3],[-70.1,-2.7],[-70.0,-4.2],[-71.2,-4.5],[-72.9,-5.2],[-73.9,-7.3],[-73.7,-7.9],
  [-74.0,-8.0],[-73.4,-9.0],[-72.4,-9.5],[-72.2,-10.0],[-70.6,-9.5],[-70.6,-11.0],[-69.6,-10.95],[-68.7,-12.5],[-68.9,-13.0],[-68.9,-14.2],
  [-69.4,-15.2],[-69.0,-15.7],[-69.5,-17.5],[-70.4,-18.35],[-71.4,-17.7],[-72.5,-16.7],[-74.0,-15.8],[-75.2,-15.3],[-76.0,-14.0],[-76.3,-13.3],
  [-77.0,-12.2],[-77.7,-11.0],[-78.5,-9.5],[-79.0,-8.3],[-79.6,-7.2],[-80.0,-6.6],[-81.1,-6.0],[-81.3,-4.7],[-80.8,-3.9]];

// Índice propio: 70 % incidencia de 4 semanas (escala logarítmica, 300 x 100 mil = máximo) + 30 % tendencia
const LEVELS = [
  {k: 4, name: 'Muy alto', color: '#ef4444', min: 70},
  {k: 3, name: 'Alto', color: '#f97316', min: 50},
  {k: 2, name: 'Moderado', color: '#eab308', min: 30},
  {k: 1, name: 'Bajo', color: '#22c55e', min: 0}
];
const levelOf = s => LEVELS.find(l => s >= l.min);
const PROVISIONAL = 2; // semanas finales con notificación incompleta

let C, G, L, NW, DEPS, NAT, YEARS;
const weekLabel = t => { const [y, w] = L[t].split('-'); return `SE ${+w}-${y}`; };
const weekShort = t => { const [y, w] = L[t].split('-'); return `${+w}/${y.slice(2)}`; };
const weekOf = t => +L[t].split('-')[1];
const yearOf = t => +L[t].split('-')[0];
const isProv = t => t >= NW - PROVISIONAL;
// Inicio de la semana epidemiológica (domingo); la SE 1 es la semana que contiene el 4 de enero.
function weekStart(y, w) { const j4 = new Date(Date.UTC(y, 0, 4)); const s = new Date(+j4 - j4.getUTCDay() * 864e5); return new Date(+s + (w - 1) * 7 * 864e5); }
function futureLabel(t0, k) {
  const d = new Date(+weekStart(yearOf(t0), weekOf(t0)) + k * 7 * 864e5 + 3 * 864e5);
  let y = d.getUTCFullYear();
  if (d < weekStart(y, 1)) y--;
  else if (d >= weekStart(y + 1, 1)) y++;
  const w = Math.floor((d - weekStart(y, 1)) / (7 * 864e5)) + 1;
  return {short: `${w}/${String(y).slice(2)}`, long: `SE ${w}-${y}`};
}

// ---------- métricas por semana ----------
function metrics(t) {
  const rows = DEPS.map(d => {
    const o = d.semanas;
    const last4 = sum(o.slice(t - 3, t + 1)), prev4 = sum(o.slice(t - 7, t - 3));
    const inc4 = d.pop ? last4 / d.pop * 1e5 : 0;
    const trend = prev4 > 0 ? last4 / prev4 - 1 : (last4 > 0 ? 1 : 0);
    // La tendencia del índice se amortigua con 10 casos en cada periodo para que 1 a 3 casos no la disparen
    const trendAdj = (last4 + 10) / (prev4 + 10) - 1;
    const I = clamp(Math.log10(1 + inc4) / Math.log10(301), 0, 1), T = clamp((trendAdj + .5) / 1.5, 0, 1);
    const score = Math.round(100 * (.7 * I + .3 * T));
    return {d, name: d.name, score, I, T, level: levelOf(score), cases: o[t], last4, prev4, inc4, trend, trendAdj, pop: d.pop};
  });
  const pop = sum(DEPS.map(d => d.pop || 0));
  const nat4 = sum(NAT.slice(t - 3, t + 1)), natp = sum(NAT.slice(t - 7, t - 3));
  return {rows, inc4: nat4 / pop * 1e5, last4: nat4, trend: natp > 0 ? nat4 / natp - 1 : 0};
}

// ---------- pronóstico (crecimiento estacional histórico + error empírico) ----------
// g[w]: promedio, en los años completos anteriores, del crecimiento logarítmico de la semana w a la siguiente
// (incluye el paso de la última semana del año a la SE 1). Se suaviza con una ventana de 3 semanas.
function profile(series) {
  const cur = C.meta.anio, acc = Array(54).fill(0), n = Array(54).fill(0);
  for (let t = 0; t + 1 < NW; t++) {
    if (yearOf(t + 1) >= cur) break;
    const w = Math.min(weekOf(t), 52);
    acc[w] += Math.log((series[t + 1] + 1) / (series[t] + 1)); n[w]++;
  }
  const g = acc.map((v, w) => n[w] ? v / n[w] : 0);
  return g.map((v, w) => w === 0 ? 0 : (g[w === 1 ? 52 : w - 1] + v + g[w === 52 ? 1 : Math.min(52, w + 1)]) / 3);
}
const wkAt = (t, k) => { let w = Math.min(weekOf(t), 52) + k; while (w > 52) w -= 52; while (w < 1) w += 52; return w; };
// Nivel: media de las 3 últimas semanas (centrada en t-1), llevada a t con el crecimiento típico y proyectada k semanas.
function point(series, prof, t, k) {
  let lg = prof[wkAt(t, -1)];
  for (let j = 0; j < k; j++) lg += prof[wkAt(t, j)];
  return (sum(series.slice(t - 2, t + 1)) / 3) * Math.exp(lg);
}
// Errores logarítmicos del mismo método aplicado en el pasado (cuantiles 10, 50 y 90 por horizonte)
function errorBands(series, prof, h, tEnd) {
  return Array.from({length: h}, (_, i) => {
    const k = i + 1, e = [];
    for (let t = 56; t + k < tEnd; t++) { const f = point(series, prof, t, k), o = series[t + k]; if (f > 5 && o > 0) e.push(Math.log(o / f)); }
    e.sort((a, b) => a - b);
    const at = p => e.length ? e[Math.floor(p * (e.length - 1))] : 0;
    return {lo: at(.1), mid: at(.5), hi: at(.9)};
  });
}
function forecast(series, t, h) {
  const prof = profile(series), bands = errorBands(series, prof, h, NW - PROVISIONAL);
  return bands.map((b, i) => { const k = i + 1, f = point(series, prof, t, k);
    return {k, mean: f * Math.exp(b.mid), lo: f * Math.exp(b.lo), hi: f * Math.exp(b.hi), label: futureLabel(t, k)}; });
}

// ---------- estado ----------
const state = {t: 0, h: 4, view: 'resumen', dep: 'PIU', shapDep: 'PIU', sort: {k: 'score', dir: -1}, q: ''};
let M, Mprev;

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
const REGCOL = {'Américas': '#ef4444', 'Asia Sudoriental': '#f97316', 'Pacífico Occidental': '#eab308', 'África': '#a78bfa', 'Mediterráneo Oriental': '#38bdf8', 'Europa': '#22c55e'};

function kpi(title, value, note, cls, badgeColor) {
  return `<div class="kpi"><span class="badge" style="color:${badgeColor || '#38bdf8'};background:${(badgeColor || '#38bdf8')}22"><i></i></span><h3>${title}</h3><div class="v">${value}</div><p class="${cls || ''}">${note}</p></div>`;
}
const arrow = v => v > 0 ? 'up' : v < 0 ? 'down' : 'flat';
const shortState = s => esc(String(s || 's. d.').replace(/ de El Niño Costero/i, ''));

// ---------- KPIs ----------
function renderKpis() {
  const I = C.nacional.indicadores, y = C.meta.anio, t = state.t;
  const cy = I.casos_periodo[y], cp = I.casos_periodo[y - 1], dy = I.defunciones_periodo[y], dp = I.defunciones_periodo[y - 1];
  const c4 = M.rows.filter(r => r.level.k === 4).length, c3 = M.rows.filter(r => r.level.k === 3).length;
  const c4p = Mprev.rows.filter(r => r.level.k === 4).length;
  const e = G && G.enfen;
  $('#kpis').innerHTML =
    kpi(`Casos acumulados ${y}`, fmt(cy), `${pct(cy / cp - 1)} frente a ${y - 1} al mismo corte (${fmt(cp)})`, arrow(cy - cp), '#38bdf8') +
    kpi(`Defunciones ${y}`, fmt(dy), `Letalidad ${fmt2(cy ? dy / cy * 100 : null)} % · ${fmt(dp)} en ${y - 1}`, arrow(dy - dp), '#ef4444') +
    kpi('Incidencia acumulada', `${fmt1(I.tasa_periodo[y])}<small> x100 mil</small>`, `${fmt1(I.tasa_periodo[y - 1])} en ${y - 1} al mismo corte`, arrow(I.tasa_periodo[y] - I.tasa_periodo[y - 1]), '#f97316') +
    kpi('Casos últimas 4 semanas', fmt(M.last4), `${pct(M.trend)} frente a las 4 previas · hasta ${weekLabel(t)}`, arrow(M.trend), M.trend >= 0 ? '#ef4444' : '#22c55e') +
    kpi('Departamentos muy alto / alto', `${c4} / ${c3}`, `Índice propio · ${c4 - c4p >= 0 ? '+' : ''}${c4 - c4p} en muy alto vs. semana anterior`, arrow(c4 - c4p), '#ef4444') +
    kpi('El Niño costero (ENFEN)', e ? shortState(e.estado) : 's. d.', e ? `${esc(e.comunicado)} · ${dmy(e.fecha)}` : 'Sin dato', 'flat', '#f59e0b');
  $('#resSub').textContent = `Datos del CDC-MINSA con corte al ${dmy(C.meta.fecha_corte)} (SE ${C.meta.semana}) · semana de análisis ${weekLabel(t)}${isProv(t) ? ' (preliminar)' : ''}`;
  $('#enfenTxt').innerHTML = e ? `<span class="hl">${esc(e.estado)}.</span> ${esc(e.comunicado)} del ${dmy(e.fecha)}. <a href="${esc(e.documento)}" target="_blank" rel="noopener">Ver comunicado oficial</a> <button type="button" class="link" data-go="nino">Ver detalle</button>` : 'No se pudo leer el último comunicado del ENFEN.';
  $$('#enfenTxt [data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));
}

// ---------- mapa ----------
const MAP = {x0: -81.6, y0: 0.3, k: 29.5, ox: 8, oy: 8};
const px = lon => MAP.ox + (lon - MAP.x0) * MAP.k;
const py = lat => MAP.oy + (MAP.y0 - lat) * MAP.k;
function renderMap() {
  const svg = $('#map');
  const maxC = Math.max(...M.rows.map(r => r.last4), 1);
  let g = '';
  for (let lat = 0; lat >= -18; lat -= 3) g += `<line class="grat" x1="0" x2="400" y1="${py(lat)}" y2="${py(lat)}"/>`;
  for (let lon = -81; lon <= -69; lon += 3) g += `<line class="grat" y1="0" y2="570" x1="${px(lon)}" x2="${px(lon)}"/>`;
  g += `<polygon class="outline" points="${PERU.map(([a, b]) => `${px(a).toFixed(1)},${py(b).toFixed(1)}`).join(' ')}"/>`;
  g += `<text class="sea" x="${px(-81.3)}" y="${py(-16.8)}">OCÉANO</text><text class="sea" x="${px(-81.3)}" y="${py(-17.4)}">PACÍFICO</text>`;
  for (const r of [...M.rows].sort((a, b) => b.last4 - a.last4)) {
    const R = r.last4 ? 4 + 20 * Math.sqrt(r.last4 / maxC) : 2.5;
    g += `<circle data-id="${r.d.id}" cx="${px(r.d.lon)}" cy="${py(r.d.lat)}" r="${R.toFixed(1)}" fill="${r.level.color}" fill-opacity=".82" class="${r.d.id === state.dep ? 'sel' : ''}"/>`;
  }
  for (const r of M.rows) if (r.level.k >= 3 || r.last4 > maxC * .15) g += `<text x="${px(r.d.lon) + 6}" y="${py(r.d.lat) - 7}">${r.name}</text>`;
  svg.innerHTML = g;
  svg.querySelectorAll('circle').forEach(c => {
    c.addEventListener('mousemove', e => showTip(e, c.dataset.id));
    c.addEventListener('mouseleave', () => { $('#tip').hidden = true; });
    c.addEventListener('click', () => { state.dep = state.shapDep = c.dataset.id; syncDepSelects(); renderMap(); });
  });
}
function showTip(e, id) {
  const r = M.rows.find(x => x.d.id === id), tip = $('#tip'), box = $('.map-wrap').getBoundingClientRect(), y = C.meta.anio;
  tip.innerHTML = `<h4>${r.name}</h4><span class="lv" style="background:${r.level.color}">${r.level.name.toUpperCase()}</span>
    <dl><dt>Casos 4 semanas</dt><dd>${fmt(r.last4)}</dd><dt>Incidencia 4s</dt><dd>${fmt1(r.inc4)}</dd>
    <dt>Tendencia</dt><dd class="${arrow(r.trend)}">${pct(r.trend)}</dd><dt>Casos ${y}</dt><dd>${fmt(r.d.ind.casos_total[y])}</dd>
    <dt>Defunciones ${y}</dt><dd>${fmt(r.d.ind.defunciones_total[y])}</dd></dl>`;
  tip.hidden = false;
  let x = e.clientX - box.left + 14; const yy = e.clientY - box.top + 10;
  if (x + 210 > box.width) x -= 230;
  tip.style.left = x + 'px'; tip.style.top = Math.min(yy, box.height - 170) + 'px';
}

// ---------- curvas ----------
function renderCurves() {
  const t = state.t, from = t - 25;
  const top = [...M.rows].sort((a, b) => b.last4 - a.last4).slice(0, 4);
  const labels = Array.from({length: 26}, (_, i) => weekShort(from + i));
  draw('cCurves', {type: 'line', data: {labels, datasets: top.map((r, i) => ({
    label: r.name, data: r.d.semanas.slice(from, t + 1), borderColor: PAL[i], backgroundColor: PAL[i], borderWidth: 2, pointRadius: 0, tension: .3}))},
    options: {interaction: {mode: 'index', intersect: false}, plugins: {legend: {position: 'bottom'}}, scales: {x: {ticks: {maxTicksLimit: 9}, grid: {display: false}}, y: {beginAtZero: true, ticks: {callback: v => fmt(v)}}}}});
  const y = C.meta.anio, idx = L.map((l, i) => l.startsWith(y + '-') ? i : -1).filter(i => i >= 0);
  const peak = idx.reduce((b, i) => NAT[i] > NAT[b] ? i : b, idx[0]);
  $('#miniStats').innerHTML = `<div><span>Acumulado ${y}</span><b>${fmt(C.nacional.indicadores.casos_total[y])}</b></div>
    <div><span>Incidencia x100 mil</span><b>${fmt1(C.nacional.indicadores.tasa_total[y])}</b></div><div><span>Pico del año</span><b>SE ${weekOf(peak)} (${fmt(NAT[peak])})</b></div>`;
}

// ---------- alertas (reglas propias sobre datos reales) ----------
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
  'Respuesta inmediata': 'Incidencia muy alta y en aumento: corresponde priorizar control vectorial focalizado, búsqueda de febriles y comunicación de riesgo.',
  'Revisión de campo': 'Incidencia muy alta pero sin aumento: conviene verificar la notificación y el índice aédico, y sostener la capacidad de atención.',
  'Seguimiento crítico': 'Incidencia alta y en aumento: seguimiento semanal y preparación de una respuesta escalonada.',
  'Vigilancia reforzada': 'Incidencia alta, estable o en descenso: mantener la eliminación de criaderos y la vigilancia.',
  'Vigilancia': 'Transmisión moderada: vigilancia de rutina.'
};
function renderAlerts() {
  const a = alertsData(), urgent = a.filter(x => x.k >= 3).length;
  $('#bellCount').textContent = urgent; $('#sideCount').textContent = urgent;
  const li = (x, full) => `<li><span class="d" style="background:${x.level.color}"></span><div class="t"><b>${x.name}</b>
    <span>${full ? 'Nivel ' : ''}${x.level.name.toUpperCase()} · ${x.score} pts · ${pct(x.trend)}${full ? ' en 4 semanas' : ''}</span>
    ${full ? `<p>${fmt(x.last4)} casos en 4 semanas, incidencia de ${fmt1(x.inc4)} por 100 mil. ${ACTIONS[x.act]}</p>` : `<em class="act act-${x.k}">${x.act}</em>`}</div>
    ${full ? `<span class="act act-${x.k}">${x.act}</span>` : ''}</li>`;
  $('#alertsShort').innerHTML = a.slice(0, 6).map(x => li(x, false)).join('') || '<li>Sin departamentos en nivel moderado o superior</li>';
  $('#alertsFull').innerHTML = a.map(x => li(x, true)).join('') || '<li>Sin departamentos en nivel moderado o superior</li>';
}

// ---------- gráfico de pronóstico ----------
function fcChart(id, series, h) {
  const t = state.t, from = t - 25, fc = forecast(series, t, h);
  const labels = [...Array.from({length: 26}, (_, i) => weekShort(from + i)), ...fc.map(f => f.label.short)];
  const pad = Array(25).fill(null), last = series[t];
  const obs = [...series.slice(from, t + 1), ...Array(h).fill(null)];
  const after = series.slice(t + 1, t + 1 + h);
  const real = [...Array(26).fill(null), ...after, ...Array(h - after.length).fill(null)];
  draw(id, {type: 'line', data: {labels, datasets: [
    {label: 'Observado', data: obs, borderColor: '#38bdf8', backgroundColor: '#38bdf8', borderWidth: 2, pointRadius: 0, tension: .3},
    ...(after.length ? [{label: 'Observado después (preliminar)', data: real, borderColor: '#94a3b8', backgroundColor: '#94a3b8', borderWidth: 1.5, pointRadius: 2, tension: .3}] : []),
    {label: 'Intervalo 80 %', data: [...pad, last, ...fc.map(f => f.hi)], borderColor: 'transparent', backgroundColor: '#22c55e22', pointRadius: 0, fill: '+1', tension: .3},
    {label: 'Límite inferior 80 %', data: [...pad, last, ...fc.map(f => f.lo)], borderColor: 'transparent', pointRadius: 0, fill: false, tension: .3},
    {label: 'Pronóstico', data: [...pad, last, ...fc.map(f => f.mean)], borderColor: '#22c55e', backgroundColor: '#22c55e', borderDash: [6, 4], borderWidth: 2, pointRadius: 0, tension: .3}
  ]}, options: {interaction: {mode: 'index', intersect: false},
    plugins: {legend: {position: 'bottom', labels: {filter: i => !i.text.startsWith('Límite inferior')}},
      tooltip: {callbacks: {label: c => c.raw == null ? null : `${c.dataset.label}: ${fmt(c.raw)}`}}},
    scales: {x: {ticks: {maxTicksLimit: 10}, grid: {display: false}}, y: {beginAtZero: true, ticks: {callback: v => fmt(v)}}}}});
  return fc;
}

// ---------- perfil de casos ----------
function renderProfile() {
  const cv = C.nacional.curso_vida;
  $('#perfilTbl tbody').innerHTML = cv.map(r => `<tr><td>${esc(r.grupo)}</td><td class="num">${fmt(r.casos)}</td><td class="num">${fmt1(r.pct)} %</td>
    <td class="num">${fmt1(r.tasa)}</td><td class="num">${fmt(r.defunciones)}</td><td class="num">${fmt2(r.letalidad)} %</td></tr>`).join('');
  const f = C.nacional.formas, get = n => f.find(x => x.tipo === n) || {};
  const name = {'CONFIRMADO': 'Confirmados', 'PROBABLE': 'Probables', 'DENGUE CON SIGNOS DE ALARMA': 'Con signos de alarma', 'DENGUE GRAVE': 'Dengue grave'};
  $('#formas').innerHTML = Object.keys(name).map(n => { const x = get(n);
    return `<div><span>${name[n]}</span><b>${fmt(x.casos_2026)}</b><small>${fmt1(x.pct_2026)} % del total · ${fmt1(x.pct_2025)} % en 2025</small></div>`; }).join('');
}

// ---------- mundo (OMS) ----------
function renderWorld() {
  const o = G && G.oms;
  if (!o) { $('#worldKpis').innerHTML = '<p class="text">No se pudo cargar la información de la OMS.</p>'; return; }
  const am = o.regiones.find(r => r.region === 'Américas');
  $('#worldKpis').innerHTML =
    kpi(`Casos notificados a la OMS ${o.anio}`, `${fmt2(o.total / 1e6)}<small> M</small>`, `${fmt2(o.total_anterior / 1e6)} M en ${o.anio - 1} (año completo)`, 'flat', '#38bdf8') +
    kpi('Muertes notificadas', fmt(o.muertes), `Letalidad ${fmt2(o.muertes / o.total * 100)} %`, 'flat', '#ef4444') +
    kpi('Países con casos', fmt(o.paises_con_casos), `Con registros en ${o.anio}`, 'flat', '#f97316') +
    kpi('Peso de las Américas', am ? `${fmt1(am.casos / o.total * 100)} %` : 's. d.', 'Del total notificado en el año', 'flat', '#eab308') +
    kpi('Perú en el ranking OMS', o.peru ? `#${o.peru.puesto}` : 's. d.', o.peru ? `${fmt(o.peru.casos)} casos validados hasta el ${dmy(o.peru.hasta)}` : '', 'flat', '#22c55e') +
    kpi('Perú según el CDC', fmt(C.nacional.indicadores.casos_total[C.meta.anio]), `Confirmados y probables al ${dmy(C.meta.fecha_corte)}`, 'flat', '#a78bfa');
  $('#mundoSub').textContent = `Vigilancia mundial de la OMS (datos validados), consultada el ${dmy(o.obtenido)}. ${o.nota}`;
  const prevOf = r => ((o.regiones_anterior.find(x => x.region === r.region) || {}).casos || 0) / 1e6;
  draw('cRegions', {type: 'bar', data: {labels: o.regiones.map(r => r.region), datasets: [
    {label: String(o.anio), data: o.regiones.map(r => r.casos / 1e6), backgroundColor: o.regiones.map(r => REGCOL[r.region] || '#64748b'), borderRadius: 4},
    {label: `${o.anio - 1}`, data: o.regiones.map(prevOf), backgroundColor: '#334155', borderRadius: 4}]},
    options: {indexAxis: 'y', plugins: {legend: {position: 'bottom'}, tooltip: {callbacks: {label: c => `${c.dataset.label}: ${fmt2(c.raw)} M de casos`}}}, scales: {x: {grid: {color: '#1a2740'}}, y: {grid: {display: false}}}}});
  const meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const cur = o.mensual[String(o.anio)] || [], prev = o.mensual[String(o.anio - 1)] || [];
  draw('cGlobal', {type: 'bar', data: {labels: meses, datasets: [
    {label: String(o.anio), data: cur.map(v => v / 1000), backgroundColor: '#22c55e', borderRadius: 3},
    {label: String(o.anio - 1), data: prev.map(v => v / 1000), backgroundColor: '#475569', borderRadius: 3}]},
    options: {plugins: {legend: {position: 'bottom'}, tooltip: {callbacks: {label: c => `${c.dataset.label}: ${fmt(c.raw)} mil`}}}, scales: {x: {grid: {display: false}}, y: {beginAtZero: true}}}});
  $('#countryTbl tbody').innerHTML = o.paises.map((r, i) => `<tr${r.iso3 === 'PER' ? ' style="background:#0f2a1c"' : ''}><td>${i + 1}</td><td>${esc(r.pais)}</td><td>${esc(r.region)}</td>
    <td class="num">${fmt(r.casos)}</td><td class="num">${r.poblacion ? fmt1(r.casos / r.poblacion * 1e5) : 's. d.'}</td><td class="num">${fmt(r.muertes)}</td>
    <td class="num">${r.casos ? fmt2(r.muertes / r.casos * 100) + ' %' : 's. d.'}</td><td>${r.serotipos.length ? r.serotipos.join(', ') : 's. d.'}</td><td>${dmy(r.hasta)}</td></tr>`).join('');
  draw('cWorldMini', {type: 'bar', data: {labels: o.regiones.slice(0, 5).map(r => r.region), datasets: [{data: o.regiones.slice(0, 5).map(r => r.casos / 1e6), backgroundColor: o.regiones.slice(0, 5).map(r => REGCOL[r.region]), borderRadius: 4}]},
    options: {indexAxis: 'y', plugins: {legend: {display: false}, tooltip: {callbacks: {label: c => `${fmt2(c.raw)} M de casos`}}}, scales: {x: {grid: {color: '#1a2740'}}, y: {grid: {display: false}}}}});
}

// ---------- tabla de riesgo ----------
function spark(arr, color) {
  const w = 90, h = 22, m = Math.max(...arr, 1);
  const pts = arr.map((v, i) => `${(i / (arr.length - 1) * w).toFixed(1)},${(h - 2 - v / m * (h - 4)).toFixed(1)}`).join(' ');
  return `<svg class="spark" width="${w}" height="${h}"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.5"/></svg>`;
}
function renderRiskTable() {
  const {k, dir} = state.sort, q = state.q.toLowerCase(), y = C.meta.anio;
  const val = r => k === 'level' ? r.score : k === 'cy' ? r.d.ind.casos_total[y] : k === 'dy' ? r.d.ind.defunciones_total[y] : r[k];
  const rows = M.rows.filter(r => r.name.toLowerCase().includes(q))
    .sort((a, b) => (typeof val(a) === 'string' ? val(a).localeCompare(val(b)) : (val(a) || 0) - (val(b) || 0)) * dir);
  $('#riskTbl tbody').innerHTML = rows.map(r => `<tr><td>${r.name}</td>
    <td class="num"><span class="bar" style="width:${r.score * .6}px;background:${r.level.color}"></span>${r.score}</td>
    <td><span class="lvl" style="background:${r.level.color}">${r.level.name}</span></td>
    <td class="num">${fmt(r.last4)}</td><td class="num">${fmt1(r.inc4)}</td><td class="num ${arrow(r.trend)}">${pct(r.trend)}</td>
    <td class="num">${fmt(r.d.ind.casos_total[y])}</td><td class="num">${fmt(r.d.ind.defunciones_total[y])}</td>
    <td>${spark(r.d.semanas.slice(state.t - 11, state.t + 1), r.level.color)}</td></tr>`).join('');
}

// ---------- vista pronóstico ----------
function renderForecast() {
  const d = DEPS.find(x => x.id === state.dep);
  const fc = fcChart('cFc', d.semanas, state.h);
  const tot = sum(fc.map(f => f.mean)), lo = sum(fc.map(f => f.lo)), hi = sum(fc.map(f => f.hi));
  const last = sum(d.semanas.slice(state.t - state.h + 1, state.t + 1));
  $('#fcKpis').innerHTML =
    kpi(`Casos proyectados (${state.h} semanas)`, fmt(tot), `Suma de los límites semanales de 80 %: ${fmt(lo)} a ${fmt(hi)}`, 'flat', '#22c55e') +
    kpi(`Últimas ${state.h} semanas observadas`, fmt(last), `${d.name}, hasta ${weekLabel(state.t)}`, 'flat', '#38bdf8') +
    kpi('Cambio esperado', pct(tot / Math.max(last, 1) - 1), 'Proyección frente a lo observado', arrow(tot - last), tot > last ? '#ef4444' : '#22c55e');
  $('#fcTbl tbody').innerHTML = fc.map(f => `<tr><td>${f.label.long}</td><td class="num">${fmt(f.lo)}</td><td class="num"><b>${fmt(f.mean)}</b></td><td class="num">${fmt(f.hi)}</td></tr>`).join('');
}

// ---------- componentes del índice ----------
function renderShap() {
  const r = M.rows.find(x => x.d.id === state.shapDep), d = r.d;
  const ci = 70 * r.I, ct = 30 * r.T;
  draw('cShap', {type: 'bar', data: {labels: ['Incidencia de 4 semanas', 'Tendencia frente a las 4 previas'], datasets: [
    {label: 'Puntos aportados', data: [+ci.toFixed(1), +ct.toFixed(1)], backgroundColor: ['#ef4444', '#f97316'], borderRadius: 3, order: 1, barPercentage: .55},
    {label: 'Máximo posible', data: [70, 30], backgroundColor: '#1e293b', borderRadius: 3, order: 2, barPercentage: .55}]},
    options: {indexAxis: 'y', datasets: {bar: {grouped: false}}, plugins: {legend: {position: 'bottom'}, tooltip: {callbacks: {label: c => `${c.dataset.label}: ${fmt1(c.raw)} puntos`}}}, scales: {x: {max: 70, grid: {color: '#1a2740'}}, y: {grid: {display: false}}}}});
  $('#shapTitle').textContent = `${d.name}: índice ${r.score} (${r.level.name.toLowerCase()})`;
  $('#shapText').innerHTML = `<p>En las 4 semanas hasta la ${weekLabel(state.t)}, ${d.name} notificó ${fmt(r.last4)} casos: ${fmt1(r.inc4)} por 100 mil habitantes. Esa incidencia aporta ${fmt1(ci)} de 70 puntos (la escala es logarítmica y llega al máximo con 300 por 100 mil).</p>
    <p>Frente a las 4 semanas previas (${fmt(r.prev4)} casos), la variación es ${pct(r.trend)}; amortiguada con 10 casos en cada periodo queda en ${pct(r.trendAdj)} y aporta ${fmt1(ct)} de 30 puntos (una caída de 50 % o más suma cero; un aumento de 100 % o más suma 30).</p>
    <p>El índice es la suma exacta de ambas partes: ${fmt1(ci)} + ${fmt1(ct)} = ${r.score}. Es un indicador propio de esta página, calculado con los casos reales del CDC; no es una clasificación oficial del MINSA.</p>`;
}

// ---------- simulador ----------
function renderSim() {
  const T = +$('#sT').value, R = +$('#sR').value / 100, Cv = +$('#sC').value / 100, W = +$('#sW').value / 100;
  $('#oT').textContent = `${T >= 0 ? '+' : ''}${T.toFixed(1)} °C`; $('#oR').textContent = `${R >= 0 ? '+' : ''}${Math.round(R * 100)} %`;
  $('#oC').textContent = `${Math.round(Cv * 100)} %`; $('#oW').textContent = `${Math.round(W * 100)} %`;
  const mult = Math.max(.05, Math.exp(.22 * (T - 1)) * (1 + .35 * (R - .2)) * (1 - .55 * (Cv - .4)) * (1 + .6 * (W - .35)));
  const fc = forecast(NAT, state.t, 8);
  const baseTot = sum(fc.map(f => f.mean)), simTot = baseTot * mult;
  $('#simKpis').innerHTML =
    kpi('Casos próximas 8 semanas', fmt(simTot), `Línea base con datos reales: ${fmt(baseTot)} (${pct(simTot / baseTot - 1)})`, arrow(simTot - baseTot), simTot > baseTot ? '#ef4444' : '#22c55e') +
    kpi('Multiplicador del escenario', `x${fmt2(mult)}`, 'Efecto combinado de los supuestos', arrow(mult - 1), '#a78bfa');
  draw('cSim', {type: 'line', data: {labels: fc.map(f => f.label.short), datasets: [
    {label: 'Línea base (pronóstico con datos reales)', data: fc.map(f => Math.round(f.mean)), borderColor: '#64748b', borderDash: [5, 4], borderWidth: 2, pointRadius: 0, tension: .3},
    {label: 'Escenario supuesto', data: fc.map(f => Math.round(f.mean * mult)), borderColor: '#22c55e', backgroundColor: '#22c55e22', fill: true, borderWidth: 2, pointRadius: 0, tension: .3}
  ]}, options: {interaction: {mode: 'index', intersect: false}, plugins: {legend: {position: 'bottom'}}, scales: {x: {grid: {display: false}}, y: {beginAtZero: true, ticks: {callback: v => fmt(v)}}}}});
}

// ---------- El Niño (NOAA + ENFEN + casos de la costa norte) ----------
function renderNino() {
  const n = G && G.nino12, e = G && G.enfen, t = state.t;
  const north = DEPS.filter(d => ['TUM', 'PIU', 'LAM'].includes(d.id));
  const from = Math.max(0, NW - 104);
  const idx = Array.from({length: NW - from}, (_, i) => from + i);
  const cases = idx.map(k => sum(north.map(d => d.semanas[k])));
  const sst = idx.map(k => {
    if (!n) return null;
    const mid = +weekStart(yearOf(k), weekOf(k)) + 3 * 864e5;
    let best = null, bd = 5 * 864e5;
    for (const s of n.semanas) { const dd = Math.abs(Date.parse(s.fecha) - mid); if (dd < bd) { bd = dd; best = s.anomalia; } }
    return best;
  });
  const lastN = n ? n.semanas[n.semanas.length - 1] : null;
  $('#ninoKpis').innerHTML =
    kpi('Anomalía Niño 1+2 (NOAA)', lastN ? `${lastN.anomalia >= 0 ? '+' : ''}${fmt1(lastN.anomalia)} °C` : 's. d.', lastN ? `Semana centrada en el ${dmy(lastN.fecha)} · ${fmt1(lastN.sst)} °C` : '', arrow(lastN ? lastN.anomalia : 0), '#f59e0b') +
    kpi('Estado oficial (ENFEN)', e ? shortState(e.estado) : 's. d.', e ? `${esc(e.comunicado)} · ${dmy(e.fecha)}` : '', 'flat', '#f59e0b') +
    kpi('Casos costa norte (4 semanas)', fmt(sum(north.map(d => sum(d.semanas.slice(t - 3, t + 1))))), `Tumbes, Piura y Lambayeque hasta ${weekLabel(t)}`, 'flat', '#ef4444');
  draw('cNino', {type: 'line', data: {labels: idx.map(weekShort), datasets: [
    {label: 'Anomalía Niño 1+2 (°C)', data: sst, borderColor: '#f59e0b', backgroundColor: '#f59e0b', borderWidth: 2, pointRadius: 0, tension: .3, yAxisID: 'y', spanGaps: true},
    {type: 'bar', label: 'Casos semanales costa norte', data: cases, backgroundColor: '#ef444466', yAxisID: 'y1'}
  ]}, options: {interaction: {mode: 'index', intersect: false}, plugins: {legend: {position: 'bottom'}},
    scales: {x: {ticks: {maxTicksLimit: 13}, grid: {display: false}}, y: {position: 'left', title: {display: true, text: '°C'}}, y1: {position: 'right', grid: {display: false}, beginAtZero: true, title: {display: true, text: 'Casos'}}}}});
  if (e) $('#ninoSrc').innerHTML = `Fuentes: NOAA CPC, índice semanal OISST v2.1 (anomalía frente a 1991-2020); ENFEN, <a href="${esc(e.documento)}" target="_blank" rel="noopener">${esc(e.comunicado)}</a> del ${dmy(e.fecha)}; casos: CDC-MINSA.`;
}

// ---------- orquestación ----------
function syncDepSelects() { $('#depSel').value = state.dep; $('#shapSel').value = state.shapDep; if (state.view === 'pronostico') renderForecast(); if (state.view === 'shap') renderShap(); }
function renderView() {
  const v = state.view;
  if (v === 'resumen') { renderKpis(); renderMap(); renderCurves(); fcChart('cNatFc', NAT, state.h); renderWorld(); renderProfile(); }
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

function setup(cdc, glob) {
  C = cdc; G = glob;
  L = C.nacional.semanas.labels; NW = L.length;
  YEARS = [...new Set(L.map(l => +l.split('-')[0]))];
  NAT = L.map((_, i) => C.nacional.semanas.confirmados[i] + C.nacional.semanas.probables[i]);
  const byName = Object.fromEntries(C.departamentos.map(d => [norm(d.nombre), d]));
  DEPS = GEO.map(([id, name, lon, lat], i) => {
    const d = byName[norm(name)] || {semanas: Array(NW).fill(0), indicadores: {casos_total: {}, defunciones_total: {}}, poblacion: null};
    return {id, name, lon, lat, i, pop: d.poblacion, semanas: d.semanas, ind: d.indicadores};
  });
  state.t = NW - 1 - PROVISIONAL;
  M = metrics(state.t); Mprev = metrics(state.t - 1);

  $('#srcNote').innerHTML = `Casos confirmados y probables del <a href="${esc(C.meta.url)}" target="_blank" rel="noopener">CDC-MINSA</a> con corte al ${dmy(C.meta.fecha_corte)} (SE ${C.meta.semana}-${C.meta.anio}), publicados por la fuente el ${dmy(C.meta.fecha_actualizacion)}. Las ${PROVISIONAL} últimas semanas son preliminares por el retraso en la notificación. El índice de riesgo, el pronóstico, las alertas y el simulador son cálculos propios de esta página, no información oficial.`;
  $('#footSrc').textContent = `Vigía Dengue · datos del CDC-MINSA (corte ${dmy(C.meta.fecha_corte)}), OMS, NOAA y ENFEN · consultados el ${dmy(C.meta.obtenido)} · Taller de Estadística Aplicada`;
  const ws = $('#weekSel');
  for (let t = NW - 1; t >= NW - 80; t--) ws.insertAdjacentHTML('beforeend', `<option value="${t}">${weekLabel(t)}${isProv(t) ? ' (preliminar)' : ''}</option>`);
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

const VER = (document.currentScript && document.currentScript.src.split('?v=')[1]) || String(Date.now());
const load = u => fetch(`${u}?v=${VER}`, {cache: 'no-cache'}).then(r => { if (!r.ok) throw new Error(u); return r.json(); });
Promise.all([load('data/cdc.json'), load('data/global.json').catch(() => null)])
  .then(([cdc, glob]) => setup(cdc, glob))
  .catch(err => { console.error(err); $('#main').insertAdjacentHTML('afterbegin', '<div class="notice"><strong>Sin datos.</strong><span>No se pudieron cargar los datos del CDC-MINSA. Intente más tarde.</span></div>'); });
})();
