/* Motor del asistente: responde solo con los contenidos y datos publicados en IA Radar, dentro del navegador.
   No usa un modelo de lenguaje ni envía la pregunta a ningún servidor. Dos pasos:
   1) consultas estructuradas sobre los datos vigentes (noticias, precios, rankings, usuarios, recomendaciones);
   2) si ninguna aplica, búsqueda BM25 sobre el contenido editorial, con umbral mínimo para admitir "no lo tengo".
   Devuelve datos, no HTML: { text, items, code, links, chips, source, kind }. La interfaz está en chat.js. */
(function () {
  "use strict";

  /* ---------- texto ---------- */
  const norm = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  // "GPT-6.2" y "gpt6.2" quedan igual: "gpt 6.2".
  const flat = (t) => norm(t).replace(/\bn8n\b/g, "nochon").replace(/([a-z])(\d)/g, "$1 $2").replace(/(\d)([a-z])/g, "$1 $2").replace(/[^a-z0-9.]+/g, " ").replace(/\.(?!\d)/g, " ").replace(/(^|[^\d])\./g, "$1 ").replace(/\s+/g, " ").trim();
  const STOP = new Set(("a al algo algun alguna algunos ante como con cual cuales cuando cuanto cuanta cuantos cuantas de del desde donde e el ella ellos en entre era es esa ese eso esta estan estas este esto estos etc fue ha hace hacer hacen hago han hasta hay la las le les lo los mas me mi mis muy ni no nos o os para pero por porque pues que quien quienes se sea segun ser si sin sobre son su sus tal tambien te tengo tiene tienen tu tus un una uno unos unas y ya yo " +
    "dime dame explica explicame explicar cuentame muestrame significa significado sirve sirven funciona funcionan quiero quisiera necesito puedo puede pueden podria puedes debo deberia saber conocer entender favor gracias hola usar uso usa usan utilizar utiliza existe existen llama refiere cosa cosas tema dice dicen soy uso ayuda ayudame ayudar situacion mejor mejores sencillo simple facil palabras definicion define definir concepto pasa").split(" "));
  // Cada grupo se reduce a su primera palabra, tanto en el índice como en la pregunta.
  const SYN = [
    "ia ai", "alucinacion alucinar alucina alucinan hallucination inventar inventa inventan inventada inventado", "prompt prompts instruccion consigna", "agente agent agents",
    "ventana window", "contexto context", "codigo programar programacion programa code", "norma normativa ley legal regulacion regular legislacion reglamento", "peru peruano peruana peruanos",
    "dato data", "sesgo bias discriminacion discriminar", "abierto open", "resumir resumen resume resumenes", "redactar redaccion escribir escritura", "analizar analisis analiza",
    "riesgo peligro peligroso peligrosa", "contrasena password clave", "confidencial privado privada privacidad secreto", "empresa negocio compania corporativo", "docente docentes profesor profesora maestro maestra ensenar",
    "automatizar automatizacion automatiza automatizo automatizado", "ajuste tuning finetuning", "conector connector", "memoria memory", "razonamiento reasoning razonar", "entrenamiento training entrenar entrena", "inferencia inference",
    "latencia latency velocidad", "imagen image foto fotografia", "juez abogado abogada tribunal juicio sentencia", "falsificacion deepfake deepfakes suplantacion", "supervision oversight", "etica etico ethics",
    "adopcion adoptar", "encuesta osiptel erestel", "union europea europeo europa ue eu", "trabajo laboral empleo", "estudiante alumno alumna", "publico estado gobierno estatal funcionario", "grande large", "pequeno small",
  ];
  const stem = (w) => {
    if (/\d/.test(w) || w.length < 4) return w;
    if (w.length > 5 && /[lnrdsj]es$/.test(w)) w = w.slice(0, -2);
    else if (w.endsWith("s")) w = w.slice(0, -1);
    return w.length > 3 ? w.replace(/[aeo]$/, "") : w;
  };
  const CANON = {};
  SYN.forEach((g) => { const ws = g.split(" ").map(stem); ws.forEach((w) => { CANON[w] = ws[0]; }); });
  const tok = (t) => flat(norm(t).replace(/inteligencias? artificial(es)?/g, "ia")).split(" ").filter((w) => w && !STOP.has(w) && w.length > 1).map((w) => { const s = stem(w); return CANON[s] || s; });

  function near(a, b, max) { // distancia de edición acotada, para erratas
    if (Math.abs(a.length - b.length) > max) return false;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (Math.min(...cur) > max) return false;
      prev = cur;
    }
    return prev[b.length] <= max;
  }

  /* ---------- documentos: contenido editorial del sitio ---------- */
  const slugTerm = (t) => t.toLowerCase().replace(/ /g, "-").replace(/\//g, "-");
  // Palabras con las que la gente pregunta y que el texto del sitio no usa.
  const EXTRA = {
    "Datos internos": "clientes planilla usuarios", "Datos sensibles sin autorización": "pacientes salud clientes", "Propiedad intelectual": "derechos de autor copyright plagio",
    "Privacidad": "proteger protejo cuidar datos personales seguridad", "Deepfake Deepfake": "video falso foto falsa voz clonada detectar", "Cómo hacer un buen prompt": "mejorar mejor escribir pedir preguntar",
    "Verificación": "comprobar respuesta responde correcta confiable confiar", "Quién hace IA Radar": "creador hizo creo pagina sitio web",
  };
  function buildDocs(D, seo, H) {
    const docs = [], add = (d) => docs.push({ ...d, body: d.body + " " + (EXTRA[d.title] || "") });
    const R = H.ROOT || "";
    ((D.glossary && D.glossary.terms) || []).forEach((x) => add({
      kind: "Glosario", title: x.term + " " + x.es, name: x.es, body: x.short + " " + x.tech, cat: x.cat, prior: 1.15,
      ans: { text: [x.short, "Por qué importa: " + x.why] }, example: x.example, more: x.tech,
      links: [["Ver en el glosario", R + "glosario.html#t-" + slugTerm(x.term)]] }));
    ((D.academy && D.academy.levels) || []).forEach((l) => l.lessons.forEach((x) => add({
      kind: "Microlección", title: x.title, body: x.one + " " + x.how, prior: 1,
      ans: { text: [x.one, x.how] }, example: x.example, more: x.try_ ? "Para probarlo: " + x.try_ : "", links: [["Abrir las lecciones breves", H.href("#aprende")]] })));
    ((seo && seo.pages) || []).forEach((p) => {
      const url = R + "guias/" + p.slug + ".html";
      add({ kind: "Guía", title: p.h1, body: p.description + " " + p.answer, prior: 1.2, ans: { text: [p.answer] }, more: ((p.sections[0] || {}).p || []).join(" "), links: [["Leer la guía completa", url]] });
      p.sections.forEach((s) => add({ kind: "Guía", title: s.h + " " + p.h1, name: s.h, body: (s.p || []).join(" ") + " " + (s.list || []).join(" "), prior: 0.85, sub: true, ans: { text: (s.p || []).slice(0, 2), items: (s.list || []).map((t) => ({ t })) }, links: [["Leer la guía: " + p.h1, url]] }));
      p.faq.forEach((f) => add({ kind: "Guía", title: f.q, body: f.a + " " + p.h1, prior: 1.05, ans: { text: [f.a] }, links: [["Leer la guía: " + p.h1, url]] }));
    });
    ((D.prompts && D.prompts.library) || []).forEach((x) => add({
      kind: "Prompt Lab", title: "Prompt para " + x.label, body: "plantilla ejemplo " + x.objetivo, prior: 1,
      ans: { text: [x.objetivo, "Plantilla para copiar y adaptar:"], code: x.mejorado }, more: "Riesgos: " + x.riesgos, links: [["Abrir el Prompt Lab", H.href("#promptlab")]] }));
    ((D.cases && D.cases.items) || []).forEach((x) => add({
      kind: "Caso documentado, " + x.year, title: x.title + " " + x.cat, name: x.title, body: "caso real error " + x.what + " " + x.lesson, prior: 0.95,
      ans: { text: [x.title + " (" + x.year + "). " + x.what, "Lección: " + x.lesson] }, more: "Qué falló: " + x.failed + " Consecuencia: " + x.impact,
      links: [["Ver los casos documentados", H.href("#responsable")]].concat((x.sources || []).slice(0, 1).map((s) => [s.name, s.url])) }));
    if (D.cases) add({ kind: "Casos documentados", title: "Casos reales de errores y fallas de la IA", body: "ejemplos lista problemas demandas", prior: 1.2, ans: { text: ["Casos documentados por tribunales, reguladores, empresas o prensa:"], items: D.cases.items.map((x) => ({ t: x.title, d: x.lesson, meta: x.cat + ", " + x.year })) }, links: [["Ver los casos documentados", H.href("#responsable")]] });
    const E = D.ethics;
    if (E) {
      E.principles.forEach((x) => add({ kind: "Uso responsable", title: x.t, body: x.d + " " + x.list.join(" ") + " " + x.how, prior: 0.95, ans: { text: [x.d, x.how], items: x.list.map((t) => ({ t })) }, links: [["Ver uso responsable", H.href("#responsable")]] }));
      add({ kind: "Uso responsable", title: "Buenas prácticas para usar la IA con seguridad", body: "consejos recomendaciones principios responsable cuidado", prior: 1.1, ans: { text: ["Seis principios prácticos para usar IA con responsabilidad:"], items: E.principles.map((x) => ({ t: x.t, d: x.d })) }, links: [["Ver uso responsable", H.href("#responsable")]] });
      add({ kind: "Semáforo de uso", title: "Semáforo de uso de la IA", body: "verde amarillo rojo riesgo", prior: 1.1, ans: { text: ["El semáforo clasifica los usos de la IA por nivel de cuidado:", E.semaforo.nota], items: Object.values(E.semaforo).filter((s) => s && s.items).map((s) => ({ t: s.t + ": " + s.d, d: "Por ejemplo: " + s.items.slice(0, 4).map((i) => i[0].toLowerCase()).join(", ") + "." })) }, links: [["Ver el semáforo de uso", H.href("#responsable")]] });
      Object.values(E.semaforo).filter((s) => s && s.items).forEach((s) => s.items.forEach(([t, d]) => add({
        kind: "Semáforo de uso", title: t, body: "subir pegar compartir cargar seguro " + d, prior: 1,
        ans: { text: [`${t}: semáforo ${s.t.toLowerCase()}. ${d}`, s.d, E.semaforo.nota] }, links: [["Ver el semáforo de uso", H.href("#responsable")]] })));
    }
    if (D.regulation) Object.values(D.regulation.jurisdictions).forEach((j) => {
      add({ kind: "Normativa", title: "Normativa de IA " + j.name, body: j.intro, prior: 1.05, ans: { text: [j.intro], items: j.items.map((i) => ({ t: i.title, meta: H.fmtDate(i.date) })) }, links: [["Ver la normativa", R + "responsable.html"]], source: D.regulation.note });
      j.items.forEach((i) => add({
        kind: "Normativa, " + j.name, title: i.title, body: i.regulates + " " + i.affects + " " + i.points.join(" "), prior: 1,
        ans: { text: [i.title + ". " + i.regulates, "A quién alcanza: " + i.affects], items: i.points.map((t) => ({ t })) },
        links: [["Texto oficial en " + i.source_name, i.source_url], ["Ver la normativa", R + "responsable.html"]], source: D.regulation.note + " Revisado el " + H.fmtDate(D.regulation.verified_on) + "." }));
    });
    const A = D.agents;
    if (A) {
      A.types.forEach((x) => add({ kind: "Tipos de sistema", title: x.t, body: x.does + " " + x.use, prior: 0.85, ans: { text: [x.t + ": " + x.does, "Cuándo conviene: " + x.use] }, example: x.ex, links: [["Ver agentes de IA", H.href("#agentes")]] }));
      A.ladder.forEach((x) => add({ kind: "De prompt a agente", title: x.t, body: x.what + " " + x.solves + " " + x.when, prior: 0.85, ans: { text: [x.what, "Cuándo usarlo: " + x.when] }, example: x.ex, more: "Herramientas: " + x.tools, links: [["Ver agentes de IA", H.href("#agentes")]] }));
      add({ kind: "Agentes", title: "Buenas prácticas y reglas para agentes", body: A.agent_rules.join(" "), prior: 0.9, ans: { text: ["Reglas básicas antes de dar autonomía a un agente:"], items: A.agent_rules.map((t) => ({ t })) }, links: [["Ver agentes de IA", H.href("#agentes")]] });
    }
    const U = D.usecases;
    if (U) {
      U.profiles.forEach((p) => add({ kind: "Ejemplos por perfil", title: "IA para " + p.name, body: "ejemplos casos trabajo " + p.cases.map((c) => c.task).join(" "), prior: 1, ans: { text: [`Ejemplos de uso para el perfil ${p.name.toLowerCase()}:`], items: p.cases.map((c) => ({ t: c.task, d: c.result, meta: "Riesgo " + c.risk })) }, links: [["Ver ejemplos prácticos", H.href("#casos")]] }));
      const a = U.automation;
      add({ kind: "Automatización", title: "Automatizar tareas con IA", body: a.intro + " " + a.rules.join(" ") + " " + a.recipes.map((x) => x.t + " " + x.tools).join(" "), prior: 1, ans: { text: [a.intro], items: a.recipes.map((r) => ({ t: r.t, d: r.steps.join(" → "), meta: r.tools })) }, more: "Reglas: " + a.rules.join(" "), links: [["Ver ejemplos prácticos", H.href("#casos")]] });
    }
    const G = D.region;
    if (G) {
      const rev = "Revisado el " + G.reviewed + ".", ver = ["Ver Perú en la región", H.href("#region")];
      const src = (m) => `${m.fuente || m.source} (${m.fecha}).`;
      const im = G.ilia.meta, cs = G.ilia.countries;
      add({ kind: "Perú en la región", title: "Situación de la IA en Perú", body: "avance estado adopcion " + G.lead, prior: 1.3, ans: { text: [G.lead], items: G.kpis.map((k) => ({ t: k.label + ": " + k.value, d: k.detail })) }, links: [ver], source: rev });
      add({ kind: "ILIA " + im.edition, title: "ILIA Índice Latinoamericano de Inteligencia Artificial ranking", body: "paises puesto " + im.what, prior: 1.05, ans: { text: [im.what, im.nomide], items: cs.slice(0, 8).map((c, i) => ({ t: `${i + 1}. ${c.name}`, meta: String(c.score).replace(".", ",") + " puntos" })) }, links: [ver, ["Informe en CEPAL", im.url]], source: src(im) });
      cs.forEach((c, i) => add({ kind: "ILIA " + im.edition, title: "ILIA " + c.name, body: "puesto ranking indice pais", prior: c.name === "Perú" ? 0.8 : 1, ans: { text: [`${c.name} ocupa el puesto ${i + 1} de ${cs.length} en el ILIA ${im.edition}, con ${String(c.score).replace(".", ",")} puntos sobre 100 (categoría ${c.cat}).`, im.nomide] }, links: [ver, ["Informe en CEPAL", im.url]], source: src(im) }));
      G.indices.forEach((x) => add({ kind: "Perú en la región", title: x.title, body: "peru porcentaje cuantos " + x.q + " " + x.headline, prior: 1, ans: { text: [x.headline, "Qué mide: " + x.meta.mide], items: x.items ? x.items.slice(0, 9).map((i) => ({ t: i.name, meta: String(i.value).replace(".", ",") + (x.unit === "%" ? " %" : " " + x.unit) + (i.note ? ", " + i.note : "") })) : [] }, more: "Qué no mide: " + x.meta.nomide, links: [ver, ["Fuente original", x.meta.url]], source: src(x.meta) }));
      const fm = G.firms;
      add({ kind: "Perú en la región", title: "Empresas que usan IA en Perú adopción", name: "¿Cuántas empresas usan IA en el Perú?", body: "porcentaje tamano pymes " + fm.q, prior: 1.1, ans: { text: [fm.meta.mide, fm.meta.nomide], items: fm.series.flatMap((x) => x.data.map((v, i) => v == null ? null : { t: `${x.name}, ${fm.labels[i].toLowerCase()}`, meta: String(v).replace(".", ",") + " %" })).filter(Boolean) }, links: [ver, ["Fuente original", fm.meta.url]], source: src(fm.meta) });
      G.insights.forEach((x) => add({ kind: "Perú en la región", title: x.t, body: x.d, prior: 0.9, ans: { text: [x.d] }, links: [ver], source: rev }));
      G.gov.timeline.forEach((x) => add({ kind: "Hitos de gobernanza, " + x.date, title: x.t, body: "peru norma " + x.d, prior: 1, ans: { text: [`${x.t} (${x.date}). ${x.d}`] }, links: [["Fuente oficial", x.url], ver], source: rev }));
      add({ kind: "Normativa, Perú", title: "Niveles de riesgo en el reglamento peruano de IA", body: "prohibido alto aceptable clasifica " + G.gov.risk.map((r) => r.level + " " + r.d).join(" "), prior: 1, ans: { text: ["El reglamento peruano clasifica los usos de IA en tres niveles:"], items: G.gov.risk.map((r) => ({ t: r.level, d: r.d })) }, links: [ver], source: rev });
    }
    // El propio sitio
    const s = (title, body, text, links) => add({ kind: "IA Radar", title, body, prior: 1, ans: { text: [text] }, links });
    s("Evaluar mi nivel diagnóstico", "test examen cuanto se prueba quiz evaluacion", "El diagnóstico breve tiene 10 preguntas y te sugiere una ruta según cómo usas la IA. También hay un quiz de conceptos en las lecciones.", [["Evaluar mi nivel", H.href("#nivel")], ["Ir al quiz", H.href("#aprende")]]);
    s("Fuentes y metodología de los datos", "origen confiable de donde salen informacion", "Cada cifra se publica con su fuente, fecha y método. La sección Fuentes muestra el nivel de cada una y si respondió en la última actualización.", [["Ver fuentes y metodología", H.href("#fuentes")]]);
    s("Quién hace IA Radar", "desarrolla responsable contacto observatorio WGIA instructor", "IA Radar es una iniciativa educativa de WGIA, un proyecto de formación práctica en IA, ChatGPT y Claude.", [["Acerca de IA Radar", R + "about.html"], ["Página de formación", H.wgia]]);
    docs.forEach((d, i) => { d.id = i; });
    return docs;
  }

  function index(docs) {
    const df = {}, W = { t: 3, b: 1 };
    docs.forEach((d) => {
      const tt = tok(d.title), bt = tok(d.body);
      d.tt = new Set(tt); d.tf = {}; d.f = flat(d.name || d.title);
      tt.forEach((w) => { d.tf[w] = (d.tf[w] || 0) + W.t; }); bt.forEach((w) => { d.tf[w] = (d.tf[w] || 0) + W.b; });
      d.len = tt.length * W.t + bt.length;
      Object.keys(d.tf).forEach((w) => { df[w] = (df[w] || 0) + 1; });
    });
    const N = docs.length, avg = docs.reduce((s, d) => s + d.len, 0) / N, vocab = Object.keys(df);
    const idf = (w) => Math.log(1 + (N - (df[w] || 0) + 0.5) / ((df[w] || 0) + 0.5));
    const fix = (w) => {
      if (df[w] || w.length < 5 || /\d/.test(w)) return w;
      const c = vocab.filter((v) => v.length > 4 && (v.startsWith(w) || w.startsWith(v) || (w.length > 6 && near(w, v, w.length > 8 ? 2 : 1))));
      return c.sort((a, b) => df[b] - df[a])[0] || w;
    };
    return function search(q) {
      const soft = new Set(), terms = [...new Set(tok(q).map((w) => { const v = fix(w); if (v !== w) soft.add(v); return v; }))];
      if (!terms.length) return [];
      const fq = flat(q), total = terms.reduce((s, w) => s + idf(w), 0);
      return docs.map((d) => {
        let s = 0, cov = 0, inT = 0;
        terms.forEach((w) => {
          const f = d.tf[w]; if (!f) return;
          s += idf(w) * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.len / avg)); cov += idf(w) * (soft.has(w) ? 0.8 : 1); if (d.tt.has(w)) inT++;
        });
        if (!s) return null;
        const exact = inT / Math.max(d.tt.size, terms.length); // el título dice justo lo que se pregunta
        if (d.f === fq) s *= 2; // la pregunta es el título literal, como en las sugerencias
        return { d, cov: cov / total, title: inT / terms.length, same: inT === d.tt.size, s: s * d.prior * (0.4 + 0.6 * cov / total) * (1 + 0.8 * exact) };
      }).filter(Boolean).sort((a, b) => b.s - a.s);
    };
  }

  /* ---------- asistente ---------- */
  const TASKS = [
    ["presentaciones", /presentaci|diapositiv|power ?point|\bppts?\b|slides|laminas/], ["video", /\bvideos?\b|animaci/], ["imagenes", /imagen|\bfotos?\b|\blogos?\b|ilustra|dibuj/],
    ["codigo", /program(ar|acion|ador)|codigo|codificar|software|python|\bsql\b|desarroll/], ["agentes", /\bagentes?\b/], ["automatizar", /automatiz|flujos?\b/],
    ["local", /\blocal(mente)?\b|en mi (pc|equipo|computador|laptop)|sin internet|offline/], ["investigar", /investig|\btesis\b|papers?\b|articulos? cientific|academic|buscar fuentes/],
    ["datos", /\bdatos\b|excel|estadistic|hojas? de calculo/], ["docs", /document|\bpdfs?\b|contratos?|informes? largos?/], ["empresa", /empresa|negocio/], ["escribir", /escrib|redact|\btextos?\b|correos?|ensayos?/], ["archivos", /archivos?/],
  ];
  // Tarea del recomendador -> plantilla del Prompt Lab.
  const LIB = { docs: "documentos", archivos: "documentos", datos: "analizar-datos", codigo: "programar", investigar: "investigar", presentaciones: "presentaciones", escribir: "informes" };
  const START = ["¿Qué pasó hoy en IA?", "¿Qué IA uso para analizar documentos?", "¿Qué es un agente de IA?", "¿Qué dice la ley peruana de IA?"];

  function create({ D, seo, H }) {
    const docs = buildDocs(D, seo, H), search = index(docs);
    const nm = (m) => m.name.replace(/^[^:]+: /, "");
    const base = D.base || [];
    const names = base.map((m) => ({ m, f: flat(nm(m)) })).filter((x) => x.f.includes(" "));
    const T = D.tools, tools = T ? Object.entries(T.sets).flatMap(([k, s]) => s.items.map((t) => ({ ...t, set: k, f: flat(t.name.replace(/\(.*?\)/g, "")) }))) : [];
    const toolBy = (f) => tools.filter((t) => (" " + f + " ").includes(" " + t.f + " ")).sort((a, b) => (b.f.length - a.f.length) || (a.set === "asistentes" ? -1 : 1));
    const checked = T ? `Reseñas consultadas por IA Radar, revisadas el ${H.fmtDate(T.reviewed)}. Confirma planes y precios en el sitio oficial.` : "";
    const upd = (D.models && D.models.meta && D.models.meta.updated_at) || "";
    const priceSrc = `OpenRouter, precio por API en dólares por millón de tokens.${upd ? " Dato del " + H.lima(upd) + "." : ""}`;
    let last = null; // último documento citado, para "dame un ejemplo" o "más detalle"

    const COMMON = new Set(tok("precio cuesta cuestan costo vale gratis gratuito planes plan pago paga vs versus mejor comparar compara comparacion diferencia diferencias conviene ia herramienta suscripcion mensual mes"));
    const cost = (m) => `${H.fmtPrice(m.price_in)} entrada, ${H.fmtPrice(m.price_out)} salida`;
    const modelItem = (m) => ({ t: nm(m), d: `${cost(m)}. Contexto de ${H.fmtCtx(m.context)} tokens.`, meta: `${H.provName(m.provider)}, ${H.fmtDate(m.created)}`, href: "https://openrouter.ai/" + m.id });
    const toolItem = (t) => ({ t: t.name, d: t.why, meta: T.access[t.access], href: t.url });
    const radar = ["Abrir el radar de modelos", H.href("#modelos")];

    function fromDoc(d, extra) {
      last = d;
      const chips = [];
      if (d.example) chips.push("Dame un ejemplo");
      if (d.more) chips.push("Más detalle");
      return { kind: d.kind, text: d.ans.text, items: d.ans.items, code: d.ans.code, links: d.links, source: d.source, chips: chips.concat(extra || []) };
    }
    const ask = (d) => {
      if (d.kind !== "Glosario") return d.name || d.title;
      const n = d.name.replace(/ \(.*?\)$/, "");
      return `¿Qué es ${/^Ley /.test(n) ? "la " + n : /^[A-Z][a-zé]/.test(n) ? n[0].toLowerCase() + n.slice(1) : n}?`;
    };

    /* consultas estructuradas; cada una devuelve null si no aplica */
    function newsAbout(topic) {
      return ((D.news && D.news.items) || []).filter((n) => { if (!n.title_es) return false; const t = new Set(tok([n.title, n.title_es, n.summary_es, n.provider].join(" "))); return topic.every((w) => t.has(w)); })
        .sort((a, b) => b.published.localeCompare(a.published)).slice(0, 5);
    }
    function news(q, f) {
      if (!/\b(noticias?|novedades|novedad|que paso|que hay de nuevo|ultimas?|ultimos?|recientes?|esta semana|hoy)\b/.test(f) || /\bmodelos?\b/.test(f)) return null;
      const topic = tok(q.replace(/noticias?|novedad(es)?|nuev[oa]s?|hoy|semana|pas[oó]|[uú]ltim[oa]s?|recientes?|mundo|importantes?|hubo|ocurri[oó]/gi, " ")).filter((w) => w !== "ia");
      const all = ((D.news && D.news.items) || []).filter((n) => n.title_es);
      const link = ["Ver Novedades de IA", H.href("#hoy")];
      const source = "Titulares traducidos automáticamente; abre la nota para el texto original." + (D.news && D.news.updated_at ? " Actualizado: " + H.lima(D.news.updated_at) + "." : "");
      const fromRaw = (n) => ({ t: n.title_es, meta: `${n.source}, ${H.fmtDate(n.published.slice(0, 10))}`, href: n.link });
      if (topic.length) {
        const hits = newsAbout(topic);
        if (hits.length) return { kind: "Noticias", text: ["Lo más reciente que encontré sobre ese tema:"], items: hits.map(fromRaw), links: [link], source, chips: ["¿Qué pasó hoy en IA?"] };
        if (!/noticia|novedad/.test(f)) return null;
      }
      const p = H.newsPick ? H.newsPick(D).items : [];
      const items = p.length ? p.map((x) => ({ t: x.title, meta: `${x.source}, ${H.fmtDate(x.date)}`, href: x.url })) : all.slice(0, 5).map(fromRaw);
      if (!items.length) return null;
      return { kind: "Noticias", text: [(topic.length ? "No tengo noticias recientes sobre ese tema. " : "") + "Esto es lo más relevante de los últimos días:"], items, links: [link], source, chips: ["Noticias de Claude", "Noticias de OpenAI", "Modelos nuevos"] };
    }

    function model(f, bare) {
      const price = /\b(precios?|cuestan?|costo|vale|tarifa|barat\w+|contexto|api|tokens?)\b/.test(f);
      let rest = " " + f + " ", hits = [];
      names.slice().sort((a, b) => b.f.length - a.f.length).forEach((x) => { if (rest.includes(" " + x.f + " ")) { rest = rest.replace(" " + x.f + " ", " | "); hits.push(x.m); } });
      if (hits.length > 1) return { kind: "Radar de modelos", text: ["Datos publicados de los modelos que mencionas. El precio y el contexto no miden calidad: prueba ambos con la misma tarea."], items: hits.slice(0, 4).map(modelItem), links: [radar], source: priceSrc, chips: ["¿Cuál es el mejor modelo?"] };
      if (hits.length) {
        const m = hits[0], u = H.uses(m), b = H.benchOf ? H.benchOf(D, m) : [], ds = H.descText(m);
        return { kind: "Radar de modelos", text: [`${nm(m)}, de ${H.provName(m.provider)}, está en el catálogo desde el ${H.fmtDate(m.created)}. Cuesta ${cost(m)}, con ${H.fmtCtx(m.context)} tokens de contexto.`].concat(ds ? [ds.t.length > 300 ? ds.t.slice(0, ds.t.lastIndexOf(" ", 300)) + "…" : ds.t] : [], b.length ? [b.map((x) => `${x.src}: ${x.v} (${x.unit})`).join("; ") + "."] : []), items: u.good.slice(0, 3).map((g) => ({ t: g.t, d: g.why })), links: [["Ver ficha", "https://openrouter.ai/" + m.id], radar], source: priceSrc, chips: ["Modelos más baratos", "¿Cuál es el mejor modelo?"] };
      }
      // Marca o laboratorio, con o sin versión: "precio de claude opus", "modelos de anthropic".
      const words = f.split(" "), brand = base.filter((m) => H.isMajor(m) && words.some((w) => w.length > 2 && (flat(H.provName(m.provider)).split(" ").includes(w) || flat(nm(m)).split(" ")[0] === w)));
      if (!brand.length) return null;
      const generic = new Set(words.filter((w) => brand.some((m) => flat(H.provName(m.provider)).split(" ").includes(w) || flat(nm(m)).split(" ")[0] === w)));
      let list = brand, narrowed = false;
      words.filter((w) => !generic.has(w) && !STOP.has(w)).forEach((w) => { const l = list.filter((m) => flat(nm(m)).split(" ").includes(w)); if (l.length) { list = l; narrowed = true; } });
      const left = words.filter((w) => !generic.has(w) && !STOP.has(w) && !list.some((m) => flat(nm(m)).split(" ").includes(w)));
      const version = left.find((w) => /^\d/.test(w));
      if (!(narrowed || /\bmodelos?\b/.test(f) || version || (price && /\bapi|token|contexto|\bgpt\b/.test(f)) || bare)) return null;
      if (left.filter((w) => !COMMON.has(stem(w)) && !/^(modelos?|precios?|cuestan?|costo|vale|tarifa|api|tokens?|contexto|nuevos?|ultimos?|version(es)?|\d.*)$/.test(w)).length > (bare ? 0 : 1)) return null;
      list = [...list].sort((a, b) => b.created.localeCompare(a.created)).slice(0, 4);
      return { kind: "Radar de modelos", text: [version ? `No encuentro la versión ${version} con ese nombre en el catálogo. Lo más cercano y reciente:` : "Los más recientes en el catálogo:"], items: list.map(modelItem), links: [radar], source: priceSrc, chips: ["Modelos más baratos"] };
    }

    function catalog(f) {
      if (!/\bmodelos?\b|\bias?\b/.test(f) || !base.length) return null;
      const cur = H.current ? H.current(D) : [], out = (text, list, chips) => ({ kind: "Radar de modelos", text: [text], items: list.slice(0, 5).map(modelItem), links: [radar], source: priceSrc, chips });
      if (/\bmodelos?\b/.test(f) && /\b(barat\w+|economic\w+|menor precio)\b/.test(f) && cur.length) return out("Los modelos vigentes de menor precio entre los laboratorios principales. Un precio bajo no indica peor ni mejor calidad para tu tarea.", [...cur].sort((a, b) => a.blend - b.blend), ["Modelos gratis", "Modelos con más contexto"]);
      if (/\bmodelos?\b/.test(f) && /\b(gratis|gratuit\w+)\b/.test(f)) return out("Modelos del catálogo sin cobro por token. Suelen tener límites de uso o menor disponibilidad.", base.filter((m) => m.price_in === 0 && m.price_out === 0).sort((a, b) => b.created.localeCompare(a.created)), ["Modelos más baratos"]);
      if (/\b(mas|mayor|gran|grande) contexto\b|contexto mas/.test(f)) return out("Los modelos con mayor ventana de contexto. Más contexto no siempre da mejores respuestas.", [...base].sort((a, b) => b.context - a.context), ["¿Qué es una ventana de contexto?"]);
      if (/\bmodelos?\b/.test(f) && /\b(nuevos?|ultimos?|recientes?|lanzamientos?|novedades)\b/.test(f)) return out("Los últimos modelos de los laboratorios principales que entraron al catálogo:", base.filter(H.isMajor).sort((a, b) => b.created.localeCompare(a.created)), ["¿Qué pasó hoy en IA?", "Modelos más baratos"]);
      return null;
    }

    function ranking(f) {
      if (/\b(pais(es)?|region|latin\w*|peru|practicas|gobierno)\b/.test(f) || !/\b(mejor|mejores|ranking|top|mas potente|mas inteligente|mas capaz)\b/.test(f) || !/\b(modelos?|ias?|chatbots?|arena|llms?|asistentes?|inteligencia artificial)\b/.test(f)) return null;
      const rows = (D.arena && D.arena.rows) || []; if (!rows.length) return null;
      return { kind: "Ranking", text: ["No hay un único mejor: depende de la tarea, el costo y los datos que manejes. Como referencia, así va la preferencia de usuarios en LMArena:"], items: rows.slice(0, 5).map((r, i) => ({ t: `${i + 1}. ${r.name}`, meta: `${r.rating} Elo, ${H.nf.format(r.votes)} votos` })), links: [radar, ["LMArena", "https://lmarena.ai/leaderboard"]], source: `LMArena, dato del ${H.lima(D.arena.updated_at)}. Diferencias pequeñas de puntaje no son concluyentes.`, chips: ["¿Qué IA uso para analizar datos?", "¿Qué IA uso para programar?", "¿Qué es Elo?"] };
    }

    function recommend(f) {
      if (!D.recommender || /\bprompts?\b|instruccion|\bley\b|norma|riesgo|etic|practicas|seguro\b/.test(f)) return null;
      if (!/\b(mejor|mejores|recomiend\w+|recomendaci\w+|conviene|suger\w+|sugier\w+|aconsej\w+)\b|\b(que|cual|cuales) (es la |son las )?(ias?|herramientas?|modelos?|apps?|aplicaci\w+|asistentes?|inteligencia artificial)\b|\b(ias?|herramientas?|apps?|modelos?|inteligencia artificial)( \w+){0,2} para\b/.test(f) && !(/\b(ias?|modelos?)\b/.test(f) && TASKS.find(([k]) => k === "local")[1].test(f))) return null;
      const hit = TASKS.find(([, re]) => re.test(f)); if (!hit) return null;
      const p = D.recommender.problems.find((x) => x.id === hit[0]); if (!p) return null;
      const set = T && T.sets[T.map[p.id]], free = /\b(gratis|gratuit\w+)\b/.test(f);
      const links = [["Comparar opciones en detalle", H.href("#modelos")]];
      if (p.id === "docs") links.push(["Guía: IA para analizar documentos", (H.ROOT || "") + "guias/que-ia-es-mejor-para-analizar-documentos.html"]);
      const text = [`Qué importa para ${p.label.toLowerCase()}: ${p.need}`];
      if (set) {
        const list = free ? set.items.filter((t) => t.access === "free") : set.items;
        text.push(free ? (list.length ? "Con plan gratuito limitado, según las reseñas consultadas:" : "Las reseñas consultadas no confirman planes gratuitos; estas son las más recomendadas:") : "Las más recomendadas en las reseñas consultadas:");
        return { kind: "Recomendación", text, items: (list.length ? list : set.items).map(toolItem), links, source: checked, chips: LIB[p.id] ? ["Dame un prompt para " + p.label.toLowerCase()] : ["¿Cuál es el mejor modelo?"], tip: p.tip };
      }
      const o = H.optionsFor ? H.optionsFor(D, p) : { opts: [] };
      if (o.opts.length) text.push(p.id === "local" ? "Opciones de pesos abiertos en tendencia:" : "Tres opciones del catálogo, de distinta gama de precio:");
      return { kind: "Recomendación", text, items: o.opts.map((x) => ({ t: x.name, d: x.why, href: x.url })), links, source: [o.note, p.id === "local" ? "" : D.recommender.note].filter(Boolean).join(" "), chips: ["¿Cuál es el mejor modelo?"], tip: p.tip };
    }

    function template(f) {
      const m = f.match(/\b(?:prompts?|plantillas?)\b.*?\bpara\b (.+)/), lib = D.prompts && D.prompts.library;
      if (!m || !lib) return null;
      const want = new Set(tok(m[1])), first = tok(m[1])[0];
      const task = /correg|corrij|revis|mejor/.test(m[1]) ? ["revisar"] : /\bclases?\b|explic|ensen/.test(m[1]) ? ["ensenar"] : TASKS.find(([, re]) => re.test(m[1]));
      const x = lib.find((l) => tok(l.label)[0] === first && (first !== tok("analizar")[0] || tok(l.label).every((w) => want.has(w)))) || (task && lib.find((l) => l.id === (LIB[task[0]] || task[0])));
      return x ? docs.find((d) => d.kind === "Prompt Lab" && d.title === "Prompt para " + x.label) : null;
    }

    function users(f) {
      if (/\b(cuant[ao]s?|porcentaje|que parte)\b/.test(f) && /\bperu(an[ao]s?)?\b/.test(f) && /\bus(an|a|o|uarios)\b/.test(f) && !/empresa|chatgpt|gemini|claude/.test(f) && D.region) {
        const ks = D.region.kpis.filter((k) => /peruanos que usan|uso de ia/i.test(k.label));
        if (ks.length) return { kind: "Perú en la región", text: ["Hay dos mediciones, con población y método distintos; no se deben promediar ni comparar entre sí:"], items: ks.map((k) => ({ t: `${k.label}: ${k.value}`, d: k.detail })), links: [["Ver Perú en la región", H.href("#region")]], source: "Revisado el " + D.region.reviewed + ".", chips: ["Quiénes usan IA en el Perú", "¿Cuál es la IA más usada en Perú?"] };
      }
      if (/\b(mas usad[ao]s?|usan mas|se usa mas|mas se usa|mas popular(es)?|mas buscad[ao]s?|interes de busqueda|google trends)\b/.test(f)) {
        const A = D.trends && D.trends.sets && D.trends.sets.A, list = A && A.countries && Object.values(A.countries);
        const c = list && (list.find((x) => (" " + f + " ").includes(" " + flat(x.name) + " ")) || A.countries.PE);
        if (!c) return null;
        return { kind: "Interés de búsqueda", text: [`En ${c.name}, el interés relativo de búsqueda en Google (${A.window}) se reparte así. Mide búsquedas, no usuarios ni calidad.`], items: Object.entries(c.share).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ t: k, meta: Math.round(v) + " %" })), links: [["Ver estadísticas de uso", H.href("#uso")]], source: `Google Trends.${D.trends.updated_at ? " Consultado: " + H.lima(D.trends.updated_at) + "." : ""}`, chips: ["¿Cuántos usuarios tiene ChatGPT?", "¿Cuántos peruanos usan IA?"] };
      }
      if (!/\busuarios\b/.test(f) || !D.users || /\bperu|lima\b/.test(f)) return null;
      const U = D.users, one = U.items.filter((u) => f.includes(flat(u.name.replace(/\(.*?\)/g, "")))), und = U.undisclosed.find((u) => f.includes(flat(u.name)));
      if (!one.length && und) return { kind: "Usuarios", text: [und.note], links: [["Ver estadísticas de uso", H.href("#uso")]], source: U.note };
      return { kind: "Usuarios", text: ["Cifras publicadas por cada empresa:"], items: (one.length ? one : U.items).map((u) => ({ t: `${u.name}: ${H.nf.format(u.value)} millones`, d: u.what, meta: `${u.source}, dato a ${u.asof}`, href: u.url })), links: [["Ver estadísticas de uso", H.href("#uso")]], source: U.note, chips: ["¿Cuál es la IA más usada en Perú?"] };
    }

    function tool(f) {
      const seen = new Set(), found = [];
      let rest = " " + f + " ";
      toolBy(f).forEach((t) => { if (!seen.has(t.f) && rest.includes(" " + t.f + " ")) { seen.add(t.f); rest = rest.replace(" " + t.f + " ", " | "); found.push(t); } });
      if (!found.length) return null;
      const left = tok(rest).filter((w) => !COMMON.has(w));
      if (left.length) return null;
      if (found.length > 1) {
        const guide = docs.find((d) => d.kind === "Guía" && found.every((t) => d.tt.has(tok(t.name)[0])) && / vs /i.test(d.title));
        return { kind: "Comparación", text: guide ? guide.ans.text : ["Depende de la tarea. Esto destacan las reseñas consultadas de cada una:"], items: found.slice(0, 4).map(toolItem), links: (guide ? guide.links : []).concat([["Comparar opciones en detalle", H.href("#modelos")]]), source: checked, chips: ["¿Cuál es el mejor modelo?"] };
      }
      const t = found[0], maker = H.PROV[t.maker] ? H.PROV[t.maker][1] : t.maker;
      return { kind: T.sets[t.set].label, text: [`${t.name}${flat(maker) === t.f ? "" : ", de " + maker}. ${t.why}`, `Acceso: ${T.access[t.access].toLowerCase()}. ${t.plans}`], links: [["Sitio oficial", t.url], ["Comparar opciones en detalle", H.href("#modelos")]], source: checked, chips: (newsAbout(tok(t.f)).length ? ["Noticias de " + t.name.replace(/ \(.*?\)/, "")] : []).concat("¿Cuál es el mejor modelo?") };
    }

    function courses(f) {
      if (!/\b(cursos?|taller(es)?|capacitaci\w+|inscri\w+|matricul\w+|certificad\w+|especializaci\w+|instructor)\b/.test(f) || /\b(crecieron|coursera|cuantos)\b/.test(f)) return null;
      const rs = D.diag ? Object.values(D.diag.routes) : [];
      return { kind: "Formación", text: ["WGIA, la iniciativa detrás de IA Radar, ofrece estas rutas de formación. Las fechas, los precios y la inscripción están en su página; yo no tengo esos datos."], items: rs.map((r) => ({ t: r.t, d: "Para quienes: " + r.for.join("; ").toLowerCase() + "." })), links: [["Ver talleres y especializaciones", H.wgia], ["Evaluar mi nivel", H.href("#nivel")]], chips: ["¿Cómo empiezo desde cero?"] };
    }

    function small(f) {
      const n = f.split(" ").length;
      if (/^(hola|buen[oa]s?( dias| tardes| noches)?|hey|saludos|que tal)\b/.test(f) && n <= 4) return { kind: "", text: ["Hola. Respondo con las noticias, los datos y las guías publicadas en IA Radar. ¿Qué quieres saber?"], chips: START };
      if (/^(muchas |mil )?gracias\b|^(chau|adios|hasta luego|ok|listo|perfecto)$/.test(f) && n <= 5) return { kind: "", text: ["De nada."], chips: START.slice(0, 2) };
      if (/\b(quien eres|que eres|eres (una? )?(ia|bot|robot|humano|persona|chat\w*|modelo)|que puedes hacer|como funcionas|^ayuda$|necesito ayuda$|que (te )?puedo preguntar)\b/.test(f) && n <= 9) return { kind: "", text: ["Soy el buscador conversacional de IA Radar. No soy un modelo de lenguaje: busco en los contenidos del sitio y consulto sus datos vigentes, por eso cada respuesta lleva su origen.", "Puedo ayudarte con noticias, precios de modelos, qué herramienta usar, conceptos, plantillas de prompts, normativa y cifras de IA en el Perú. Tu pregunta no sale de tu navegador."], chips: START };
      if (/\b(cada cuanto|cuando) se actualiza|ultima actualizacion\b/.test(f)) return { kind: "IA Radar", text: ["Los datos se consultan de nuevo cada dos horas, aproximadamente." + (upd ? ` La última actualización fue: ${H.lima(upd)}.` : "")], links: [["Ver el estado de las fuentes", H.href("#fuentes")]] };
      if (/\b(empiezo|empezar|comenzar|comienzo|aprender|aprendo)\b/.test(f) && !/\bprompts?\b|agente|automatic\w+/.test(f)) return { kind: "Ruta de aprendizaje", text: ["Puedes seguir la ruta guiada: va de los conceptos básicos a dirigir la IA, automatizar tareas y usarla con responsabilidad. Si no sabes por dónde entrar, el diagnóstico de 10 preguntas te sugiere un nivel."], links: [["Abrir la ruta paso a paso", H.href("#ruta")], ["Evaluar mi nivel", H.href("#nivel")], ["Lecciones breves", H.href("#aprende")]], chips: ["¿Qué es IA generativa?", "¿Cómo hago un buen prompt?", "Talleres de IA"] };
      return null;
    }

    function follow(f) {
      if (!last || f.split(" ").length > 6) return null;
      const say = (t) => ({ kind: last.kind, text: [t], links: last.links, source: last.source, chips: [] });
      const only = tok(f).filter((w) => !["ejempl", "otr", "detall", "detalle", "tecnic", "fond", "profundiz", "ampli", "amplia", "pon"].includes(w)).length === 0;
      if (!only) return null;
      if (/ejemplo/.test(f)) return last.example ? say("Ejemplo: " + last.example) : say("No tengo un ejemplo para eso en IA Radar. En el enlace está el contenido completo.");
      if (/\bmas\b|detalle|tecnic|fondo|profundi|ampli/.test(f)) return say(last.more || "Es todo lo que tengo en resumen. En el enlace está el contenido completo.");
      return null;
    }

    function retrieve(q) {
      const r = search(q), top = r[0];
      if (!top || top.cov < 0.4) return null;
      if (top.cov < 0.6) {
        const opts = []; r.slice(0, 12).forEach((x) => { const a = ask(x.d); if ((x.title > 0 || x.cov >= 0.5) && x.cov >= 0.3 && !x.d.sub && opts.length < 3 && !opts.includes(a)) opts.push(a); });
        if (!opts.length) return null;
        last = null;
        return { kind: "", miss: true, text: ["No tengo una respuesta directa a eso en IA Radar. Lo más cercano que sí puedo responder:"], chips: opts };
      }
      // Otros contenidos distintos que también encajan con la pregunta.
      const same = tok(q).sort().join(), names = new Set([ask(top.d)]), also = [];
      r.slice(1, 12).forEach((x) => { const a = ask(x.d); if (x.cov >= 0.6 && !x.d.sub && tok(a).sort().join() !== same && x.s > top.s * 0.35 && also.length < 2 && !names.has(a) && a.length < 80) { names.add(a); also.push(a); } });
      // Las guías no traen ejemplo propio: se toma el de otra ficha del mismo concepto.
      const twin = top.d.kind === "Guía" && r.find((x) => x.same && x.d.example && x.d.prior >= 1 && [...x.d.tt].join() !== "ia");
      const ex = top.d.example || (twin ? twin.d.example : "");
      const out = fromDoc({ ...top.d, example: ex }, also);
      const guide = r.find((x) => x.d.kind === "Guía" && x.d.prior === 1.2 && x.title === 1 && x.d !== top.d);
      if (guide && top.d.kind !== "Guía") out.links = out.links.concat(guide.d.links);
      return out;
    }

    return {
      start: START,
      reset() { last = null; },
      answer(q) {
        q = String(q || "").slice(0, 400);
        const f = flat(q);
        if (!f) return { kind: "", text: ["Escribe una pregunta con palabras, por ejemplo sobre un concepto, un modelo o una norma."], chips: START };
        const fu = follow(f); if (fu) return fu;
        const direct = small(f) || courses(f) || users(f) || news(q, f) || catalog(f) || recommend(f) || model(f) || tool(f) || model(f, true) || (tok(q).length <= 4 ? ranking(f) : null);
        if (direct) { last = null; return direct; }
        const tpl = template(f); if (tpl) return fromDoc(tpl);
        const r = retrieve(q); if (r) return r;
        last = null;
        return { kind: "", miss: true, text: ["Eso no está en los contenidos de IA Radar, y prefiero no inventar. Puedo responder sobre noticias de IA, modelos y precios, conceptos, prompts, uso responsable y normativa."], chips: START };
      },
    };
  }

  window.IARChat = { create };
})();
