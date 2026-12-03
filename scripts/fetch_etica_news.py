"""Noticias sobre IA, ética y regulación para site/etica-ia (cada dos horas).

Lee feeds RSS de medios peruanos y de organismos públicos e internacionales, se queda
solo con lo que trata de inteligencia artificial, datos personales o deepfakes, y escribe
site/etica-ia/data/news.json. Si una fuente falla, se registra el error y se conservan
las noticias que ya estaban publicadas. Solo usa la biblioteca estándar.
"""
import html
import json
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "site" / "etica-ia" / "data" / "news.json"
KEEP_DAYS = 30
LIMA = timezone(timedelta(hours=-5))
SCHEDULE = [f"{hour:02d}:07" for hour in range(1, 24, 2)]  # 7 */2 UTC, Lima UTC-5


def gnews(query):
    q = urllib.parse.quote(query)
    return f"https://news.google.com/rss/search?q={q}&hl=es-419&gl=PE&ceid=PE:es-419"


# (id, nombre visible, url del feed, región por defecto, tipo, sitio web)
SOURCES = [
    ("gestion", "Gestión", "https://gestion.pe/arc/outboundfeeds/rss/?outputType=xml", "Perú", "Diario de economía y negocios", "https://gestion.pe"),
    ("gestion-tec", "Gestión · Tecnología", "https://gestion.pe/arc/outboundfeeds/rss/category/tecnologia/?outputType=xml", "Perú", "Diario de economía y negocios", "https://gestion.pe/tecnologia/"),
    ("gestion-gn", "Gestión (búsqueda IA)", gnews('"inteligencia artificial" site:gestion.pe'), "Perú", "Diario de economía y negocios", "https://gestion.pe"),
    ("elcomercio", "El Comercio · Tecnología", "https://elcomercio.pe/arc/outboundfeeds/rss/category/tecnologia/?outputType=xml", "Perú", "Diario nacional", "https://elcomercio.pe/tecnologia/"),
    ("andina", "Andina (búsqueda IA)", gnews('"inteligencia artificial" site:andina.pe'), "Perú", "Agencia oficial de noticias", "https://andina.pe"),
    ("elperuano", "El Peruano (búsqueda IA)", gnews('"inteligencia artificial" site:elperuano.pe'), "Perú", "Diario oficial", "https://elperuano.pe"),
    ("gobpe", "Gob.pe: PCM y SGTD (búsqueda IA)", gnews('"inteligencia artificial" site:gob.pe'), "Perú", "Portal del Estado peruano", "https://www.gob.pe"),
    ("infobae", "Infobae Perú (búsqueda IA)", gnews('"inteligencia artificial" Perú site:infobae.com'), "Perú", "Medio digital", "https://www.infobae.com/peru/"),
    ("cepal", "CEPAL (búsqueda IA)", gnews('"inteligencia artificial" site:cepal.org'), "Latam", "Organismo de Naciones Unidas", "https://www.cepal.org"),
    ("unesco", "UNESCO (búsqueda IA)", gnews('"inteligencia artificial" ética site:unesco.org'), "Mundo", "Organismo de Naciones Unidas", "https://www.unesco.org"),
    ("regulacion-pe", "Prensa peruana: regulación de IA", gnews('"inteligencia artificial" Perú (ley OR reglamento OR regulación OR "Ley 31814")'), "Perú", "Búsqueda temática en medios", "https://news.google.com"),
    ("uso-pe", "Perú: uso responsable y adopción de IA", gnews('"inteligencia artificial" Perú ("uso responsable" OR capacitación OR "sector público" OR educación OR salud)'), "Perú", "Búsqueda temática en medios", "https://news.google.com"),
    ("privacidad-pe", "Perú: protección de datos y riesgos de IA", gnews('"inteligencia artificial" Perú ("datos personales" OR deepfakes OR fraude OR ciberseguridad)'), "Perú", "Búsqueda temática en medios", "https://news.google.com"),
    ("normas-latam", "Latinoamérica: regulación y gobernanza de IA", gnews('"inteligencia artificial" (regulación OR gobernanza OR ética OR reglamento) ("América Latina" OR Chile OR Colombia OR Brasil OR México)'), "Latam", "Búsqueda temática en medios", "https://news.google.com"),
    ("normas-mundo", "Mundo: normatividad y seguridad de IA", gnews('("inteligencia artificial" OR "artificial intelligence") ("AI Act" OR "AI safety" OR "AI governance" OR regulación)'), "Mundo", "Búsqueda temática en medios", "https://news.google.com"),
]

# Exige un nexo explícito con IA y un tema pertinente. No basta "tecnología",
# "empresa", "datos personales" o una noticia sobre un nuevo producto.
AI = re.compile(
    r"inteligencia artificial|artificial intelligence|\bIA\b|\bAI\b|\bI\.A\.|chatgpt|openai|anthropic|"
    r"deepfakes?|aprendizaje autom|machine learning|\bLLMs?\b|modelos? de lenguaje|ley\s*31814",
    re.I,
)
TOPICS = [
    ("normativa", r"\b(?:ley(?:es)?|reglament\w*|normativ\w*|decretos?|legislaci[oó]n|regulaci[oó]n|regulaci[oó]nes|regulador\w*|sancion\w*|multa\w*|prohibici[oó]n|vac[ií]o legal|AI Act|regulation|legislation|legal framework|law|liability|copyright|derechos? de autor|propiedad intelectual|proyecto de ley|congreso propone)\b"),
    ("privacidad", r"datos personales|protecci[oó]n de datos|privacidad|privacy|data protection|consentimiento|biometr[ií]a|vigilancia biom[eé]trica|confidencialidad"),
    ("seguridad", r"deepfakes?|desinformaci[oó]n|fraudes?|estafas?|ciberseguridad|seguridad (?:digital|inform[aá]tica|avanzada|de (?:la IA|los modelos|los agentes))|medidas de seguridad|cybersecurity|AI safety|agent safety|manipulaci[oó]n|violencia digital|contenido (?:falso|sint[eé]tico)|sin etiquetar|no est[eé] etiquetado|audios? falsos?|fotos? fals[ao]s?|videos? falsos?"),
    ("gobernanza", r"gobernanza|governance|rendici[oó]n de cuentas|supervisi[oó]n humana|auditor[ií]a algor[ií]tmica|evaluaci[oó]n de riesgos|gesti[oó]n de riesgos|responsabilidad algor[ií]tmica|estrategia nacional de IA|agenda digital|estado de preparaci[oó]n|evaluaci[oó]n del estado de preparaci[oó]n|readiness assessment|marcos? (?:de IA|de gobernanza)|pol[ií]ticas? (?:p[uú]blicas? de IA|de uso de IA)"),
    ("etica", r"[eé]tica|ethical|uso responsable|responsible (?:AI|use)|sesgos?|discriminaci[oó]n|equidad algor[ií]tmica|transparencia algor[ií]tmica|explicabilidad|derechos? humanos|human rights|integridad acad[eé]mica|plagio|bienestar humano|herramienta valiosa que requiere vigilancia"),
    ("uso", r"\b(?:uso|utilizaci[oó]n|aplicaci[oó]n|implementaci[oó]n|adopci[oó]n|capacita\w*|formaci[oó]n|alfabetizaci[oó]n|competencias digitales|aprendizaje|educaci[oó]n|docentes?|estudiantes?|trabajadores?|empleo|automatizaci[oó]n|asistencia judicial|notificaciones judiciales|certificaci[oó]n ambiental|sector p[uú]blico|servicios p[uú]blicos|salud p[uú]blica|dengue|huaicos?|diagn[oó]stico)\b"),
]
RULES = [(name, re.compile(pattern, re.I)) for name, pattern in TOPICS]
# Excluir lanzamientos, precios, hardware y noticias comerciales sin dimensión temática.
PRODUCT = re.compile(r"lanzamiento|lanza\b|nuevo modelo|nueva versi[oó]n|ya disponibles|ahora disponible|precio|chips?|semiconductores|cotizaci[oó]n|valoraci[oó]n|ronda de inversi[oó]n|funding|new model|launches|release\b", re.I)
MAX_PER_TOPIC = 160

def classify(title, summary=""):
    text = f"{title} {summary}"
    if not AI.search(text):
        return None
    for name, rule in RULES:
        if rule.search(text):
            if name == "uso" and PRODUCT.search(title):
                continue
            return name
    return None

REGION_HINTS = [
    ("Europa", re.compile(r"\bUE\b|Unión Europea|europe|AI Act|Bruselas", re.I)),
    ("Latam", re.compile(r"Chile|Brasil|Colombia|México|Argentina|Uruguay|Ecuador|América Latina|Latinoamérica|CEPAL", re.I)),
]


def clean(text, limit=None):
    text = html.unescape(re.sub(r"<[^>]+>", " ", text or ""))
    text = re.sub(r"\s+", " ", text).strip()
    if limit and len(text) > limit:
        text = text[: limit - 1].rsplit(" ", 1)[0] + "…"
    return text


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; etica-ia-news/1.0)"})
    with urllib.request.urlopen(req, timeout=25) as r:
        return r.read()


def parse_date(raw):
    if not raw:
        return None
    try:
        dt = parsedate_to_datetime(raw)
    except (TypeError, ValueError):
        try:
            dt = datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
        except ValueError:
            return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def parse(raw, src):
    sid, name, _, region, _, _ = src
    root = ET.fromstring(raw)
    strip = lambda tag: tag.rsplit("}", 1)[-1]
    out = []
    for node in root.iter():
        if strip(node.tag) not in ("item", "entry"):
            continue
        f = {}
        for child in node:
            key = strip(child.tag)
            if key == "link":
                f.setdefault("link", child.get("href") or (child.text or "").strip())
            elif key == "source":
                f["source"] = (child.text or "").strip()
            elif key not in f:
                f[key] = "".join(child.itertext())
        title = clean(f.get("title"), 220)
        link = (f.get("link") or "").strip()
        dt = parse_date(f.get("pubDate") or f.get("published") or f.get("updated"))
        summary = clean(f.get("description") or f.get("summary"), 320)
        outlet = f.get("source") or name.split(" (")[0].split(" · ")[0]
        # Google News añade " - Medio" al final del título.
        if "news.google.com" in src[2] and " - " in title:
            title, _, tail = title.rpartition(" - ")
            outlet = f.get("source") or tail
        if not title or not link or not dt:
            continue
        if not AI.search(f"{title} {summary}"):
            continue
        if summary.lower().startswith(title.lower()[:40]):
            summary = ""
        reg = region
        for label, rx in REGION_HINTS:
            if rx.search(title):
                reg = label
                break
        topic = classify(title, summary)
        if not topic:
            continue
        if urllib.parse.urlsplit(link).scheme not in ("http", "https"):
            continue
        out.append({"t": title, "u": link, "d": dt.isoformat(), "f": outlet, "r": reg, "s": summary, "src": sid, "c": "etica" if topic != "uso" else "uso", "topic": topic})
    return out


def norm(title):
    return re.sub(r"[^a-z0-9áéíóúñ ]", "", title.lower())[:80]


def main():
    now = datetime.now(timezone.utc)
    old = {}
    if OUT.exists():
        try:
            old = json.loads(OUT.read_text(encoding="utf-8"))
        except ValueError:
            old = {}
    items, status = [], []
    for src in SOURCES:
        sid, name, url, region, kind, site = src
        entry = {"id": sid, "name": name, "kind": kind, "site": site, "feed": url, "region": region}
        try:
            got = parse(fetch(url), src)
            items.extend(got)
            entry.update(ok=True, count=len(got))
        except Exception as exc:  # una fuente caída no detiene a las demás
            entry.update(ok=False, count=0, error=f"{type(exc).__name__}: {str(exc)[:120]}")
            items.extend(i for i in old.get("items", []) if i.get("src") == sid)
        status.append(entry)
        print(f"{name}: {'ok' if entry['ok'] else 'ERROR'} ({entry['count']})", file=sys.stderr)

    cutoff = now - timedelta(days=KEEP_DAYS)
    # Conserva el archivo de 30 días aun cuando el RSS deje de mostrar una nota.
    seen, final, counts = set(), [], {}
    for item in sorted(items + old.get("items", []), key=lambda x: x["d"], reverse=True):
        dt = parse_date(item.get("d"))
        if not dt or dt < cutoff or dt > now + timedelta(minutes=5):
            continue
        topic = classify(item.get("t", ""), item.get("s", ""))
        if not topic or urllib.parse.urlsplit(item.get("u", "")).scheme not in ("http", "https"):
            continue
        key = norm(item["t"])
        if key in seen or counts.get(topic, 0) >= MAX_PER_TOPIC:
            continue
        seen.add(key)
        counts[topic] = counts.get(topic, 0) + 1
        final.append(dict(item, topic=topic, c="uso" if topic == "uso" else "etica"))

    if not any(s["ok"] for s in status):
        print("Todas las fuentes fallaron: se conservan los datos anteriores.", file=sys.stderr)
        old["checked"] = now.isoformat()
        old["schedule_lima"] = SCHEDULE
        old["sources"] = status
        old.setdefault("items", [])
        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_text(json.dumps(old, ensure_ascii=False, indent=1), encoding="utf-8")
        return 0

    # Comparar con el último corte válido, no con la fecha editorial de la noticia.
    baseline = {norm(i["t"]): i for i in old.get("items", []) if i.get("t")}
    comparable = bool(old.get("updated"))
    added, revised = [], []
    if comparable:
        for item in final:
            previous = baseline.get(norm(item["t"]))
            if previous is None:
                added.append(item)
            elif any(previous.get(k) != item.get(k) for k in ("t", "u", "d", "f", "r", "s")):
                revised.append(item)
    delta = {
        "checked": now.isoformat(), "baseline": old.get("updated"),
        "comparable": comparable, "added_count": len(added),
        "revised_count": len(revised),
        "items": [dict(i, change="new") for i in added] + [dict(i, change="revised") for i in revised],
    }
    last_changes = delta if added or revised else old.get("last_changes")
    if last_changes:
        kept = []
        for item in last_changes.get("items", []):
            topic = classify(item.get("t", ""), item.get("s", ""))
            if topic:
                kept.append(dict(item, topic=topic))
        last_changes = dict(last_changes, items=kept)
    data = {
        "checked": now.isoformat(),
        "changes": delta,
        "last_changes": last_changes,
        "updated": now.isoformat(),
        "updated_lima": now.astimezone(LIMA).strftime("%d/%m/%Y %H:%M"),
        "schedule_lima": SCHEDULE,
        "keep_days": KEEP_DAYS,
        "topic_schema": 1,
        "sources": status,
        "items": final,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(final)} noticias guardadas en {OUT}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
