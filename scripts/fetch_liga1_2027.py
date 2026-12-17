#!/usr/bin/env python3
"""Novedades de cara a la temporada 2027 para la página de la U (site/liga1/).

Escribe site/liga1/data/rumbo2027.json con tres bloques:
  - oficial: anuncios de fútbol masculino de universitario.pe (altas, renovaciones,
    salidas y pretemporada), que se acumulan entre ejecuciones.
  - prensa:  titulares de Google Noticias (Perú) sobre el mercado de la U, la
    Liga 1 2027 y la Copa Libertadores 2027, clasificados por sección.
  - estado:  resultado de cada consulta.

Se descartan las notas que solo hablan de la temporada 2026. Si una consulta
falla se conservan sus notas anteriores.
"""
import json
import re
import sys
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_liga1 import UNI_SITE, fold, get, parse_news  # noqa: E402
from common import ROOT  # noqa: E402

OUT = ROOT / "site" / "liga1" / "data" / "rumbo2027.json"
DESDE = "2026-11-23"          # cierre del Clausura 2026: lo anterior no es mercado 2027
DIAS_PRENSA = 30              # antigüedad máxima de los titulares de prensa
MAX_POR_SECCION = 14

CONSULTAS = [
    ("mercado", "Universitario 2027"),
    ("mercado", "Universitario fichajes"),
    ("mercado", "Universitario renovó OR refuerzo OR salida"),
    ("liga1", "\"Liga 1 2027\""),
    ("liga1", "Liga 1 2027 calendario OR formato OR inicio"),
    ("libertadores", "Copa Libertadores 2027 Universitario"),
    ("libertadores", "Libertadores 2027 equipos peruanos"),
]

RE_U = re.compile(r"universitario|\bla u\b|\bcrema|\bcremas\b|\bate\b|bustos", re.I)
RE_MERCADO = re.compile(r"fichaj|refuerzo|\baltas?\b|\bbajas?\b|renov|contrat|llega|firm|salida|se va\b|se queda|seguir|seguirá|continu|"
                        r"préstamo|prestamo|deja\b|despid|retir|mercado|plantel|plantilla|nuevo|regres|vuelve|interés|interes|"
                        r"rumor|oficializ|anunci|sub-?23|pretemporada|noche crema|camiseta|presenta", re.I)
RE_TORNEO = re.compile(r"inicio|inicia|empieza|arranca|calendario|fixture|formato|bases|reglamento|el niño|zonal|grupos|"
                       r"\bequipos\b|\bclubes\b|programaci|cambios|recopa|torneo|apertura|clausura|descenso|cupos|"
                       r"\bfecha|sorteo|televis|derechos|estadio", re.I)
RE_PERU = re.compile(r"universitario|\bla u\b|crema|peruan|perú|peru|alianza|cristal|melgar|huancayo|cusco", re.I)
RE_SOLO_2026 = re.compile(r"campe[oó]n de la liga 1 2026|final de la liga 1 2026|tetracampeon|tricampe|penales|"
                          r"subcampe|semifinal|final nacional|gan[oó] la final|perdi[oó] la final", re.I)

TIPOS = [  # (tipo, patrón); el primero que coincide manda
    ("resumen", re.compile(r"altas[,y ]+bajas|altas, bajas|mercado de pases|todos los fichajes|caras nuevas|fichajes de universitario", re.I)),
    ("renovacion", re.compile(r"renov|se queda|me quedo|seguir[áa]|continuar[áa]|contin[uú]a|continuidad|extiende|no se mueve", re.I)),
    ("salida", re.compile(r"salida|\bbajas?\b|no seguir|no continuar|deja\b|dejar[áa]|se va\b|se ir[áa]|despid|retir|préstamo|prestamo|purga|adi[oó]s|"
                          r"gracias por|gracias,|no va m[aá]s", re.I)),
    ("alta", re.compile(r"refuerzo|fichaje|nuevo jugador|llega|firm|contrat|incorpor|regres|vuelve|bienvenid|se suma|oficializ", re.I)),
    ("pretemporada", re.compile(r"pretemporada|noche crema|amistoso|camiseta|presentaci", re.I)),
]
RE_RUMOR = re.compile(r"habr[ií]a|ser[ií]a|podr[ií]a|rumor|inter[eé]s|interesa|suena|seguir[ií]a|acercaron|estar[ií]a|"
                      r"tendr[ií]a|\?|negociaci|en carpeta|en la mira|sondea|candidato|opci[oó]n", re.I)


RE_EX = re.compile(r"\bex[ -]?(universitario|crema)|exjugador|exdelantero|exvolante|exdefensa|exarquero", re.I)


def tipo_de(titulo):
    for tipo, rx in TIPOS:
        if rx.search(titulo):
            return tipo
    return "general"


def es_de_2026(titulo):
    return ("2027" not in titulo and "2026" in titulo) or (RE_SOLO_2026.search(titulo) and "2027" not in titulo)


def seccion_de(seccion_consulta, titulo):
    """Devuelve la sección final del titular o None si no corresponde a 2027."""
    if es_de_2026(titulo) or RE_EX.search(titulo):
        return None
    if RE_U.search(titulo) and RE_MERCADO.search(titulo) and "libertadores" not in titulo.lower():
        return "mercado"
    low = titulo.lower()
    if "libertadores" in low and ("2027" in titulo or re.search(r"sorteo|bombo|rival|fase", low)) and RE_PERU.search(titulo):
        return "libertadores"
    if re.search(r"liga 1", low) and ("2027" in titulo) and RE_TORNEO.search(titulo) and not (RE_MERCADO.search(titulo) and not RE_TORNEO.search(titulo)):
        return "liga1"
    if seccion_consulta == "mercado" and RE_U.search(titulo) and "2027" in titulo:
        return "mercado"
    return None


def google_news(q):
    url = ("https://news.google.com/rss/search?q=" + urllib.parse.quote(q + " when:30d") +
           "&hl=es-419&gl=PE&ceid=PE:es-419")
    root = ET.fromstring(get(url, tries=2, timeout=30))
    for it in root.iter("item"):
        titulo = (it.findtext("title") or "").strip()
        fuente_el = it.find("source")
        fuente = (fuente_el.text or "").strip() if fuente_el is not None else ""
        if fuente and titulo.endswith(" - " + fuente):
            titulo = titulo[: -len(fuente) - 3].strip()
        try:
            fecha = parsedate_to_datetime(it.findtext("pubDate")).astimezone(timezone.utc)
        except (TypeError, ValueError):
            continue
        yield {"title": titulo, "url": (it.findtext("link") or "").strip(), "source": fuente,
               "source_url": fuente_el.get("url") if fuente_el is not None else "",
               "date": fecha.strftime("%Y-%m-%dT%H:%M:%SZ")}


def clave(titulo):
    return " ".join(fold(titulo).split()[:12])


def main():
    ahora = datetime.now(timezone.utc)
    previo = {}
    if OUT.exists():
        try:
            previo = json.loads(OUT.read_text(encoding="utf-8"))
        except ValueError:
            previo = {}
    estado = {}

    # 1) Anuncios oficiales del club (se acumulan; universitario.pe solo lista las últimas notas)
    oficial = {n["url"]: dict(n, type=tipo_de(n["title"])) for n in previo.get("oficial", [])}
    try:
        notas = parse_news(get(UNI_SITE + "/noticias", tries=2, timeout=40), limit=40)
        try:
            notas += parse_news(get(UNI_SITE + "/", tries=2, timeout=40), limit=20)
        except Exception as e:  # noqa: BLE001
            print("  portada no disponible:", e)
        nuevas = 0
        for n in notas:
            t = n.get("title", "")
            if n.get("category") != "Fútbol masculino" or n.get("date", "") < DESDE:
                continue
            tipo = tipo_de(t)
            if tipo == "general" and "2027" not in t:
                continue  # previas, acreditaciones y notas de partidos de 2026
            if n["url"] not in oficial:
                nuevas += 1
            oficial[n["url"]] = {"title": t, "url": n["url"], "date": n["date"], "type": tipo,
                                 "image": n.get("image"), "source": "Universitario de Deportes (oficial)"}
        estado["universitario.pe"] = {"ok": True, "detalle": f"{len(notas)} notas leídas, {nuevas} anuncios nuevos"}
    except Exception as e:  # noqa: BLE001
        estado["universitario.pe"] = {"ok": False, "detalle": str(e)[:200]}

    # 2) Prensa (Google Noticias, Perú)
    limite = (ahora - timedelta(days=DIAS_PRENSA)).strftime("%Y-%m-%dT%H:%M:%SZ")
    prensa = {}
    for it in previo.get("prensa", []):
        # Las reglas pueden cambiar: se reclasifica también lo guardado.
        s = seccion_de(it.get("section", ""), it.get("title", ""))
        if it.get("date", "") >= limite and s:
            it.update({"section": s, "type": tipo_de(it["title"]) if s == "mercado" else s,
                       "rumor": s == "mercado" and bool(RE_RUMOR.search(it["title"])),
                       "u": bool(RE_U.search(it["title"]))})
            prensa[clave(it["title"])] = it
    for sec, q in CONSULTAS:
        try:
            n = 0
            for it in google_news(q):
                if it["date"] < limite or it["date"][:10] < DESDE:
                    continue
                s = seccion_de(sec, it["title"])
                if not s:
                    continue
                k = clave(it["title"])
                if k in prensa and prensa[k]["date"] <= it["date"]:
                    continue
                it.update({"section": s, "type": tipo_de(it["title"]) if s == "mercado" else s,
                           "rumor": s == "mercado" and bool(RE_RUMOR.search(it["title"])),
                       "u": bool(RE_U.search(it["title"]))})
                prensa[k] = it
                n += 1
            estado[f"Google Noticias · {q}"] = {"ok": True, "detalle": f"{n} titulares 2027"}
        except Exception as e:  # noqa: BLE001
            estado[f"Google Noticias · {q}"] = {"ok": False, "detalle": str(e)[:200]}

    if not any(v["ok"] for v in estado.values()) and previo:
        print("Ninguna fuente respondió; se conserva el archivo anterior.")
        return 1

    # Un anuncio oficial del club manda sobre la misma noticia en prensa.
    claves_oficiales = {clave(n["title"]) for n in oficial.values()}
    items = sorted((p for k, p in prensa.items() if k not in claves_oficiales), key=lambda x: x["date"], reverse=True)
    recorte = []
    for sec in ("mercado", "liga1", "libertadores"):
        recorte += [p for p in items if p["section"] == sec][:MAX_POR_SECCION]
    recorte.sort(key=lambda x: x["date"], reverse=True)

    out = {
        "temporada": 2027,
        "generado": ahora.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "oficial": sorted(oficial.values(), key=lambda n: n["date"], reverse=True),
        "prensa": recorte,
        "estado": estado,
        "nota": "Anuncios oficiales: universitario.pe. Prensa: titulares de Google Noticias (Perú); "
                "los marcados como rumor usan condicional o hablan de interés, no de contratos firmados.",
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    por_sec = {s: sum(1 for p in recorte if p["section"] == s) for s in ("mercado", "liga1", "libertadores")}
    print(f"rumbo2027.json: {len(out['oficial'])} anuncios oficiales, prensa {por_sec}")
    for k, v in estado.items():
        print(f"  {'ok ' if v['ok'] else 'ERR'} {k}: {v['detalle']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
