#!/usr/bin/env python3
"""Mercado de pases de la Liga 1 2027: altas, bajas y renovaciones por club.

Fuentes:
  - site/liga1/data/mercado-base.json   movimientos verificados a mano, cada uno con su nota de prensa.
                                         Manda sobre lo automático y permite descartar falsos positivos.
  - Google Noticias (RSS, edición Perú)  titulares de los últimos 60 días por club. Solo se toman como
                                         movimiento los titulares con verbo de hecho consumado
                                         ("renovó", "es nuevo refuerzo", "se despide"...); los que usan
                                         condicional o hablan de interés quedan como rumores.

Escribe site/liga1/data/mercado.json. Si una consulta falla se conserva lo último válido de ese club.
Uso: python scripts/fetch_liga1_mercado.py [--dump]   (--dump imprime un resumen y no escribe el archivo)
"""
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "site" / "liga1" / "data"
OUT = DATA / "mercado.json"
BASE = DATA / "mercado-base.json"
LIMA = timezone(timedelta(hours=-5))
UA = {"User-Agent": "Mozilla/5.0 (compatible; Liga1-Mercado/1.0; +https://github.com/Willy4903/taller-estadistica-garrita)"}
DAYS = 60
SEASON = 2027

# Clubes de la Liga 1 2027. "q" es la búsqueda en Google Noticias; "names" son las formas en que la prensa
# nombra al club dentro de un titular (en minúsculas y sin tildes).
CLUBS = [
    {"id": "UNI", "name": "Universitario", "q": '"Universitario" OR "la U" Liga 1', "names": ["universitario", "la u", "cremas"]},
    {"id": "ALI", "name": "Alianza Lima", "q": '"Alianza Lima"', "names": ["alianza lima", "alianza", "blanquiazules", "intimos"]},
    {"id": "CRI", "name": "Sporting Cristal", "q": '"Sporting Cristal"', "names": ["sporting cristal", "cristal", "celestes", "rimenses"]},
    {"id": "MEL", "name": "FBC Melgar", "q": '"Melgar"', "names": ["melgar", "fbc melgar", "dominos"]},
    {"id": "CIE", "name": "Cienciano", "q": '"Cienciano"', "names": ["cienciano", "papa"]},
    {"id": "GAR", "name": "Deportivo Garcilaso", "q": '"Garcilaso"', "names": ["garcilaso", "deportivo garcilaso"]},
    {"id": "HUA", "name": "Sport Huancayo", "q": '"Sport Huancayo"', "names": ["sport huancayo", "huancayo", "rojo matador"]},
    {"id": "CUS", "name": "Cusco FC", "q": '"Cusco FC"', "names": ["cusco fc", "cusco"]},
    {"id": "AAT", "name": "Alianza Atlético", "q": '"Alianza Atlético"', "names": ["alianza atletico", "alianza atletico de sullana", "sullana"]},
    {"id": "CHA", "name": "Los Chankas", "q": '"Los Chankas"', "names": ["los chankas", "chankas"]},
    {"id": "JPI", "name": "Juan Pablo II College", "q": '"Juan Pablo II" fútbol', "names": ["juan pablo ii", "juan pablo ii college"]},
    {"id": "COM", "name": "Comerciantes Unidos", "q": '"Comerciantes Unidos"', "names": ["comerciantes unidos", "comerciantes"]},
    {"id": "GRA", "name": "Atlético Grau", "q": '"Atlético Grau"', "names": ["atletico grau", "grau"]},
    {"id": "MOQ", "name": "CD Moquegua", "q": '"Deportivo Moquegua" OR "CD Moquegua"', "names": ["deportivo moquegua", "cd moquegua", "moquegua"]},
    {"id": "ADT", "name": "ADT", "q": '"ADT" Tarma', "names": ["adt", "adt de tarma", "tarma"]},
    {"id": "USM", "name": "Universidad San Martín", "q": '"San Martín" Liga 1 club', "names": ["san martin", "universidad san martin", "santos"]},
    {"id": "MAN", "name": "Carlos A. Mannucci", "q": '"Mannucci"', "names": ["mannucci", "carlos mannucci", "carlos a mannucci", "carlistas"]},
    {"id": "SBO", "name": "Sport Boys", "q": '"Sport Boys"', "names": ["sport boys", "rosados", "boys"]},
]

TOPIC = "(fichaje OR refuerzo OR renovó OR renueva OR renovación OR \"nuevo jugador\" OR \"se despide\" OR \"no continuará\" OR salida OR firmó OR llega OR incorpora)"

RUMOR = re.compile(r"\b(podria|estaria|seria|interes|interesa|negocia|negociaciones|suena|sondea|tras los pasos|en la mira|cerca de|a un paso|"
                   r"quiere|busca|pretende|evalua|oferta|ofrecio|propuesta|tentado|tienta|candidato|opcion|rumor|habria|"
                   r"todo listo|seria el|ultimos detalles|en carpeta|pedido|pide|apunta)\b")
NAME_TOKEN = r"(?:[A-ZÁÉÍÓÚÑÜ][\wáéíóúñü'’.-]+|de|del|la|da|dos|van|y)"
NAME = rf"(?P<n>[A-ZÁÉÍÓÚÑÜ][\wáéíóúñü'’.-]+(?:\s+{NAME_TOKEN}){{0,4}})"
QNAME = rf"(?:['‘’\"“”]?{NAME}['‘’\"“”]?)"
CLUBX = r"(?P<c>[^,:;.!?¿¡]+?)"
END = r"(?=$|[\s,:;.!?¡¿(\-–—|])"

# (tipo, expresión). El orden importa: la primera que calza gana.
PATTERNS = [
    ("renovacion", rf"{QNAME}\s+(?:renovó|renueva|extendió su contrato|amplió su vínculo|renovó su (?:vínculo|contrato))\s+(?:con|en)\s+{CLUBX}{END}"),
    ("renovacion", rf"{CLUBX}\s+(?:renovó|renueva|oficializó la renovación de|anunció la renovación de|confirmó la renovación de)\s+(?:a\s+)?{QNAME}{END}"),
    ("renovacion", rf"{QNAME}\s+(?:se queda|seguirá|continuará|sigue)\s+en\s+{CLUBX}{END}"),
    ("alta", rf"{QNAME}\s+(?:es|será)\s+(?:el\s+)?(?:nuevo|primer|segundo|tercer|cuarto|quinto|flamante)\s+(?:refuerzo|fichaje|jugador|delantero|arquero|portero|defensa|defensor|volante|lateral|extremo|zaguero|central|mediocampista|atacante|goleador)\s+(?:de|del|para)\s+{CLUBX}{END}"),
    ("alta", rf"{QNAME}\s+(?:fichó|ficha|firmó|firma|llegó|llega|aterrizó)\s+(?:por|con|a|en)\s+{CLUBX}{END}"),
    ("alta", rf"{CLUBX}\s+(?:fichó|ficha|oficializó|anunció|presentó|confirmó|incorporó|incorpora|sumó|suma|firmó)\s+(?:a\s+)?(?:al?\s+|el\s+)?(?:fichaje de\s+|llegada de\s+|refuerzo\s+)?{QNAME}{END}"),
    ("alta", rf"(?:nuevo refuerzo|primer refuerzo|nuevo fichaje|bombazo)(?: de| del| para)\s+{CLUBX}\s*[:,-]\s*{QNAME}{END}"),
    ("baja", rf"{QNAME}\s+(?:se despide de|dejó|deja|abandona|se va de|salió de|sale de|se fue de|no seguirá en|no continuará en|no sigue en|se desvincula de)\s+{CLUBX}{END}"),
    ("baja", rf"{CLUBX}\s+(?:anunció|confirmó|oficializó)\s+la\s+salida\s+de\s+{QNAME}{END}"),
]
PATTERNS = [(k, re.compile(p)) for k, p in PATTERNS]
LEAD = re.compile(r"^(?:¡[^!]*!\s*|(?:oficial|confirmado|atención|atencion|bombazo|se queda|se va|ultimo momento|último momento|video|fotos?)\s*[:!.\-–—]\s*)+", re.I)
STOP_NAMES = {"liga", "club", "el", "la", "los", "las", "un", "una", "este", "esta", "nuevo", "oficial", "primer", "otro", "hinchas",
              "equipo", "plantel", "técnico", "tecnico", "dt", "entrenador", "comando", "director", "presidente", "gerente", "se", "ya", "así", "asi"}
ROLE_SKIP = re.compile(r"\b(tecnico|entrenador|dt|director|preparador|gerente|presidente|administrador|patrocinador|sponsor|auspiciador|"
                       r"camiseta|indumentaria|femenino|leonas|voley|futsal|reserva|sub ?\d\d|menores|estadio|sede)\b")


def fold(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def get(url, tries=3, timeout=40):
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2 * (i + 1))
    raise RuntimeError(f"{url}: {last}")


def split_title(raw):
    """Google Noticias termina el título con ' - Medio'."""
    raw = unescape(raw or "").strip()
    m = re.match(r"^(.*)\s+-\s+([^-]{2,60})$", raw)
    return (m.group(1).strip(), m.group(2).strip()) if m else (raw, "")


def news_for(club):
    q = f"{club['q']} {TOPIC} when:{DAYS}d"
    url = "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": q, "hl": "es-419", "gl": "PE", "ceid": "PE:es-419"})
    root = ET.fromstring(get(url))
    out = []
    for it in root.iter("item"):
        title, outlet = split_title(it.findtext("title"))
        src = it.find("source")
        if src is not None and src.text:
            outlet = src.text.strip()
        try:
            dt = parsedate_to_datetime(it.findtext("pubDate")).astimezone(LIMA)
        except Exception:  # noqa: BLE001
            continue
        out.append({"title": title, "outlet": outlet, "url": (it.findtext("link") or "").strip(), "date": dt.isoformat(timespec="minutes")})
    return out


def clean_name(n):
    n = re.sub(r"^(?:el|la|al|a)\s+", "", n.strip(" '‘’\"“”"))
    toks = n.split()
    # cortar en la primera palabra en minúscula que no sea partícula de apellido
    keep = []
    for t in toks:
        if keep and t[0].islower() and t not in ("de", "del", "la", "da", "dos", "van", "y"):
            break
        keep.append(t)
    while keep and keep[-1] in ("de", "del", "la", "da", "dos", "van", "y"):
        keep.pop()
    n = " ".join(keep).strip(" .,'’")
    if not n or fold(n) in STOP_NAMES or fold(n.split()[0]) in STOP_NAMES or len(n) < 3 or len(keep) > 4:
        return None
    return n


def club_matches(text, club):
    t = " " + fold(text) + " "
    return any(" " + nm + " " in t for nm in club["names"])


def other_club(text, club):
    """Devuelve el id de otro club de la liga si el texto lo nombra (para no confundir altas con bajas)."""
    for c in CLUBS:
        if c["id"] != club["id"] and club_matches(text, c):
            return c["id"]
    return None


NICK = re.compile(r"(?<=[A-ZÁÉÍÓÚÑa-záéíóúñ])\s+['‘’\"“”][A-ZÁÉÍÓÚÑ][^'‘’\"“”]{1,20}['‘’\"“”](?=\s+[A-ZÁÉÍÓÚÑ])")


def classify(item, club):
    title = NICK.sub("", LEAD.sub("", item["title"]).strip())
    f = fold(title)
    if "?" in title or RUMOR.search(f):
        return ("rumor", None)
    if ROLE_SKIP.search(f):
        return (None, None)
    for kind, rx in PATTERNS:
        m = rx.search(title)
        if not m:
            continue
        c_txt = m.group("c")
        if not club_matches(c_txt, club):
            # "X fichó por Melgar" visto desde la búsqueda de la U: es una baja si el titular nombra a la U como origen
            if kind == "alta" and club_matches(title, club) and other_club(c_txt, club):
                kind = "baja"
            else:
                continue
        n = clean_name(m.group("n"))
        if n and not club_matches(n, club) and not other_club(n, club):
            return (kind, n)
    return (None, None)


def person_key(name):
    """Apellido normalizado: 'José Rivera', 'Tunche Rivera' y 'J. Rivera' dan la misma clave dentro de un club."""
    t = fold(name).split()
    return t[-1] if t else ""


def build_club(club, items, base):
    moves, rumors, seen_urls = {}, [], set()
    for it in sorted(items, key=lambda x: x["date"]):
        if it["url"] in seen_urls:
            continue
        seen_urls.add(it["url"])
        if not club_matches(it["title"], club):
            continue
        kind, name = classify(it, club)
        src = {"title": it["title"], "outlet": it["outlet"], "url": it["url"], "date": it["date"]}
        if kind == "rumor":
            rumors.append(src)
        elif kind:
            k = (kind, person_key(name))
            mv = moves.setdefault(k, {"player": name, "type": kind, "status": "prensa", "detail": "", "date": it["date"][:10], "sources": [], "auto": True})
            if len(name) > len(mv["player"]):
                mv["player"] = name
            if all(s["outlet"] != it["outlet"] for s in mv["sources"]):
                mv["sources"].append(src)
    # Un movimiento automático necesita dos medios distintos (o el sitio oficial del club) para publicarse.
    auto = [m for m in moves.values() if len(m["sources"]) >= 2 or any("oficial" in fold(s["outlet"]) or fold(club["name"]) in fold(s["outlet"]) for s in m["sources"])]
    manual = [dict(m, auto=False) for m in base.get("moves", []) if m.get("club") == club["id"]]
    # exclusiones: falsos positivos y entrenadores (la sección es de jugadores); sin "club" o sin "type" valen para todos
    skip = {(t, person_key(x["player"])) for x in base.get("exclude", []) if x.get("club", club["id"]) == club["id"]
            for t in ([x["type"]] if x.get("type") else ["alta", "baja", "renovacion"])}
    # lo verificado a mano manda: una persona que ya figura en la base (con cualquier tipo) no se repite
    have = {person_key(m["player"]) for m in manual}
    merged = manual + [m for m in auto if person_key(m["player"]) not in have and (m["type"], person_key(m["player"])) not in skip]
    for m in merged:
        m.pop("club", None)
    out = {"altas": [], "bajas": [], "renovaciones": []}
    for m in sorted(merged, key=lambda x: x.get("date", ""), reverse=True):
        out[{"alta": "altas", "baja": "bajas", "renovacion": "renovaciones"}[m["type"]]].append(m)
    rumors.sort(key=lambda x: x["date"], reverse=True)
    out["rumores"] = rumors[:8]
    return out


def main():
    dump = "--dump" in sys.argv
    base = json.loads(BASE.read_text(encoding="utf-8")) if BASE.exists() else {}
    prev = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    prev_clubs = {c["id"]: c for c in prev.get("clubs", [])}
    now = datetime.now(LIMA).isoformat(timespec="minutes")
    meta = {c["id"]: c for c in base.get("clubs", [])}
    clubs, sources = [], {}
    for club in CLUBS:
        info = meta.get(club["id"], {})
        try:
            items = news_for(club)
            data = build_club(club, items, base)
            sources[club["id"]] = {"ok": True, "items": len(items), "retrieved_at": now}
        except Exception as e:  # noqa: BLE001
            print(f"[{club['id']}] {e}", file=sys.stderr)
            old = prev_clubs.get(club["id"])
            data = {k: old.get(k, []) for k in ("altas", "bajas", "renovaciones", "rumores")} if old else build_club(club, [], base)
            sources[club["id"]] = {"ok": False, "error": str(e)[:200], "retrieved_at": now}
        clubs.append({"id": club["id"], "name": club["name"], "status": info.get("status", "confirmado"), "note": info.get("note", ""), **data})
        time.sleep(1.5)
    out = {"season": SEASON, "updated_at": now, "window_days": DAYS, "status_note": base.get("status_note", ""),
           "status_sources": base.get("status_sources", []), "start": base.get("start", {}), "clubs": clubs, "sources": sources}
    if dump:
        for c in clubs:
            print(f"== {c['id']} altas {len(c['altas'])} bajas {len(c['bajas'])} renov {len(c['renovaciones'])} rumores {len(c['rumores'])}")
            for k in ("altas", "bajas", "renovaciones"):
                for m in c[k]:
                    print(f"   {k[:5]} {m['player']} ({'auto' if m.get('auto') else 'base'}) <- {m['sources'][0]['outlet'] if m['sources'] else ''}: {m['sources'][0]['title'] if m['sources'] else ''}")
        return
    if not any(s["ok"] for s in sources.values()) and prev:
        print("Ninguna consulta respondió; se conserva mercado.json", file=sys.stderr)
        return
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"mercado.json: {sum(len(c['altas']) + len(c['bajas']) + len(c['renovaciones']) for c in clubs)} movimientos en {len(clubs)} clubes")


if __name__ == "__main__":
    main()
