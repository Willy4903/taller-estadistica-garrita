#!/usr/bin/env python3
"""Reloj de los workflows programados (lo ejecuta .github/workflows/reloj.yml).

GitHub limita los disparos "schedule" de esta cuenta: aunque el cron diga cada
5 minutos o cada 2 horas, en la práctica corren una vez cada 15-20 horas. Este
reloj reproduce los cron originales disparando cada workflow con
workflow_dispatch, que no sufre ese límite.

Corre minuto a minuto durante ~5 horas y, en un minuto libre, se vuelve a
disparar a sí mismo (un job de GitHub no puede durar más de 6 horas).

Horarios (UTC, iguales a los cron de cada workflow):
  daily-update.yml      minuto 17 de las horas pares UTC (impares de Lima)
  etica-ia-news.yml     minuto 7 de las horas pares UTC
  willy-stats-data.yml  cada 5 minutos (2, 7, ... 57), salvo :07 y :17 de las
                        horas pares: en esos minutos publican etica-ia-news y
                        daily-update, que despliegan el sitio completo, y un
                        despliegue de Willy Stats en espera podría cancelar el
                        suyo en el grupo de concurrencia "pages"
  liga1-live.yml        cada 5 minutos (4, 9, ... 59), solo con un partido en
                        ventana (misma regla que update_liga1_scores.py)
"""
import argparse
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DURACION = timedelta(hours=5)


def par(t):
    return t.hour % 2 == 0


def ventana_liga1():
    """Trae el live.json vigente de main y aplica la ventana de partido."""
    subprocess.run(["git", "-C", str(ROOT), "fetch", "-q", "--depth=1", "origin", "main"], check=False)
    subprocess.run(["git", "-C", str(ROOT), "checkout", "-q", "FETCH_HEAD", "--",
                    "site/liga1/data/live.json"], check=False)
    r = subprocess.run([sys.executable, str(ROOT / "scripts/update_liga1_scores.py"), "--check-window"],
                       capture_output=True, text=True)
    return r.returncode == 0


TAREAS = [
    ("daily-update.yml", lambda t: t.minute == 17 and par(t)),
    ("etica-ia-news.yml", lambda t: t.minute == 7 and par(t)),
    ("willy-stats-data.yml", lambda t: t.minute % 5 == 2 and not (par(t) and t.minute in (7, 17))),
    ("liga1-live.yml", lambda t: t.minute % 5 == 4 and ventana_liga1()),
]


def disparar(workflow, intentos=1):
    for i in range(intentos):
        r = subprocess.run(["gh", "workflow", "run", workflow, "--ref", "main"], capture_output=True, text=True)
        estado = "ok" if r.returncode == 0 else f"ERROR {r.stderr.strip()}"
        print(f"{datetime.now(timezone.utc):%H:%M:%S} UTC  {workflow}: {estado}", flush=True)
        if r.returncode == 0:
            return True
        time.sleep(10)
    return False


def tareas_del_minuto(t):
    return [w for w, regla in TAREAS if regla(t)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--simular", metavar="AAAA-MM-DDTHH:MM",
                    help="Lista lo que se dispararía en las 3 horas siguientes a esa hora UTC, sin esperar ni disparar")
    args = ap.parse_args()

    if args.simular:
        # Sin red: Liga 1 se lista como si hubiera partido en ventana.
        TAREAS[3] = ("liga1-live.yml (si hay partido)", lambda t: t.minute % 5 == 4)
        t = datetime.fromisoformat(args.simular).replace(tzinfo=timezone.utc)
        for _ in range(180):
            for w in tareas_del_minuto(t):
                print(f"{t:%H:%M} {w}")
            t += timedelta(minutes=1)
        return

    fin = datetime.now(timezone.utc) + DURACION
    while True:
        ahora = datetime.now(timezone.utc)
        t = ahora.replace(second=0, microsecond=0) + timedelta(minutes=1)
        time.sleep(max(0, (t - ahora).total_seconds()))
        # Relevo en un minuto sin tareas (múltiplo de 5), para no perder disparos.
        if t >= fin and t.minute % 5 == 0:
            # Si el relevo falla, el cron de reloj.yml reinicia la cadena.
            sys.exit(0 if disparar("reloj.yml", intentos=3) else 1)
        for w in tareas_del_minuto(t):
            disparar(w)


if __name__ == "__main__":
    main()
