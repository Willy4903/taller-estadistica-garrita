"""Datos reales de contexto para Vigía Dengue: OMS (casos por país), NOAA (Niño 1+2) y ENFEN (estado oficial).

Escribe site/dengue/data/global.json. Cada bloque guarda su fuente, fecha de corte y momento de consulta;
si una fuente falla se conserva el bloque anterior con su fecha original.
"""
import json
import sys
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "site/dengue/data/global.json"
UA = {"User-Agent": "Mozilla/5.0 (compatible; vigia-dengue/1.0)"}
WHO = "https://xmart-api-public.who.int/ARBOV/V_DENGUE_GLOBAL_VALIDATED_PUBLIC"
NOAA = "https://www.cpc.ncep.noaa.gov/data/indices/wksst9120.for"
ENFEN = "https://willy4903.github.io/observatorio-elnino-peru/data/enfen.json"
REGION = {"AMR": "Américas", "SEAR": "Asia Sudoriental", "WPR": "Pacífico Occidental", "AFR": "África",
          "EMR": "Mediterráneo Oriental", "EUR": "Europa"}
PAIS = {"Brazil": "Brasil", "Viet Nam": "Vietnam", "Bangladesh": "Bangladés", "Burkina Faso": "Burkina Faso",
        "Cambodia": "Camboya", "Sri Lanka": "Sri Lanka", "India": "India", "Indonesia": "Indonesia",
        "Colombia": "Colombia", "Peru": "Perú", "Mexico": "México", "Malaysia": "Malasia", "Sudan": "Sudán",
        "Guyana": "Guyana", "Bolivia (Plurinational State of)": "Bolivia", "Philippines": "Filipinas",
        "Argentina": "Argentina", "Paraguay": "Paraguay", "Ecuador": "Ecuador", "Thailand": "Tailandia",
        "Nicaragua": "Nicaragua", "Honduras": "Honduras", "Guatemala": "Guatemala", "Pakistan": "Pakistán",
        "Nepal": "Nepal", "Singapore": "Singapur", "Lao People's Democratic Republic": "Laos", "Cuba": "Cuba",
        "Panama": "Panamá", "Costa Rica": "Costa Rica", "Dominican Republic": "República Dominicana",
        "Venezuela (Bolivarian Republic of)": "Venezuela", "El Salvador": "El Salvador", "Puerto Rico": "Puerto Rico",
        "Afghanistan": "Afganistán", "Yemen": "Yemen", "Mali": "Malí", "Senegal": "Senegal", "Ethiopia": "Etiopía",
        "China": "China", "Australia": "Australia", "Fiji": "Fiyi", "Samoa": "Samoa", "Chad": "Chad",
        "Ghana": "Ghana", "Côte d'Ivoire": "Costa de Marfil", "Niger": "Níger", "Togo": "Togo", "Myanmar": "Myanmar",
        "Timor-Leste": "Timor Oriental", "Maldives": "Maldivas", "Bhutan": "Bután"}


def get(url, timeout=90):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def who(today):
    cols = "COUNTRY,ISO3,WHO_REGION,YEAR,DATE_NUM,START_DATE,DATE_TYPE,CASES,DEATHS,SERO_1,SERO_2,SERO_3,SERO_4,POPULATION"
    q = urllib.parse.urlencode({"$filter": f"YEAR ge {today.year - 1} and YEAR le {today.year}", "$select": cols})
    rows = json.loads(get(f"{WHO}?{q}", 180))["value"]
    lim = today.isoformat()
    # Se descartan registros sin casos informados y fechas futuras (existen errores de captura en la fuente).
    rows = [r for r in rows if r["CASES"] is not None and (r["START_DATE"] or "") <= lim]
    pais = defaultdict(lambda: {"casos": 0, "muertes": 0, "ultimo": "", "sero": set(), "pob": 0})
    region = defaultdict(lambda: defaultdict(int))
    semanal = defaultdict(lambda: defaultdict(int))  # año -> mes -> casos (mezcla semanas y meses: se agrega por mes)
    for r in rows:
        y = r["YEAR"]
        region[y][r["WHO_REGION"]] += r["CASES"]
        mes = int((r["START_DATE"] or f"{y}-01-01")[5:7])
        semanal[y][mes] += r["CASES"]
        if y == today.year:
            p = pais[r["COUNTRY"]]
            p["casos"] += r["CASES"]
            p["muertes"] += r["DEATHS"] or 0
            p["ultimo"] = max(p["ultimo"], r["START_DATE"] or "")
            p["pob"] = r["POPULATION"] or p["pob"]
            p["region"] = r["WHO_REGION"]
            p["iso3"] = r["ISO3"]
            for k in range(1, 5):
                if str(r[f"SERO_{k}"]).upper() == "TRUE":
                    p["sero"].add(k)
    top = sorted(pais.items(), key=lambda kv: kv[1]["casos"], reverse=True)
    paises = [{"pais": PAIS.get(n, n), "iso3": p["iso3"], "region": REGION.get(p["region"], p["region"]), "casos": p["casos"],
               "muertes": p["muertes"], "poblacion": p["pob"], "hasta": p["ultimo"],
               "serotipos": [f"DENV-{k}" for k in sorted(p["sero"])]} for n, p in top[:20]]
    peru = next(({"casos": p["casos"], "hasta": p["ultimo"], "puesto": i + 1} for i, (n, p) in enumerate(top) if p["iso3"] == "PER"), None)
    return {
        "fuente": "OMS, Global dengue surveillance (datos validados, API pública xMart)",
        "url": "https://worldhealthorg.shinyapps.io/dengue_global/",
        "api": WHO, "obtenido": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "anio": today.year, "nota": "Cada país informa con distinta frecuencia y retraso; el acumulado llega hasta la última fecha informada por cada país.",
        "total": sum(region[today.year].values()), "total_anterior": sum(region[today.year - 1].values()),
        "muertes": sum(p["muertes"] for p in pais.values()), "paises_con_casos": sum(1 for p in pais.values() if p["casos"] > 0),
        "regiones": [{"region": REGION.get(k, k), "casos": v} for k, v in sorted(region[today.year].items(), key=lambda kv: -kv[1])],
        "regiones_anterior": [{"region": REGION.get(k, k), "casos": v} for k, v in sorted(region[today.year - 1].items(), key=lambda kv: -kv[1])],
        "mensual": {str(y): [semanal[y].get(m, 0) for m in range(1, 13)] for y in (today.year - 1, today.year)},
        "paises": paises, "peru": peru,
    }


def noaa():
    txt = get(NOAA).decode("latin-1").splitlines()
    out = []
    for line in txt:
        parts = line.split()
        if len(parts) < 2 or not parts[0][:2].isdigit():
            continue
        try:
            d = datetime.strptime(parts[0], "%d%b%Y").date()
        except ValueError:
            continue
        # Formato fijo: SST y SSTA de Niño 1+2 en las columnas 15-28 (el signo pega los números)
        sst, ssta = float(line[15:19]), float(line[19:23])
        out.append((d.isoformat(), sst, ssta))
    out = sorted(set(out))[-160:]
    return {"fuente": "NOAA CPC, índice semanal de temperatura del mar (OISST v2.1)", "url": NOAA,
            "obtenido": datetime.now(timezone.utc).isoformat(timespec="minutes"),
            "region": "Niño 1+2 (0-10°S, 90-80°O), frente a la costa norte del Perú", "referencia": "Anomalía frente a 1991-2020",
            "semanas": [{"fecha": d, "sst": s, "anomalia": a} for d, s, a in out]}


def enfen():
    d = json.loads(get(ENFEN))
    return {"fuente": "Comisión Multisectorial ENFEN", "url": d["meta"]["source_url"], "comunicado": d["data"]["title"],
            "fecha": d["data"]["published_date"], "estado": d["data"]["alert"], "documento": d["data"]["document_url"],
            "obtenido": datetime.now(timezone.utc).isoformat(timespec="minutes"),
            "via": "Observatorio El Niño Perú (extracción del último comunicado oficial)"}


def main():
    today = datetime.now(timezone(timedelta(hours=-5))).date()
    prev = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    data, errors = {}, []
    for key, fn in (("oms", lambda: who(today)), ("nino12", noaa), ("enfen", enfen)):
        try:
            data[key] = fn()
            print(f"OK {key}")
        except Exception as e:  # se conserva lo anterior
            errors.append(f"{key}: {e}")
            print(f"ERR {key}: {e}", file=sys.stderr)
            if key in prev:
                data[key] = prev[key]
    if not data:
        return 1
    data["actualizado"] = datetime.now(timezone.utc).isoformat(timespec="minutes")
    data["errores"] = errors
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
