(function () {
  "use strict";

  function boot(live) {
  var D = window.LIGA1;
  var LIVE_OK = !!(live && live.complete && live.fixtures && live.fixtures.length >= 300);
  if (LIVE_OK) D = Object.assign({}, D, { fixtures: live.fixtures, demo: false, live: live });
  var ADJ = (LIVE_OK && live.adjust) || {};
  var UNI = (LIVE_OK && live.uni) || null;
  /* Fuera de temporada: jugada la vuelta de la final nacional (o ya en el año siguiente), la página mira a 2027. */
  var OFF = LIVE_OK && ((UNI && UNI.last || []).some(function (m) { return m.finished && /final/i.test(m.stage || "") && /vuelta/i.test(m.stage || ""); }) ||
    new Date().getFullYear() > D.season);
  var NEXT_SEASON = D.season + 1, RUMBO = null, RUMBO_ERR = false;
  var TEAMS = D.teams;
  var BY = {};
  TEAMS.forEach(function (t) { BY[t.id] = t; });
  var FOCUS = D.focus;
  if (LIVE_OK) {
    var st = {}, sum = 0, cnt = 0;
    D.fixtures.forEach(function (f) {
      if (f.hg == null) return;
      [[f.h, f.hg, f.ag], [f.a, f.ag, f.hg]].forEach(function (x) {
        var r = st[x[0]] || (st[x[0]] = { p: 0, n: 0 });
        r.n++; r.p += x[1] > x[2] ? 3 : x[1] === x[2] ? 1 : 0;
      });
    });
    TEAMS.forEach(function (t) { if (st[t.id]) { sum += st[t.id].p / st[t.id].n; cnt++; } });
    TEAMS.forEach(function (t) { t.power = st[t.id] ? 74 + 20 * (st[t.id].p / st[t.id].n - sum / cnt) : 74; });
  }
  function adj(tor, id) { return (ADJ[tor] && ADJ[tor][id]) || 0; }
  function applyAdj(rows, tors) { rows.forEach(function (r) { tors.forEach(function (t) { r.pts += adj(t, r.id); }); }); return rows; }
  var NF = Math.max.apply(null, D.fixtures.map(function (f) { return f.f; }));
  var STORE = "liga1-preds-" + D.season + (LIVE_OK ? "-real" : "");
  var THEME = "liga1-theme";
  var LABEL = { A: "Apertura", C: "Clausura" };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- almacenamiento seguro ---------- */
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } }

  var preds = {};
  var predsOn = false; /* las tablas son siempre las oficiales hasta que el usuario activa sus pronósticos */
  try { preds = JSON.parse(lsGet(STORE) || "{}") || {}; } catch (e) { preds = {}; }
  function savePreds() { lsSet(STORE, JSON.stringify(preds)); }
  function fkey(f) { return f.t + "|" + f.f + "|" + f.h + "|" + f.a; }

  /* resultado efectivo: oficial o pronóstico */
  function eff(f, usePreds) {
    if (f.hg != null && f.ag != null) return { h: f.hg, a: f.ag, src: "official" };
    if (usePreds !== false && predsOn) {
      var p = preds[fkey(f)];
      if (p) return { h: p[0], a: p[1], src: "pred" };
    }
    return null;
  }

  /* ---------- cálculo de tablas ---------- */
  function blank(id) { return { id: id, pj: 0, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, dg: 0, pts: 0 }; }
  function tally(fixtures, usePreds) {
    var m = {};
    TEAMS.forEach(function (t) { m[t.id] = blank(t.id); });
    fixtures.forEach(function (f) {
      var r = eff(f, usePreds);
      if (!r) return;
      var H = m[f.h], A = m[f.a];
      H.pj++; A.pj++;
      H.gf += r.h; H.gc += r.a; A.gf += r.a; A.gc += r.h;
      if (r.h > r.a) { H.pg++; H.pts += 3; A.pp++; }
      else if (r.h < r.a) { A.pg++; A.pts += 3; H.pp++; }
      else { H.pe++; A.pe++; H.pts++; A.pts++; }
    });
    return Object.keys(m).map(function (k) { var x = m[k]; x.dg = x.gf - x.gc; return x; });
  }
  function cmp(a, b) { return b.pts - a.pts || b.dg - a.dg || b.gf - a.gf || (BY[a.id].name < BY[b.id].name ? -1 : 1); }
  function sorted(rows) { return rows.slice().sort(cmp); }

  function compute(usePreds) {
    var fa = D.fixtures.filter(function (f) { return f.t === "A"; });
    var fc = D.fixtures.filter(function (f) { return f.t === "C"; });
    var A = sorted(applyAdj(tally(fa, usePreds), ["A"])), C = sorted(applyAdj(tally(fc, usePreds), ["C"])), T = sorted(applyAdj(tally(D.fixtures, usePreds), ["A", "C", "T"]));
    var pa = {}, pc = {};
    A.forEach(function (r) { pa[r.id] = r.pts; });
    C.forEach(function (r) { pc[r.id] = r.pts; });
    var pos = { A: {}, C: {}, T: {} };
    A.forEach(function (r, i) { pos.A[r.id] = i + 1; });
    C.forEach(function (r, i) { pos.C[r.id] = i + 1; });
    T.forEach(function (r, i) { pos.T[r.id] = i + 1; });
    return { A: A, C: C, T: T, pa: pa, pc: pc, pos: pos, maxT: T[0] ? T[0].pts : 0 };
  }

  var S; /* estado calculado con pronósticos */
  var BASE; /* estado oficial, sin pronósticos */
  function recompute() { S = compute(true); BASE = compute(false); }

  /* puntos acumulados por fecha (1..2*NF) */
  function cumulative() {
    var out = {};
    TEAMS.forEach(function (t) { out[t.id] = []; });
    var idx = {};
    D.fixtures.forEach(function (f) { idx[f.t + f.f] = (idx[f.t + f.f] || []).concat(f); });
    TEAMS.forEach(function (t) {
      var run = 0, broken = false;
      ["A", "C"].forEach(function (tor) {
        for (var n = 1; n <= NF; n++) {
          var v = null;
          if (!broken) {
            if (n === 1) run += adj(tor, t.id) + (tor === "A" ? adj("T", t.id) : 0);
            var f = (idx[tor + n] || []).filter(function (x) { return x.h === t.id || x.a === t.id; })[0];
            var r = f && eff(f);
            if (r) {
              var mine = f.h === t.id ? r.h : r.a, his = f.h === t.id ? r.a : r.h;
              run += mine > his ? 3 : mine === his ? 1 : 0;
              v = run;
            } else broken = true;
          }
          out[t.id].push(v);
        }
      });
    });
    return out;
  }

  /* orden cronologico: por fecha y hora reales cuando existen (los partidos reprogramados no siguen el numero de fecha); si no, por torneo y fecha */
  function byWhen(x, y) {
    var kx = x.date ? x.date + " " + (x.time || "00:00") : "", ky = y.date ? y.date + " " + (y.time || "00:00") : "";
    if (kx && ky && kx !== ky) return kx < ky ? -1 : 1;
    if (kx && !ky) return -1;
    if (!kx && ky) return 1;
    return (x.t === y.t ? 0 : x.t === "A" ? -1 : 1) || x.f - y.f;
  }
  /* ultimos 5 partidos oficiales, del mas antiguo al mas reciente, con rival y marcador */
  function formDetail(id) {
    var list = D.fixtures.filter(function (f) { return (f.h === id || f.a === id) && f.hg != null; });
    list.sort(byWhen);
    return list.slice(-5).map(function (f) {
      var home = f.h === id, mine = home ? f.hg : f.ag, his = home ? f.ag : f.hg;
      return { k: mine > his ? "W" : mine === his ? "D" : "L", rival: home ? f.a : f.h, mine: mine, his: his, home: home, t: f.t, f: f.f, date: f.date };
    });
  }
  /* partidos por jugar de un equipo (sin resultado oficial ni hora ya pasada); tor = "A", "C" o "T" (todos) */
  function pendingOf(id, tor, cond) {
    var list = D.fixtures.filter(function (f) { return (f.h === id || f.a === id) && f.hg == null && !(predsOn && preds[fkey(f)]) && (tor === "T" || f.t === tor) && (!cond || cond === "all" || (cond === "L" ? f.h === id : f.a === id)); });
    list.sort(byWhen);
    return list;
  }

  /* ---------- glosario de siglas (se muestra al pasar el mouse o al tocar) ---------- */
  var TIPS = {
    "#": "Posición en la tabla",
    "Club": "Nombre del club",
    "PJ": "Partidos jugados",
    "PG": "Partidos ganados (3 puntos cada uno)",
    "PE": "Partidos empatados (1 punto cada uno)",
    "PP": "Partidos perdidos (0 puntos)",
    "GF": "Goles a favor: los que anotó el equipo",
    "GC": "Goles en contra: los que recibió el equipo",
    "DG": "Diferencia de goles (GF menos GC). Es el primer desempate tras los puntos",
    "Pts": "Puntos del torneo: 3 por victoria y 1 por empate",
    "Pts Ap.": "Puntos obtenidos en el Torneo Apertura",
    "Pts Cl.": "Puntos obtenidos en el Torneo Clausura",
    "Forma": "Últimos 5 partidos, del más antiguo al más reciente. Verde: ganó. Gris con E: empató. Rojo: perdió. En los verdes y rojos, la letra indica si jugó de local (L) o de visita (V). Pasa el mouse o toca cada uno para ver el rival y el marcador",
    "Pend.": "Partidos que le faltan por jugar. L: local, V: visita. Pasa el mouse o toca cada icono para ver el rival y la fecha",
    "Acum.": "Puntos acumulados de la temporada: Apertura más Clausura. Si hay un descuento por sanción solo en el acumulado, aparece junto al total",
    "Acum. hoy": "Puntos acumulados actuales, con los pronósticos que ingresaste",
    "Acum. proyectado": "Promedio de puntos acumulados al final de la temporada en las simulaciones",
    "Líder Apertura": "Probabilidad de terminar primero en el Apertura",
    "Líder Clausura": "Probabilidad de terminar primero en el Clausura",
    "Libertadores": "Probabilidad de quedar en las posiciones de Copa Libertadores del acumulado",
    "Sudamericana": "Probabilidad de quedar en las posiciones de Copa Sudamericana del acumulado",
    "Descenso": "Probabilidad de quedar en las posiciones de descenso del acumulado"
  };
  function th(label, cls, tip) {
    return "<th" + (cls ? " class='" + cls + "'" : "") + " tabindex='0' data-tip=\"" + (tip || TIPS[label] || "").replace(/"/g, "&quot;") + "\">" + label + "</th>";
  }
  function thFecha(n) {
    var t = n <= NF ? "Apertura, fecha " + n : "Clausura, fecha " + (n - NF);
    return th(n <= NF ? "A" + n : "C" + (n - NF), "", t + ": puntos acumulados hasta esa fecha");
  }

  /* ---------- helpers de vista ---------- */
  function badge(t) {
    return '<span class="badge" style="background:' + t.c1 + ";color:" + t.c2 + '">' + t.id +
      '<img src="escudos/' + t.id + '.png?v=2" alt="" onload="this.parentNode.classList.add(\'has\')" onerror="if(!this.dataset.t){this.dataset.t=1;this.src=this.src.replace(\'.png\',\'.svg\')}else{this.remove()}"></span>';
  }
  function teamCell(t) {
    var paw = t.id === FOCUS ? '<svg class="paw" viewBox="0 0 24 24" aria-label="Garra crema"><use href="#paw"/></svg>' : "";
    return '<span class="team">' + badge(t) + "<span>" + t.short + paw + (t.short !== t.name ? "<small>" + t.name + "</small>" : "") + "</span></span>";
  }
  function zoneClass(i, n) {
    var z = D.zones;
    if (i < z.libertadores) return " z-lib";
    if (i < z.libertadores + z.sudamericana) return " z-sud";
    if (i >= n - z.descenso) return " z-desc";
    return "";
  }
  function legendHtml() {
    var z = D.zones;
    return '<span title="Clasifican a la Copa Libertadores"><i class="lz-lib"></i>Libertadores (puestos 1-' + z.libertadores + ')</span>' +
      '<span title="Clasifican a la Copa Sudamericana"><i class="lz-sud"></i>Sudamericana (puestos ' + (z.libertadores + 1) + "-" + (z.libertadores + z.sudamericana) + ')</span>' +
      '<span title="Descienden a la Liga 2"><i class="lz-desc"></i>Descenso (últimos ' + z.descenso + ")</span>";
  }
  function moveHtml(id, key) {
    var d = BASE.pos[key][id] - S.pos[key][id];
    if (!d) return "";
    return '<span class="delta ' + (d > 0 ? "up" : "down") + '" title="Cambio frente a la tabla oficial">' + (d > 0 ? "▲" : "▼") + Math.abs(d) + "</span>";
  }
  var RES = { W: ["Ganó", "G"], D: ["Empató", "E"], L: ["Perdió", "P"] };
  function crestSrc(id) { return (window.CRESTS && window.CRESTS[id]) || "escudos/" + id + ".png"; }
  function ttAttrs(rivalId, head, sub) {
    return ' tabindex="0" class="tt-el" data-tt-id="' + esc(rivalId) + '" data-tt-h="' + esc(head) + '" data-tt-s="' + esc(sub) + '" aria-label="' + esc(head + ". " + sub) + '"';
  }
  function formHtml(id) {
    var f = formDetail(id), h = "";
    for (var i = 0; i < 5 - f.length; i++) h += '<i class="N" aria-hidden="true">\u00b7</i>';
    return '<span class="form" aria-label="Últimos resultados">' + h + f.map(function (x) {
      var r = BY[x.rival], name = r ? r.short : x.rival, sc = x.mine + "-" + x.his, diff = Math.abs(x.mine - x.his);
      var head = x.k === "W" ? "Ganó " + sc + " a " + name : x.k === "D" ? "Empató " + sc + " con " + name : "Perdió " + sc + " contra " + name;
      var sub = (x.k === "D" ? "Sin diferencia de goles" : "Por " + diff + (diff === 1 ? " gol" : " goles")) + " \u00b7 " + (x.home ? "Local" : "Visita") + " \u00b7 " + LABEL[x.t] + ", fecha " + x.f + (x.date ? " \u00b7 " + fmtDay(x.date) : "");
      return "<i" + ttAttrs(x.rival, head, sub).replace('class="tt-el"', 'class="tt-el ' + x.k + '"') + ">" + (x.k === "D" ? "E" : x.home ? "L" : "V") + "</i>";
    }).join("") + "</span>";
  }
  function pendHtml(id, tor, cap, cond) {
    var list = pendingOf(id, tor, cond);
    if (!list.length) return '<span class="pend-none" title="Sin partidos pendientes">\u2014</span>';
    var shown = list.slice(0, cap), more = list.length - shown.length;
    return shown.map(function (f) {
      var home = f.h === id, rid = home ? f.a : f.h, r = BY[rid], name = r ? r.short : rid;
      var pr = preds[fkey(f)];
      var head = (home ? "Local contra " : "Visita contra ") + name;
      var sub = LABEL[f.t] + ", fecha " + f.f + (f.date ? " \u00b7 " + fmtDay(f.date, f.time) : "") + (pr ? " \u00b7 Tu pronóstico: " + pr[0] + "-" + pr[1] : "") + (isOver(f) ? " \u00b7 Ya se jugó: el resultado se carga en la próxima actualización" : "");
      return "<span" + ttAttrs(rid, head, sub).replace('class="tt-el"', 'class="tt-el pc ' + (home ? "L" : "V") + (pr ? " pred" : "") + (isOver(f) ? " over" : "") + '"') + '><img src="' + esc(crestSrc(rid)) + '" alt="" onerror="this.remove()">' + (home ? "L" : "V") + "</span>";
    }).join("") + (more > 0 ? '<span class="pc more" title="' + more + ' partidos más por jugar">+' + more + "</span>" : "");
  }
  function acumCell(id) {
    var row = S.T.filter(function (r) { return r.id === id; })[0];
    var d = adj("T", id);
    var dsc = d ? '<span class="dsc" title="Descuento de puntos por sanción que figura solo en el acumulado oficial">' + (d > 0 ? "+" : "\u2212") + Math.abs(d) + "</span>" : "";
    return '<td class="acum"><div class="acum-in"><b>' + row.pts + "</b>" + dsc + "</div></td>";
  }

  /* ---------- tablas por condición: solo partidos de local o solo de visita ---------- */
  var COND = "all"; /* "all" | "L" | "V" */
  var CONDS = [["all", "Todos"], ["L", "Local"], ["V", "Visita"]];
  function tallyCond(fixtures, cond) {
    var m = {};
    TEAMS.forEach(function (t) { m[t.id] = blank(t.id); });
    fixtures.forEach(function (f) {
      var r = eff(f);
      if (!r) return;
      var home = cond === "L", x = m[home ? f.h : f.a], mine = home ? r.h : r.a, his = home ? r.a : r.h;
      x.pj++; x.gf += mine; x.gc += his;
      if (mine > his) { x.pg++; x.pts += 3; } else if (mine < his) x.pp++; else { x.pe++; x.pts++; }
    });
    return Object.keys(m).map(function (k) { var x = m[k]; x.dg = x.gf - x.gc; return x; });
  }
  function condRows(key, cond) {
    var fx = function (t) { return D.fixtures.filter(function (f) { return f.t === t; }); };
    if (key !== "T") return sorted(tallyCond(fx(key), cond));
    var pa = {}, pc = {};
    tallyCond(fx("A"), cond).forEach(function (r) { pa[r.id] = r.pts; });
    tallyCond(fx("C"), cond).forEach(function (r) { pc[r.id] = r.pts; });
    return sorted(tallyCond(D.fixtures, cond)).map(function (r) { r.pa = pa[r.id]; r.pc = pc[r.id]; return r; });
  }
  function renderStdCond(el, key) {
    var rows = condRows(key, COND), who = COND === "L" ? "de local" : "de visita";
    var head = "<thead><tr>" + th("#") + th("Club", "club") + th("PJ", "", "Partidos jugados " + who) + th("PG") + th("PE") + th("PP") + th("GF") + th("GC") + th("DG");
    var anyPend = rows.some(function (r) { return pendingOf(r.id, key, COND).length; });
    if (key === "T") head += th("Pts Ap.", "", "Puntos obtenidos " + who + " en el Apertura") + th("Pts Cl.", "", "Puntos obtenidos " + who + " en el Clausura") + th("Total", "acumh", "Puntos obtenidos " + who + " en Apertura más Clausura (sin descuentos por sanción)");
    else head += th("Pts", "", "Puntos obtenidos " + who + ": 3 por victoria y 1 por empate");
    head += th("Pend.", "pendh", "Partidos por jugar " + who) + "</tr></thead>";
    var body = rows.map(function (r, i) {
      var dgc = r.dg > 0 ? " pos-n" : r.dg < 0 ? " neg-n" : "";
      var tds = '<td class="pos"><span class="n">' + (i + 1) + '</span></td><td class="club">' + teamCell(BY[r.id]) + '<span class="pend-m">' + pendHtml(r.id, key, 4, COND) + "</span></td>" +
        "<td>" + r.pj + "</td><td>" + r.pg + "</td><td>" + r.pe + "</td><td>" + r.pp + "</td><td>" + r.gf + "</td><td>" + r.gc + '</td><td class="dg' + dgc + '">' + (r.dg > 0 ? "+" : "") + r.dg + "</td>";
      if (key === "T") tds += "<td>" + r.pa + "</td><td>" + r.pc + '</td><td class="acum"><div class="acum-in"><b>' + r.pts + "</b></div></td>";
      else tds += '<td class="pts">' + r.pts + "</td>";
      tds += '<td class="pend">' + pendHtml(r.id, key, 6, COND) + "</td>";
      return '<tr class="' + (r.id === FOCUS ? "me" : "") + '">' + tds + "</tr>";
    }).join("");
    el.classList.add("cond");
    el.classList.toggle("nopend", !anyPend);
    el.innerHTML = head + "<tbody>" + body + "</tbody>";
  }
  function renderCondUI() {
    $$(".cond-sel button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.cond === COND)); });
    $$(".cond-note").forEach(function (n) {
      n.hidden = COND === "all";
      n.textContent = COND === "all" ? "" : "Solo se cuentan los partidos jugados " + (COND === "L" ? "de local" : "de visita") + ". No es la tabla oficial: no incluye descuentos de puntos ni zonas de clasificación.";
    });
  }
  function initCond() {
    var h = '<div class="cond-sel" role="group" aria-label="Condición del partido"><span class="cond-l">Condición</span>' +
      CONDS.map(function (c) { return '<button type="button" data-cond="' + c[0] + '" aria-pressed="' + (c[0] === COND) + '">' + c[1] + "</button>"; }).join("") + "</div>" +
      '<p class="note cond-note" role="status" hidden></p>';
    ["acum", "A", "C"].forEach(function (id) {
      var vh = $("#v-" + id + " .view-head");
      if (vh) vh.insertAdjacentHTML("afterend", h);
    });
    $$(".cond-sel button").forEach(function (b) {
      b.addEventListener("click", function () {
        COND = b.dataset.cond;
        renderStd($("#tbl-acum"), "T"); renderStd($("#tbl-A"), "A"); renderStd($("#tbl-C"), "C");
        renderCondUI();
      });
    });
  }

  function renderStd(el, key, opts) {
    if (COND !== "all") return renderStdCond(el, key);
    el.classList.remove("cond");
    var rows = key === "T" ? S.T : S[key];
    var head = "<thead><tr>" + th("#") + th("Club", "club") + th("PJ") + th("PG") + th("PE") + th("PP") + th("GF") + th("GC") + th("DG");
    var anyPend = rows.some(function (r) { return pendingOf(r.id, key).length; });
    if (key === "T") head += th("Pts Ap.") + th("Pts Cl.") + th("Forma") + th("Pend.", "pendh") + th("Acum.", "acumh");
    else head += th("Pts") + th("Forma") + th("Pend.", "pendh") + th("Acum.", "acumh");
    head += "</tr></thead>";
    var body = rows.map(function (r, i) {
      var t = BY[r.id];
      var z = key === "T" ? zoneClass(i, rows.length) : "";
      var dgc = r.dg > 0 ? " pos-n" : r.dg < 0 ? " neg-n" : "";
      var tds = '<td class="pos' + z + '"><span class="n">' + (i + 1) + "</span>" + moveHtml(r.id, key) + '</td><td class="club">' + teamCell(t) + '<span class="pend-m">' + pendHtml(r.id, key, 4) + "</span></td>" +
        "<td>" + r.pj + "</td><td>" + r.pg + "</td><td>" + r.pe + "</td><td>" + r.pp + "</td><td>" + r.gf + "</td><td>" + r.gc + '</td><td class="dg' + dgc + '">' + (r.dg > 0 ? "+" : "") + r.dg + "</td>";
      var pend = '<td class="pend">' + pendHtml(r.id, key, 6) + "</td>";
      if (key === "T") tds += "<td>" + S.pa[r.id] + "</td><td>" + S.pc[r.id] + "</td><td>" + formHtml(r.id) + "</td>" + pend + acumCell(r.id);
      else tds += '<td class="pts">' + r.pts + "</td><td>" + formHtml(r.id) + "</td>" + pend + acumCell(r.id);
      return '<tr class="' + (r.id === FOCUS ? "me" : "") + z.replace(" z-", " rz-") + '">' + tds + "</tr>";
    }).join("");
    el.classList.toggle("nopend", !anyPend);
    el.innerHTML = head + "<tbody>" + body + "</tbody>";
  }

  /* ---------- globo con rival y marcador (iconos de forma y de partidos pendientes) ---------- */
  var ttBox = null, ttCur = null;
  function ttShow(el) {
    if (!ttBox) { ttBox = document.createElement("div"); ttBox.className = "tt"; ttBox.setAttribute("role", "tooltip"); ttBox.hidden = true; document.body.appendChild(ttBox); }
    var d = el.dataset;
    ttBox.innerHTML = (d.ttId ? '<img class="tt-c" src="' + esc(crestSrc(d.ttId)) + '" alt="" onerror="this.remove()">' : "") + '<span class="tt-b"><b>' + esc(d.ttH) + "</b><i>" + esc(d.ttS) + "</i></span>";
    ttBox.hidden = false; ttCur = el;
    var r = el.getBoundingClientRect(), w = ttBox.offsetWidth, h = ttBox.offsetHeight;
    var left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    var top = r.top - h - 10; if (top < 8) top = r.bottom + 10;
    ttBox.style.left = left + "px"; ttBox.style.top = top + "px";
  }
  function ttHide() { if (ttBox) ttBox.hidden = true; ttCur = null; }
  function initTooltips() {
    var hover = matchMedia("(hover: hover)").matches;
    function target(e) { return e.target && e.target.closest ? e.target.closest(".tt-el") : null; }
    if (hover) {
      document.addEventListener("mouseover", function (e) { var el = target(e); if (el) ttShow(el); });
      document.addEventListener("mouseout", function (e) { if (target(e)) ttHide(); });
    }
    document.addEventListener("focusin", function (e) { var el = target(e); if (el && hover) ttShow(el); });
    document.addEventListener("focusout", function (e) { if (target(e)) ttHide(); });
    document.addEventListener("click", function (e) {
      var el = target(e);
      if (!hover && el) { if (ttCur === el) ttHide(); else ttShow(el); } else if (!el) ttHide();
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") ttHide(); });
    function follow() { if (!ttCur) return; if (hover && document.body.contains(ttCur)) ttShow(ttCur); else ttHide(); }
    window.addEventListener("scroll", follow, { passive: true });
    window.addEventListener("resize", follow);
  }

  function renderMini() {
    var el = $("#tbl-mini");
    var head = "<thead><tr>" + th("#") + th("Club", "club") + th("PJ") + th("DG") + th("Pts Ap.") + th("Pts Cl.") + th("Acum.", "acumh") + "</tr></thead>";
    var body = S.T.map(function (r, i) {
      return '<tr class="' + (r.id === FOCUS ? "me" : "") + zoneClass(i, S.T.length).replace(" z-", " rz-") + '"><td class="pos' + zoneClass(i, S.T.length) + '"><span class="n">' + (i + 1) + "</span>" + moveHtml(r.id, "T") + '</td><td class="club">' + teamCell(BY[r.id]) + "</td><td>" + r.pj + "</td><td>" + (r.dg > 0 ? "+" : "") + r.dg + "</td><td>" + S.pa[r.id] + "</td><td>" + S.pc[r.id] + "</td>" + acumCell(r.id) + "</tr>";
    }).join("");
    el.innerHTML = head + "<tbody>" + body + "</tbody>";
  }

  var DAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"], MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  function fmtDay(iso, hhmm) {
    if (!iso) return "";
    var p = iso.split("-"), d = new Date(+p[0], +p[1] - 1, +p[2]);
    return DAYS[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()] + (hhmm ? " " + hhmm : "");
  }
  function fmtWhen(startsAt) {
    try {
      var parts = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(startsAt));
      var g = {}; parts.forEach(function (x) { g[x.type] = x.value; });
      return (g.weekday + " " + g.day + " " + g.month + " " + g.hour + ":" + g.minute).replace(/\./g, "");
    } catch (e) { return ""; }
  }
  function fmtStamp(iso) {
    try { return new Date(iso).toLocaleString("es-PE", { timeZone: "America/Lima", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }); } catch (e) { return iso; }
  }
  function nextFixture(id) {
    var list = D.fixtures.filter(function (f) { return (f.h === id || f.a === id) && f.hg == null; });
    list.sort(byWhen);
    return list[0];
  }

  function renderHero() {
    if (OFFSEASON) { heroMercado(); scheduleCamino(); return; }
    var me = BY[FOCUS], nx = nextFixture(FOCUS), nu = UNI && UNI.next;
    if (nu && nu.homeId && nu.awayId && (nu.homeId === FOCUS || nu.awayId === FOCUS)) {
      var home = nu.homeId === FOCUS, rival = BY[home ? nu.awayId : nu.homeId];
      $("#nextMatch").innerHTML = "<div>" + badge(me) + "</div><div><small>Próximo partido · " + (nu.stage || "").replace(" — ", " · ") + " · " + fmtWhen(nu.startsAt) + "</small><b>" +
        me.short + " vs " + rival.short + (home ? " (local)" : " (visita)") + "</b><small>" + (nu.venue || "") + (nu.city ? ", " + nu.city : "") + '</small><small class="nx-cdt" data-cd-txt="' + esc(nu.startsAt) + '"></small></div>';
      tickCd();
    } else
    $("#nextMatch").innerHTML = nx
      ? '<div>' + badge(me) + '</div><div><small>Próximo partido · ' + LABEL[nx.t] + " fecha " + nx.f + "</small><b>" +
        (nx.h === FOCUS ? me.short + " vs " + BY[nx.a].short + " (local)" : BY[nx.h].short + " vs " + me.short + " (visita)") + "</b></div>"
      : OFF ? "<div>" + badge(me) + "</div><div><small>Temporada " + NEXT_SEASON + "</small><b>Mercado de pases abierto</b><small>Fecha de inicio de la Liga 1 " + NEXT_SEASON + " aún sin confirmar</small></div>"
      : "<div><small>Temporada</small><b>Sin partidos pendientes</b></div>";
    if (OFF) {
      $("#kpis").innerHTML = kpisRumbo();
      $$(".kpi-fin", $("#kpis")).forEach(function (b) { b.addEventListener("click", function () { show("camino"); window.scrollTo(0, 0); }); });
      scheduleCamino();
      return;
    }
    var cr = S.C, cpos = S.pos.C[FOCUS], mine = cr.filter(function (r) { return r.id === FOCUS; })[0];
    var other = cpos === 1 ? cr[1] : cr[0];
    var G = guarantee(mine, cr);
    var dMain = cpos === 1 ? (mine.pts - other.pts ? "Ventaja de " + (mine.pts - other.pts) + " pts sobre " + BY[other.id].short : "Igualado en puntos con " + BY[other.id].short)
      : (other.pts - mine.pts) + " pts del líder (" + BY[other.id].short + ")";
    var N = nacional();
    if (N) {
      $("#kpis").innerHTML = kpisNacional(N);
    } else
    $("#kpis").innerHTML =
      '<div class="kpi main"><small>Puesto en el Clausura</small><div class="v">' + cpos + '<i>º de ' + TEAMS.length + '</i></div><div class="d">' + mine.pts + " pts · " + dMain + "</div></div>" +
      '<div class="kpi"><small>Probabilidad de campeonar</small><div class="v" id="kProb">…<i>%</i></div><div class="d">Clausura · ' + SIMS.toLocaleString("es-PE") + " escenarios</div></div>" +
      '<div class="kpi"><small>Campeón matemático</small><div class="v">' + (!G || !G.best ? "—" : G.best.gain === 0 ? "Ya" : G.best.gain + "<i> de " + G.max + " pts</i>") + '</div><div class="d">' +
        (!G ? "Cálculo no disponible" : !G.best ? "Aún necesita ayuda de otros resultados" : G.best.gain === 0 ? "Nadie puede alcanzarnos" : "Con " + (mine.pts + G.best.gain) + " pts nadie nos alcanza: " + G.best.txt) + "</div></div>" +
      '<button type="button" class="kpi kpi-fin" ><small>Final del campeonato nacional</small><div class="v">29<i> nov</i></div><div class="d">Ida · vuelta el 6 dic (fechas tentativas)</div></button>';
    $$(".kpi-fin", $("#kpis")).forEach(function (b) { b.addEventListener("click", function () { show("camino"); window.scrollTo(0, 0); }); });
    scheduleCamino();
  }

  /* Puntos mínimos que aseguran el título aunque todos los demás resultados salgan en contra. Cada rival se evalúa por separado: gana todo lo que le queda salvo lo que le toca con la U, donde se aplica el resultado de la U. */
  function guarantee(mine, cr) {
    var uf = D.fixtures.filter(function (f) { return f.t === "C" && (f.h === FOCUS || f.a === FOCUS) && !eff(f); }), n = uf.length;
    if (n > 8) return null;
    var rivals = cr.filter(function (r) { return r.id !== FOCUS; }).map(function (r) {
      var oth = 0, vs = null;
      D.fixtures.forEach(function (f) {
        if (f.t !== "C" || eff(f) || (f.h !== r.id && f.a !== r.id)) return;
        if (f.h === FOCUS || f.a === FOCUS) vs = f; else oth++;
      });
      return { base: r.pts + 3 * oth, vs: vs };
    });
    var best = null, total = Math.pow(3, n);
    for (var m = 0; m < total; m++) {
      var x = m, gain = 0, res = [];
      for (var i = 0; i < n; i++) { var k = x % 3; x = Math.floor(x / 3); res.push(k); gain += k === 0 ? 3 : k === 1 ? 1 : 0; } /* 0 gana la U, 1 empata, 2 pierde */
      var P = mine.pts + gain, worst = 0;
      rivals.forEach(function (r) {
        var v = r.base;
        if (r.vs) { var k2 = res[uf.indexOf(r.vs)]; v += k2 === 0 ? 0 : k2 === 1 ? 1 : 3; }
        if (v > worst) worst = v;
      });
      if (P > worst && (!best || gain < best.gain || (gain === best.gain && res.filter(function (q) { return q === 0; }).length > best.wins))) best = { gain: gain, res: res, wins: res.filter(function (q) { return q === 0; }).length };
    }
    if (best) {
      var words = ["ganar a ", "empatar con ", "perder con "];
      best.txt = uf.map(function (f, i) { var rv = BY[f.h === FOCUS ? f.a : f.h]; return words[best.res[i]] + rv.short; }).join(", ");
      best.txt = best.wins === n && n > 1 ? "ganando los " + n + " partidos" : best.txt;
      best.txt = best.txt.charAt(0).toUpperCase() + best.txt.slice(1);
    }
    return { best: best, max: 3 * n };
  }

  /* ---------- Camino al título del Clausura ---------- */
  function clPending(id) {
    return D.fixtures.filter(function (f) { return f.t === "C" && (f.h === id || f.a === id) && !eff(f); }).length;
  }
  function rankBy(arr, key) {
    return arr.slice().sort(function (x, y) { return y[key + "p"] - x[key + "p"] || (y[key + "g"] - y[key + "c"]) - (x[key + "g"] - x[key + "c"]) || y[key + "g"] - x[key + "g"]; });
  }
  function simCamino() {
    var pending = D.fixtures.filter(function (f) { return !eff(f); }), ids = TEAMS.map(function (t) { return t.id; }), base = {};
    ids.forEach(function (id) { base[id] = { a: [adj("A", id), 0, 0], c: [adj("C", id), 0, 0] }; });
    D.fixtures.forEach(function (f) {
      var r = eff(f); if (!r) return;
      var k = f.t === "A" ? "a" : "c", H = base[f.h][k], A = base[f.a][k];
      H[1] += r.h; H[2] += r.a; A[1] += r.a; A[2] += r.h;
      if (r.h > r.a) H[0] += 3; else if (r.h < r.a) A[0] += 3; else { H[0]++; A[0]++; }
    });
    var lam = pending.map(lambdas), out = { champ: 0, direct: 0, byPts: {}, win: {} };
    ids.forEach(function (id) { out.win[id] = 0; });
    for (var s = 0; s < SIMS; s++) {
      var cur2 = {};
      ids.forEach(function (id) { var b = base[id]; cur2[id] = { id: id, ap: b.a[0], ag: b.a[1], ac: b.a[2], cp: b.c[0], cg: b.c[1], cc: b.c[2] }; });
      for (var i = 0; i < pending.length; i++) {
        var f = pending[i], gh = pois(lam[i][0]), ga = pois(lam[i][1]), H = cur2[f.h], A = cur2[f.a], p = f.t === "A" ? "a" : "c";
        H[p + "g"] += gh; H[p + "c"] += ga; A[p + "g"] += ga; A[p + "c"] += gh;
        if (gh > ga) H[p + "p"] += 3; else if (gh < ga) A[p + "p"] += 3; else { H[p + "p"]++; A[p + "p"]++; }
      }
      var arr = ids.map(function (id) { var c = cur2[id]; c.tp = c.ap + c.cp + adj("T", c.id); c.tg = c.ag + c.cg; c.tc = c.ac + c.cc; return c; });
      var win = rankBy(arr, "c")[0].id, up = cur2[FOCUS].cp;
      out.win[win]++;
      var e = out.byPts[up] || (out.byPts[up] = { n: 0, w: 0 }); e.n++;
      if (win === FOCUS) {
        e.w++; out.champ++;
        var tr = rankBy(arr, "t"); if (tr[0].id === FOCUS || tr[1].id === FOCUS) out.direct++;
      }
    }
    return out;
  }



  var ALTITUDE = { "Huancayo": { m: 3259, txt: "Estadio IPD de Huancayo, a unos 3,259 m s. n. m. (otras notas hablan de unos 3,200 m). Es una altura exigente para quien llega desde Lima." } };
  function bajasDe(id) { return INJ && INJ.items ? INJ.items.filter(function (x) { return x.team === id; }) : null; }
  function bajasTxt(id) {
    var b = bajasDe(id);
    if (!b) return "sin datos";
    return b.length ? b.map(function (x) { return x.player.split(" ").slice(-1)[0]; }).join(", ") : "sin reportes";
  }
  function bajasLista(id) {
    var b = bajasDe(id), nm = esc(BY[id].short);
    if (!b) return '<li><b>' + nm + '</b><span>Sin datos de bajas todavía.</span></li>';
    if (!b.length) return '<li><b>' + nm + '</b><span>Sin bajas confirmadas en las fuentes consultadas.</span></li>';
    return b.map(function (x) {
      return "<li><b>" + esc(x.player) + " · " + esc(BY[id].short) + "</b><span>" + esc(SQ_STATUS[x.status] || "Lesionado") + " · " + esc(x.injury || "") + (x.return ? " · " + esc(x.return) : "") + (x.note ? ". " + esc(x.note) : "") + "</span></li>";
    }).join("");
  }
  function shortTxt(t, n) { t = String(t || ""); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : t; }
  /* Tarjetas del encabezado una vez cerrado el Clausura: solo lo que viene en la definición del título. */
  function kpisNacional(N) {
    var me = BY[FOCUS], inS = N.semi.indexOf(FOCUS) >= 0, isDir = N.direct.indexOf(FOCUS) >= 0, nu = semiNext();
    var rv = inS ? BY[N.semi[0] === FOCUS ? N.semi[1] : N.semi[0]] : null, cards = [];
    var news = (UNI && UNI.news || []).filter(function (n) { return n.category === "Fútbol masculino"; })[0] || (UNI && UNI.news && UNI.news[0]);
    function k(cls, label, v, d, btn) {
      return "<" + (btn ? 'button type="button"' : "div") + ' class="kpi' + cls + '"><small>' + label + '</small><div class="v">' + v + '</div><div class="d">' + d + "</div></" + (btn ? "button" : "div") + ">";
    }
    if (inS) {
      var home = nu ? nu.homeId === FOCUS : false, ida = semiIda(), leg = nu ? legOf(nu) : "";
      cards.push(k(" main", "Semifinal · " + (leg || "partido"), nu ? limaDay(nu.startsAt) : "Por confirmar", "vs " + esc(rv.short) + (nu ? " · " + (home ? "local" : "visita") + " · " + limaHour(nu.startsAt) : " · fecha por confirmar")));
      if (ida) {
        var altIda = ALTITUDE[ida.city];
        cards.push(k("", "Resultado de la ida", ida.homeScore + "-" + ida.awayScore, (ida.city ? esc(ida.city) + (altIda ? " (" + altIda.m.toLocaleString("en-US") + " m)" : "") : "") + (leg === "vuelta" ? " · " + globalTxt(ida).replace(/, se define en la vuelta$/, "") : "")));
      } else {
        var alt = nu && ALTITUDE[nu.city];
        cards.push(k("", "Altura del estadio", alt ? alt.m.toLocaleString("en-US") + "<i> m</i>" : "—", alt ? esc(nu.city) + " · s. n. m." : "Estadio en Lima"));
      }
      var bu = bajasDe(FOCUS);
      cards.push(k(" kpi-fin", "Bajas para la semifinal", bu ? bu.length + "<i> en la U</i>" : "—", esc(shortTxt(bajasTxt(FOCUS), 26)) + " · " + esc(rv.short) + ": " + esc(shortTxt(bajasTxt(rv.id), 18)), true));
      var h2h = D.fixtures.filter(function (f) { return f.hg != null && ((f.h === FOCUS && f.a === rv.id) || (f.a === FOCUS && f.h === rv.id)); }).sort(byWhen);
      if (ida && ida.homeId && ida.awayId) h2h.push({ h: ida.homeId, a: ida.awayId, hg: ida.homeScore, ag: ida.awayScore });
      var w = 0, e = 0, l = 0;
      h2h.forEach(function (f) { var gf = f.h === FOCUS ? f.hg : f.ag, gc = f.h === FOCUS ? f.ag : f.hg; if (gf > gc) w++; else if (gf === gc) e++; else l++; });
      var lf = h2h[h2h.length - 1];
      cards.push(k("", "Duelos 2026", w + "G " + e + "E " + l + "P", lf ? "Último: " + esc(BY[lf.h].short) + " " + lf.hg + "-" + lf.ag + " " + esc(BY[lf.a].short) : "Sin duelos previos"));
    } else {
      cards.push(k(" main", "Final · ida", N.semi.length ? "8<i> dic</i>" : "28<i> nov</i>", "Fecha tentativa"));
      cards.push(k(" kpi-fin", "Final · vuelta", N.semi.length ? "13<i> dic</i>" : "6<i> dic</i>", "Fecha tentativa · local: " + esc(BY[S.T[0].id].short), true));
      cards.push(k("", "Acumulado", S.pos.T[FOCUS] + "<i>º</i>", ptsOf(S.T, FOCUS) + " pts de la temporada regular"));
    }
    return cards.join("");
  }
  function limaDay(iso) { var p = limaParts(iso); return p.day + "<i> " + MONTHS[p.mo - 1] + "</i>"; }
  function limaHour(iso) { var p = limaParts(iso); return p.hh + ":" + p.mm; }
  function camNote() {
    return '<p class="note">Las fechas de los play-offs y la final son tentativas y varían según el medio (por ejemplo, la ida de la final directa aparece el 28 o el 29 de noviembre en algunos medios); se confirman al cierre del Clausura. En la final, el primero del acumulado es local en la vuelta. Fuentes: ' +
      '<a href="https://depor.com/futbol-peruano/descentralizado/liga-1-2026-fechas-confirmadas-definicion-como-se-jugarian-play-offs-semifinales-y-finales-tras-torneo-clausura-noticia/" target="_blank" rel="noopener noreferrer">Depor</a>, ' +
      '<a href="https://www.eldiez.com.pe/liga-1/liga-1-confirman-las-fechas-de-los-play-offs-y-las-finales-por-el-titulo-nacional-noticia/" target="_blank" rel="noopener noreferrer">El Diez</a>, ' +
      '<a href="https://rpp.pe/futbol/descentralizado/cuando-se-disputara-el-titulo-de-la-liga-1-2026-revisa-las-fechas-programadas-de-los-play-offs-y-las-finales-noticia-1714677" target="_blank" rel="noopener noreferrer">RPP</a> y ' +
      '<a href="https://libero.pe/futbol-peruano/liga-1/2026/10/26/liga-1-2026-fechas-de-semifinales-finales-definir-campeon-nacional-2414854" target="_blank" rel="noopener noreferrer">Líbero</a>.</p>';
  }
  function ptsOf(rows, id) { var r = rows.filter(function (x) { return x.id === id; })[0]; return r ? r.pts : 0; }
  /* Con el Clausura cerrado: quién va directo a la final y quién juega semifinal. */
  function nacional() {
    if (!S.A[0] || !S.C[0] || !S.T[1]) return null;
    if (!D.fixtures.filter(function (f) { return f.t === "C"; }).every(function (f) { return eff(f); })) return null;
    var ap = S.A[0].id, cl = S.C[0].id, top = [S.T[0].id, S.T[1].id], direct = [], semi = [];
    (ap === cl ? [ap] : [ap, cl]).forEach(function (id) { (top.indexOf(id) >= 0 ? direct : semi).push(id); });
    top.forEach(function (id) { if (id !== ap && id !== cl) semi.push(id); });
    if (direct.length === 2 || (direct.length === 1 && semi.length === 2)) return { ap: ap, cl: cl, direct: direct, semi: semi };
    return null;
  }
  function semiNext() {
    var nu = UNI && UNI.next;
    return nu && /semifinal/i.test(nu.stage || "") && (nu.homeId === FOCUS || nu.awayId === FOCUS) ? nu : null;
  }
  /* La etapa viene del calendario oficial ("Semifinal - Ida" / "Semifinal - Vuelta"); no se asume que lo próximo sea la ida. */
  function legOf(m) { return m && /vuelta/i.test(m.stage || "") ? "vuelta" : m && /\bida\b/i.test(m.stage || "") ? "ida" : ""; }
  function semiIda() {
    var l = (UNI && UNI.last || []).filter(function (m) {
      return m.finished && /semifinal/i.test(m.stage || "") && legOf(m) === "ida" && (m.homeId === FOCUS || m.awayId === FOCUS);
    });
    return l.length ? l[0] : null;
  }
  function globalTxt(m) {
    var fg = m.homeId === FOCUS ? m.homeScore : m.awayScore, rg = m.homeId === FOCUS ? m.awayScore : m.homeScore;
    return fg === rg ? "global igualado " + fg + "-" + rg + ", se define en la vuelta" : "global " + fg + "-" + rg + (fg > rg ? " a favor de la U" : " en contra de la U");
  }
  function idaTxt(m) { return BY[m.homeId].short + " " + m.homeScore + "-" + m.awayScore + " " + BY[m.awayId].short; }
  function roleTxt(id, N) {
    var r = [];
    if (id === N.ap) r.push("campeón del Apertura");
    if (id === N.cl) r.push("campeón del Clausura");
    r.push(S.pos.T[id] + "º del acumulado · " + ptsOf(S.T, id) + " pts");
    return r.join(" · ");
  }
  function renderCaminoNacional(box, N) {
    var me = BY[FOCUS], inSemi = N.semi.indexOf(FOCUS) >= 0, isDir = N.direct.indexOf(FOCUS) >= 0, nu = semiNext();
    var rival = inSemi ? BY[N.semi[0] === FOCUS ? N.semi[1] : N.semi[0]] : null;
    var localVuelta = BY[S.T[0].id].short, steps = [], home0 = nu ? nu.homeId === FOCUS : false;
    if (inSemi) {
      var ida = semiIda(), leg = nu ? legOf(nu) : "", home = nu ? nu.homeId === FOCUS : false;
      if (ida) steps.push(["Semifinal, ida (jugada): " + idaTxt(ida), fmtWhen(ida.startsAt) + (ida.venue ? " · " + ida.venue : "") + " · " + globalTxt(ida)]);
      steps.push(["Semifinal, " + (leg || "partido") + ": " + me.short + (nu ? (home ? " (local)" : " (visita)") : "") + " vs " + rival.short, nu ? fmtWhen(nu.startsAt) + (nu.venue ? " · " + nu.venue : "") : "Fecha por confirmar"]);
      if (!ida) steps.push(["Semifinal, vuelta" + (nu ? (home ? " (visita)" : " (local)") : ""), "3 o 4 de diciembre (fecha tentativa)"]);
      steps.push(["Final vs " + BY[N.direct[0]].name, "8 y 13 de diciembre (fechas tentativas) · local en la vuelta: " + localVuelta]);
    } else if (isDir) {
      steps.push(["Final, ida", N.semi.length ? "8 de diciembre (fecha tentativa)" : "28 de noviembre (fecha tentativa)"]);
      steps.push(["Final, vuelta", N.semi.length ? "13 de diciembre (fecha tentativa) · local: " + localVuelta : "6 de diciembre (fecha tentativa) · local: " + localVuelta]);
    }
    var need = inSemi ? "Para campeonar la U debe ganar la semifinal y la final." : isDir ? "Para campeonar la U debe ganar la final." : "La U no está en la definición del título nacional.";
    var c1 = '<article class="cam-card"><h3>Lo que falta</h3>' + (steps.length ? '<ul class="cam-list">' + steps.map(function (x) { return "<li><b>" + esc(x[0]) + "</b><span>" + esc(x[1]) + "</span></li>"; }).join("") + "</ul>" : "") + '<p class="note">El Clausura terminó con la fecha 17. ' + need + "</p></article>";
    var c2 = '<article class="cam-card"><h3>Quién define el título</h3><ul class="cam-list">' +
      N.direct.map(function (id) { return "<li><b>" + esc(BY[id].name) + "</b><span>Final directa · " + roleTxt(id, N) + "</span></li>"; }).join("") +
      (N.semi.length === 2 ? "<li><b>Semifinal: " + esc(BY[N.semi[0]].short) + " vs " + esc(BY[N.semi[1]].short) + "</b><span>" + esc(BY[N.semi[0]].short) + ": " + roleTxt(N.semi[0], N) + " · " + esc(BY[N.semi[1]].short) + ": " + roleTxt(N.semi[1], N) + "</span></li>" : "") +
      '</ul><p class="note">El ganador de la semifinal enfrenta en la final a quien pasó directo.</p></article>';
    var c3 = '<article class="cam-card"><h3>Acumulado: los cuatro primeros</h3><ul class="cam-list">' + S.T.slice(0, 4).map(function (r, i) {
      return "<li><b>" + (i + 1) + ". " + esc(BY[r.id].name) + "</b><span>" + r.pts + " pts · Apertura " + ptsOf(S.A, r.id) + " + Clausura " + ptsOf(S.C, r.id) + "</span></li>";
    }).join("") + '</ul><p class="note">Resultados oficiales de la temporada regular.</p></article>';
    var rows = N.semi.length
      ? [["Semifinal, ida", semiIda() ? fmtWhen(semiIda().startsAt) + " · " + idaTxt(semiIda()) : "28 o 29 de noviembre"], ["Semifinal, vuelta", nu && legOf(nu) === "vuelta" ? fmtWhen(nu.startsAt) : "3 o 4 de diciembre"], ["Final, ida", "8 de diciembre"], ["Final, vuelta", "13 de diciembre"]]
      : [["Final, ida", "28 de noviembre"], ["Final, vuelta", "6 de diciembre"]];
    var fin = '<div class="cam-final"><div><h3>¿Y la final del campeonato nacional?</h3>' +
      "<p>El Clausura terminó el 22 de noviembre. " + (N.semi.length ? esc(BY[N.direct[0]].name) + " pasó directo a la final por ser " + roleTxt(N.direct[0], N).replace(/ · .*$/, "") + " y estar entre los dos primeros del acumulado. " + esc(BY[N.semi[0]].short) + " y " + esc(BY[N.semi[1]].short) + " juegan la semifinal por el otro lugar." : "Los dos finalistas pasaron directo a la final.") + "</p>" +
      '<p class="cam-hl">' + esc(need) + "</p></div>" +
      '<table class="std compact"><thead><tr><th class="club">Fase</th><th class="club">Fechas tentativas</th></tr></thead><tbody>' +
      rows.map(function (x) { return '<tr><td class="club">' + x[0] + '</td><td class="club">' + x[1] + "</td></tr>"; }).join("") + "</tbody></table></div>";
    var alt = nu && ALTITUDE[nu.city], noticias = (UNI && UNI.news || []).filter(function (n) { return n.category === "Fútbol masculino"; }).slice(0, 3);
    var idaM = semiIda(), altIda = idaM && ALTITUDE[idaM.city];
    var f1 = '<article class="cam-card"><h3>Altura y viaje</h3><ul class="cam-list">' +
      (idaM ? "<li><b>Ida: " + esc(idaM.venue || "Estadio") + (idaM.city ? ", " + esc(idaM.city) : "") + "</b><span>" + fmtWhen(idaM.startsAt) + " · " + esc(idaTxt(idaM)) + (altIda ? " · " + altIda.m.toLocaleString("en-US") + " m s. n. m." : "") + "</span></li>" : "") +
      (nu ? "<li><b>" + (legOf(nu) === "vuelta" ? "Vuelta: " : "") + esc(nu.venue || "Estadio") + (nu.city ? ", " + esc(nu.city) : "") + "</b><span>" + fmtWhen(nu.startsAt) + (home0 ? " · la U juega de local" : " · la U juega de visita") + "</span></li>" : "") +
      (alt ? "<li><b>" + alt.m.toLocaleString("en-US") + " m s. n. m.</b><span>" + esc(alt.txt) + "</span></li>" : (idaM ? "" : "<li><b>Sin dato de altura</b><span>El estadio no tiene un dato de altura cargado.</span></li>")) +
      "</ul></article>";
    var f2 = '<article class="cam-card"><h3>Bajas y ausencias</h3><ul class="cam-list">' + bajasLista(FOCUS) + (rival ? bajasLista(rival.id) : "") + '</ul><p class="note">' +
      (INJ && INJ.source ? "Fuente: " + esc(INJ.source) + ". " : "") + (INJ && INJ.updated_at ? "Actualizado " + esc(fmtStamp(INJ.updated_at)) + "." : "") + " Suspensiones: ninguna reportada en las fuentes consultadas.</p></article>";
    var f3 = '<article class="cam-card"><h3>Noticias de la U</h3><ul class="cam-list">' + (noticias.length ? noticias.map(function (n) {
      return '<li><b><a href="' + esc(n.url) + '" target="_blank" rel="noopener noreferrer">' + esc(n.title) + "</a></b><span>" + esc(fmtDay(n.date)) + " · " + esc(shortTxt(n.summary, 110)) + "</span></li>";
    }).join("") : "<li><b>Sin novedades recientes</b><span></span></li>") + "</ul></article>";
    var hinchas = inSemi ? '<div class="cam-grid">' + f1 + f2 + f3 + "</div>" : "";
    box.innerHTML = '<div class="cam-head"><h2>Camino al título nacional</h2><p class="sub">El Clausura ya terminó. Esto es lo que falta para definir al campeón de la Liga 1 2026, con resultados oficiales.</p></div>' +
      '<div class="cam-grid">' + c1 + c2 + c3 + "</div>" + hinchas + fin + camNote();
  }

  /* ---------- rumbo a la próxima temporada (data/rumbo2027.json) ---------- */
  var RB_TIPO = { alta: "Alta", renovacion: "Renovación", salida: "Salida", pretemporada: "Pretemporada", resumen: "Resumen",
    general: "Novedad", liga1: "Liga 1", libertadores: "Libertadores" };
  function rbDay(s) { return !s ? "" : s.length > 10 ? fmtWhen(s).replace(/\s+\d{1,2}:\d{2}$/, "") : fmtDay(s); }
  function rbTags(it, oficial) {
    return '<span class="rb-tag rb-' + esc(it.type || "general") + '">' + esc(RB_TIPO[it.type] || "Novedad") + "</span>" +
      (oficial ? '<span class="rb-tag rb-of">Oficial</span>' : it.rumor && it.section === "mercado" ? '<span class="rb-tag rb-rumor">Rumor</span>' : "");
  }
  function rbList(items, max, oficial, vacio) {
    if (!items.length) return '<p class="note">' + vacio + "</p>";
    return '<ul class="cam-list rb-list">' + items.slice(0, max).map(function (it) {
      return '<li><b><a href="' + esc(it.url) + '" target="_blank" rel="noopener noreferrer">' + esc(it.title) + "</a></b><span>" +
        rbTags(it, oficial) + " " + esc(oficial ? "universitario.pe" : it.source || "") + " · " + esc(rbDay(it.date)) + "</span></li>";
    }).join("") + "</ul>";
  }
  function rbPrensa(sec) {
    var l = (RUMBO && RUMBO.prensa || []).filter(function (p) { return p.section === sec; });
    /* En Libertadores primero lo que menciona a la U; dentro de cada grupo, lo más reciente. */
    if (sec === "libertadores") l = l.filter(function (p) { return p.u; }).concat(l.filter(function (p) { return !p.u; }));
    return l;
  }
  function rbCount(type) { return (RUMBO && RUMBO.oficial || []).filter(function (n) { return n.type === type; }).length; }
  function kpisRumbo() {
    function k(cls, label, v, d, btn) {
      return "<" + (btn ? 'button type="button"' : "div") + ' class="kpi' + cls + '"><small>' + label + '</small><div class="v">' + v + '</div><div class="d">' + d + "</div></" + (btn ? "button" : "div") + ">";
    }
    if (!RUMBO) return k(" main", "Mercado " + NEXT_SEASON, "…", RUMBO_ERR ? "No se pudieron cargar las novedades" : "Cargando novedades") +
      k(" kpi-fin", "Rumbo a " + NEXT_SEASON, "Ver<i> todo</i>", "Mercado, Liga 1 y Libertadores", true);
    var of = RUMBO.oficial || [], last = of[0], semana = Date.now() - 7 * 864e5;
    var prensa = rbPrensa("mercado").filter(function (p) { return Date.parse(p.date) >= semana; });
    var rumores = prensa.filter(function (p) { return p.rumor; }).length;
    return k(" main", "Mercado " + NEXT_SEASON, rbCount("alta") + "<i> " + (rbCount("alta") === 1 ? "alta" : "altas") + "</i>",
        rbCount("renovacion") + (rbCount("renovacion") === 1 ? " renovación" : " renovaciones") + " · " + rbCount("salida") + (rbCount("salida") === 1 ? " salida" : " salidas") + " · anuncios oficiales") +
      k("", "Último anuncio oficial", last ? rbDay(last.date).replace(/^\S+\s/, "").replace(/ (\S+)$/, "<i> $1</i>") : "—", last ? esc(shortTxt(last.title, 70)) : "Sin anuncios todavía") +
      k("", "En la prensa", prensa.length + "<i> notas</i>", "Mercado de la U en los últimos 7 días · " + rumores + (rumores === 1 ? " rumor" : " rumores")) +
      k(" kpi-fin", "Rumbo a " + NEXT_SEASON, "Ver<i> todo</i>", "Mercado, Liga 1 y Copa Libertadores " + NEXT_SEASON, true);
  }
  function renderRumbo(box) {
    var head = '<div class="cam-head"><h2>Rumbo a ' + NEXT_SEASON + '</h2><p class="sub">Altas, renovaciones y salidas de la U, y lo que se sabe de la Liga 1 y la Copa Libertadores ' + NEXT_SEASON +
      ". Se actualiza cada dos horas.</p></div>";
    if (!RUMBO) { box.innerHTML = head + '<p class="note">' + (RUMBO_ERR ? "No se pudieron cargar las novedades. Vuelve a intentarlo en unos minutos." : "Cargando novedades…") + "</p>"; return; }
    var of = RUMBO.oficial || [];
    var c1 = '<article class="cam-card"><h3>Anuncios oficiales de la U</h3>' + rbList(of, 12, true, "El club todavía no anunció movimientos para " + NEXT_SEASON + ".") +
      '<p class="note">Solo lo publicado por el club en universitario.pe.</p></article>';
    var c2 = '<article class="cam-card"><h3>Mercado de la U en la prensa</h3>' + rbList(rbPrensa("mercado"), 12, false, "Sin notas recientes sobre el mercado de la U.") +
      '<p class="note">"Rumor" marca titulares en condicional o que hablan de interés, no de contratos firmados.</p></article>';
    var c3 = '<article class="cam-card"><h3>Copa Libertadores ' + NEXT_SEASON + "</h3>" + rbList(rbPrensa("libertadores"), 8, false, "Sin novedades recientes de la Copa Libertadores.") + "</article>";
    var c4 = '<article class="cam-card"><h3>Liga 1 ' + NEXT_SEASON + "</h3>" + rbList(rbPrensa("liga1"), 8, false, "Sin novedades recientes del torneo.") + "</article>";
    var caidas = Object.keys(RUMBO.estado || {}).filter(function (k) { return !RUMBO.estado[k].ok; });
    box.innerHTML = head + '<div class="cam-grid rb-grid">' + c1 + c2 + c3 + c4 + "</div>" +
      '<p class="note">' + esc(RUMBO.nota || "") + " Actualizado: " + esc(fmtStamp(RUMBO.generado)) + "." +
      (caidas.length ? " Sin respuesta en esta actualización (se conservan sus notas anteriores): " + esc(caidas.join(", ")) + "." : "") + "</p>";
  }
  function loadRumbo() {
    if (!window.fetch) { RUMBO_ERR = true; return; }
    fetch("data/rumbo" + NEXT_SEASON + ".json?v=" + Date.now(), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw Error(r.status); return r.json(); })
      .then(function (j) { RUMBO = j; }, function () { RUMBO_ERR = true; })
      .then(function () { renderHero(); renderCamino(); });
  }
  var campTimer = null;
  function scheduleCamino() { clearTimeout(campTimer); campTimer = setTimeout(renderCamino, 120); }
  function simPct(v) { var p = v / SIMS * 100; return p === 0 ? "0%" : p < 1 ? "<1%" : p > 99 ? ">99%" : Math.round(p) + "%"; }
  function renderCamino() {
    var box = $("#camino"); if (!box) return;
    if (OFF) { renderRumbo(box); return; }
    var N = nacional(); if (N) { renderCaminoNacional(box, N); return; }
    var R = simCamino(), me = BY[FOCUS], mine = S.C.filter(function (r) { return r.id === FOCUS; })[0];
    var kp = $("#kProb"); if (kp) kp.innerHTML = (R.champ === 0 ? "0" : R.champ / SIMS * 100 < 1 ? "<1" : Math.round(R.champ / SIMS * 100)) + "<i>%</i>";
    var pend = D.fixtures.filter(function (f) { return f.t === "C" && (f.h === FOCUS || f.a === FOCUS) && !eff(f); }).sort(byWhen);
    var maxGain = pend.length * 3, apCh = S.A[0] ? BY[S.A[0].id] : null;
    var rows = Object.keys(R.byPts).map(Number).sort(function (a, b) { return b - a; }).map(function (pts) {
      var e = R.byPts[pts], pr = e.n ? e.w / e.n * 100 : 0, gain = pts - mine.pts;
      var lbl = gain === maxGain && maxGain ? "Ganando los " + pend.length : gain === 0 ? "Sin sumar" : "Sumando " + gain + " de " + maxGain;
      return { pts: pts, lbl: lbl, pr: pr, share: e.n / SIMS * 100 };
    }).filter(function (r) { return r.share >= 0.5; });
    var firstOk = rows.slice().reverse().filter(function (r) { return r.pr >= 50; })[0];
    var rivals = S.C.filter(function (r) { return r.id !== FOCUS; }).map(function (r) { return { r: r, max: r.pts + 3 * clPending(r.id), w: R.win[r.id] }; })
      .sort(function (x, y) { return y.w - x.w || y.max - x.max; }).slice(0, 4);
    var h = '<div class="cam-head"><h2>Camino al título del Clausura</h2><p class="sub">Lo que le falta a la U para campeonar y qué pasa después. Por defecto usa solo resultados oficiales; si escribes marcadores en la Calculadora, se recalcula con ellos.</p></div>' +
      '<div class="cam-grid"><article class="cam-card"><h3>Lo que falta</h3>' +
      (pend.length ? '<ul class="cam-list">' + pend.map(function (f) {
        var home = f.h === FOCUS, rv = BY[home ? f.a : f.h];
        return "<li><b>" + me.short + " vs " + rv.short.replace(/^U\. de Deportes/, "U") + (home ? " (local)" : " (visita)") + "</b><span>" + (f.date ? fmtDay(f.date, f.time) : "Por programar") + " · fecha " + f.f + "</span></li>";
      }).join("") + "</ul><p class=\"note\">Quedan " + maxGain + " puntos en juego: con todo ganado la U llegaría a " + (mine.pts + maxGain) + ".</p>" : '<p class="note">La U ya jugó todos sus partidos del Clausura.</p>') + "</article>" +
      '<article class="cam-card"><h3>Escenarios para campeonar</h3>' +
      (rows.length ? '<div class="cam-sc">' + rows.map(function (r) {
        return '<div class="cam-row' + (r.pr >= 50 ? " ok" : "") + '"><span class="cam-l">' + esc(r.lbl) + '<small>' + r.pts + " pts</small></span><span class=\"cam-bar\"><i style=\"width:" + r.pr + "%\"></i></span><b>" + (r.pr < 1 && r.pr > 0 ? "<1" : Math.round(r.pr)) + "%</b></div>";
      }).join("") + "</div>" : "") +
      '<p class="note">' + (firstOk ? "Con " + firstOk.pts + " pts la U ya campeona en la mayoría de los escenarios simulados." : "Ningún resultado de la U alcanza por sí solo para campeonar en la mayoría de los escenarios.") + " Cada barra es la probabilidad de ser campeón si la U termina con esos puntos.</p></article>" +
      '<article class="cam-card"><h3>Quién puede quitarnos el título</h3><ul class="cam-list">' + rivals.map(function (x) {
        return "<li><b>" + esc(BY[x.r.id].name) + "</b><span>" + x.r.pts + " pts hoy · máximo " + x.max + " · campeón en " + simPct(x.w) + "</span></li>";
      }).join("") + '</ul><p class="note">Probabilidades de simulación a partir de la fuerza de cada club; no son una predicción oficial.</p></article></div>' +
      '<div class="cam-final"><div><h3>¿Y la final del campeonato nacional?</h3>' +
      '<p>Al terminar el Clausura (el 22 de noviembre) se define el campeón nacional. Juegan los campeones del Apertura (' + (apCh ? esc(apCh.name) : "Apertura") + ") y del Clausura, más los dos mejores del acumulado. Si un campeón de torneo corto está entre los dos primeros del acumulado, pasa directo a la final.</p>" +
      '<p class="cam-hl">Si la U gana el Clausura y termina entre los dos primeros del acumulado, pasa directo a la final: probabilidad actual <b>' + simPct(R.direct) + "</b>.</p></div>" +
      '<table class="std compact"><thead><tr><th class="club">Fase</th><th class="club">Fechas tentativas</th></tr></thead><tbody>' +
      '<tr><td class="club">Final directa, ida</td><td class="club">28 de noviembre</td></tr><tr><td class="club">Final directa, vuelta</td><td class="club">6 de diciembre</td></tr>' +
      '<tr><td class="club">Semifinales, ida</td><td class="club">28 o 29 de noviembre</td></tr><tr><td class="club">Semifinales, vuelta</td><td class="club">3 o 4 de diciembre</td></tr>' +
      '<tr><td class="club">Final tras semifinales</td><td class="club">8 y 13 de diciembre</td></tr></tbody></table></div>' +
      camNote();
    box.innerHTML = h;
  }

  function renderLegend() {
    $$(".zone-legend").forEach(function (el) { el.innerHTML = legendHtml(); });
  }

  /* ---------- calculadora ---------- */
  var cur = { t: null, f: null };
  function defaultFecha() {
    var t = "C", f = NF;
    var pend = D.fixtures.filter(function (x) { return x.t === "C" && x.hg == null; });
    if (pend.length) f = Math.min.apply(null, pend.map(function (x) { return x.f; }));
    else { var pa = D.fixtures.filter(function (x) { return x.t === "A" && x.hg == null; }); if (pa.length) { t = "A"; f = Math.min.apply(null, pa.map(function (x) { return x.f; })); } }
    return { t: t, f: f };
  }
  function fillFechaSel() {
    var sel = $("#fechaSel"), h = "";
    for (var n = 1; n <= NF; n++) {
      var fx = D.fixtures.filter(function (x) { return x.t === cur.t && x.f === n; });
      var played = fx.filter(function (x) { return x.hg != null; }).length;
      h += '<option value="' + n + '"' + (n === cur.f ? " selected" : "") + ">Fecha " + n + (played === fx.length ? " (jugada)" : played ? " (en juego)" : "") + "</option>";
    }
    sel.innerHTML = h;
  }
  function tagFor(f) {
    if (f.hg != null) return '<span class="tag played">Jugado</span>';
    return preds[fkey(f)] ? '<span class="tag pred">Pronóstico</span>' : '<span class="tag open">Pendiente</span>';
  }
  function stp(i, s, name, val) {
    return '<div class="stp"><button type="button" class="stp-b" data-i="' + i + '" data-s="' + s + '" data-d="1" aria-label="Sumar un gol a ' + esc(name) + '">+</button>' +
      '<input inputmode="numeric" type="number" min="0" max="20" aria-label="Goles ' + esc(name) + '" data-i="' + i + '" data-s="' + s + '" value="' + val + '">' +
      '<button type="button" class="stp-b" data-i="' + i + '" data-s="' + s + '" data-d="-1" aria-label="Restar un gol a ' + esc(name) + '">\u2212</button></div>';
  }
  function renderFixtures() {
    var list = D.fixtures.filter(function (x) { return x.t === cur.t && x.f === cur.f; });
    $("#fixtures").innerHTML = list.map(function (f, i) {
      var H = BY[f.h], A = BY[f.a], p = preds[fkey(f)];
      var mid = f.hg != null
        ? '<div class="score"><span class="fin">' + f.hg + '</span><span class="dash">-</span><span class="fin">' + f.ag + "</span></div>"
        : '<div class="score">' + stp(i, "h", H.name, p ? p[0] : "") + '<span class="dash">-</span>' + stp(i, "a", A.name, p ? p[1] : "") + "</div>";
      return '<article class="fx' + (f.h === FOCUS || f.a === FOCUS ? " me" : "") + '" data-i="' + i + '"><div class="fx-row">' +
        '<div class="fx-t">' + badge(H) + '<span class="n">' + H.short + "</span></div>" + mid +
        '<div class="fx-t away"><span class="n">' + A.short + "</span>" + badge(A) + "</div></div>" +
        '<div class="fx-foot"><span>' + LABEL[f.t] + " · fecha " + f.f + (f.date ? " · " + fmtDay(f.date, f.time) : "") + "</span>" + tagFor(f) + "</div></article>";
    }).join("");
    $$("#fixtures input").forEach(function (inp) { inp.addEventListener("input", onScore); });
    $$("#fixtures .stp-b").forEach(function (b) {
      b.addEventListener("click", function () {
        var card = b.closest(".fx"), hi = $('input[data-s="h"]', card), ai = $('input[data-s="a"]', card);
        var mine = b.dataset.s === "h" ? hi : ai, other = b.dataset.s === "h" ? ai : hi, d = +b.dataset.d;
        var v = Math.max(0, Math.min(20, (mine.value === "" ? 0 : +mine.value) + d));
        mine.value = v; if (other.value === "") other.value = 0;
        try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) { /* sin vibración */ }
        mine.dispatchEvent(new Event("input", { bubbles: true }));
      });
    });
  }
  function onScore(e) {
    var inp = e.target, card = inp.closest(".fx"), i = +card.dataset.i;
    var f = D.fixtures.filter(function (x) { return x.t === cur.t && x.f === cur.f; })[i];
    var h = $('input[data-s="h"]', card).value, a = $('input[data-s="a"]', card).value;
    var pkey = fkey(f), had = !!preds[pkey];
    if (h !== "" && a !== "" && +h >= 0 && +a >= 0) preds[pkey] = [Math.floor(+h), Math.floor(+a)];
    else delete preds[pkey];
    if (preds[pkey]) predsOn = true;
    savePreds();
    $(".fx-foot .tag", card).outerHTML = tagFor(f);
    renderAll(true);
    L1.emit("pred", { f: f, key: pkey, val: preds[pkey] || null, isNew: !had && !!preds[pkey] });
  }
  function pois(l) { var L = Math.exp(-l), k = 0, p = 1; do { k++; p *= Math.random(); } while (p > L); return k - 1; }
  function lambdas(f) {
    var d = (BY[f.h].power - BY[f.a].power) / 60;
    return [1.3 * Math.exp(d) * 1.08, 1.0 * Math.exp(-d)];
  }
  function randomize(list) {
    var made = [];
    list.forEach(function (f) {
      if (f.hg != null) return;
      var l = lambdas(f), k = fkey(f);
      made.push({ f: f, key: k, had: !!preds[k] });
      preds[k] = [pois(l[0]), pois(l[1])]; predsOn = true;
    });
    savePreds(); renderFixtures(); renderAll(true);
    made.forEach(function (m) { L1.emit("pred", { f: m.f, key: m.key, val: preds[m.key], isNew: !m.had }); });
    L1.emit("random", {});
  }

  /* ---------- evolución ---------- */
  var PALETTE = ["#1B3A8C", "#2B9FD8", "#E5A800", "#2E7D32", "#7B3FA0", "#E67E22", "#00897B", "#6D4C41", "#D81B60", "#546E7A", "#8E24AA", "#43A047", "#F4511E", "#3949AB", "#00ACC1", "#7CB342", "#C0CA33"];
  var chart = null, shown = null;
  function colorOf(id) {
    if (id === FOCUS) return "#8B0A1A";
    var others = TEAMS.filter(function (t) { return t.id !== FOCUS; });
    for (var i = 0; i < others.length; i++) if (others[i].id === id) return PALETTE[i % PALETTE.length];
    return "#888";
  }
  function initChips() {
    if (!shown) shown = [FOCUS].concat(S.T.filter(function (r) { return r.id !== FOCUS; }).slice(0, 3).map(function (r) { return r.id; }));
    $("#teamChips").innerHTML = TEAMS.map(function (t) {
      return '<button type="button" class="chip" data-id="' + t.id + '" aria-pressed="' + (shown.indexOf(t.id) >= 0) + '"><i style="background:' + colorOf(t.id) + '"></i>' + t.short + "</button>";
    }).join("");
    $$("#teamChips .chip").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.dataset.id, k = shown.indexOf(id);
        if (k >= 0) shown.splice(k, 1); else shown.push(id);
        b.setAttribute("aria-pressed", String(k < 0));
        renderChart();
      });
    });
  }
  function renderMatrix() {
    var cum = cumulative();
    var head = "<thead><tr>" + th("Club", "club");
    for (var n = 1; n <= 2 * NF; n++) head += thFecha(n);
    head += "</tr></thead>";
    var body = S.T.map(function (r) {
      var tds = cum[r.id].map(function (v, i) {
        return "<td class='" + (i === NF ? "cut " : "") + (v == null ? "na" : "") + "'>" + (v == null ? "·" : v) + "</td>";
      }).join("");
      return '<tr class="' + (r.id === FOCUS ? "me" : "") + '"><td class="club">' + teamCell(BY[r.id]) + "</td>" + tds + "</tr>";
    }).join("");
    $("#tbl-matrix").innerHTML = head + "<tbody>" + body + "</tbody>";
  }
  function renderChart() {
    if (!window.Chart) return;
    var cum = cumulative();
    var cs = getComputedStyle(document.documentElement);
    var ink = cs.getPropertyValue("--ink").trim() || "#222", line = cs.getPropertyValue("--line").trim() || "#ddd";
    var labels = [];
    for (var n = 1; n <= 2 * NF; n++) labels.push(n <= NF ? "A" + n : "C" + (n - NF));
    var ds = shown.map(function (id) {
      var me = id === FOCUS;
      return { label: BY[id].short, data: cum[id], borderColor: colorOf(id), backgroundColor: colorOf(id), borderWidth: me ? 4 : 2, pointRadius: me ? 3 : 0, pointHoverRadius: 5, tension: .25, spanGaps: false, order: me ? 0 : 1 };
    });
    if (chart) chart.destroy();
    chart = new Chart($("#evoChart"), {
      type: "line",
      data: { labels: labels, datasets: ds },
      options: {
        responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
        plugins: { legend: { labels: { color: ink, usePointStyle: true } }, tooltip: { itemSort: function (a, b) { return (b.parsed.y || 0) - (a.parsed.y || 0); } } },
        scales: {
          x: { ticks: { color: ink, maxTicksLimit: 17 }, grid: { color: line }, title: { display: true, text: "Fecha (A: Apertura · C: Clausura)", color: ink } },
          y: { beginAtZero: true, ticks: { color: ink }, grid: { color: line }, title: { display: true, text: "Puntos acumulados", color: ink } }
        }
      }
    });
  }

  /* ---------- pronósticos (Monte Carlo) ---------- */
  var SIMS = 4000;
  function simulate() {
    var pending = D.fixtures.filter(function (f) { return !eff(f); });
    var base = {}, ids = TEAMS.map(function (t) { return t.id; });
    ids.forEach(function (id) { base[id] = { a: [adj("A", id), 0, 0], c: [adj("C", id), 0, 0] }; }); /* pts, gf, gc */
    D.fixtures.forEach(function (f) {
      var r = eff(f); if (!r) return;
      var k = f.t === "A" ? "a" : "c", H = base[f.h][k], A = base[f.a][k];
      H[1] += r.h; H[2] += r.a; A[1] += r.a; A[2] += r.h;
      if (r.h > r.a) H[0] += 3; else if (r.h < r.a) A[0] += 3; else { H[0]++; A[0]++; }
    });
    var lam = pending.map(lambdas);
    var n = ids.length, z = D.zones;
    var acc = {};
    ids.forEach(function (id) { acc[id] = { la: 0, lc: 0, lib: 0, sud: 0, des: 0, pts: 0 }; });
    function rank(arr, key) {
      return arr.slice().sort(function (x, y) { return y[key + "p"] - x[key + "p"] || (y[key + "g"] - y[key + "c"]) - (x[key + "g"] - x[key + "c"]) || y[key + "g"] - x[key + "g"]; });
    }
    for (var s = 0; s < SIMS; s++) {
      var cur2 = {};
      ids.forEach(function (id) { var b = base[id]; cur2[id] = { id: id, ap: b.a[0], ag: b.a[1], ac: b.a[2], cp: b.c[0], cg: b.c[1], cc: b.c[2] }; });
      for (var i = 0; i < pending.length; i++) {
        var f = pending[i], gh = pois(lam[i][0]), ga = pois(lam[i][1]);
        var H = cur2[f.h], A = cur2[f.a], p = f.t === "A" ? "a" : "c";
        H[p + "g"] += gh; H[p + "c"] += ga; A[p + "g"] += ga; A[p + "c"] += gh;
        if (gh > ga) H[p + "p"] += 3; else if (gh < ga) A[p + "p"] += 3; else { H[p + "p"]++; A[p + "p"]++; }
      }
      var arr = ids.map(function (id) { var c = cur2[id]; c.tp = c.ap + c.cp + adj("T", c.id); c.tg = c.ag + c.cg; c.tc = c.ac + c.cc; return c; });
      acc[rank(arr, "a")[0].id].la++;
      acc[rank(arr, "c")[0].id].lc++;
      rank(arr, "t").forEach(function (c, pos) {
        var a = acc[c.id]; a.pts += c.tp;
        if (pos < z.libertadores) a.lib++; else if (pos < z.libertadores + z.sudamericana) a.sud++;
        if (pos >= n - z.descenso) a.des++;
      });
    }
    return { acc: acc, pending: pending.length };
  }
  function pct(v) { return (v / SIMS * 100); }
  function probCell(v, cls) {
    var p = pct(v);
    var txt = p === 0 ? "0%" : p < 1 ? "<1%" : p > 99 ? ">99%" : Math.round(p) + "%";
    return '<td><div class="prob"><b>' + txt + '</b><span class="bar ' + cls + '"><i style="width:' + p + '%"></i></span></div></td>';
  }
  function renderPro() {
    var res = simulate();
    $("#simInfo").textContent = res.pending + " partidos por simular · " + SIMS.toLocaleString("es-PE") + " escenarios.";
    var rows = S.T.map(function (r) { return { r: r, a: res.acc[r.id] }; });
    rows.sort(function (x, y) { return y.a.pts - x.a.pts; });
    var head = "<thead><tr>" + th("#") + th("Club", "club") + th("Acum. hoy") + th("Acum. proyectado", "acumh") + th("Líder Apertura") + th("Líder Clausura") + th("Libertadores") + th("Sudamericana") + th("Descenso") + "</tr></thead>";
    var body = rows.map(function (x, i) {
      return '<tr class="' + (x.r.id === FOCUS ? "me" : "") + '"><td class="pos"><span class="n">' + (i + 1) + '</span></td><td class="club">' + teamCell(BY[x.r.id]) + "</td><td class='pts'>" + x.r.pts + "</td><td class='acum'><div class='acum-in'><b>" + (x.a.pts / SIMS).toFixed(1) + "</b></div></td>" +
        probCell(x.a.la, "b") + probCell(x.a.lc, "b") + probCell(x.a.lib, "g") + probCell(x.a.sud, "b") + probCell(x.a.des, "r") + "</tr>";
    }).join("");
    $("#tbl-pro").innerHTML = head + "<tbody>" + body + "</tbody>";
  }

  /* ---------- La U hoy (noticias y calendario de universitario.pe) ---------- */
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function fmtNewsDate(iso) {
    var p = (iso || "").split("-");
    return p.length === 3 ? +p[2] + " " + MONTHS[+p[1] - 1] + " " + p[0] : "";
  }
  function resultChip(m) {
    var home = m.homeId === FOCUS, mine = home ? m.homeScore : m.awayScore, his = home ? m.awayScore : m.homeScore;
    var k = mine > his ? "W" : mine === his ? "D" : "L";
    var rival = BY[home ? m.awayId : m.homeId];
    return '<li><i class="' + k + '">' + ({ W: "G", D: "E", L: "P" })[k] + '</i><span class="rs-stage">' + esc((m.stage || "").replace(" — ", " · ")) + "</span>" +
      '<span class="rs-vs">' + (home ? "U" : esc(rival ? rival.short : m.home)) + " <b>" + m.homeScore + " - " + m.awayScore + "</b> " + (home ? esc(rival ? rival.short : m.away) : "U") + "</span></li>";
  }
  var LIGA_MARK = '<svg viewBox="0 0 40 40" width="34" height="34"><circle cx="20" cy="20" r="18" fill="#D91E36"/><path d="M6 24c8-9 20-12 28-6-8-1-17 2-28 6Z" fill="#fff"/><path d="M8 29c8-5 17-7 25-4-8-1-15 0-25 4Z" fill="#fff" opacity=".8"/></svg>';
  function limaParts(iso) {
    var d = new Date(new Date(iso).getTime() - 5 * 3600000);
    return { d: d, wd: ["DOM", "LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB"][d.getUTCDay()], day: d.getUTCDate(), mo: d.getUTCMonth() + 1,
      hh: ("0" + d.getUTCHours()).slice(-2), mm: ("0" + d.getUTCMinutes()).slice(-2) };
  }
  function fmtWhenShort(iso) { var p = limaParts(iso); return p.wd + " " + ("0" + p.day).slice(-2) + "/" + ("0" + p.mo).slice(-2); }
  function fmtHour(iso) { var p = limaParts(iso); return p.hh + ":" + p.mm; }
  function cdParts(iso) {
    var ms = Math.max(0, new Date(iso).getTime() - Date.now()), s = Math.floor(ms / 1000);
    return { ms: ms, v: [Math.floor(s / 86400), Math.floor(s % 86400 / 3600), Math.floor(s % 3600 / 60), s % 60] };
  }
  function pad2(n) { return ("0" + n).slice(-2); }
  function cdHtml(iso) {
    var labels = ["Días", "Hrs", "Min", "Seg"], c = cdParts(iso);
    return '<div class="cd" data-cd="' + esc(iso) + '" role="timer" aria-label="Cuenta regresiva al partido">' + labels.map(function (l, i) {
      return (i ? '<em>:</em>' : "") + "<div><b>" + pad2(c.v[i]) + "</b><i>" + l + "</i></div>";
    }).join("") + "</div>";
  }
  function tickCd() {
    var els = document.querySelectorAll("[data-cd]");
    for (var i = 0; i < els.length; i++) {
      var c = cdParts(els[i].getAttribute("data-cd")), bs = els[i].querySelectorAll("b");
      for (var k = 0; k < bs.length && k < 4; k++) { var v = pad2(c.v[k]); if (bs[k].textContent !== v) bs[k].textContent = v; }
    }
    var tx = document.querySelectorAll("[data-cd-txt]");
    for (var j = 0; j < tx.length; j++) {
      var q = cdParts(tx[j].getAttribute("data-cd-txt"));
      tx[j].textContent = q.ms <= 0 ? "Hoy se juega" : "Faltan " + (q.v[0] ? q.v[0] + " d " : "") + q.v[1] + " h " + pad2(q.v[2]) + " min";
    }
  }
  setInterval(tickCd, 1000);
  function renderUni() {
    if (!UNI) return;
    var h = "", n = UNI.next, me = BY[FOCUS];
    if (n && n.homeId && n.awayId) {
      var H = BY[n.homeId], A = BY[n.awayId];
      var st = (n.stage || "").split(" — ");
      h += '<article class="next-card" aria-label="Próximo partido de la U">' +
        '<p class="nx-title">Próximo partido</p>' + cdHtml(n.startsAt) +
        '<div class="nx-glass"><span class="nx-liga" aria-hidden="true">' + LIGA_MARK + '</span>' +
        '<p class="nx-comp">' + esc(n.competition || "Liga 1") + "</p>" +
        '<p class="nx-stage">' + esc(st[0] || "") + (st[1] ? " \u2014 " + esc(st[1]) : "") + "</p>" +
        '<div class="nx-row"><div class="nx-team">' + (H ? badge(H) : "") + '<span class="sr-only">' + esc(H ? H.short : n.home) + '</span></div><div class="nx-vs">VS</div>' +
        '<div class="nx-team">' + (A ? badge(A) : "") + '<span class="sr-only">' + esc(A ? A.short : n.away) + "</span></div></div>" +
        '<p class="nx-venue"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg> ' +
        esc(n.venue || "") + (n.city ? " - " + esc(n.city) : "") + "</p>" +
        '<p class="nx-when"><b>' + esc(fmtWhenShort(n.startsAt)) + "</b> <span>" + esc(fmtHour(n.startsAt)) + " hora de Lima</span></p></div></article>";
    }
    if (UNI.last && UNI.last.length) {
      h += '<article class="last-card"><p class="nc-eyebrow">Últimos resultados</p><ul class="rs">' + UNI.last.map(resultChip).join("") + "</ul></article>";
    }
    var news = (UNI.news || []).map(function (x, i) {
      return '<a class="news' + (i === 0 ? " big" : "") + '" href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">' +
        (x.image ? '<span class="news-img"><img src="' + esc(x.image) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></span>' : "") +
        '<span class="news-body"><span class="news-meta"><b>' + esc(x.category || "Club") + "</b> · " + esc(fmtNewsDate(x.date)) + "</span>" +
        '<span class="news-title">' + esc(x.title) + "</span>" + (x.summary ? '<span class="news-sum">' + esc(x.summary) + "</span>" : "") +
        '<span class="news-go">Leer en universitario.pe</span></span></a>';
    }).join("");
    $("#uniBox").innerHTML = '<div class="uni-top">' + h + '</div><h3 class="mt">Noticias del club</h3><div class="news-grid">' + news + "</div>" +
      '<p class="note">Contenido de <a href="https://universitario.pe" target="_blank" rel="noopener noreferrer">universitario.pe</a>, sitio oficial del club. Se actualiza todos los días hacia las 8:00 a. m. (hora de Lima).</p>';
    $("#t-uni").hidden = false;
    tickCd();
  }

  /* ---------- mercado de pases de la temporada siguiente ---------- */
  /* Desde el día siguiente a la final del campeonato nacional la portada deja de mostrar la temporada en curso
     y pasa a mostrar el mercado de pases (data/mercado.json, que genera scripts/fetch_liga1_mercado.py). */
  var SEASON_END = Date.parse("2026-12-14T00:00:00-05:00");
  var OFFSEASON = OFF || Date.now() >= SEASON_END;
  var MERC = null, mercClub = FOCUS, mercType = "all", mercOfficial = false;
  var MERC_EXTRA = {
    USM: { id: "USM", name: "Universidad San Martín", short: "San Martín", c1: "#3A3A3A", c2: "#FFFFFF" },
    MAN: { id: "MAN", name: "Carlos A. Mannucci", short: "Mannucci", c1: "#3A3A3A", c2: "#FFFFFF" }
  };
  var MERC_TYPES = [["altas", "Altas", "llegan"], ["bajas", "Bajas", "se van"], ["renovaciones", "Renovaciones", "se quedan"]];
  var MERC_STATUS = { oficial: ["Oficial", "Anunciado por el club"], reportado: ["Reportado", "Informado por la prensa; el club aún no lo anuncia"], prensa: ["Prensa", "Detectado en titulares de dos o más medios"] };
  function mTeam(id) { return BY[id] || MERC_EXTRA[id] || { id: id, name: id, short: id, c1: "#3A3A3A", c2: "#FFFFFF" }; }
  function fmtDMY(iso) { var p = (iso || "").slice(0, 10).split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : ""; }
  function mClub(id) { return MERC && MERC.clubs.filter(function (c) { return c.id === id; })[0]; }
  function mCount(c, k, onlyOfficial) { return (c[k] || []).filter(function (m) { return !onlyOfficial || m.status === "oficial"; }).length; }
  function loadMercado() {
    if (!window.fetch) return;
    fetch("data/mercado.json?v=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (j) {
        if (!j || !j.clubs || !j.clubs.length) return;
        MERC = j;
        $("#t-merc").hidden = false;
        if (OFFSEASON) renderHero();
        if (view === "merc") renderMerc();
      });
  }
  function heroMercado() {
    var me = mTeam(FOCUS), c = mClub(FOCUS);
    $(".hero .eyebrow").textContent = "Pretemporada · Liga 1 " + ((MERC && MERC.season) || D.season + 1);
    $(".hero h1").innerHTML = "<span>Liga 1</span> <em>" + ((MERC && MERC.season) || D.season + 1) + "</em>";
    $(".hero .lead").textContent = "Mercado de pases: quién llega, quién se va y quién renueva en cada club de cara al próximo campeonato.";
    var st = (MERC && MERC.start) || {};
    $("#nextMatch").innerHTML = "<div>" + badge(me) + "</div><div><small>" + esc(st.label || "Inicio del Apertura") + "</small><b>" + esc(st.value || "Por confirmar") + "</b>" +
      (st.note ? "<small>" + esc(st.note) + "</small>" : "") + "</div>";
    if (!c) {
      $("#kpis").innerHTML = ["Altas de la U", "Bajas de la U", "Renovaciones", "Movimientos en la liga"].map(function (t, i) {
        return '<div class="kpi' + (i ? "" : " main") + '"><small>' + t + '</small><div class="v">…</div><div class="d">Cargando el mercado de pases</div></div>';
      }).join("");
      return;
    }
    function names(k) {
      var l = c[k] || [];
      return l.length ? l.slice(0, 3).map(function (m) { return esc(m.player); }).join(", ") + (l.length > 3 ? " y " + (l.length - 3) + " más" : "") : "Sin movimientos aún";
    }
    var tot = 0, clubs = 0;
    MERC.clubs.forEach(function (x) { var n = mCount(x, "altas") + mCount(x, "bajas") + mCount(x, "renovaciones"); tot += n; if (n) clubs++; });
    $("#kpis").innerHTML =
      '<button type="button" class="kpi main kpi-merc" data-mt="altas"><small>Altas de la U</small><div class="v">' + mCount(c, "altas") + '<i> llegan</i></div><div class="d">' + names("altas") + "</div></button>" +
      '<button type="button" class="kpi kpi-merc" data-mt="bajas"><small>Bajas de la U</small><div class="v">' + mCount(c, "bajas") + '<i> se van</i></div><div class="d">' + names("bajas") + "</div></button>" +
      '<button type="button" class="kpi kpi-merc" data-mt="renovaciones"><small>Renovaciones de la U</small><div class="v">' + mCount(c, "renovaciones") + '<i> se quedan</i></div><div class="d">' + names("renovaciones") + "</div></button>" +
      '<button type="button" class="kpi kpi-merc" data-mt="all" data-mc="__liga"><small>Movimientos en la liga</small><div class="v">' + tot + '<i> en ' + clubs + ' clubes</i></div><div class="d">Actualizado el ' + fmtDMY(MERC.updated_at) + "</div></button>";
    $$(".kpi-merc", $("#kpis")).forEach(function (b) {
      b.addEventListener("click", function () {
        mercType = b.dataset.mt; mercClub = b.dataset.mc ? mercClub : FOCUS;
        show("merc");
        var el = b.dataset.mc ? $("#mercLeague") : $("#mercBox");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }
  function mercItem(m) {
    var st = MERC_STATUS[m.status] || MERC_STATUS.prensa;
    var src = (m.sources || []).slice(0, 3).map(function (s) {
      return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(s.title) + '">' + esc(s.outlet || "Fuente") + "</a>";
    }).join(" · ");
    return '<li class="mv"><div class="mv-top"><b>' + esc(m.player) + '</b><span class="mv-st mv-' + esc(m.status || "prensa") + '" title="' + esc(st[1]) + '">' + st[0] + "</span></div>" +
      (m.detail ? '<p class="mv-d">' + esc(m.detail) + "</p>" : "") +
      '<p class="mv-src">' + (m.date ? "<time>" + fmtDMY(m.date) + "</time> · " : "") + src + "</p></li>";
  }
  function renderMerc() {
    var box = $("#mercBox");
    if (!box) return;
    if (!MERC) { box.innerHTML = '<p class="note">Cargando el mercado de pases…</p>'; return; }
    var c = mClub(mercClub) || MERC.clubs[0], t = mTeam(c.id);
    var order = MERC.clubs.slice().sort(function (a, b) { return a.id === FOCUS ? -1 : b.id === FOCUS ? 1 : mTeam(a.id).short.localeCompare(mTeam(b.id).short, "es"); });
    var h = '<div class="merc-status"><p>' + esc(MERC.status_note) + "</p>" +
      ((MERC.status_sources || []).length ? '<p class="note">Fuentes: ' + MERC.status_sources.map(function (s) {
        return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.outlet) + "</a>";
      }).join(" · ") + "</p>" : "") + "</div>";
    h += '<div class="merc-clubs" role="group" aria-label="Elegir club">' + order.map(function (x) {
      var tm = mTeam(x.id), n = mCount(x, "altas") + mCount(x, "bajas") + mCount(x, "renovaciones");
      return '<button type="button" class="merc-club" data-c="' + x.id + '" aria-pressed="' + (x.id === c.id) + '" title="' + esc(tm.name) + '">' + badge(tm) +
        "<span>" + esc(tm.short) + "</span><i>" + n + "</i></button>";
    }).join("") + "</div>";
    h += '<div class="merc-tools"><div class="seg merc-seg" role="group" aria-label="Tipo de movimiento">' + [["all", "Todo"]].concat(MERC_TYPES.map(function (x) { return [x[0], x[1]]; })).map(function (x) {
      return '<button type="button" data-mt="' + x[0] + '" aria-pressed="' + (mercType === x[0]) + '">' + x[1] + "</button>";
    }).join("") + '</div><label class="merc-off"><input type="checkbox" id="mercOff"' + (mercOfficial ? " checked" : "") + "> Solo lo oficial</label></div>";
    h += '<div class="merc-head">' + badge(t) + "<div><h3>" + esc(t.name) + "</h3>" +
      (c.status === "ascendido" ? '<span class="merc-flag up">Ascendido</span>' : c.status === "en_duda" ? '<span class="merc-flag doubt">Participación en duda</span>' : "") +
      (c.note ? '<p class="note">' + esc(c.note) + "</p>" : "") + "</div></div>";
    var cols = MERC_TYPES.filter(function (x) { return mercType === "all" || mercType === x[0]; }).map(function (x) {
      var list = (c[x[0]] || []).filter(function (m) { return !mercOfficial || m.status === "oficial"; });
      return '<section class="merc-col merc-' + x[0] + '"><h4>' + x[1] + " <span>" + list.length + "</span></h4>" +
        (list.length ? '<ul class="mv-list">' + list.map(mercItem).join("") + "</ul>" : '<p class="note">' + (mercOfficial ? "Nada oficial todavía." : "Sin movimientos registrados todavía.") + "</p>") + "</section>";
    }).join("");
    h += '<div class="merc-cols' + (mercType === "all" ? "" : " one") + '">' + cols + "</div>";
    if ((c.rumores || []).length) {
      h += '<details class="merc-rum"><summary>Rumores y negociaciones en prensa (' + c.rumores.length + ")</summary><ul>" + c.rumores.map(function (r) {
        return '<li><a href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">' + esc(r.title) + "</a> <span class=\"note\">" + esc(r.outlet) + " · " + fmtDMY(r.date) + "</span></li>";
      }).join("") + '</ul><p class="note">No son movimientos confirmados: titulares con condicional, interés o negociaciones en curso.</p></details>';
    }
    h += '<h3 class="mt" id="mercLeague">Resumen por club</h3><div class="table-card"><div class="scroll"><table class="std merc-tbl"><thead><tr><th>Club</th><th>Altas</th><th>Bajas</th><th>Renov.</th><th>Oficiales</th></tr></thead><tbody>' +
      order.map(function (x) {
        var tm = mTeam(x.id), off = mCount(x, "altas", 1) + mCount(x, "bajas", 1) + mCount(x, "renovaciones", 1);
        return '<tr data-c="' + x.id + '"' + (x.id === FOCUS ? ' class="me"' : "") + '><td class="club"><span class="team">' + badge(tm) + "<span>" + esc(tm.short) +
          (x.status === "ascendido" ? "<small>Ascendido</small>" : x.status === "en_duda" ? "<small>En duda (TAS)</small>" : "") + "</span></span></td><td>" + mCount(x, "altas") + "</td><td>" + mCount(x, "bajas") + "</td><td>" + mCount(x, "renovaciones") + "</td><td>" + off + "</td></tr>";
      }).join("") + "</tbody></table></div></div>";
    h += '<p class="note">Oficial: lo anunció el club. Reportado: lo informa la prensa con nombre propio, pero el club aún no lo comunica. Prensa: detectado automáticamente en titulares de dos o más medios (o del sitio del club) con verbos de hecho consumado. ' +
      "Se revisan los titulares de Google Noticias (edición Perú) de los últimos " + (MERC.window_days || 60) + " días, todos los días junto con el resto de datos. Actualizado el " + fmtDMY(MERC.updated_at) + " a las " + esc((MERC.updated_at || "").slice(11, 16)) + " (hora de Lima). Solo jugadores del primer equipo; los cambios de entrenador no se cuentan.</p>";
    box.innerHTML = h;
    $$(".merc-club, .merc-tbl tr[data-c]", box).forEach(function (b) {
      b.addEventListener("click", function () {
        mercClub = b.dataset.c; renderMerc();
        if (b.tagName === "TR") $("#mercBox").scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    $$(".merc-seg button", box).forEach(function (b) { b.addEventListener("click", function () { mercType = b.dataset.mt; renderMerc(); }); });
    $("#mercOff").addEventListener("change", function (e) { mercOfficial = e.target.checked; renderMerc(); });
  }

  /* ---------- resumen de la calculadora ---------- */
  var undoPreds = null, undoTimer = null;
  function clearPreds() {
    var had = Object.keys(preds).length;
    if (!had) return;
    undoPreds = JSON.parse(JSON.stringify(preds));
    var clearedKeys = Object.keys(preds);
    preds = {}; savePreds(); predsOn = false;
    clearTimeout(undoTimer);
    undoTimer = setTimeout(function () { undoPreds = null; renderCalcSum(); }, 8000);
    renderFixtures(); fillFechaSel(); renderAll(true);
    L1.emit("clear", { keys: clearedKeys });
  }
  function restorePreds() {
    if (!undoPreds) return;
    preds = undoPreds; undoPreds = null; predsOn = true; clearTimeout(undoTimer);
    savePreds(); renderFixtures(); fillFechaSel(); renderAll(true);
    Object.keys(preds).forEach(function (k) { var f = D.fixtures.filter(function (x) { return fkey(x) === k; })[0]; if (f) L1.emit("pred", { f: f, key: k, val: preds[k], isNew: false }); });
  }
  function renderCalcSum() {
    var box = $("#calcSum");
    if (!box) return;
    var n = Object.keys(preds).filter(function (k) { return D.fixtures.some(function (f) { return fkey(f) === k && f.hg == null; }); }).length;
    var pt = S.T.filter(function (r) { return r.id === FOCUS; })[0], b0 = BASE.T.filter(function (r) { return r.id === FOCUS; })[0];
    var lead = S.T[0], d = pt.pts - b0.pts;
    if (!n && undoPreds) {
      box.innerHTML = '<div class="cs-text"><b>Pronósticos borrados.</b> Las tablas volvieron a los datos reales.</div><div class="cs-btns"><button type="button" class="btn primary" id="csUndo">Deshacer</button></div>';
      $("#csUndo").addEventListener("click", restorePreds);
      return;
    }
    if (!n) {
      box.innerHTML = '<div class="cs-text"><b>Escribe un marcador</b> y mira aquí cómo cambia la tabla.</div><div class="cs-btns"><button type="button" class="btn" id="csGo">Ver tabla</button></div>';
    } else {
      box.innerHTML = '<div class="cs-text"><span class="cs-k">Con tus ' + n + (n === 1 ? " pronóstico" : " pronósticos") + "</span> la U queda <b>" + S.pos.T[FOCUS] + "º</b> con <b>" + pt.pts + " pts</b>" +
        (d ? ' <span class="cs-d ' + (d > 0 ? "up" : "down") + '">' + (d > 0 ? "+" : "\u2212") + Math.abs(d) + "</span>" : "") + ' <span class="cs-l">Líder: ' + esc(BY[lead.id].short) + " " + lead.pts + "</span></div>" +
        '<div class="cs-btns"><button type="button" class="btn ghost" id="csClear">Limpiar</button><button type="button" class="btn primary" id="csGo">Ver tabla</button></div>';
      $("#csClear").addEventListener("click", clearPreds);
    }
    $("#csGo").addEventListener("click", function () { var t = $("#miniBoard"); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); });
  }

  /* ---------- cinta inferior: próximos partidos ---------- */
  /* partido con fecha y hora ya iniciado hace mas de 110 min (terminado): no va en la cinta */
  function isOver(f) {
    if (!f.date) return false;
    var t = new Date(f.date + "T" + (f.time && /^\d{1,2}:\d{2}/.test(f.time) ? ("0" + f.time).slice(-5) : "23:59") + ":00-05:00").getTime();
    return !isNaN(t) && Date.now() > t + 110 * 60000;
  }
  function tickerRun() {
    var pend = D.fixtures.filter(function (f) { return f.hg == null && !isOver(f); });
    pend.sort(function (x, y) { return ((x.date || "9999") + (x.time || "99")).localeCompare((y.date || "9999") + (y.time || "99")) || x.f - y.f; });
    return pend.slice(0, 18).map(function (f) {
      var H = BY[f.h], A = BY[f.a], me = f.h === FOCUS || f.a === FOCUS;
      return '<span class="tk' + (me ? " me" : "") + '">' + badge(H) + "<b>" + esc(H.short) + "</b><i>vs</i>" + badge(A) + "<b>" + esc(A.short) + "</b><em>" +
        esc(f.date ? fmtDay(f.date, f.time) : LABEL[f.t] + " fecha " + f.f) + "</em></span>";
    }).join("");
  }
  function renderTicker() {
    var run = tickerRun();
    if (!run) return;
    $("#tkTrack").innerHTML = '<div class="tk-run">' + run + '</div><div class="tk-run" aria-hidden="true">' + run + "</div>";
    $("#tkLiveLabel").textContent = LIVE_OK ? "Datos reales" : "Demostración";
    $("#ticker").hidden = false;
    document.body.classList.add("has-ticker");
    var lastRun = run, track = $("#tkTrack"), tkX = 0, tkLast = 0, tkHold = false, tkHover = false, tkW = 0;
    function measure() { var r = $(".tk-run"); tkW = r ? r.getBoundingClientRect().width : 0; }
    function frame(t) {
      var dt = tkLast ? Math.min(0.1, (t - tkLast) / 1000) : 0;
      tkLast = t;
      if (!tkW) measure();
      if (tkW && !tkHold && !tkHover && !$("#ticker").classList.contains("paused") && !document.hidden) {
        tkX -= 48 * dt;
        if (tkX <= -tkW) tkX += tkW;
        track.style.transform = "translate3d(" + tkX.toFixed(2) + "px,0,0)";
      }
      requestAnimationFrame(frame);
    }
    measure();
    setInterval(function () {
      var r = tickerRun();
      if (!r) { $("#ticker").hidden = true; document.body.classList.remove("has-ticker"); return; }
      if (r === lastRun) return;
      lastRun = r;
      $("#tkTrack").innerHTML = '<div class="tk-run">' + r + '</div><div class="tk-run" aria-hidden="true">' + r + "</div>";
      tkX = 0; measure();
    }, 60000);
    window.addEventListener("resize", measure);
    window.addEventListener("load", measure);
    if (matchMedia("(hover: hover)").matches) {
      $("#ticker").addEventListener("mouseenter", function () { tkHover = true; });
      $("#ticker").addEventListener("mouseleave", function () { tkHover = false; });
    }
    $("#tkTrack").addEventListener("pointerdown", function () { tkHold = true; });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) { $("#tkTrack").addEventListener(ev, function () { tkHold = false; }); });
    requestAnimationFrame(frame);
    var info = $("#liveInfo"), btn = $("#tkLive");
    if (!LIVE_OK) $("#liveInfoText").innerHTML = "<strong>Datos de demostración.</strong> Los resultados de esta página no son oficiales.";
    function setInfo(open) { info.hidden = !open; btn.setAttribute("aria-expanded", String(open)); }
    btn.addEventListener("click", function () { setInfo(info.hidden); });
    $("#liveInfoClose").addEventListener("click", function () { setInfo(false); });
    $("#liveInfoSrc").addEventListener("click", function () { setInfo(false); show("src"); window.scrollTo(0, 0); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") setInfo(false); });
    $("#tkPause").addEventListener("click", function () {
      var on = !$("#ticker").classList.contains("paused");
      $("#ticker").classList.toggle("paused", on);
      this.setAttribute("aria-pressed", String(on)); this.textContent = on ? "\u25B6" : "II"; this.title = on ? "Reanudar" : "Pausar";
    });
  }

  /* ---------- Historia, glosario y fuentes ---------- */
  var CT = window.LIGA1_CONTENT || { facts: [], timeline: [], curious: [], glossary: [], sources: {} };
  function srcLink(x) { return '<a class="src-link" href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">Fuente: ' + esc(x.src) + "</a>"; }
  function flipCard(f, cls, inner) {
    var front = inner, back = '<div class="flip-k">' + esc(f.hk || f.title || f.label) + "</div><p>" + esc(f.hd || "") + "</p>";
    return '<article class="flip" tabindex="0" aria-label="' + esc((f.title || f.label) + ". " + (f.hk || "") + ". " + (f.hd || "")) + '"><div class="flip-in"><div class="flip-f ' + cls + '">' + front + '</div><div class="flip-b ' + cls + '" aria-hidden="true">' + back + "</div></div></article>";
  }
  function renderHist() {
    // Interfaz histórica editorial. Las cifras verificables proceden del contenido actual.
    var root = $("#histBox");
    if (!root) return;
    var factsRaw = CT.facts || [];
    var foundation = factsRaw.find(function(f){return String(f.big)==="1924";});
    var titles = factsRaw.find(function(f){return /estrellas|títulos/i.test(f.label);});
    var continental = factsRaw.find(function(f){return String(f.big)==="1972";});
    var attendance = factsRaw.find(function(f){return String(f.big).replace(/\s/g,"")==="80208";});
    var glory = CT.glory || {}, libertadores = glory.libertadores || {};
    var facts = factsRaw.map(function (f) {
      return '<article class="hist-fact"><div class="hist-fact-number">' + esc(f.big) +
        '</div><h3>' + esc(f.label) + '</h3><p>' + esc(f.text) + '</p>' + srcLink(f) + '</article>';
    }).join("");
    var timeline = (CT.timeline || []).map(function (t) {
      return '<li class="hist-milestone"><span class="hist-year">' + esc(t.year) +
        '</span><div class="hist-event"><h4>' + esc(t.title) + '</h4><p>' + esc(t.text) +
        '</p>' + srcLink(t) + '</div></li>';
    }).join("");
    var curiosities = (CT.curious || []).map(function (c) {
      return '<article class="hist-curiosity"><h4>' + esc(c.title) +
        '</h4><p>' + esc(c.text) + '</p>' + srcLink(c) + '</article>';
    }).join("");
    var M = CT.monumental || null;
    var monumental = "";
    if (M) {
      var mSteps = (M.steps || []).map(function (t) {
        return '<li class="hist-milestone"><span class="hist-year">' + esc(t.year) +
          '</span><div class="hist-event"><h4>' + esc(t.title) + '</h4><p>' + esc(t.text) +
          '</p>' + srcLink(t) + '</div></li>';
      }).join("");
      var mStatus = (M.status || []).map(function (f) {
        return '<article class="hist-fact"><div class="hist-fact-number">' + esc(f.big) +
          '</div><h3>' + esc(f.label) + '</h3><p>' + esc(f.text) + '</p>' + srcLink(f) + '</article>';
      }).join("");
      monumental =
        '<section id="hist-monumental" class="hist-part hist-monumental" aria-label="El Estadio Monumental, Gremco y la deuda del club">' +
        '<div class="hist-section-header"><p class="hist-section-kicker">EL COLOSO DE ATE</p><h3>El Monumental, Gremco y la deuda</h3>' +
        '<p>' + esc(M.intro || "") + '</p></div>' +
        '<ol class="hist-timeline">' + mSteps + '</ol>' +
        '<h4 class="hist-monumental-sub">Situación actual de la deuda</h4>' +
        '<div class="hist-facts">' + mStatus + '</div>' +
        (M.dispute ? '<p class="hist-monumental-dispute">' + esc(M.dispute) + ' ' + (M.disputeSrc ? srcLink(M.disputeSrc) : '') + '</p>' : '') +
        (M.note ? '<p class="hist-method">' + esc(M.note) + '</p>' : '') +
        '</section>';
    }
    // No utilizar "27 títulos" de la maqueta: el contenido oficial actualizado indica otra cantidad.
    var titleCount = titles ? esc(titles.big) : "—";
    var founded = foundation ? esc(foundation.big) : "1924";
    var stat = function(label,value,cls) {
      return '<div class="hist-overview-stat '+cls+'"><span class="hist-overview-symbol" aria-hidden="true"></span>'+
        '<span class="hist-overview-number">'+value+'</span><span class="hist-overview-label">'+esc(label)+'</span></div>';
    };
    root.innerHTML =
      '<div class="hist-simple hist-redesign hist-reference">' +
      '<header class="hist-showcase" aria-labelledby="hist-headline">' +
      '<div class="hist-showcase-content">' +
      '<p class="hist-eyebrow">HISTORIA</p>' +
      '<h3 id="hist-headline">Universitario<br>de Deportes</h3>' +
      '<p class="hist-showcase-lead">Más de 100 años de historia, pasión y grandeza. Conoce sus títulos, hitos y el legado que lo convierte en uno de los clubes más importantes del Perú.</p>' +
      '</div></header>' +
      '<div class="hist-reference-panel">' +
      '<div class="hist-overview" aria-label="Hitos históricos documentados">' +
      stat('Títulos nacionales',titleCount,'hist-symbol-trophy') +
      stat('Año de fundación',founded,'hist-symbol-calendar') +
      stat('Final de Copa Libertadores',continental?esc(continental.big):"1972",'hist-symbol-people') +
      stat('Hinchas en el estreno',attendance?esc(attendance.big):"—",'hist-symbol-star') +
      '</div>' +
      '<nav class="hist-reference-nav" aria-label="Explorar historia de Universitario">' +
      '<button type="button" class="hist-reference-tab is-active" data-hist-go="hist-datos" aria-current="page"><span class="hist-tab-icon hist-tab-home" aria-hidden="true"></span>Resumen</button>' +
      '<button type="button" class="hist-reference-tab" data-hist-go="hist-linea"><span class="hist-tab-icon hist-tab-clock" aria-hidden="true"></span>Línea de tiempo</button>' +
      '<button type="button" class="hist-reference-tab" data-hist-view="tit"><span class="hist-tab-icon hist-tab-trophy" aria-hidden="true"></span>Títulos</button>' +
      '<button type="button" class="hist-reference-tab" data-hist-go="hist-estadisticas"><span class="hist-tab-icon hist-tab-chart" aria-hidden="true"></span>Estadísticas</button>' +
      '<button type="button" class="hist-reference-tab" data-hist-go="hist-curiosidades"><span class="hist-tab-icon hist-tab-star" aria-hidden="true"></span>Curiosidades</button>' +
      '</nav>' +
      '</div>' +
      '<section id="hist-datos" class="hist-part" aria-label="Datos históricos principales">' +
      '<div class="hist-section-header"><p class="hist-section-kicker">MÁS DE UN SIGLO DE HISTORIA</p><h3>El legado de Universitario</h3>' +
      '<p>Datos oficiales documentados y referencias a la vista.</p></div>' +
      '<div class="hist-facts">' + facts + '</div></section>' +
      '<section class="hist-stadium" aria-label="El Estadio Monumental y sus protagonistas">' +
      '<div class="hist-stadium-photo"><img src="img/lolo-estatua.jpg" width="800" height="940" loading="lazy" decoding="async" alt="Estatua de Lolo Fernández junto al Estadio Monumental de Universitario de Deportes"></div>' +
      '<div class="hist-stadium-copy"><p class="hist-section-kicker">LA CASA DE LA U</p>' +
      '<h3>Donde la historia se hace tribuna</h3>' +
      '<p>El Monumental conserva momentos fundamentales del club, desde su estreno hasta las campañas que marcaron a generaciones de hinchas.</p>' +
      (attendance ? '<p class="hist-stadium-key">'+esc(attendance.big)+' <span>'+esc(attendance.label)+'</span></p><p>'+esc(attendance.text)+'</p>'+srcLink(attendance) : '') +
      (M ? '<button type="button" class="hist-stadium-action" data-hist-go="hist-monumental">Historia del estadio y la deuda</button> ' : '') +
      '<button type="button" class="hist-stadium-action" data-hist-view="tit">Ver títulos y Libertadores</button></div></section>' +
      monumental +
      '<section id="hist-linea" class="hist-part" aria-label="Fechas históricas">' +
      '<div class="hist-section-header"><p class="hist-section-kicker">MOMENTOS INOLVIDABLES</p><h3>Las fechas que marcaron a Universitario</h3>' +
      '<p>Cada acontecimiento conserva su fuente para su comprobación.</p></div>' +
      '<ol class="hist-timeline">' + timeline + '</ol></section>' +
      '<section id="hist-estadisticas" class="hist-part" aria-label="Estadísticas históricas">' +
      '<div class="hist-section-header"><p class="hist-section-kicker">EN LA COPA LIBERTADORES</p><h3>Números que cuentan una historia</h3>' +
      '<p>Datos históricos contenidos en la sección Títulos y gloria internacional.</p></div>' +
      '<div class="hist-stats-detail">'+
      stat('Participaciones',libertadores.part!=null?esc(libertadores.part):"—",'hist-symbol-trophy') +
      stat('Partidos jugados',libertadores.pj!=null?esc(libertadores.pj):"—",'hist-symbol-calendar') +
      stat('Victorias',libertadores.pg!=null?esc(libertadores.pg):"—",'hist-symbol-people') +
      stat('Goles a favor',libertadores.gf!=null?esc(libertadores.gf):"—",'hist-symbol-star') +
      '</div><button type="button" class="hist-stadium-action hist-stats-action" data-hist-view="tit">Ver estadísticas completas</button></section>' +
      '<details id="hist-curiosidades" class="hist-other"><summary>Más historias y curiosidades del club</summary>' +
      '<div class="hist-curiosities">' + curiosities + '</div></details>' +
      '<div class="hist-end">' +
      '<p class="hist-method">Cada hecho histórico incluye su fuente. Cuando existen discrepancias documentales, se indican expresamente. Esta historia editorial no cambia automáticamente después de un partido.</p>' +
      '<p class="hist-method">Para la temporada 2026 consulta <button type="button" class="hist-link-btn" data-hist-view="C">la tabla del Clausura</button>.</p>' +
      '<p class="hist-photo-credit">Fotografías documentales: <a href="https://commons.wikimedia.org/wiki/File:Estadio_Monumental_Club_Universitario_de_Deportes_(cropped).JPG" target="_blank" rel="noopener noreferrer">Monumental, MicroX (2012; CC BY-SA 3.0)</a> · <a href="https://commons.wikimedia.org/wiki/File:Estadio_Monumental,_estatua_de_Lolo_Fernandez.jpg" target="_blank" rel="noopener noreferrer">Estatua de Lolo Fernández, Sigloestadio21 (2021; CC BY-SA 4.0)</a>. Bandera decorativa original.</p>' +
      '</div></div>';
    var jumpButtons = $$("#histBox [data-hist-go]");
    jumpButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        var target = document.getElementById(button.dataset.histGo);
        if (!target) return;
        if (target.tagName === "DETAILS") target.open = true;
        $$("#histBox .hist-reference-tab").forEach(function(el){
          el.classList.remove("is-active");el.removeAttribute("aria-current");
        });
        if (button.classList.contains("hist-reference-tab")) {
          button.classList.add("is-active");button.setAttribute("aria-current","page");
        }
        target.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      });
    });
    $$("#histBox [data-hist-view]").forEach(function (button) {
      button.addEventListener("click", function () { show(button.dataset.histView); });
    });
  }
  /* Efecto de tarjetas: foco de luz que sigue al mouse y volteo en toque o teclado. */
  function bindHover(root) {
    $$(".flip, .tl-hov", root).forEach(function (el) {
      el.addEventListener("pointermove", function (e) {
        var r = el.getBoundingClientRect();
        el.style.setProperty("--mx", (e.clientX - r.left) + "px");
        el.style.setProperty("--my", (e.clientY - r.top) + "px");
      });
      el.addEventListener("click", function (e) {
        if (e.target.closest("a")) return;
        if (!matchMedia("(hover: hover)").matches) {
          var on = !el.classList.contains("on");
          $$(".flip.on, .tl-hov.on", root).forEach(function (o) { o.classList.remove("on"); });
          if (on) el.classList.add("on");
        }
      });
    });
  }
  function renderTit() {
    var G = CT.glory; if (!G) return;
    var L = G.libertadores, tot = L.pg + L.pe + L.pp;
    function pct(n) { return (100 * n / tot).toFixed(1).replace(".", ",") + " %"; }
    function seg(n, cls, lab) { return '<span class="wdl-' + cls + '" style="flex:' + n + '" title="' + lab + ": " + n + '">' + n + "</span>"; }
    $("#titBox").innerHTML =
      '<div class="fact-grid">' + G.facts.map(function (f) {
        return '<article class="fact"><div class="fact-big">' + esc(f.big) + '</div><div class="fact-label">' + esc(f.label) + "</div><p>" + esc(f.text) + "</p>" + srcLink(f) + "</article>";
      }).join("") + "</div>" +
      '<h3 class="mt">Hitos de los campeonatos nacionales</h3><ol class="tl">' + G.titles.map(function (t) {
        return '<li><span class="tl-year">' + esc(t.year) + '</span><div class="tl-body"><h4>Título ' + esc(t.n) + "</h4><p>" + esc(t.text) + "</p>" + srcLink(t) + "</div></li>";
      }).join("") + "</ol>" +
      '<p class="note">' + esc(G.titlesNote) + ' <a href="' + esc(G.titlesSrc.url) + '" target="_blank" rel="noopener noreferrer">' + esc(G.titlesSrc.src) + "</a>.</p>" +
      '<h3 class="mt">1972: la final de la Copa Libertadores</h3><ol class="tl">' + G.run72.map(function (t) {
        return '<li><span class="tl-year tl-stage">' + esc(t.stage) + '</span><div class="tl-body"><p>' + esc(t.text) + "</p>" + srcLink(t) + "</div></li>";
      }).join("") + "</ol>" +
      '<div class="cur-grid">' + G.run72Facts.map(function (c) {
        return '<article class="cur"><h4>' + esc(c.title) + "</h4><p>" + esc(c.text) + "</p>" + srcLink(c) + "</article>";
      }).join("") + "</div>" +
      '<h3 class="mt">Números en la Copa Libertadores</h3>' +
      '<div class="table-card"><div class="scroll"><table class="std compact"><thead><tr><th class="club">Torneo</th><th>Part.</th><th>PJ</th><th>PG</th><th>PE</th><th>PP</th><th>GF</th><th>GC</th><th>DG</th></tr></thead><tbody><tr class="me"><td class="club">Copa Libertadores</td><td>' +
      L.part + "</td><td>" + L.pj + "</td><td>" + L.pg + "</td><td>" + L.pe + "</td><td>" + L.pp + "</td><td>" + L.gf + "</td><td>" + L.gc + "</td><td>" + (L.gf - L.gc) + "</td></tr></tbody></table></div></div>" +
      '<div class="wdl" role="img" aria-label="Victorias, empates y derrotas en Libertadores">' + seg(L.pg, "w", "Victorias") + seg(L.pe, "d", "Empates") + seg(L.pp, "l", "Derrotas") + "</div>" +
      '<p class="note">Victorias ' + pct(L.pg) + ", empates " + pct(L.pe) + ", derrotas " + pct(L.pp) + ". Promedio de " + (L.gf / L.pj).toFixed(2).replace(".", ",") + " goles a favor y " + (L.gc / L.pj).toFixed(2).replace(".", ",") + " en contra por partido. " + esc(L.alt) +
      ' <a href="' + esc(L.url) + '" target="_blank" rel="noopener noreferrer">' + esc(L.src) + '</a> · <a href="' + esc(L.altUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(L.altSrc) + "</a>.</p>" +
      '<h3 class="mt">Goleadas históricas</h3><div class="fact-grid fact-3">' + G.marks.map(function (f) {
        return '<article class="fact"><div class="fact-big">' + esc(f.big) + '</div><div class="fact-label">' + esc(f.label) + "</div><p>" + esc(f.text) + "</p>" + srcLink(f) + "</article>";
      }).join("") + "</div>" +
      '<h3 class="mt">Las últimas campañas</h3><ol class="tl">' + G.recent.map(function (t) {
        return '<li><span class="tl-year">' + esc(t.year) + '</span><div class="tl-body"><h4>' + esc(t.title) + "</h4><p>" + esc(t.text) + "</p>" + srcLink(t) + "</div></li>";
      }).join("") + "</ol>" +
      '<p class="note">' + esc(G.note) + "</p>";
  }
  var gloGroup = "Todos";
  function renderGlos() {
    var groups = ["Todos"].concat(CT.glossary.reduce(function (acc, x) { if (acc.indexOf(x.g) < 0) acc.push(x.g); return acc; }, []));
    $("#gloChips").innerHTML = groups.map(function (g) { return '<button type="button" class="chip" data-g="' + esc(g) + '" aria-pressed="' + (g === gloGroup) + '">' + esc(g) + "</button>"; }).join("");
    $$("#gloChips .chip").forEach(function (b) { b.addEventListener("click", function () { gloGroup = b.dataset.g; renderGlos(); }); });
    var q = fold($("#gloSearch").value || "");
    var list = CT.glossary.filter(function (x) { return (gloGroup === "Todos" || x.g === gloGroup) && (!q || fold(x.t + " " + x.d).indexOf(q) >= 0); });
    var last = "";
    $("#gloList").innerHTML = list.map(function (x) {
      var head = x.g !== last && gloGroup === "Todos" ? '<h3 class="gl-group">' + esc(x.g) + "</h3>" : "";
      last = x.g;
      return head + '<div class="gl-item"><dt>' + esc(x.t) + "</dt><dd>" + esc(x.d) + "</dd></div>";
    }).join("");
    $("#gloEmpty").hidden = list.length > 0;
  }
  function fold(t) { return String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
  function srcList(items) {
    return '<ul class="src-list">' + items.map(function (s) {
      return '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.name) + "</a><span>" + esc(s.use) + "</span></li>";
    }).join("") + "</ul>";
  }
  function renderSources() {
    var S2 = CT.sources || {};
    var h = '<h3 class="mt first">Datos que la página lee cada día</h3>' + srcList(S2.daily || []);
    if (LIVE_OK && live.sources) {
      h += '<div class="table-card src-status"><div class="scroll"><table class="std compact"><thead><tr><th class="club">Lectura de hoy</th><th>Estado</th><th class="club">Detalle</th></tr></thead><tbody>' +
        live.sources.map(function (s) {
          return '<tr><td class="club">' + esc(s.name) + '</td><td><span class="tag ' + (s.ok ? "played" : "open") + '">' + (s.ok ? "Correcto" : "Falló") + '</span></td><td class="club">' + esc(s.detail) + "</td></tr>";
        }).join("") + "</tbody></table></div></div>" +
        '<p class="note">Última actualización: ' + esc(fmtStamp(live.updated_at)) + " (hora de Lima). Si una fuente falla, la página conserva el último dato válido.</p>";
    } else {
      h += '<p class="note">Esta vista usa datos de demostración. Con los datos reales aquí aparece el estado de cada lectura.</p>';
    }
    h += '<h3 class="mt">Cómo se actualiza</h3><ol class="how"><li>La actualización general se ejecuta diariamente. Durante los partidos programados, una revisión adicional consulta marcadores cada 10 minutos aproximadamente (sujeta a demoras de GitHub Actions y de las fuentes).</li>' +
      "<li>Los puntos se calculan sumando los marcadores de los 306 partidos y se comparan con las tablas oficiales de Liga1.pe, con FutbolPeruano y con Depor.</li>" +
      "<li>El Acumulado oficial manda: Apertura más Clausura más los descuentos por sanción siempre da el Acumulado. Si una tabla de torneo está desactualizada, se usa la suma de los marcadores y se informa en el aviso de datos.</li>" +
      "<li>Si una fuente no responde, se mantiene el último dato válido y la falla queda registrada en la tabla de estado.</li></ol>" +
      '<h3 class="mt">Fuentes de verificación</h3>' + srcList(S2.verification || []) +
      '<h3 class="mt">Fuentes del contenido histórico</h3>' + srcList(S2.content || []) +
      '<h3 class="mt">Recursos</h3>' + srcList(S2.resources || []) +
      '<p class="note">Esta página es un proyecto del Taller de Estadística Aplicada. No tiene afiliación con la liga ni con los clubes. Escudos, nombres y marcas pertenecen a sus propietarios.</p>';
    $("#srcBox").innerHTML = h;
  }


  /* ---------- Apertura vs Clausura ---------- */
  var cmpSort = "acum", cmpMode = "eq", cmpN = 0;
  /* ultima fecha del Clausura con algun resultado (oficial o pronosticado) */
  function lastPlayedC() {
    var n = 0;
    D.fixtures.forEach(function (f) { if (f.t === "C" && f.f > n && eff(f)) n = f.f; });
    return n || NF;
  }
  /* fila de un equipo con sus primeros k partidos de un torneo */
  function teamWindow(tor, id, k) {
    var r = blank(id);
    D.fixtures.forEach(function (f) {
      if (f.t !== tor || f.f > k || (f.h !== id && f.a !== id)) return;
      var e = eff(f);
      if (!e) return;
      var mine = f.h === id ? e.h : e.a, his = f.h === id ? e.a : e.h;
      r.pj++; r.gf += mine; r.gc += his;
      if (mine > his) { r.pg++; r.pts += 3; } else if (mine === his) { r.pe++; r.pts++; } else r.pp++;
    });
    r.dg = r.gf - r.gc;
    return applyAdj([r], [tor])[0];
  }
  /* n = 0: cada equipo con tantos partidos del Apertura como lleva en el Clausura; n > 0: primeras n fechas de ambos */
  function windowSrc(n) {
    var A, C;
    if (n) {
      A = TEAMS.map(function (t) { return teamWindow("A", t.id, n); });
      C = TEAMS.map(function (t) { return teamWindow("C", t.id, n); });
    } else {
      C = TEAMS.map(function (t) { return teamWindow("C", t.id, NF); });
      var kc = {};
      C.forEach(function (r) { kc[r.id] = r.pj; });
      A = TEAMS.map(function (t) { return teamWindow("A", t.id, kc[t.id]); });
    }
    A = sorted(A); C = sorted(C);
    var pa = {}, pc = {};
    A.forEach(function (r, i) { pa[r.id] = i + 1; });
    C.forEach(function (r, i) { pc[r.id] = i + 1; });
    return { A: A, C: C, posA: pa, posC: pc };
  }
  function perfOf(id, src) {
    var a = src.A.filter(function (r) { return r.id === id; })[0], c = src.C.filter(function (r) { return r.id === id; })[0];
    function one(r, pos) { var pct = r.pj ? r.pts / (r.pj * 3) * 100 : 0; return { pts: r.pts, pj: r.pj, pos: pos[id], pct: pct }; }
    var A = one(a, src.posA), C = one(c, src.posC);
    return { id: id, a: A, c: C, d: C.pct - A.pct, tpos: S.pos.T[id] };
  }
  function trendOf(d) { return d >= 3 ? ["up", "Mejoró"] : d <= -3 ? ["down", "Empeoró"] : ["eq", "Similar"]; }
  function renderCmp() {
    var box = $("#cmpBox");
    if (!box) return;
    var maxN = lastPlayedC();
    if (cmpN > maxN) cmpN = 0;
    var eq = cmpMode === "eq";
    var src = eq ? windowSrc(cmpN) : { A: S.A, C: S.C, posA: S.pos.A, posC: S.pos.C };
    var rows = TEAMS.map(function (t) { return perfOf(t.id, src); });
    var all = rows.slice().sort(function (x, y) { return y.d - x.d; });
    rows.sort(function (x, y) {
      if (cmpSort === "up") return y.d - x.d;
      if (cmpSort === "down") return x.d - y.d;
      return x.tpos - y.tpos;
    });
    var best = all[0], worst = all[all.length - 1], me = perfOf(FOCUS, src);
    function fmt(d) { return (d > 0 ? "+" : d < 0 ? "\u2212" : "") + Math.abs(d).toFixed(1).replace(".0", "") + " pp"; }
    var sum = '<div class="cmp-sum">' +
      '<div class="fx"><small>Más mejoró</small><b>' + teamCell(BY[best.id]) + "</b><span class=\"cmp-v up\">" + fmt(best.d) + "</span></div>" +
      '<div class="fx"><small>Más cayó</small><b>' + teamCell(BY[worst.id]) + "</b><span class=\"cmp-v down\">" + fmt(worst.d) + "</span></div>" +
      '<div class="fx"><small>La U</small><b>' + teamCell(BY[FOCUS]) + "</b><span class=\"cmp-v " + trendOf(me.d)[0] + '">' + fmt(me.d) + "</span></div></div>";
    var modes = [["eq", "Mismas fechas"], ["full", "Torneo completo"]];
    var scope = '<div class="seg cmp-mode" role="group" aria-label="Alcance de la comparación">' + modes.map(function (m) {
      return '<button type="button" data-m="' + m[0] + '" aria-pressed="' + (cmpMode === m[0]) + '">' + m[1] + "</button>";
    }).join("") + "</div>";
    var opts = '<option value="0"' + (cmpN === 0 ? " selected" : "") + ">Mismos partidos jugados (automático)</option>";
    for (var n = maxN; n >= 1; n--) opts += '<option value="' + n + '"' + (n === cmpN ? " selected" : "") + ">Primeras " + n + " fechas</option>";
    var sel = eq ? '<label class="sel cmp-n"><span class="sr-only">Hasta qué fecha comparar</span><select id="cmpN">' + opts + "</select></label>" : "";
    var sorts = [["acum", "Por acumulado"], ["up", "Mejoraron más"], ["down", "Cayeron más"]];
    var ctrl = '<div class="seg cmp-sort" role="group" aria-label="Ordenar">' + sorts.map(function (s) {
      return '<button type="button" data-s="' + s[0] + '" aria-pressed="' + (cmpSort === s[0]) + '">' + s[1] + "</button>";
    }).join("") + "</div>";
    var list = rows.map(function (r) {
      var tr = trendOf(r.d), z = zoneClass(r.tpos - 1, TEAMS.length).replace(" z-", " rz-");
      function side(k, lab, o) {
        return '<div class="cmp-t ' + k + '"><small>' + lab + '</small><div class="cmp-bar" role="img" aria-label="' + lab + " " + Math.round(o.pct) + ' por ciento de los puntos posibles"><i style="width:' + Math.max(2, o.pct) + '%"></i></div>' +
          "<span><b>" + o.pts + "</b> pts \u00b7 " + o.pos + "\u00ba \u00b7 " + Math.round(o.pct) + "% \u00b7 " + o.pj + " PJ</span></div>";
      }
      return '<li class="cmp-row' + (r.id === FOCUS ? " me" : "") + z + '"><div class="cmp-id"><span class="n">' + r.tpos + "</span>" + teamCell(BY[r.id]) + "</div>" +
        side("a", "Apertura", r.a) + side("c", "Clausura", r.c) +
        '<div class="cmp-var ' + tr[0] + '"><b>' + (tr[0] === "up" ? "\u25b2 " : tr[0] === "down" ? "\u25bc " : "= ") + fmt(r.d) + "</b><small>" + tr[1] + "</small></div></li>";
    }).join("");
    var pjC = Math.max.apply(null, src.C.map(function (r) { return r.pj; })), pjA = Math.max.apply(null, src.A.map(function (r) { return r.pj; }));
    var why = eq
      ? (cmpN
        ? "Comparación en igualdad de partidos: se usan solo las primeras " + cmpN + " fechas de cada torneo."
        : "Comparación en igualdad de partidos: de cada equipo se toman en el Apertura tantos partidos como lleva jugados en el Clausura (en orden de fecha).")
      : "Torneo completo: el Apertura tuvo " + pjA + " partidos por equipo y el Clausura lleva " + pjC + ", por eso se compara el porcentaje de rendimiento.";
    box.innerHTML = sum + '<div class="cmp-tools">' + scope + sel + "</div>" +
      '<div class="cmp-tools">' + ctrl + '<div class="legend cmp-key"><span><i class="lk-a"></i>Apertura</span><span><i class="lk-c"></i>Clausura</span></div></div>' +
      '<ul class="cmp-list">' + list + "</ul>" +
      '<p class="note">' + why + " Rendimiento = puntos ganados sobre los puntos posibles (3 por partido jugado). Variación en puntos porcentuales (pp): mejora si pasa de +3 pp, empeora si baja de \u22123 pp. La posición del extremo izquierdo es la del acumulado. Los descuentos por sanción se incluyen desde la fecha 1.</p>";
    $$("#cmpBox .cmp-sort button").forEach(function (b) { b.addEventListener("click", function () { cmpSort = b.dataset.s; renderCmp(); }); });
    $$("#cmpBox .cmp-mode button").forEach(function (b) { b.addEventListener("click", function () { cmpMode = b.dataset.m; renderCmp(); }); });
    var cn = $("#cmpN");
    if (cn) cn.addEventListener("change", function () { cmpN = +cn.value; renderCmp(); });
    $$(".zone-legend").forEach(function (el) { el.innerHTML = legendHtml(); });
  }


  /* ---------- Goleadores ---------- */
  var PLAYERS = window.PLAYERS || null, plScope = "T", plTeam = "", plAll = false;
  function loadPlayers() {
    if (PLAYERS) return plReady();
    if (!window.fetch) return;
    fetch("data/players.json?v=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (j) { if (j && j.scorers) { PLAYERS = j; plReady(); } });
  }
  function plReady() {
    $("#t-players").hidden = false;
    var mp = $('#moreList button[data-v="players"]'); if (mp) mp.hidden = false;
    if (view === "players") { renderPlayers(); centerTab(); }
  }
  function plRow(it, max, scope) {
    var t = BY[it.t], me = it.t === FOCUS, w = max ? Math.round(it.g / max * 100) : 0;
    var split = scope === "T" ? '<span class="pl-split">Ap. ' + it.a + " \u00b7 Cl. " + it.c + "</span>" : "";
    var from = it.from && BY[it.from] ? '<span class="pl-from">desde ' + esc(BY[it.from].short) + "</span>" : "";
    return '<li class="pl-row' + (me ? " me" : "") + '"><span class="pl-r">' + it.r + "</span>" +
      '<span class="pl-who"><b>' + esc(it.n) + "</b><span class=\"pl-team\">" + (t ? badge(t) + "<em>" + esc(t.short) + "</em>" : esc(it.t)) + from + "</span></span>" +
      '<span class="pl-g"><b>' + it.g + '</b><i class="pl-bar" aria-hidden="true"><u style="width:' + w + '%"></u></i>' + split + "</span></li>";
  }
  function renderPlayers() {
    var box = $("#plBox");
    if (!box) return;
    if (!PLAYERS) { box.innerHTML = '<p class="note">Cargando goleadores…</p>'; return; }
    var all = PLAYERS.scorers[plScope] || [], max = all.length ? all[0].g : 0;
    var list = plTeam ? all.filter(function (x) { return x.t === plTeam || x.from === plTeam; }) : all;
    var scopes = [["T", "Acumulado"], ["A", "Apertura"], ["C", "Clausura"]];
    var teams = TEAMS.slice().sort(function (a, b) { return a.short < b.short ? -1 : 1; });
    var ctrl = '<div class="pl-tools"><div class="seg pl-scope" role="group" aria-label="Torneo">' + scopes.map(function (s) {
      return '<button type="button" data-s="' + s[0] + '" aria-pressed="' + (plScope === s[0]) + '">' + s[1] + "</button>";
    }).join("") + '</div><label class="sel pl-teamsel"><span class="sr-only">Filtrar por equipo</span><select id="plTeam"><option value="">Todos los equipos</option>' +
      teams.map(function (t) { return '<option value="' + t.id + '"' + (plTeam === t.id ? " selected" : "") + ">" + esc(t.short) + "</option>"; }).join("") + "</select></label></div>";
    var head = "";
    if (!plTeam) {
      var top = all.slice(0, 3);
      head = '<div class="pl-podium">' + top.map(function (it) {
        var t = BY[it.t];
        return '<div class="pl-pod' + (it.t === FOCUS ? " me" : "") + '"><span class="pl-pr">' + it.r + "\u00ba</span>" + (t ? badge(t) : "") + "<b>" + esc(it.n) + "</b><small>" + (t ? esc(t.short) : "") + '</small><span class="pl-pg">' + it.g + "<i>goles</i></span></div>";
      }).join("") + "</div>";
    }
    var mine = all.filter(function (x) { return x.t === FOCUS; })[0];
    var uCard = !plTeam && mine ? '<div class="pl-u"><small>Mejor goleador de la U</small><b>' + esc(mine.n) + "</b><span>" + mine.g + (mine.g === 1 ? " gol" : " goles") + " \u00b7 puesto " + mine.r + "\u00ba del torneo</span></div>" : "";
    var limit = plTeam || plAll ? list.length : 25, rows = list.slice(0, limit).map(function (it) { return plRow(it, max, plScope); }).join("");
    var more = !plTeam && list.length > 25 ? '<button type="button" class="btn pl-more">' + (plAll ? "Ver menos" : "Ver todos (" + list.length + ")") + "</button>" : "";
    var tgoals = plTeam ? '<p class="pl-sum">' + esc(BY[plTeam].short) + ": " + list.reduce(function (s, x) { return s + x.g; }, 0) + " goles de " + list.length + " jugadores en la tabla de " + ({ T: "acumulado", A: "Apertura", C: "Clausura" })[plScope] + ".</p>" : "";
    box.innerHTML = ctrl + head + uCard + tgoals + (rows ? '<ol class="pl-list">' + rows + "</ol>" : '<p class="note">Sin goleadores en esta tabla.</p>') + more +
      '<p class="note">Fuente: tablas de goleadores del Apertura y del Clausura de <a href="https://www.futbolperuano.com/liga-1/goleadores" target="_blank" rel="noopener noreferrer">futbolperuano.com</a>, actualizadas ' + esc(fmtStamp(PLAYERS.updated_at)) +
      ". El acumulado suma ambos torneos. Los nombres son los que publica la fuente (a veces abreviados o repetidos para un mismo jugador), así que pueden diferir de otras estadísticas.</p>";
    $$("#plBox .pl-scope button").forEach(function (b) { b.addEventListener("click", function () { plScope = b.dataset.s; plAll = false; renderPlayers(); }); });
    var sel = $("#plTeam");
    if (sel) sel.addEventListener("change", function () { plTeam = sel.value; renderPlayers(); });
    var mb = $("#plBox .pl-more");
    if (mb) mb.addEventListener("click", function () { plAll = !plAll; renderPlayers(); });
  }

  /* ---------- Análisis de equipos (con los resultados oficiales) ---------- */
  var stScope = "T", stMetric = "atk", stTeam = FOCUS;
  function pctTxt(v) { return (v * 100).toFixed(0) + "%"; }
  function teamStatsAll(scope) {
    var res = {};
    TEAMS.forEach(function (t) { res[t.id] = []; });
    D.fixtures.forEach(function (f) {
      if (f.hg == null || f.ag == null || (scope !== "T" && f.t !== scope)) return;
      res[f.h].push({ gf: f.hg, gc: f.ag, home: true, rival: f.a, f: f });
      res[f.a].push({ gf: f.ag, gc: f.hg, home: false, rival: f.h, f: f });
    });
    var out = {};
    TEAMS.forEach(function (t) {
      var l = res[t.id].sort(function (x, y) { return byWhen(x.f, y.f); });
      var s = { id: t.id, pj: l.length, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, pts: 0, hpj: 0, hpts: 0, apj: 0, apts: 0, cs: 0, fts: 0, o25: 0, maxUnb: 0, maxWin: 0, unb: 0, win: 0, bigWin: null, bigLoss: null };
      var unb = 0, win = 0;
      l.forEach(function (m) {
        var p = m.gf > m.gc ? 3 : m.gf === m.gc ? 1 : 0;
        s.gf += m.gf; s.gc += m.gc; s.pts += p;
        if (p === 3) s.pg++; else if (p === 1) s.pe++; else s.pp++;
        if (m.home) { s.hpj++; s.hpts += p; } else { s.apj++; s.apts += p; }
        if (m.gc === 0) s.cs++;
        if (m.gf === 0) s.fts++;
        if (m.gf + m.gc >= 3) s.o25++;
        unb = p > 0 ? unb + 1 : 0; win = p === 3 ? win + 1 : 0;
        if (unb > s.maxUnb) s.maxUnb = unb;
        if (win > s.maxWin) s.maxWin = win;
        var d = m.gf - m.gc;
        if (d > 0 && (!s.bigWin || d > s.bigWin.d)) s.bigWin = { d: d, gf: m.gf, gc: m.gc, rival: m.rival, home: m.home, f: m.f };
        if (d < 0 && (!s.bigLoss || d < s.bigLoss.d)) s.bigLoss = { d: d, gf: m.gf, gc: m.gc, rival: m.rival, home: m.home, f: m.f };
      });
      s.unb = unb; s.win = win;
      var n = s.pj || 1;
      s.gfpg = s.gf / n; s.gcpg = s.gc / n; s.ppg = s.pts / n; s.o25p = s.o25 / n; s.csp = s.cs / n;
      s.hrend = s.hpj ? s.hpts / (3 * s.hpj) : 0; s.arend = s.apj ? s.apts / (3 * s.apj) : 0;
      out[t.id] = s;
    });
    return out;
  }
  var ST_METRICS = [
    { id: "atk", label: "Ataque", dir: -1, val: function (s) { return s.gfpg; }, fmt: function (v) { return v.toFixed(2); }, unit: "goles por partido", det: function (s) { return s.gf + " goles a favor en " + s.pj + " partidos"; } },
    { id: "def", label: "Defensa", dir: 1, val: function (s) { return s.gcpg; }, fmt: function (v) { return v.toFixed(2); }, unit: "goles recibidos por partido", det: function (s) { return s.gc + " goles en contra en " + s.pj + " partidos"; } },
    { id: "home", label: "Local", dir: -1, val: function (s) { return s.hrend; }, fmt: pctTxt, unit: "de los puntos de local", det: function (s) { return s.hpts + " puntos en " + s.hpj + " partidos de local"; } },
    { id: "away", label: "Visita", dir: -1, val: function (s) { return s.arend; }, fmt: pctTxt, unit: "de los puntos de visita", det: function (s) { return s.apts + " puntos en " + s.apj + " partidos de visita"; } },
    { id: "cs", label: "Vallas invictas", dir: -1, val: function (s) { return s.cs; }, fmt: function (v) { return String(v); }, unit: "partidos sin recibir gol", det: function (s) { return pctTxt(s.csp) + " de sus partidos"; } },
    { id: "goals", label: "Partidos con goles", dir: -1, val: function (s) { return s.o25p; }, fmt: pctTxt, unit: "con 3 o más goles", det: function (s) { return s.o25 + " de " + s.pj + " partidos con 3 o más goles en total"; } },
    { id: "run", label: "Racha invicta", dir: -1, val: function (s) { return s.unb; }, fmt: function (v) { return String(v); }, unit: "partidos sin perder", det: function (s) { return "Su mejor racha del torneo: " + s.maxUnb + " sin perder, " + s.maxWin + " ganando"; } }
  ];
  function stRank(all, m, id) {
    var v = m.val(all[id]);
    return 1 + TEAMS.filter(function (t) { var o = m.val(all[t.id]); return m.dir < 0 ? o > v : o < v; }).length;
  }
  function stLeague(scope) {
    var n = 0, g = 0, hw = 0, dr = 0, aw = 0, o25 = 0, nil = 0;
    D.fixtures.forEach(function (f) {
      if (f.hg == null || f.ag == null || (scope !== "T" && f.t !== scope)) return;
      n++; g += f.hg + f.ag;
      if (f.hg > f.ag) hw++; else if (f.hg === f.ag) dr++; else aw++;
      if (f.hg + f.ag >= 3) o25++;
      if (f.hg + f.ag === 0) nil++;
    });
    return { n: n, g: g, hw: hw, dr: dr, aw: aw, o25: o25, nil: nil };
  }
  function stMatchTxt(m) {
    if (!m) return "Ninguna";
    var r = BY[m.rival];
    return m.gf + "-" + m.gc + (m.home ? " de local" : " de visita") + " ante " + (r ? r.short : m.rival) + " (" + LABEL[m.f.t] + ", fecha " + m.f.f + ")";
  }
  function renderStats() {
    var box = $("#stBox");
    if (!box) return;
    var all = teamStatsAll(stScope), L = stLeague(stScope);
    if (!L.n) { box.innerHTML = '<p class="note">Todavía no hay partidos jugados en esta tabla.</p>'; return; }
    var m = ST_METRICS.filter(function (x) { return x.id === stMetric; })[0];
    var scopes = [["T", "Acumulado"], ["A", "Apertura"], ["C", "Clausura"]];
    var ctrl = '<div class="pl-tools"><div class="seg st-scope" role="group" aria-label="Torneo">' + scopes.map(function (s) {
      return '<button type="button" data-s="' + s[0] + '" aria-pressed="' + (stScope === s[0]) + '">' + s[1] + "</button>";
    }).join("") + "</div></div>";
    var cards = '<div class="st-sum">' +
      '<div class="fx"><small>Goles por partido</small><b>' + (L.g / L.n).toFixed(2) + "</b><span>" + L.g + " goles en " + L.n + " partidos</span></div>" +
      '<div class="fx"><small>Ventaja de local</small><b>' + pctTxt(L.hw / L.n) + '</b><span>ganó el local · ' + pctTxt(L.dr / L.n) + " empates · " + pctTxt(L.aw / L.n) + ' ganó el visitante</span><i class="st-tri" aria-hidden="true"><u style="width:' + (L.hw / L.n * 100) + '%"></u><u style="width:' + (L.dr / L.n * 100) + '%"></u><u style="width:' + (L.aw / L.n * 100) + '%"></u></i></div>' +
      '<div class="fx"><small>Partidos con 3 o más goles</small><b>' + pctTxt(L.o25 / L.n) + "</b><span>" + L.o25 + " de " + L.n + "</span></div>" +
      '<div class="fx"><small>Partidos sin goles</small><b>' + L.nil + "</b><span>" + pctTxt(L.nil / L.n) + " de los partidos</span></div></div>";
    var chips = '<div class="st-chips" role="group" aria-label="Métrica">' + ST_METRICS.map(function (x) {
      return '<button type="button" class="st-chip" data-m="' + x.id + '" aria-pressed="' + (x.id === stMetric) + '">' + x.label + "</button>";
    }).join("") + "</div>";
    var rows = TEAMS.slice().sort(function (a, b) {
      var va = m.val(all[a.id]), vb = m.val(all[b.id]);
      return (m.dir < 0 ? vb - va : va - vb) || (all[b.id].pts - all[a.id].pts);
    });
    var vals = rows.map(function (t) { return m.val(all[t.id]); }), vmax = Math.max.apply(null, vals) || 1, vmin = Math.min.apply(null, vals.filter(function (v) { return v > 0; })) || 1;
    var list = rows.map(function (t) {
      var s = all[t.id], v = m.val(s), w = m.dir < 0 ? v / vmax * 100 : (v > 0 ? vmin / v * 100 : 100);
      return '<li class="pl-row' + (t.id === FOCUS ? " me" : "") + '"><span class="pl-r">' + stRank(all, m, t.id) + '</span><span class="pl-who"><b>' + esc(t.short) + '</b><span class="pl-team">' + badge(t) + "<em>" + esc(m.det(s)) + '</em></span></span><span class="pl-g"><b>' + m.fmt(v) + '</b><i class="pl-bar" aria-hidden="true"><u style="width:' + Math.max(3, w).toFixed(0) + '%"></u></i><span class="pl-split">' + m.unit + "</span></span></li>";
    }).join("");
    var teams = TEAMS.slice().sort(function (a, b) { return a.short < b.short ? -1 : 1; });
    var s = all[stTeam];
    var tiles = ST_METRICS.map(function (x) {
      return '<div class="st-tile"><small>' + x.label + "</small><b>" + x.fmt(x.val(s)) + '</b><span>' + stRank(all, x, stTeam) + "º de " + TEAMS.length + "</span></div>";
    }).join("");
    var ficha = '<h3 class="mt">Ficha del equipo</h3><label class="sel pl-teamsel"><span class="sr-only">Equipo</span><select id="stTeam">' +
      teams.map(function (t) { return '<option value="' + t.id + '"' + (t.id === stTeam ? " selected" : "") + ">" + esc(t.short) + "</option>"; }).join("") + "</select></label>" +
      '<div class="st-ficha"><div class="st-head">' + badge(BY[stTeam]) + "<b>" + esc(BY[stTeam].name) + "</b><span>" + s.pj + " partidos · " + s.pg + "G " + s.pe + "E " + s.pp + "P · " + s.pts + " pts (" + s.ppg.toFixed(2) + " por partido) · DG " + (s.gf - s.gc > 0 ? "+" : "") + (s.gf - s.gc) + '</span></div><div class="st-tiles">' + tiles + "</div>" +
      '<ul class="st-facts"><li><b>Mayor victoria:</b> ' + esc(stMatchTxt(s.bigWin)) + "</li><li><b>Mayor derrota:</b> " + esc(stMatchTxt(s.bigLoss)) + "</li><li><b>Sin marcar:</b> " + s.fts + " partidos · <b>Vallas invictas:</b> " + s.cs + "</li><li><b>Local:</b> " + s.hpts + " pts en " + s.hpj + " PJ · <b>Visita:</b> " + s.apts + " pts en " + s.apj + " PJ</li><li><b>Racha actual:</b> " + (s.unb ? s.unb + " sin perder" + (s.win ? " (" + s.win + " ganando)" : "") : "viene de perder") + "</li></ul></div>";
    box.innerHTML = ctrl + cards + chips + '<ol class="pl-list">' + list + "</ol>" + ficha +
      '<p class="note">Con los resultados oficiales de los partidos ya jugados (no incluye tus pronósticos). Rendimiento de local o visita = puntos obtenidos sobre los posibles. Los puestos se numeran con empates. Las rachas se ordenan por fecha y hora reales.</p>';
    $$("#stBox .st-scope button").forEach(function (b) { b.addEventListener("click", function () { stScope = b.dataset.s; renderStats(); }); });
    $$("#stBox .st-chip").forEach(function (b) { b.addEventListener("click", function () { stMetric = b.dataset.m; renderStats(); }); });
    var sel = $("#stTeam");
    if (sel) sel.addEventListener("change", function () { stTeam = sel.value; renderStats(); });
  }

  /* ---------- Plantel: lesionados y tarjetas (datos en data/injuries.json y data/cards.json) ---------- */
  var INJ = window.INJURIES || null, CARDS = window.CARDS || null, sqTab = "inj", sqTeam = "";
  function loadSquad() {
    function get(url, cb) {
      if (!window.fetch) return;
      fetch(url + "?v=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (j) { if (j && j.items) cb(j); });
    }
    if (INJ || CARDS) return sqReady();
    get("data/injuries.json", function (j) { INJ = j; sqReady(); });
    get("data/cards.json", function (j) { CARDS = j; sqReady(); });
  }
  function sqReady() {
    $("#t-squad").hidden = false;
    var ms = $('#moreList button[data-v="squad"]'); if (ms) ms.hidden = false;
    if (!(sqTab === "inj" ? INJ : CARDS)) sqTab = INJ ? "inj" : "cards";
    if (view === "squad") { renderSquad(); centerTab(); }
    if (typeof renderHero === "function" && S) renderHero();
  }
  var SQ_STATUS = { lesionado: "Lesionado", duda: "En duda", sancionado: "Sancionado" };
  function renderSquad() {
    var box = $("#sqBox");
    if (!box) return;
    if (!INJ && !CARDS) { box.innerHTML = '<p class="note">Todavía no hay datos de plantel.</p>'; return; }
    var tabs = [];
    if (INJ) tabs.push(["inj", "Lesionados"]);
    if (CARDS) tabs.push(["cards", "Tarjetas"]);
    if (!tabs.some(function (x) { return x[0] === sqTab; })) sqTab = tabs[0][0];
    var teams = TEAMS.slice().sort(function (a, b) { return a.short < b.short ? -1 : 1; });
    var ctrl = '<div class="pl-tools">' + (tabs.length > 1 ? '<div class="seg sq-tabs" role="group" aria-label="Sección">' + tabs.map(function (x) {
      return '<button type="button" data-t="' + x[0] + '" aria-pressed="' + (sqTab === x[0]) + '">' + x[1] + "</button>";
    }).join("") + "</div>" : "") + '<label class="sel pl-teamsel"><span class="sr-only">Filtrar por equipo</span><select id="sqTeam"><option value="">Todos los equipos</option>' +
      teams.map(function (t) { return '<option value="' + t.id + '"' + (sqTeam === t.id ? " selected" : "") + ">" + esc(t.short) + "</option>"; }).join("") + "</select></label></div>";
    var data = sqTab === "inj" ? INJ : CARDS, items = data.items.filter(function (x) { return !sqTeam || x.team === sqTeam; }), html = "";
    if (sqTab === "inj") {
      items.sort(function (a, b) { return (a.team === FOCUS ? 0 : 1) - (b.team === FOCUS ? 0 : 1) || (BY[a.team] ? BY[a.team].short : a.team).localeCompare(BY[b.team] ? BY[b.team].short : b.team) || String(a.player).localeCompare(String(b.player)); });
      html = items.map(function (x) {
        var t = BY[x.team], st = SQ_STATUS[x.status] || "Lesionado";
        return '<li class="pl-row sq-row' + (x.team === FOCUS ? " me" : "") + '"><span class="sq-st ' + esc(x.status || "lesionado") + '">' + st + '</span><span class="pl-who"><b>' + esc(x.player) + '</b><span class="pl-team">' + (t ? badge(t) + "<em>" + esc(t.short) + "</em>" : esc(x.team)) + "</span></span>" +
          '<span class="sq-info"><b>' + esc(x.injury || "Sin detalle") + "</b>" + (x.since ? "<small>Desde " + esc(fmtNewsDate(x.since)) + "</small>" : "") + (x.return ? "<small>Regreso estimado: " + esc(/^\d{4}-\d{2}-\d{2}$/.test(x.return) ? fmtNewsDate(x.return) : x.return) + "</small>" : "") + (x.note ? "<small>" + esc(x.note) + "</small>" : "") + "</span></li>";
      }).join("");
    } else {
      items.sort(function (a, b) { return (b.red || 0) - (a.red || 0) || (b.yellow || 0) - (a.yellow || 0) || String(a.player).localeCompare(String(b.player)); });
      html = items.map(function (x, i) {
        var t = BY[x.team];
        return '<li class="pl-row sq-row' + (x.team === FOCUS ? " me" : "") + '"><span class="pl-r">' + (i + 1) + '</span><span class="pl-who"><b>' + esc(x.player) + '</b><span class="pl-team">' + (t ? badge(t) + "<em>" + esc(t.short) + "</em>" : esc(x.team)) + '</span></span><span class="sq-cards"><i class="yc" title="Amarillas">' + (x.yellow || 0) + '</i><i class="rc" title="Rojas">' + (x.red || 0) + "</i></span></li>";
      }).join("");
    }
    box.innerHTML = ctrl + (html ? '<ol class="pl-list">' + html + "</ol>" : '<p class="note">Sin registros para este filtro.</p>') +
      '<p class="note">' + (data.source ? "Fuente: " + esc(data.source) + ". " : "") + (data.updated_at ? "Actualizado " + esc(fmtStamp(data.updated_at)) + ". " : "") +
      (sqTab === "inj" ? "El estado de lesiones cambia con frecuencia; confirma con el parte médico del club." : "Amarillas y rojas acumuladas en la temporada.") + "</p>";
    $$("#sqBox .sq-tabs button").forEach(function (b) { b.addEventListener("click", function () { sqTab = b.dataset.t; renderSquad(); }); });
    var sel = $("#sqTeam");
    if (sel) sel.addEventListener("change", function () { sqTeam = sel.value; renderSquad(); });
  }

  /* ---------- orquestación ---------- */
  var view = "acum", proStale = true;
  function setPredsOn(v) { predsOn = v; renderFixtures(); fillFechaSel(); renderAll(true); }
  function renderPredBanner() {
    var b = $("#predBanner"); if (!b) return;
    var n = D.fixtures.filter(function (f) { return f.hg == null && preds[fkey(f)]; }).length;
    b.hidden = !n;
    if (!n) return;
    var pl = n === 1 ? " partido pronosticado" : " partidos pronosticados";
    if (predsOn) {
      b.innerHTML = '<strong>Estás viendo tus pronósticos.</strong> ' + n + pl + " cuentan como jugados en las tablas (por eso cambian PJ y puntos). " +
        '<button type="button" class="btn ghost" id="predOff">Volver a la tabla oficial</button>';
      $("#predOff").addEventListener("click", function () { setPredsOn(false); });
    } else {
      b.innerHTML = "<strong>Tablas oficiales.</strong> Tienes " + n + pl + " guardados en este navegador; no se cuentan en las tablas. " +
        '<button type="button" class="btn ghost" id="predOn">Ver tablas con mis pronósticos</button>';
      $("#predOn").addEventListener("click", function () { setPredsOn(true); });
    }
  }
  function renderAll(fromCalc) {
    recompute();
    renderPredBanner();
    renderStd($("#tbl-acum"), "T");
    renderStd($("#tbl-A"), "A");
    renderStd($("#tbl-C"), "C");
    renderMini();
    renderHero();
    renderCalcSum();
    proStale = true;
    if (view === "evo") { renderMatrix(); renderChart(); }
    if (view === "cmp") renderCmp();
    if (view === "pro") { renderPro(); proStale = false; }
    if (fromCalc) return;
  }
  function syncTabsH() {
    var bar = document.querySelector(".tabs-bar");
    document.documentElement.style.setProperty("--tabsH", (bar && bar.offsetParent !== null ? bar.offsetHeight : 0) + "px");
  }
  window.addEventListener("resize", syncTabsH);
  window.addEventListener("load", syncTabsH);
  function centerTab() {
    var b = $('.tabs button[aria-selected="true"]'), bar = b && b.parentNode;
    if (b && !b.hidden && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = Math.max(0, b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2);
  }
  function show(v) {
    view = v;
    $$(".tabs button").forEach(function (b) { b.setAttribute("aria-selected", String(b.dataset.view === v)); });
    centerTab();
    $$(".view").forEach(function (s) { s.hidden = s.id !== "v-" + v; });
    if (v === "evo") { initChips(); renderMatrix(); renderChart(); }
    if (v === "cmp") renderCmp();
    if (v === "players") renderPlayers();
    if (v === "stats") renderStats();
    if (v === "squad") renderSquad();
    if (v === "merc") renderMerc();
    if (v === "pro" && proStale) { renderPro(); proStale = false; }
    if (location.hash !== "#" + v) history.replaceState(null, "", "#" + v);
    document.body.setAttribute("data-view", v);
    if (NAVGROUP[v] === "tabla") lastTabla = v;
    updateNav(v);
    L1.emit("view", v);
  }

  var listeners = {};
  var L1 = window.__L1 = {
    canAutoRefresh: function () { return !predsOn && !document.querySelector("#fixtures input:focus") && !document.querySelector("#gloSearch:focus"); },
    D: D, BY: BY, TEAMS: TEAMS, FOCUS: FOCUS, LIVE_OK: LIVE_OK, esc: esc, fkey: fkey, badge: badge, fmtDay: fmtDay, fmtWhen: fmtWhen,
    getPreds: function () { return preds; }, getS: function () { return S; }, view: function () { return view; }, show: function (v) { show(v); },
    crest: function (id) { return (window.CRESTS && window.CRESTS[id]) || "escudos/" + id + ".png"; },
    on: function (e, fn) { (listeners[e] = listeners[e] || []).push(fn); },
    emit: function (e, d) { (listeners[e] || []).forEach(function (fn) { try { fn(d); } catch (err) { /* el juego no debe romper la página */ } }); }
  };

  /* ---------- navegación para celular ---------- */
  var NAVGROUP = { merc: "merc", camino: "more", acum: "tabla", A: "tabla", C: "tabla", cmp: "tabla", players: "more", stats: "more", squad: "more", calc: "calc", game: "game", uni: "uni", evo: "more", pro: "more", hist: "more", tit: "more", glos: "more", src: "more" };
  var lastTabla = "acum";
  function svg(d, fill) { return '<svg viewBox="0 0 24 24" aria-hidden="true" class="ni"' + (fill ? ' fill="currentColor"' : ' fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"') + '><path d="' + d + '"/></svg>'; }
  function updateNav(v) {
    var g = NAVGROUP[v];
    $$("#bnav button").forEach(function (b) { b.setAttribute("aria-current", String(b.dataset.go === g)); });
    $$(".seg-tabla button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.view === v)); });
  }
  function closeSheet() { $("#moreSheet").hidden = true; }
  function renderNav() {
    var items = [
      ["tabla", "Tabla", svg("M3 4h18v16H3zM3 9h18M3 14h18M9 4v16")],
      OFFSEASON ? ["merc", "Mercado", svg("M7 7h11l-3-3M17 17H6l3 3")] : ["calc", "Calcular", svg("M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2zM8 8h8M8 13h2M14 13h2M8 17h2M14 17h2")],
      ["game", "Juego", svg("M8 4h8v5a4 4 0 01-8 0zM5 5h3M16 5h3M12 13v4M8 20h8M9 17h6")]
    ];
    if (UNI) items.push(["uni", "La U", '<svg viewBox="0 0 24 24" aria-hidden="true" class="ni"><use href="#paw"/></svg>']);
    items.push(["more", "Más", svg("M4 7h16M4 12h16M4 17h16")]);
    $("#bnav").innerHTML = items.map(function (it) { return '<button type="button" data-go="' + it[0] + '">' + it[2] + "<span>" + it[1] + "</span></button>"; }).join("");
    $$("#bnav button").forEach(function (b) {
      b.addEventListener("click", function () {
        var g = b.dataset.go;
        if (g === "more") { $("#moreSheet").hidden = false; return; }
        show(g === "tabla" ? lastTabla : g); window.scrollTo(0, 0);
      });
    });
    var more = (OFFSEASON ? [["calc", "Calculadora"]] : [["merc", "Mercado de pases"]]).concat([["camino", OFF ? "Rumbo a " + NEXT_SEASON : "Camino al título"], ["stats", "Análisis de equipos"], ["players", "Goleadores"], ["squad", "Plantel"], ["evo", "Evolución de puntos"], ["pro", "Pronósticos"], ["hist", "Historia del club"], ["tit", "Títulos y Libertadores"], ["glos", "Glosario"], ["src", "Fuentes"]]);
    $("#moreList").innerHTML = more.map(function (m) { return '<button type="button" data-v="' + m[0] + '"' + (m[0] === "squad" || m[0] === "players" ? " hidden" : "") + ">" + m[1] + "</button>"; }).join("") + '<button type="button" id="moreTheme">Cambiar tema claro u oscuro</button>';
    $$("#moreList button[data-v]").forEach(function (b) { b.addEventListener("click", function () { closeSheet(); show(b.dataset.v); window.scrollTo(0, 0); }); });
    $("#moreTheme").addEventListener("click", function () { $("#themeBtn").click(); });
    $("#moreClose").addEventListener("click", closeSheet);
    $("#moreSheet").addEventListener("click", function (e) { if (e.target === this) closeSheet(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });
    ["acum", "A", "C", "cmp"].forEach(function (id) {
      $("#v-" + id).insertAdjacentHTML("afterbegin", '<div class="seg-tabla" role="group" aria-label="Elegir tabla"><button type="button" data-view="acum">Acumulado</button><button type="button" data-view="A">Apertura</button><button type="button" data-view="C">Clausura</button><button type="button" data-view="cmp">Comparar</button></div>');
    });
    $$(".seg-tabla button").forEach(function (b) { b.addEventListener("click", function () { show(b.dataset.view); }); });
    initCond();
  }

  function init() {
    if (D.demo) $("#demoBanner").hidden = false;
    else {
      var notes = [], NAMES = { A: "en el Apertura", C: "en el Clausura", T: "solo en el Acumulado" };
      ["A", "C", "T"].forEach(function (tor) {
        var items = Object.keys(ADJ[tor] || {}).map(function (id) { return BY[id].short + " " + (ADJ[tor][id] > 0 ? "+" : "\u2212") + Math.abs(ADJ[tor][id]); });
        if (items.length) notes.push(NAMES[tor] + ": " + items.join(", "));
      });
      var stale = (live.notes && live.notes.apertura_liga1pe) || {}, sk = Object.keys(stale);
      $("#liveInfoText").innerHTML = "<strong>Datos reales.</strong> Actualizado el " + fmtStamp(live.updated_at) + " (hora de Lima). Durante los partidos se comprueban nuevos resultados periódicamente. " +
        "Tablas: Liga1.pe, FutbolPeruano y Depor. Noticias y calendario de la U: universitario.pe." +
        (notes.length ? " Descuentos de puntos por sanción (" + notes.join("; ") + ")." : "") +
        (sk.length ? " La tabla de Apertura de Liga1.pe aún muestra " + sk.map(function (k) { return BY[k].short + " " + stale[k][0]; }).join(" y ") + "; la página usa " +
          sk.map(function (k) { return stale[k][1]; }).join(" y ") + ", que es lo que suman los marcadores y lo que cuadra con el Acumulado oficial." : "");

    }
    renderUni();
    renderNav();
    syncTabsH();
    renderTicker();
    renderHist(); renderTit(); renderGlos(); renderSources();
    document.querySelectorAll(".hist-site-nav [data-u-view]").forEach(function (button) {
      button.addEventListener("click", function () {
        show(button.dataset.uView);
        window.scrollTo(0, 0);
      });
    });
    $("#gloSearch").addEventListener("input", renderGlos);
    cur = defaultFecha();
    recompute();
    renderLegend();
    fillFechaSel();
    renderFixtures();
    $$(".seg button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.t === cur.t)); });
    renderAll();

    $$(".tabs button").forEach(function (b) {
      b.addEventListener("click", function () { show(b.dataset.view); });
      b.addEventListener("keydown", function (e) {
        var k = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!k) return;
        var all = $$(".tabs button:not([hidden])"), i = all.indexOf(b);
        var n = all[(i + k + all.length) % all.length]; n.focus(); show(n.dataset.view);
      });
    });
    $$(".seg button").forEach(function (b) {
      b.addEventListener("click", function () {
        cur.t = b.dataset.t;
        $$(".seg button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
        fillFechaSel(); renderFixtures();
      });
    });
    $("#fechaSel").addEventListener("change", function (e) { cur.f = +e.target.value; renderFixtures(); });
    $("#btnRandFecha").addEventListener("click", function () {
      randomize(D.fixtures.filter(function (x) { return x.t === cur.t && x.f === cur.f; }));
      fillFechaSel();
    });
    $("#btnRandAll").addEventListener("click", function () { randomize(D.fixtures); fillFechaSel(); });
    $("#btnClear").addEventListener("click", clearPreds);
    $$(".cols-btn").forEach(function (b) {
      b.addEventListener("click", function () {
        var on = b.getAttribute("aria-pressed") !== "true";
        b.setAttribute("aria-pressed", String(on));
        b.textContent = on ? "Ver menos columnas" : "Ver todas las columnas";
        b.nextElementSibling.classList.toggle("show-all", on);
      });
    });
    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-go=cmp]");
      if (b && b.classList.contains("kpi-cmp")) { show("cmp"); window.scrollTo(0, 0); }
    });
    $$(".go-cmp").forEach(function (b) { b.addEventListener("click", function () { show("cmp"); window.scrollTo(0, 0); }); });
    $("#btnSim").addEventListener("click", function () { renderPro(); proStale = false; });

    var themeBtn = $("#themeBtn");
    var saved = lsGet(THEME);
    if (saved) document.documentElement.setAttribute("data-theme", saved);
    themeBtn.addEventListener("click", function () {
      var attr = document.documentElement.getAttribute("data-theme");
      var dark = attr ? attr === "dark" : !matchMedia("(prefers-color-scheme: light)").matches;
      var next = dark ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next); lsSet(THEME, next);
      if (view === "evo") renderChart();
    });

    if (OFF) {
      var tc = $("#t-camino"); if (tc) tc.textContent = "Rumbo a " + NEXT_SEASON;
      loadRumbo();
    }
    initTooltips();
    loadPlayers();
    loadSquad();
    loadMercado();
    var h = location.hash.replace("#", "");
    if (["merc", "camino", "acum", "A", "C", "cmp", "stats", "squad", "players", "calc", "game", "evo", "pro", "uni", "hist", "tit", "glos", "src"].indexOf(h) >= 0 && (h !== "uni" || UNI)) show(h);
    else if (OFFSEASON) show("merc");
    updateNav(view);
    if (window.LIGA1_STATS_INIT) window.LIGA1_STATS_INIT(L1);
    if (window.LIGA1_GAME_INIT) window.LIGA1_GAME_INIT(L1);
  }

  init();
  }

  // Comprueba datos publicados sin recargar durante ediciones o predicciones activas.
  var publishedStamp = null, checking = false, pendingReload = false;
  function pollPublishedData() {
    if (document.hidden || checking || !window.fetch) return;
    checking = true;
    fetch("data/live.json?v=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (next) {
        if (!next || !next.complete || !next.fixtures || next.fixtures.length < 300) return;
        if (publishedStamp === null) { publishedStamp = next.updated_at; return; }
        if (publishedStamp !== next.updated_at) pendingReload = true;
        if (pendingReload && (!window.__L1 || window.__L1.canAutoRefresh())) {
          window.location.reload();
        }
      })
      .catch(function () { /* usar datos ya cargados */ })
      .then(function () { checking = false; });
  }
  function start() {
    if (window.LIVE) {
      publishedStamp = window.LIVE.updated_at || null;
      boot(window.LIVE);
    } else if (!window.fetch) {
      boot(null);
    } else {
      fetch("data/live.json?v=" + Date.now(), { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; })
        .then(function (j) {
          publishedStamp = j && j.updated_at || null;
          boot(j);
        });
    }
    setInterval(pollPublishedData, 120000);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) pollPublishedData();
    });
  }
  start();
})();
