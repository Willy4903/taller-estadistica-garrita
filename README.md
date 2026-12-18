# taller-estadistica-garrita
Taller de Estadística Aplicada para la Recolección e Interpretación de Datos - INEI

## IA Radar

Observatorio de inteligencia artificial en español (`site/`): qué pasó hoy, qué cambió, radar de modelos, uso real, aprendizaje (Academia, Prompt Lab, glosario, quiz), uso responsable, normativa (Perú, UE, estándares) y diagnóstico de nivel. Una automatización de GitHub Actions consulta las fuentes y publica el sitio cada dos horas, al minuto 17 de las horas impares de Lima (01:17, 03:17, ... 23:17). La fecha de cada fuente se conserva.

### Programación

GitHub limita los disparos `schedule` de esta cuenta (en diciembre de 2026 corrían una vez cada 15-20 horas, aunque el cron dijera cada 5 minutos). Por eso los horarios los mantiene `.github/workflows/reloj.yml`, que ejecuta `scripts/reloj.py`: un job que dispara cada workflow con `workflow_dispatch` en su horario y se encadena a sí mismo cada ~5 horas. Los cron de cada workflow quedan como respaldo. Para ver el plan sin disparar nada: `python scripts/reloj.py --simular 2026-12-15T16:00`.

### Estructura

```
site/
  index.html, modelos.html, glosario.html, responsable.html, guias/   páginas (las tres últimas y las guías las genera scripts/build_site.py)
  js/ css/                                                         código del frente (un módulo por sección)
  content/                                                         contenido editorial: glosario, academia, casos, normativa, prompts, quiz, SEO
  data/current/                                                    datos vigentes (models, news, trends, usage, arena, research, regulation_checks, facts, status...)
  data/state/                                                      estado interno del pipeline
  history/YYYY-MM-DD/                                              copia diaria; no se sobrescribe lo anterior
scripts/
  update_data.py                                                   orquestador: recuperar, normalizar, validar, comparar, detectar cambios, publicar
  fetch_*.py                                                       una fuente por script (openai, anthropic, google, xai, openrouter, artificial_analysis, trends, huggingface, peru/eu regulation...)
  build_site.py                                                    páginas estáticas, sitemap y robots
```

Cada cifra publicada en `data/current/facts.json` conserva valor, unidad, tipo de métrica, fuente, URL, fechas, proveedor, confianza y nota de metodología. Si una fuente falla se conserva el último dato válido y el estado queda en `data/current/status.json`.

### Fuentes
OpenRouter (catálogo y actividad), Hugging Face, blogs de laboratorios y prensa (RSS/Atom), arXiv cs.AI, LMArena (dataset público), Google Trends, y comprobación de fuentes oficiales de normativa. Artificial Analysis usa su API si existe el secreto `AA_API_KEY`; si no, se conserva una instantánea curada con fecha. El estado legal de cada norma se mantiene a mano en `site/content/regulation.json`.

### Puesta en marcha

1. Fusionar a `main` (los workflows programados solo corren en la rama por defecto).
2. En Settings > Pages, elegir Source: GitHub Actions.
3. Ejecutar manualmente "Actualización diaria y despliegue" la primera vez. Luego lo mantiene el reloj (ver Programación).

### Desarrollo local

```
python scripts/update_data.py --sample   # datos sintéticos (escribe en site/data/current)
python scripts/build_site.py
python -m http.server -d site 8000
```

Analítica: sin cookies. Los eventos se cuentan en el navegador; para agregarlos define `CONFIG.endpoint` en `site/js/core.js`.

Chart.js 4 está incluido en `site/vendor/` (licencia MIT), por lo que el sitio no depende de CDNs.

## Calculadora Liga 1 2026

Página independiente en `site/liga1/` (tema Universitario): tablas de Apertura, Clausura y acumulado con puntos de cada torneo, calculadora de resultados, evolución de puntos por fecha, pronósticos por simulación y una pestaña "La U hoy" con el próximo partido y las noticias del club.

Los datos reales se actualizan dentro de `daily-update.yml` (cada dos horas, al minuto 17 de las horas impares de Lima) con `scripts/fetch_liga1.py`, que escribe `site/liga1/data/live.json`. El flujo independiente `liga1-live.yml` continúa revisando resultados durante los partidos:

- Partidos y marcadores del Apertura y del Clausura: futbolperuano.com.
- Tablas oficiales para controlar los cálculos y detectar sanciones: liga1.pe, con futbolperuano.com y depor.com como controles cruzados.
- Noticias, calendario y próximo partido de la U: universitario.pe.

Si una fuente falla se conserva el último dato válido y el motivo queda en `sources` y `checks` dentro de `live.json`. Sin `live.json` la página muestra datos de demostración (`site/liga1/data.js`). Para correrlo a mano: `pip install beautifulsoup4 lxml && python scripts/fetch_liga1.py`.

Mercado de pases 2027 (pestaña "Mercado 2027"): `scripts/fetch_liga1_mercado.py` escribe `site/liga1/data/mercado.json` con las altas, bajas y renovaciones de cada club de la Liga 1 2027. Parte de `site/liga1/data/mercado-base.json` (movimientos revisados a mano, cada uno con su nota de prensa y su estado: oficial o reportado) y cada día suma los titulares de Google Noticias (edición Perú, últimos 60 días) que anuncian un movimiento con verbo de hecho consumado en dos o más medios; los titulares con condicional o interés quedan como rumores. Para corregir un falso positivo se agrega el jugador a `exclude` en la base. Fuera de temporada (desde el 14/12/2026, `SEASON_END` en `app.js`, o jugada la vuelta de la final) la portada y la vista de inicio son el mercado de pases; la temporada 2026 sigue disponible en sus pestañas.

Fuera de temporada (jugada la vuelta de la final nacional) la página mira a la temporada siguiente: la pestaña "Rumbo a 2027" reemplaza a "Camino al título" con las novedades de la U, la Liga 1 y la Copa Libertadores 2027. Sus datos están en `site/liga1/data/rumbo2027.json`, que genera `scripts/fetch_liga1_2027.py` (dentro de `daily-update.yml`) con los anuncios oficiales de universitario.pe, que se acumulan entre ejecuciones, y titulares de Google Noticias (Perú) sobre el mercado de la U, la Liga 1 2027 y la Copa Libertadores 2027. Se descartan las notas que solo hablan de la temporada 2026, y los titulares en condicional o que hablan de interés se marcan como rumor.

Escudos: `site/liga1/escudos/` (un `.png` por club). La mascota Garrita se muestra en el pie si existe `site/liga1/img/garrita.png`.

## IA Responsable (`site/etica-ia/`)

Guía interactiva sobre ética, normatividad y gobernanza de la IA generativa en el Perú y América Latina. La sección "Lo último" se alimenta de `site/etica-ia/data/news.json`, que genera `scripts/fetch_etica_news.py` desde Gestión, El Comercio, Andina, El Peruano, Gob.pe, Infobae Perú, CEPAL y UNESCO (feeds RSS y búsquedas de Google Noticias por sitio). El flujo `etica-ia-news.yml` lo ejecuta cada dos horas (minuto 7 de las horas impares de Lima) y publica el sitio. Si una fuente falla, se conservan sus noticias anteriores y el error queda en `sources` dentro del JSON.

## Vigía Dengue (`site/dengue/`)

Tablero de vigilancia del dengue con datos reales. `.github/workflows/dengue-data.yml` corre dos veces al día:

- `scripts/fetch_dengue_cdc.cjs` abre con Playwright la [sala situacional de enfermedades metaxénicas del CDC-MINSA](https://app7.dge.gob.pe/maps2/shiny_metaxenicas_web/) (aplicación Shiny sin API) y lee los mensajes del websocket: serie semanal de casos confirmados y probables desde 2021, indicadores anuales, clasificación de casos y curso de vida, a nivel nacional y para cada departamento. Escribe `site/dengue/data/cdc.json` solo si los 25 departamentos suman el total nacional.
- `scripts/fetch_dengue_global.py` consulta la API pública de la OMS (`V_DENGUE_GLOBAL_VALIDATED_PUBLIC`), el índice semanal Niño 1+2 de la NOAA y el último comunicado del ENFEN; si una fuente falla conserva su bloque anterior en `global.json`.
- `scripts/check_dengue.py` valida ambos archivos antes del commit. El despliegue lo hace el flujo de cada dos horas.

El índice de riesgo, el pronóstico, las alertas y el simulador se calculan en el navegador (`site/dengue/app.js`) y se presentan como cálculos propios, no como información oficial.
