"""Valida los datos de Vigía Dengue (site/dengue/data) antes de guardarlos o publicarlos.

Uso: python scripts/check_dengue.py [directorio]
Sale con código 1 si falta un campo que usa la página o si las cifras no son coherentes.
"""
import json
import sys
from datetime import date
from pathlib import Path

BASE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "site/dengue/data"


def fail(msg):
    raise SystemExit(f"Vigía Dengue: {msg}")


def check_cdc(c):
    m = c["meta"]
    for k in ("fecha_corte", "semana", "anio", "url", "obtenido"):
        if not m.get(k):
            fail(f"cdc.json sin meta.{k}")
    nac = c["nacional"]
    labels = nac["semanas"]["labels"]
    if len(labels) < 200:
        fail(f"serie nacional demasiado corta ({len(labels)} semanas)")
    if len(nac["semanas"]["confirmados"]) != len(labels) or len(nac["semanas"]["probables"]) != len(labels):
        fail("series nacionales de distinta longitud")
    anio = str(m["anio"])
    ind = nac["indicadores"]
    for k in ("casos_total", "tasa_total", "defunciones_total", "casos_periodo", "defunciones_periodo", "tasa_periodo"):
        if ind.get(k, {}).get(anio) is None:
            fail(f"falta el indicador nacional {k} de {anio}")
    for k in ("formas", "curso_vida"):
        if not nac.get(k):
            fail(f"falta nacional.{k}")
    deps = c["departamentos"]
    if len(deps) < 24:
        fail(f"solo {len(deps)} departamentos")
    tot = 0
    for d in deps:
        if len(d["semanas"]) != len(labels):
            fail(f"serie de {d['nombre']} de distinta longitud")
        if any(v < 0 for v in d["semanas"]):
            fail(f"casos negativos en {d['nombre']}")
        tot += d["indicadores"]["casos_total"].get(anio) or 0
    nat = ind["casos_total"][anio]
    if abs(tot - nat) > 0.01 * nat:
        fail(f"la suma departamental ({tot}) no cuadra con el total nacional ({nat})")
    edad = (date.today() - date.fromisoformat(m["fecha_corte"])).days
    if edad > 21:
        print(f"Aviso: el corte del CDC tiene {edad} días ({m['fecha_corte']})")
    print(f"cdc.json OK: corte {m['fecha_corte']} (SE {m['semana']}), {len(deps)} departamentos, {nat} casos en {anio}")


def check_global(g):
    o = g.get("oms")
    if not o or not o.get("total") or not o.get("paises") or not o.get("regiones"):
        fail("global.json sin bloque OMS válido")
    n = g.get("nino12")
    if not n or len(n.get("semanas", [])) < 50:
        fail("global.json sin serie Niño 1+2")
    e = g.get("enfen")
    if not e or not e.get("estado") or not e.get("fecha"):
        fail("global.json sin estado del ENFEN")
    if g.get("errores"):
        print("Aviso: fuentes con error en la última lectura (se conservó el dato anterior):", g["errores"])
    print(f"global.json OK: OMS {o['anio']} {o['total']} casos, Niño 1+2 al {n['semanas'][-1]['fecha']}, ENFEN {e['estado']}")


check_cdc(json.loads((BASE / "cdc.json").read_text(encoding="utf-8")))
check_global(json.loads((BASE / "global.json").read_text(encoding="utf-8")))
