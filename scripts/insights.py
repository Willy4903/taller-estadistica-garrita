"""Traducción cuidada y lectura editorial de cada noticia con la API de Claude.

Es opcional: sin ANTHROPIC_API_KEY no hace nada y la portada usa la traducción local (argostranslate)
y la lectura general por tema. Cada noticia se procesa una sola vez; el resultado queda guardado en
el propio ítem (campo "ia") y se conserva en las actualizaciones siguientes.
"""
import json
import os
import sys
from datetime import datetime, timedelta, timezone

MODEL = os.environ.get("IA_RADAR_MODEL", "claude-opus-5-5")
MAX_ITEMS = int(os.environ.get("IA_RADAR_MAX_ANALISIS", "60"))  # tope por ejecución (controla el costo)
BATCH = 6
DAYS = 30

SYSTEM = """Eres editor de un observatorio de inteligencia artificial para lectores de Perú y Latinoamérica \
(profesionales, docentes, analistas de datos y responsables de decisiones). Recibes noticias en inglés \
con título, resumen y fuente. Para cada una devuelves, en español neutro con uso peruano:

- titulo: traducción natural y precisa del título. No traduzcas nombres de productos, modelos, empresas \
ni personas (GPT-6.3 Astra, Claude, Gemini, Nemotron, The Verge, etc.).
- resumen: qué pasó, en 1 o 2 oraciones claras, solo con hechos del título y el resumen.
- por_que_importa: lectura analítica propia de esta noticia en 2 o 3 oraciones. Explica la consecuencia \
concreta (costo, capacidad, riesgo, competencia, regulación, adopción) y cómo se relaciona con la \
tendencia del sector. Nada de frases genéricas que sirvan para cualquier noticia.
- a_quien_afecta: actores concretos (por ejemplo, "equipos que pagan la API de X", "universidades que \
evalúan con IA", "empresas con datos personales de clientes"), en una oración.
- que_vigilar: la señal verificable que conviene seguir después (un precio, una fecha, una decisión, \
un resultado), en una oración.

Reglas: si el resumen no describe la noticia (por ejemplo, describe una imagen o es un texto de \
portada), básate solo en el título y no repitas ese texto. Los comunicados de una empresa en primera \
persona ("presentamos", "nuestro") se reescriben en tercera persona. No inventes cifras, fechas, citas ni hechos que no estén en la noticia; el contexto general del \
sector sí está permitido, pero preséntalo como lectura y no como dato. Si la noticia es poco relevante o \
publicitaria, dilo con sobriedad en por_que_importa. Si hay una implicancia clara para Perú o \
Latinoamérica, menciónala; si no, no la fuerces. Sin emojis, sin signos de exclamación, sin adjetivos \
de marketing, sin guion largo como inciso."""

_FIELDS = ("titulo", "resumen", "por_que_importa", "a_quien_afecta", "que_vigilar")
SCHEMA = {
    "type": "object",
    "properties": {
        "items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"id": {"type": "integer"}, **{f: {"type": "string"} for f in _FIELDS}},
                "required": ["id", *_FIELDS],
                "additionalProperties": False,
            },
        }
    },
    "required": ["items"],
    "additionalProperties": False,
}


def pending(items, now_utc, limit=MAX_ITEMS):
    """Noticias recientes sin análisis, de la más nueva a la más antigua."""
    since = (now_utc - timedelta(days=DAYS)).strftime("%Y-%m-%dT%H:%M:%SZ")
    todo = [i for i in items if not i.get("ia") and i.get("published", "") >= since]
    return sorted(todo, key=lambda i: i["published"], reverse=True)[:limit]


def prompt(batch):
    rows = [{"id": n, "fuente": i.get("source", ""), "titulo": i["title"], "resumen": i.get("summary", "")}
            for n, i in enumerate(batch)]
    return "Analiza estas noticias y devuelve un objeto por cada id:\n" + json.dumps(rows, ensure_ascii=False, indent=1)


def clean(text):
    return " ".join(str(text).replace("—", ", ").split()).strip()


def apply(batch, result, today):
    """Copia al ítem la traducción y la lectura; ignora respuestas incompletas."""
    done = 0
    for r in result.get("items", []):
        idx = r.get("id")
        if not isinstance(idx, int) or not 0 <= idx < len(batch):
            continue
        vals = {f: clean(r.get(f, "")) for f in _FIELDS}
        if not all(vals.values()):
            continue
        item = batch[idx]
        item["title_es"] = vals["titulo"]
        item["summary_es"] = vals["resumen"]
        item["ia"] = {"why": vals["por_que_importa"], "affects": vals["a_quien_afecta"],
                      "watch": vals["que_vigilar"], "model": MODEL, "date": today}
        done += 1
    return done


def _call(client, batch, with_fallback=True):
    kwargs = dict(
        model=MODEL,
        max_tokens=16000,
        system=SYSTEM,
        thinking={"type": "adaptive"},
        output_config={"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}},
        messages=[{"role": "user", "content": prompt(batch)}],
    )
    if with_fallback:
        return client.beta.messages.create(betas=["server-side-fallback-2026-07-01"], fallbacks="default", **kwargs)
    return client.messages.create(**kwargs)


def enrich(items, now_utc):
    """Traduce y analiza las noticias pendientes. Devuelve el estado para status.json."""
    if not os.environ.get("ANTHROPIC_API_KEY"):
        return {"ok": False, "count": 0, "note": "Sin ANTHROPIC_API_KEY: se usa la traducción local"}
    todo = pending(items, now_utc)
    if not todo:
        return {"ok": True, "count": 0}
    try:
        import anthropic
    except ImportError:
        return {"ok": False, "count": 0, "note": "Falta el paquete anthropic"}
    client = anthropic.Anthropic()
    today = now_utc.strftime("%Y-%m-%d")
    done, errors, fallback = 0, [], True
    for start in range(0, len(todo), BATCH):
        batch = todo[start:start + BATCH]
        try:
            try:
                resp = _call(client, batch, fallback)
            except anthropic.BadRequestError:
                if not fallback:
                    raise
                fallback = False  # la cuenta no admite la reasignación automática: se sigue sin ella
                resp = _call(client, batch, False)
        except anthropic.AuthenticationError:
            errors.append("Clave de API no válida")
            break
        except anthropic.RateLimitError:
            errors.append("Límite de uso alcanzado; se completará en la siguiente ejecución")
            break
        except (anthropic.APIStatusError, anthropic.APIConnectionError) as e:
            errors.append(f"{type(e).__name__}: {str(e)[:120]}")
            continue
        if resp.stop_reason != "end_turn":
            errors.append(f"Respuesta incompleta ({resp.stop_reason})")
            continue
        text = next((b.text for b in resp.content if b.type == "text"), "")
        try:
            done += apply(batch, json.loads(text), today)
        except json.JSONDecodeError:
            errors.append("Respuesta sin JSON válido")
    for e in errors:
        print(f"Análisis de noticias: {e}", file=sys.stderr)
    return {"ok": not errors or done > 0, "count": done, "pending": len(todo) - done,
            **({"note": "; ".join(dict.fromkeys(errors))} if errors else {})}


if __name__ == "__main__":  # prueba manual: python scripts/insights.py site/data/current/news.json
    from pathlib import Path
    from common import read_json, write_json
    path = Path(sys.argv[1])
    data = read_json(path, {})
    print(enrich(data["items"], datetime.now(timezone.utc)))
    write_json(path, data)
