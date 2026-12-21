"""Datos reales para Vigía Dengue (site/dengue/data/dengue.json).

Fuentes:
- OMS, API pública de dengue (xmart ARBOV): serie semanal del Perú desde 2014, casos y muertes por país,
  región y mes para el año actual y el anterior.
- NOAA CPC: temperatura y anomalía semanal y mensual del mar en la región Niño 1+2.
- CDC Perú (MINSA): sala situacional de dengue. Sus tablas se publican como imagen, por eso la cifra
  departamental vive en site/dengue/data/manual.json (transcripción validada aquí con sumas de filas y
  columnas). Este script revisa si hay un boletín más nuevo y lo avisa en el tablero.

Si una fuente falla, se conserva la última sección válida del archivo anterior.
"""
import re
import sys
import urllib.parse
from datetime import date, datetime, timedelta

from common import LIMA, SITE, fetch_json, fetch_text, read_json, write_json

OUT = SITE / "dengue" / "data" / "dengue.json"
MANUAL = SITE / "dengue" / "data" / "manual.json"
WHO = "https://xmart-api-public.who.int/ARBOV/V_DENGUE_GLOBAL_VALIDATED_PUBLIC"
WHO_DASH = "https://worldhealthorg.shinyapps.io/dengue_global/"
NOAA_W = "https://www.cpc.ncep.noaa.gov/data/indices/wksst9120.for"
NOAA_M = "https://www.cpc.ncep.noaa.gov/data/indices/sstoi.indices"
SALA = "https://www.dge.gob.pe/portalnuevo/sala-de-situacion/"

REGION = {"AMR": "Américas", "SEAR": "Asia Sudoriental", "WPR": "Pacífico Occidental", "AFR": "África",
          "EMR": "Mediterráneo Oriental", "EUR": "Europa"}
PAIS = {"BRA": "Brasil", "VNM": "Vietnam", "BGD": "Bangladés", "BFA": "Burkina Faso", "KHM": "Camboya",
        "LKA": "Sri Lanka", "IND": "India", "IDN": "Indonesia", "COL": "Colombia", "PER": "Perú", "MEX": "México",
        "MYS": "Malasia", "SDN": "Sudán", "GUY": "Guyana", "BOL": "Bolivia", "PHL": "Filipinas", "THA": "Tailandia",
        "ARG": "Argentina", "PRY": "Paraguay", "ECU": "Ecuador", "NIC": "Nicaragua", "HND": "Honduras",
        "GTM": "Guatemala", "PAN": "Panamá", "CRI": "Costa Rica", "CUB": "Cuba", "DOM": "República Dominicana",
        "PRI": "Puerto Rico", "VEN": "Venezuela", "SLV": "El Salvador", "USA": "Estados Unidos", "PAK": "Pakistán",
        "NPL": "Nepal", "LAO": "Laos", "SGP": "Singapur", "CHN": "China", "TWN": "Taiwán", "AUS": "Australia",
        "FJI": "Fiyi", "MDV": "Maldivas", "MMR": "Birmania", "TLS": "Timor Oriental", "AFG": "Afganistán",
        "YEM": "Yemen", "SAU": "Arabia Saudita", "OMN": "Omán", "EGY": "Egipto", "MLI": "Malí", "NER": "Níger",
        "CIV": "Costa de Marfil", "GHA": "Ghana", "NGA": "Nigeria", "SEN": "Senegal", "TCD": "Chad", "ETH": "Etiopía",
        "KEN": "Kenia", "TZA": "Tanzania", "MOZ": "Mozambique", "CMR": "Camerún", "TGO": "Togo", "BEN": "Benín",
        "MUS": "Mauricio", "SOM": "Somalia", "FRA": "Francia", "ITA": "Italia", "ESP": "España", "URY": "Uruguay",
        "CHL": "Chile", "JAM": "Jamaica", "HTI": "Haití", "BLZ": "Belice", "SUR": "Surinam", "GUF": "Guayana Francesa",
        "GLP": "Guadalupe", "MTQ": "Martinica", "REU": "Reunión", "NCL": "Nueva Caledonia", "PYF": "Polinesia Francesa",
        "WSM": "Samoa", "TON": "Tonga", "KIR": "Kiribati", "SLB": "Islas Salomón", "PNG": "Papúa Nueva Guinea",
        "VUT": "Vanuatu", "JPN": "Japón", "KOR": "Corea del Sur", "BRN": "Brunéi", "BTN": "Bután", "IRN": "Irán"}


def now():
    return datetime.now(LIMA).isoformat(timespec="minutes")


def who_rows(flt, select):
    url = WHO + "?" + urllib.parse.urlencode({"$filter": flt, "$select": select}, quote_via=urllib.parse.quote)
    rows = []
    while url:
        d = fetch_json(url)
        rows += d.get("value", [])
        url = d.get("@odata.nextLink")
    return rows


# ---------- validación de la transcripción CDC ----------
def validar_cdc(c):
    err = []
    tot = c["total_semanal"]
    for r in c["semanal"]:
        if r[2] + sum(r[3]) != r[4]:
            err.append(f"fila semanal {r[1]}")
    for i in range(len(c["semanas"])):
        if sum(r[3][i] for r in c["semanal"]) != tot[1][i]:
            err.append(f"columna SE {c['semanas'][i]}")
    if sum(r[2] for r in c["semanal"]) != tot[0] or sum(r[4] for r in c["semanal"]) != tot[2]:
        err.append("totales semanales")
    sem = {r[0]: r for r in c["semanal"]}
    for r in c["clinica"]:
        if r[4] + r[5] + r[6] != r[1] or r[7] + r[8] != r[9] or sem[r[0]][4] != r[1] or sem[r[0]][3][-1] != r[2]:
            err.append(f"fila clínica {r[0]}")
    for k in (1, 2, 4, 5, 6, 7, 8, 9):  # columnas de conteo; la fila total va desplazada en uno
        if sum(r[k] for r in c["clinica"]) != c["total_clinica"][k - 1]:
            err.append(f"columna clínica {k}")
    for j in range(2):
        for i in range(len(c["anios"])):
            if sum(r[1 + j][i] for r in c["anual"]) != c["total_anual"][j][i]:
                err.append(f"columna anual {c['anios'][i]}")
    if err:
        raise ValueError("Transcripción CDC inconsistente: " + ", ".join(err))


# ---------- OMS ----------
def oms_peru():
    rows = who_rows("ISO3 eq 'PER' and DATE_TYPE eq 'epiweek' and YEAR ge 2014",
                    "YEAR,DATE_NUM,START_DATE,CASES,DEATHS,SERO_1,SERO_2,SERO_3,SERO_4,POPULATION")
    rows.sort(key=lambda r: (r["YEAR"], r["DATE_NUM"]))
    return rows


def oms_mundo(y):
    rows = who_rows(f"YEAR ge {y - 1}", "COUNTRY,ISO3,WHO_REGION,YEAR,START_DATE,DATE_TYPE,CASES,DEATHS,"
                    "SERO_1,SERO_2,SERO_3,SERO_4,POPULATION")
    rows = [r for r in rows if r["YEAR"] in (y - 1, y)]
    reg, pais, mes = {}, {}, {}
    for r in rows:
        c, m = r.get("CASES") or 0, r.get("DEATHS") or 0
        k = (r["WHO_REGION"], r["YEAR"])
        reg.setdefault(k, [0, 0])
        reg[k][0] += c
        reg[k][1] += m
        p = pais.setdefault((r["ISO3"], r["YEAR"]), {"iso3": r["ISO3"], "en": r["COUNTRY"], "reg": r["WHO_REGION"],
                                                    "casos": 0, "muertes": 0, "pob": None, "sero": set(), "ult": ""})
        p["casos"] += c
        p["muertes"] += m
        if r.get("POPULATION"):
            p["pob"] = r["POPULATION"]
        for s in (1, 2, 3, 4):
            if str(r.get(f"SERO_{s}")).upper() == "TRUE":
                p["sero"].add(s)
        if r.get("CASES") is not None and (r.get("START_DATE") or "") > p["ult"]:
            p["ult"] = r["START_DATE"]
        sd = r.get("START_DATE") or ""
        if r.get("CASES") is not None and sd[:4] == str(r["YEAR"]):
            mes.setdefault(sd[:7], 0)
            mes[sd[:7]] += c
    out_reg = [{"id": g, "nombre": REGION.get(g, g), "casos": reg.get((g, y), [0, 0])[0],
                "muertes": reg.get((g, y), [0, 0])[1], "casos_prev": reg.get((g, y - 1), [0, 0])[0],
                "muertes_prev": reg.get((g, y - 1), [0, 0])[1]} for g in REGION]
    out_reg.sort(key=lambda r: -r["casos"])
    paises = []
    for (iso, yr), p in pais.items():
        if yr != y or p["casos"] <= 0:
            continue
        prev = pais.get((iso, y - 1), {})
        paises.append({"iso3": iso, "nombre": PAIS.get(iso, p["en"]), "region": REGION.get(p["reg"], p["reg"]),
                       "casos": p["casos"], "muertes": p["muertes"], "poblacion": p["pob"] or prev.get("pob"),
                       "serotipos": sorted(p["sero"]), "casos_prev": prev.get("casos", 0), "ultimo_dato": p["ult"]})
    paises.sort(key=lambda r: -r["casos"])
    meses = {str(k): [mes.get(f"{k}-{m:02d}") for m in range(1, 13)] for k in (y - 1, y)}
    return out_reg, paises, meses


# ---------- NOAA ----------
def noaa():
    sem = []
    for line in fetch_text(NOAA_W).decode("latin-1").splitlines():
        m = re.match(r"\s*(\d{2})([A-Z]{3})(\d{4})\s+(.*)", line)
        if not m:
            continue
        nums = re.findall(r"-?\d+\.\d", m.group(4))
        d = datetime.strptime(m.group(1) + m.group(2).title() + m.group(3), "%d%b%Y").date()
        if d.year >= 2013 and len(nums) >= 2:
            sem.append([d.isoformat(), float(nums[0]), float(nums[1])])
    mens = []
    for line in fetch_text(NOAA_M).decode("latin-1").splitlines()[1:]:
        p = line.split()
        if len(p) >= 4 and int(p[0]) >= 2013:
            mens.append([f"{p[0]}-{int(p[1]):02d}", float(p[2]), float(p[3])])
    if not sem or not mens:
        raise ValueError("NOAA sin filas")
    return sem, mens


# ---------- CDC: ¿hay boletín más nuevo? ----------
def cdc_ultimo():
    t = fetch_text(SALA).decode("utf-8", "ignore")
    se = sorted({(int(a), int(b)) for a, b in re.findall(r"/sala/(\d{4})/SE(\d{2})/dengue\.pdf", t)})
    return {"anio": se[-1][0], "se": se[-1][1], "revisado": now()} if se else None


def main():
    prev = read_json(OUT, {})
    man = read_json(MANUAL, None)
    if not man:
        sys.exit("Falta site/dengue/data/manual.json")
    validar_cdc(man["cdc"])
    c = man["cdc"]
    y, se_cdc = c["anio"], c["se"]
    out = {"generado": now(), "cdc": c, "ins": man["ins"], "enfen": man["enfen"], "fuentes": {}, "errores": []}

    # Serie semanal nacional: OMS para la historia, CDC para las semanas que publica la sala.
    try:
        rows = oms_peru()
        ini = next((r["START_DATE"] for r in rows if r["YEAR"] == y and r["DATE_NUM"] == 1), None)
        # La OMS publica algunos ajustes negativos (reclasificaciones) en 2014-2019: se omiten como semana sin dato.
        serie = [[r["YEAR"], r["DATE_NUM"], r["START_DATE"], r["CASES"] if r["CASES"] >= 0 else None, "OMS"] for r in rows
                 if r["CASES"] is not None and not (r["YEAR"] == y and r["DATE_NUM"] >= c["semanas"][0])]
        if ini:
            d0 = date.fromisoformat(ini)
            for i, w in enumerate(c["semanas"]):
                serie.append([y, w, (d0 + timedelta(weeks=w - 1)).isoformat(), c["total_semanal"][1][i], "CDC"])
        sero = sorted({s for r in rows if r["YEAR"] == y for s in (1, 2, 3, 4) if str(r.get(f"SERO_{s}")).upper() == "TRUE"})
        pob = next((r["POPULATION"] for r in reversed(rows) if r.get("POPULATION")), None)
        out["peru"] = {"semanal": serie, "serotipos_oms": sero, "poblacion_oms": pob,
                       "ultima_se_oms": max(r["DATE_NUM"] for r in rows if r["YEAR"] == y and r["CASES"] is not None)}
        out["fuentes"]["oms_peru"] = {"url": WHO, "revisado": now()}
    except Exception as e:  # noqa: BLE001
        out["errores"].append(f"OMS Perú: {e}")
        out["peru"] = prev.get("peru")
        out["fuentes"]["oms_peru"] = prev.get("fuentes", {}).get("oms_peru")

    try:
        reg, paises, meses = oms_mundo(y)
        out["mundo"] = {"anio": y, "regiones": reg, "paises": paises[:40], "n_paises": len(paises), "meses": meses}
        out["fuentes"]["oms_mundo"] = {"url": WHO, "tablero": WHO_DASH, "revisado": now()}
    except Exception as e:  # noqa: BLE001
        out["errores"].append(f"OMS mundo: {e}")
        out["mundo"] = prev.get("mundo")
        out["fuentes"]["oms_mundo"] = prev.get("fuentes", {}).get("oms_mundo")

    try:
        sem, mens = noaa()
        out["nino"] = {"semanal": sem, "mensual": mens}
        out["fuentes"]["noaa"] = {"url": NOAA_W, "url_mensual": NOAA_M, "revisado": now()}
    except Exception as e:  # noqa: BLE001
        out["errores"].append(f"NOAA: {e}")
        out["nino"] = prev.get("nino")
        out["fuentes"]["noaa"] = prev.get("fuentes", {}).get("noaa")

    try:
        out["cdc_disponible"] = cdc_ultimo() or prev.get("cdc_disponible")
    except Exception as e:  # noqa: BLE001
        out["errores"].append(f"CDC sala: {e}")
        out["cdc_disponible"] = prev.get("cdc_disponible")
    disp = out.get("cdc_disponible")
    out["cdc_nuevo"] = bool(disp and (disp["anio"], disp["se"]) > (y, se_cdc))

    if not out.get("peru") or not out.get("mundo"):
        sys.exit("Sin datos válidos de la OMS y sin respaldo previo; no se escribe el archivo.")
    write_json(OUT, out)
    print(f"dengue.json: {len(out['peru']['semanal'])} semanas Perú, {out['mundo']['n_paises']} países, "
          f"errores={out['errores']}, cdc_nuevo={out['cdc_nuevo']}")


if __name__ == "__main__":
    main()
