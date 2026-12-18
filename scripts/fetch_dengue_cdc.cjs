/* Extrae datos reales de dengue del tablero oficial del CDC-MINSA (Sala situacional de enfermedades metaxénicas).
 * El tablero es una aplicación Shiny: se abre con Chromium, se lee lo que el servidor envía por websocket
 * (tablas y gráficos) a nivel nacional y para cada departamento, y se guarda en site/dengue/data/cdc.json.
 * Si algo falla se conserva el archivo anterior (el script termina con error y no escribe).
 * Uso: node scripts/fetch_dengue_cdc.cjs [salida.json]
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const URL = 'https://app7.dge.gob.pe/maps2/shiny_metaxenicas_web/';
const OUT = process.argv[2] || path.join(__dirname, '..', 'site', 'dengue', 'data', 'cdc.json');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const num = v => (v === null || v === undefined || v === 'NA' || v === '') ? null : Number(String(v).trim());

function parseFrame(payload) {
  let s = String(payload);
  try { if (s.startsWith('a[')) s = JSON.parse(s.slice(1))[0]; } catch (e) { return null; }
  if (s.includes('|m|')) s = s.split('|m|')[1];
  try { return JSON.parse(s); } catch (e) { return null; }
}
const tableOf = v => {
  const a = v && v.x && v.x.tag && v.x.tag.attribs;
  if (!a || !a.data) return null;
  const keys = Object.keys(a.data), n = a.data[keys[0]].length;
  return Array.from({ length: n }, (_, i) => keys.map(k => a.data[k][i]));
};
const text = h => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

async function waitFor(cond, ms, what) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (cond()) return; await sleep(500); }
  throw new Error('Tiempo agotado esperando ' + what);
}

// Tabla de indicadores (tbl04): filas por año 2021..2026
function indicators(rows) {
  const years = [2021, 2022, 2023, 2024, 2025, 2026];
  const find = (label, nth = 0) => rows.filter(r => String(r[6]).startsWith(label))[nth];
  const pick = r => r ? Object.fromEntries(years.map((y, i) => [y, num(r[i])])) : null;
  return {
    casos_total: pick(find('Casos totales')), tasa_total: pick(rows[1]), defunciones_total: pick(find('Defunciones totales')),
    casos_periodo: pick(find('Casos acumulados')), tasa_periodo: pick(rows[5]), defunciones_periodo: pick(find('Defunciones acumuladas')),
    casos_semana: pick(find('Casos de la')), defunciones_semana: pick(find('Defunciones de la')),
  };
}
// Serie semanal (fig02a): confirmados y probables por semana "AAAA-SS"
function weekly(v) {
  const o = v.x.opts, labels = o.xAxis[0].data;
  const ser = name => {
    const s = (o.series || []).find(x => x.name === name), m = {};
    (s ? s.data : []).forEach(d => { m[d.value[0]] = num(d.value[1]) || 0; });
    return labels.map(l => m[l] || 0);
  };
  return { labels, confirmados: ser('CONFIRMADO'), probables: ser('PROBABLE') };
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  let V = {};
  page.on('websocket', ws => ws.on('framereceived', f => { const d = parseFrame(f.payload); if (d && d.values) Object.assign(V, d.values); }));
  // Abre (o reabre) la aplicación y espera los datos nacionales iniciales
  const open = async () => {
    V = {};
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(() => window.Shiny && Shiny.shinyapp && Shiny.shinyapp.isConnected(), null, { timeout: 120000 });
    await waitFor(() => V['ten-fig02a-echart'] && V['ten-kpi01-title'] && V['ten-fig01-echart'], 120000, 'datos nacionales');
    await sleep(3000);
  };
  const connected = () => page.evaluate(() => !!(window.Shiny && Shiny.shinyapp && Shiny.shinyapp.isConnected())).catch(() => false);
  await open();

  const corteTxt = await page.evaluate(() => document.body.innerText);
  const mCorte = corteTxt.match(/Fecha de corte:\s*\*?\s*(\d{2})-(\d{2})-(\d{4})\s*\(SE\s*(\d+)\)/);
  const mAct = corteTxt.match(/Fecha de actualizaci[oó]n:\s*(\d{2})-(\d{2})-(\d{4})/);
  if (!mCorte) throw new Error('No se encontró la fecha de corte');
  const meta = {
    fuente: 'CDC Perú (MINSA), Sala situacional de enfermedades metaxénicas', url: URL,
    fecha_corte: `${mCorte[3]}-${mCorte[2]}-${mCorte[1]}`, semana: +mCorte[4], anio: +mCorte[3],
    fecha_actualizacion: mAct ? `${mAct[3]}-${mAct[2]}-${mAct[1]}` : null,
    obtenido: new Date().toISOString(),
    nota: 'Casos confirmados y probables. Defunciones relacionadas a dengue y en investigación. Las últimas semanas son preliminares por el retraso en la notificación.',
  };

  const nac = { semanas: weekly(V['ten-fig02a-echart']) };
  nac.departamentos_anio = V['ten-fig01-echart'].x.opts.series[0].data.map(d => ({ nombre: String(d.value[1]).trim(), casos: num(d.value[0]) }));
  const pie = V['ten-fig03b-echart'].x.opts.series[0].data;
  nac.sexo = Object.fromEntries(pie.map(d => [d.name, d.value]));
  const age = V['ten-fig03a-echart'].x.opts;
  nac.edad = age.yAxis[0].data.map((g, i) => ({ grupo: g,
    femenino: Math.abs(num(age.series.find(s => s.name === 'Femenino').data[i].value[0])),
    masculino: Math.abs(num(age.series.find(s => s.name === 'Masculino').data[i].value[0])) }));

  // Pestaña "Tablas" del módulo nacional
  const clickTab = async label => {
    const ok = await page.evaluate(l => {
      const a = [...document.querySelectorAll('a[data-bs-toggle="tab"], a[data-toggle="tab"]')].find(x => x.textContent.trim() === l && x.offsetParent !== null);
      if (a) { a.click(); return true; } return false;
    }, label);
    if (!ok) throw new Error('No se encontró la pestaña ' + label);
  };
  await clickTab('Tablas');
  await waitFor(() => V['ten-tbl04-tbl'] && V['ten-tbl05a-tbl'] && V['ten-tbl05b-tbl'] && V['ten-tbl06a-tbl'], 90000, 'tablas nacionales');
  nac.indicadores = indicators(tableOf(V['ten-tbl04-tbl']));
  nac.formas = tableOf(V['ten-tbl05a-tbl']).map(r => ({ tipo: r[0], casos_2025: num(r[1]), pct_2025: num(r[2]), casos_2026: num(r[3]), pct_2026: num(r[4]) }));
  nac.curso_vida = tableOf(V['ten-tbl05b-tbl']).filter(r => r[0]).map(r => ({ grupo: r[0], casos: num(r[1]), pct: num(r[2]), tasa: num(r[3]), defunciones: num(r[4]), letalidad: num(r[5]) }));
  const deps = tableOf(V['ten-tbl06a-tbl']).map(r => String(r[0]).replace(/[¹²³*]/g, '').trim());

  // Departamentos: se procesa cada uno y se leen su serie semanal (Tendencias) y sus indicadores (Tablas)
  const departamentos = [];
  for (const dep of deps) {
    let ok = false;
    for (let intento = 1; intento <= 3 && !ok; intento++) {
      try {
        if (!(await connected())) { console.error('Sesión Shiny desconectada; se reabre la aplicación'); await open(); }
        await clickTab('Tendencias');
        V = {};
        await page.evaluate(d => Shiny.setInputValue('ten-fdepa-filter', d), dep);
        await sleep(1500);
        await page.evaluate(() => document.getElementById('ten-run').click());
        await waitFor(() => V['ten-fig02a-echart'] && String((V['ten-fig02a-echart'].x.opts.title[0] || {}).subtext || '').includes(dep), 90000, 'serie de ' + dep);
        const semanas = weekly(V['ten-fig02a-echart']);
        await clickTab('Tablas');
        await waitFor(() => V['ten-tbl04-tbl'] && text((V['ten-tbl04-title'] || {}).html).includes(dep), 90000, 'tabla de ' + dep);
        const ind = indicators(tableOf(V['ten-tbl04-tbl']));
        const c = ind.casos_total[meta.anio], t = ind.tasa_total[meta.anio];
        departamentos.push({ nombre: dep, poblacion: c && t ? Math.round(c / t * 1e5) : null, indicadores: ind,
          semanas: semanas.labels.map((_, i) => semanas.confirmados[i] + semanas.probables[i]), labels: semanas.labels });
        ok = true;
        console.log(`OK ${dep}: ${c} casos ${meta.anio}`);
      } catch (e) {
        console.error(`Reintento ${intento} para ${dep}: ${e.message.split('\n')[0]}`);
        await sleep(3000);
      }
    }
    if (!ok) throw new Error('No se pudo leer ' + dep);
  }
  await browser.close();

  // Todas las series deben compartir las semanas nacionales
  const L = nac.semanas.labels;
  for (const d of departamentos) {
    const m = Object.fromEntries(d.labels.map((l, i) => [l, d.semanas[i]]));
    d.semanas = L.map(l => m[l] || 0); delete d.labels;
  }
  const totDep = departamentos.reduce((s, d) => s + (d.indicadores.casos_total[meta.anio] || 0), 0);
  const totNac = nac.indicadores.casos_total[meta.anio];
  if (departamentos.length < 24 || Math.abs(totDep - totNac) > totNac * 0.01) throw new Error(`Suma departamental ${totDep} no cuadra con el total ${totNac}`);

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ meta, nacional: nac, departamentos }));
  console.log(`Guardado ${OUT}: SE ${meta.semana}-${meta.anio}, ${departamentos.length} departamentos, ${totNac} casos`);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
