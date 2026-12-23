/* Asistente de IA Radar: botón flotante y panel de conversación. Las respuestas las arma chat-motor.js con los datos del sitio.
   La conversación se conserva en sessionStorage (solo las preguntas) para no perderla si la página se recarga. */
(function () {
  "use strict";
  const I = window.IAR;
  if (!I || !I.home || !window.IARChat) return;
  const { $, esc, ico, track } = I;
  const KEY = "iar_chat", MAX = 20;
  // Icono propio: el radar de IA Radar dentro de un globo de conversación.
  const LOGO = '<svg class="ch-logo" viewBox="0 0 48 48" aria-hidden="true" fill="none"><path d="M24 4C12.4 4 3 12.5 3 23c0 5.6 2.7 10.6 7 14.1V45l8.2-4.1c1.9.4 3.8.6 5.8.6 11.6 0 21-8.3 21-18.5S35.6 4 24 4Z" fill="currentColor"/><g stroke="var(--ch-in)" stroke-width="2.2"><circle cx="24" cy="22.7" r="12.2"/><circle cx="24" cy="22.7" r="6.4" opacity=".6"/></g><g class="ch-sweep"><path d="M24 22.7 33 14.5A12.2 12.2 0 0 0 24 10.5Z" fill="var(--ch-in)" opacity=".28"/><path d="M24 22.7 33 14.5" stroke="var(--ch-in)" stroke-width="2.8" stroke-linecap="round"/></g><circle cx="24" cy="22.7" r="2.7" fill="var(--ch-in)"/><circle cx="17.6" cy="27.5" r="1.9" fill="var(--ch-dot)"/></svg>';

  const saved = (() => { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })();
  const st = { qs: Array.isArray(saved.qs) ? saved.qs.filter((x) => typeof x === "string").slice(-MAX) : [], open: false };
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ qs: st.qs, open: st.open })); } catch (e) { /* modo privado */ } };

  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "ch-btn"; btn.id = "ch-btn";
  btn.setAttribute("aria-controls", "chat"); btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-label", "Pregúntale a IA Radar"); btn.innerHTML = LOGO + "<span>Pregúntale a IA Radar</span>";
  const box = document.createElement("section");
  box.className = "ch"; box.id = "chat"; box.hidden = true;
  box.setAttribute("role", "dialog"); box.setAttribute("aria-labelledby", "ch-t");
  box.innerHTML = `<header class="ch-hd">${LOGO}<div><h2 id="ch-t">Asistente de IA Radar</h2><p>Responde con datos del sitio</p></div>
      <button type="button" class="ch-ib" id="ch-new" aria-label="Empezar una conversación nueva" title="Conversación nueva">${ico("rotate-cw")}</button>
      <button type="button" class="ch-ib" id="ch-x" aria-label="Cerrar el asistente" title="Cerrar">${ico("x")}</button></header>
    <div class="ch-log" id="ch-log" role="log" aria-live="polite" tabindex="0" aria-label="Conversación"></div>
    <form class="ch-f" id="ch-f"><label class="sr" for="ch-q">Tu pregunta</label><input id="ch-q" type="text" maxlength="400" autocomplete="off" enterkeyhint="send" placeholder="Escribe tu pregunta"><button type="submit" aria-label="Enviar pregunta">${ico("arrow-up")}</button></form>`;
  document.body.append(btn, box);
  document.body.classList.add("has-chat");
  const log = $("#ch-log", box), input = $("#ch-q", box);

  const link = (t, h, cls = "") => /^https?:/.test(h) ? `<a class="${cls}" href="${esc(h)}" target="_blank" rel="noopener">${esc(t)}</a>` : `<a class="${cls}" href="${esc(h)}">${esc(t)}</a>`;
  function render(a) {
    const items = (a.items || []).map((x) => `<li>${x.href ? link(x.t, x.href, "ch-it") : `<span class="ch-it">${esc(x.t)}</span>`}${x.meta ? `<span class="ch-m">${esc(x.meta)}</span>` : ""}${x.d ? `<p>${esc(x.d)}</p>` : ""}</li>`).join("");
    return (a.kind ? `<p class="ch-k">${esc(a.kind)}</p>` : "") + a.text.map((t) => `<p>${esc(t)}</p>`).join("") + (items ? `<ul class="ch-l">${items}</ul>` : "") +
      (a.code ? `<div class="ch-c"><pre tabindex="0">${esc(a.code)}</pre><button type="button" data-copy>${ico("copy")}<span>Copiar plantilla</span></button></div>` : "") +
      (a.tip ? `<p class="ch-tip">Consejo: ${esc(a.tip)}</p>` : "") +
      (a.links && a.links.length ? `<p class="ch-ln">${a.links.map(([t, h]) => link(t, h)).join("")}</p>` : "") +
      (a.source ? `<p class="ch-s">${esc(a.source)}</p>` : "");
  }
  function add(who, html) {
    const el = document.createElement("div");
    el.className = "ch-b " + who; el.innerHTML = html; log.appendChild(el);
    return el;
  }
  function chips(list) {
    log.querySelectorAll(".ch-chips").forEach((c) => c.remove());
    if (!list || !list.length) return;
    const el = document.createElement("div"); el.className = "ch-chips";
    el.innerHTML = list.slice(0, 4).map((t) => `<button type="button" data-q="${esc(t)}">${esc(t)}</button>`).join("");
    log.appendChild(el);
  }

  let bot = null, starting = null;
  const start = () => starting || (starting = Promise.all([I.whenData, I.load("content/seo.json", { pages: [] })]).then(([D, seo]) => { bot = window.IARChat.create({ D, seo, H: { ...I, wgia: I.CONFIG.wgia } }); }));
  function hello() {
    add("bot", `<p>Hola. Pregúntame por noticias de IA, precios de modelos, qué herramienta usar, conceptos, prompts o la normativa peruana.</p><p class="ch-s">Busco en los contenidos de IA Radar; no soy un modelo de lenguaje y tu pregunta no sale de tu navegador.</p>`);
    chips(bot.start);
  }
  // La respuesta se muestra desde su inicio, aunque sea más alta que el panel.
  const showFrom = (el) => { log.scrollTop = el.offsetTop - 12; };
  function reply(q, quiet) {
    const u = add("me", `<p>${esc(q)}</p>`), a = bot.answer(q);
    add("bot", render(a)); chips(a.chips); showFrom(u);
    if (!quiet) track(a.miss ? "chat_sin_respuesta" : "chat_pregunta");
  }
  function send(q) {
    q = q.trim(); if (!q || !bot) return;
    st.qs = st.qs.concat(q).slice(-MAX); save(); reply(q);
  }
  async function open(focus) {
    if (st.open) return;
    st.open = true; save(); box.hidden = false; btn.hidden = true;
    btn.setAttribute("aria-expanded", "true"); document.body.classList.add("chat-open");
    if (focus) { input.focus({ preventScroll: true }); track("chat_abrir"); }
    if (!bot) {
      log.innerHTML = '<p class="ch-s">Cargando los datos del sitio…</p>';
      try { await start(); log.innerHTML = ""; hello(); st.qs.forEach((q) => reply(q, true)); }
      catch (e) { starting = null; bot = null; log.innerHTML = '<p>No pude cargar los datos del sitio. Recarga la página para intentarlo otra vez.</p>'; }
    }
  }
  function close(focus) {
    if (!st.open) return;
    st.open = false; save(); box.hidden = true; btn.hidden = false;
    btn.setAttribute("aria-expanded", "false"); document.body.classList.remove("chat-open");
    if (focus) btn.focus({ preventScroll: true });
  }

  btn.addEventListener("click", () => open(true));
  $("#ch-x", box).addEventListener("click", () => close(true));
  $("#ch-new", box).addEventListener("click", () => { if (!bot) return; st.qs = []; save(); bot.reset(); log.innerHTML = ""; hello(); input.focus(); });
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(true); } });
  $("#ch-f", box).addEventListener("submit", (e) => { e.preventDefault(); if (!bot) return; const q = input.value; input.value = ""; send(q); });
  log.addEventListener("click", (e) => {
    const c = e.target.closest("[data-q]"), cp = e.target.closest("[data-copy]"), a = e.target.closest("a");
    if (c) { send(c.dataset.q); log.focus({ preventScroll: true }); }
    else if (cp) {
      const say = (t) => { $("span", cp).textContent = t; };
      Promise.resolve().then(() => navigator.clipboard.writeText(cp.previousElementSibling.textContent)).then(() => say("Copiada"), () => say("No se pudo copiar; selecciona el texto"));
    }
    // En pantallas chicas el panel tapa la página: se cierra al ir a una sección.
    else if (a && a.getAttribute("href").startsWith("#") && matchMedia("(max-width:760px)").matches) close(false);
  });
  if (saved.open && !matchMedia("(max-width:760px)").matches) open(false);
})();
