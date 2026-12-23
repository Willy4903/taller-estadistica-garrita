/* Asistente de IA Radar: comprueba que cada pregunta de referencia llegue a la respuesta correcta y que lo ajeno al sitio se admita como tal.
   Sin dependencias: simula lo mínimo del navegador y usa los JSON publicados. Uso: node scripts/check_chat.cjs */
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), assert = require("node:assert/strict");
const SITE = path.join(__dirname, "..", "site");
const json = (f) => JSON.parse(fs.readFileSync(path.join(SITE, f), "utf8"));
const code = (f) => fs.readFileSync(path.join(SITE, "js", f), "utf8");

// Las utilidades (formato, precios, fechas) salen del propio core.js, para no duplicarlas aquí.
const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === "querySelector" ? el : k === "querySelectorAll" ? () => [] : k === "dataset" ? {} : k === "length" ? 0 : el()), set: () => true, apply: () => el() });
const w = { console, Intl, URL, Date, navigator: {}, location: { pathname: "/", hash: "" }, innerHeight: 800, scrollY: 0, innerWidth: 1200,
  localStorage: { getItem: () => null, setItem() {} }, matchMedia: () => ({ matches: true }), addEventListener() {}, setTimeout: () => 0, clearTimeout() {},
  fetch: (u) => Promise.resolve({ ok: true, json: () => json(String(u).split("?")[0]) }), CustomEvent: class {} };
w.window = w;
w.document = { body: Object.assign(el(), {}), documentElement: { dataset: {}, scrollHeight: 0 }, baseURI: "http://localhost/", getElementById: () => el(), querySelector: () => el(), querySelectorAll: () => [], createElement: () => el(), addEventListener() {}, dispatchEvent() {} };
Object.defineProperty(w.document, "body", { value: { dataset: { page: "home", root: "", v: "1" }, prepend() {}, appendChild() {}, classList: { add() {}, remove() {} } } });
vm.createContext(w);
["core.js", "models-lib.js", "data.js", "hoy.js", "modelos.js", "chat-motor.js"].forEach((f) => vm.runInContext(code(f), w, { filename: f }));

// [pregunta, tipo de respuesta esperado, texto que debe aparecer]
const CASES = [
  ["¿Qué pasó hoy en IA?", /Noticias/], ["noticias de openai", /Noticias/], ["modelos nuevos", /Radar/], ["modelos más baratos", /Radar/], ["modelos de anthropic", /Radar/, /Claude/],
  ["precio de gpt 99", /Radar/, /No encuentro la versión 99/], ["cuánto cuesta chatgpt", /Asistentes/, /OpenAI/], ["claude es gratis?", /Asistentes/, /Anthropic/], ["chatgpt o claude", /Comparación/], ["gemini vs claude", /Comparación/],
  ["cuál es el mejor modelo de ia", /Ranking/, /LMArena/], ["¿Qué IA uso para analizar documentos?", /Recomendación/], ["herramientas gratis para hacer videos", /Recomendación/], ["mejor ia para programar", /Recomendación/], ["ia que corra en mi laptop sin internet", /Recomendación/, /localmente/],
  ["qué es una alucinación", /Glosario|Microlección/, /falso|inventad/], ["por qué la ia inventa cosas", /Glosario|Microlección/, /falso|inventad/], ["alucinasiones", /Glosario|Microlección/], ["que es rag", /Guía/, /RAG/], ["qué es mcp", /Guía/, /MCP/], ["¿Qué es un agente de IA?", /Guía/, /agente/i],
  ["cómo hacer un buen prompt", /Guía/], ["mejorar mi prompt", /Guía/], ["Dame un prompt para analizar documentos", /Prompt Lab/, /documentos/], ["prompt para resumir un documento", /Prompt Lab/, /esencial/], ["prompt para corregir un texto", /Prompt Lab/, /claridad/],
  ["¿Qué dice la ley peruana de IA?", /Guía|Normativa/, /31814/], ["cuándo entra en vigencia el reglamento", /./, /22 de enero de 2026/], ["qué usos están prohibidos en perú", /Normativa/, /Uso indebido/], ["ley de protección de datos personales", /Normativa/, /29733/], ["ai act", /Glosario|Normativa/, /europea/i], ["iso 42001", /Normativa/, /42001/],
  ["puedo pegar contraseñas", /Semáforo/, /rojo/], ["puedo subir datos de mis clientes", /Semáforo/], ["es seguro subir contratos", /Semáforo/, /amarillo/], ["cómo protejo mis datos", /Uso responsable/], ["derechos de autor de imágenes con ia", /Uso responsable/, /licencias/i], ["mejores prácticas para usar ia", /Uso responsable/], ["es confiable lo que responde chatgpt", /Uso responsable/],
  ["cuántos peruanos usan ia", /región/, /Peruanos que usan IA: /], ["ia en perú", /región/, /Puesto ILIA/], ["en qué puesto está perú en ilia", /ILIA/, /Perú ocupa el puesto/], ["puesto de chile", /ILIA/, /Chile ocupa el puesto/], ["ranking latinoamericano de ia", /ILIA/], ["empresas que usan ia en perú", /región/, /pequeñas/], ["qué ia usan más en perú", /búsqueda/, /ChatGPT/], ["cuántos usuarios tiene chatgpt", /Usuarios/, /ChatGPT: .* millones/], ["oficial de inteligencia artificial", /Hitos/],
  ["cursos de ia", /Formación/], ["cómo empiezo desde cero", /Ruta/], ["soy docente cómo uso la ia", /perfil/, /docente/], ["soy funcionario público, cómo me ayuda la ia", /perfil/, /funcionario/], ["cómo automatizo mis correos", /Automatización/], ["qué es n8n", /Automatización/, /n8n/], ["casos reales de errores de la ia", /Casos/], ["cada cuánto se actualiza", /IA Radar/], ["quién hizo esta página", /IA Radar/, /WGIA/],
];
const OUT = ["capital de francia", "receta de ceviche", "precio del dólar", "quién ganó el clásico", "<img src=x onerror=alert(1)>"];
const flat = (a) => a.text.concat((a.items || []).flatMap((i) => [i.t, i.d, i.meta]), a.code || "").filter(Boolean).join(" ");

(async () => {
  const I = w.IAR, D = await I.whenData;
  const bot = w.IARChat.create({ D, seo: json("content/seo.json"), H: { ...I, wgia: I.CONFIG.wgia } });
  const bad = [], chips = new Set(bot.start);
  const run = (q) => { const a = bot.answer(q); (a.chips || []).forEach((c) => { if (!/^(Dame un ejemplo|Más detalle)$/.test(c)) chips.add(c); }); return a; };
  for (const [q, kind, text] of CASES) {
    bot.reset(); const a = run(q);
    if (a.miss || !kind.test(a.kind) || (text && !text.test(flat(a)))) bad.push(`${q} -> [${a.miss ? "sin respuesta" : a.kind}] ${flat(a).slice(0, 110)}`);
  }
  for (const q of OUT) { bot.reset(); if (!bot.answer(q).miss) bad.push(`${q} -> debía admitir que no está en el sitio`); }
  // Toda sugerencia que el asistente ofrece debe poder responderla.
  for (const c of [...chips]) { bot.reset(); if (run(c).miss) bad.push(`Sugerencia sin respuesta: ${c}`); }
  // El hilo se conserva en las preguntas de seguimiento.
  bot.reset(); bot.answer("qué es una alucinación");
  if (!/^Ejemplo: /.test(bot.answer("dame un ejemplo").text[0])) bad.push("No se conserva el tema para 'dame un ejemplo'");
  assert.deepEqual(bad, [], "Respuestas incorrectas del asistente");
  console.log(`OK: ${CASES.length} preguntas, ${OUT.length} ajenas al sitio y ${chips.size} sugerencias`);
})().catch((e) => { console.error(e.message, e.actual || e.stack); process.exit(1); });
