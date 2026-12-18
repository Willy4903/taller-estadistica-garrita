"""Contratos del análisis de noticias: sin clave no toca nada, aplica solo respuestas completas y conserva lo pagado."""
from datetime import datetime, timezone
import json
import os
import sys
import types
import unittest
from unittest.mock import patch

import feeds
import insights

NOW = datetime(2026, 12, 18, 15, 0, tzinfo=timezone.utc)


def item(n, title="Model X launches", **kw):
    return {"title": f"{title} {n}", "summary": "A new model was released with a larger context window.",
            "link": f"https://e.com/{n}", "source": "TechCrunch", "kind": "press",
            "published": "2026-12-17T10:00:00Z", "topic": "modelos", **kw}


def fake_sdk(payload_fn, stop="end_turn"):
    """Módulo 'anthropic' mínimo: devuelve el JSON que arme payload_fn con los ids recibidos."""
    calls = []

    class Err(Exception):
        pass

    class Messages:
        def create(self, **kw):
            calls.append(kw)
            rows = json.loads(kw["messages"][0]["content"].split("\n", 1)[1])
            text = json.dumps(payload_fn(rows), ensure_ascii=False)
            return types.SimpleNamespace(stop_reason=stop, content=[types.SimpleNamespace(type="text", text=text)])

    class Client:
        def __init__(self):
            self.messages = Messages()
            self.beta = types.SimpleNamespace(messages=Messages())

    mod = types.SimpleNamespace(Anthropic=Client, BadRequestError=Err, AuthenticationError=Err, RateLimitError=Err,
                                APIStatusError=Err, APIConnectionError=Err)
    return mod, calls


def full(rows):
    return {"items": [{"id": r["id"], "titulo": f"Título {r['id']}", "resumen": "Resumen en español.",
                       "por_que_importa": "Lectura específica.", "a_quien_afecta": "Equipos que usan la API.",
                       "que_vigilar": "El precio final — y la fecha."} for r in rows]}


class InsightsTest(unittest.TestCase):
    def test_sin_clave_no_hace_nada(self):
        items = [item(1)]
        with patch.dict(os.environ, {}, clear=True):
            out = insights.enrich(items, NOW)
        self.assertFalse(out["ok"])
        self.assertNotIn("ia", items[0])

    def test_aplica_traduccion_y_lectura(self):
        items = [item(n) for n in range(8)]
        mod, calls = fake_sdk(full)
        with patch.dict(os.environ, {"ANTHROPIC_API_KEY": "x"}), patch.dict(sys.modules, {"anthropic": mod}):
            out = insights.enrich(items, NOW)
        self.assertEqual(out["count"], 8)
        self.assertEqual(len(calls), 2)  # lotes de 6
        self.assertEqual(calls[0]["output_config"]["format"]["type"], "json_schema")
        self.assertTrue(all(i["title_es"].startswith("Título") and i["ia"]["why"] for i in items))
        self.assertNotIn("—", items[0]["ia"]["watch"])

    def test_descarta_respuestas_incompletas_o_truncadas(self):
        items = [item(1), item(2)]
        def partial(rows):
            data = full(rows)
            data["items"][0]["por_que_importa"] = ""
            data["items"].append({**data["items"][1], "id": 99})
            return data
        mod, _ = fake_sdk(partial)
        with patch.dict(os.environ, {"ANTHROPIC_API_KEY": "x"}), patch.dict(sys.modules, {"anthropic": mod}):
            out = insights.enrich(items, NOW)
        self.assertEqual(out["count"], 1)
        self.assertNotIn("ia", items[0])
        mod, _ = fake_sdk(full, stop="max_tokens")
        items = [item(3)]
        with patch.dict(os.environ, {"ANTHROPIC_API_KEY": "x"}), patch.dict(sys.modules, {"anthropic": mod}):
            out = insights.enrich(items, NOW)
        self.assertEqual(out["count"], 0)
        self.assertNotIn("title_es", items[0])

    def test_no_reprocesa_ni_pierde_lo_ya_analizado(self):
        prev = [item(1, title_es="Título previo", summary_es="Resumen previo",
                     ia={"why": "w", "affects": "a", "watch": "v", "model": "m", "date": "2026-12-17"})]
        found = [item(1)]
        mod, calls = fake_sdk(full)
        with patch.dict(os.environ, {"ANTHROPIC_API_KEY": "x"}), patch.dict(sys.modules, {"anthropic": mod}), \
                patch.object(feeds, "translate_items", return_value=0):
            kept, status = feeds.merge_news(found, {}, prev, NOW)
        self.assertEqual(calls, [])
        self.assertEqual(kept[0]["ia"]["why"], "w")
        self.assertEqual(kept[0]["title_es"], "Título previo")
        self.assertEqual(status["_analisis"]["count"], 0)


if __name__ == "__main__":
    unittest.main()
