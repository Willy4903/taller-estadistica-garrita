# taller-estadistica-garrita
Taller de Estadística Aplicada para la Recolección e Interpretación de Datos - INEI

## IA Radar

Observatorio de inteligencia artificial en español (`site/`): qué pasó hoy, qué cambió, radar de modelos, uso real, aprendizaje (Academia, Prompt Lab, glosario, quiz), uso responsable, normativa (Perú, UE, estándares) y diagnóstico de nivel. Una automatización de GitHub Actions consulta las fuentes y publica el sitio cinco veces al día, a las 06:17, 10:17, 14:17, 18:17 y 22:17 de Lima (horas programadas, sujetas a retrasos de GitHub Actions). La fecha de cada fuente se conserva.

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
3. Ejecutar manualmente "Actualización diaria y despliegue" la primera vez. Luego está programado cinco veces al día.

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

Los datos reales se actualizan dentro de `daily-update.yml` (06:17, 10:17, 14:17, 18:17 y 22:17, hora de Lima, sujetos a retrasos) con `scripts/fetch_liga1.py`, que escribe `site/liga1/data/live.json`. El flujo independiente `liga1-live.yml` continúa revisando resultados durante los partidos:

- Partidos y marcadores del Apertura y del Clausura: futbolperuano.com.
- Tablas oficiales para controlar los cálculos y detectar sanciones: liga1.pe, con futbolperuano.com y depor.com como controles cruzados.
- Noticias, calendario y próximo partido de la U: universitario.pe.

Si una fuente falla se conserva el último dato válido y el motivo queda en `sources` y `checks` dentro de `live.json`. Sin `live.json` la página muestra datos de demostración (`site/liga1/data.js`). Para correrlo a mano: `pip install beautifulsoup4 lxml && python scripts/fetch_liga1.py`.

Escudos: `site/liga1/escudos/` (un `.png` por club). La mascota Garrita se muestra en el pie si existe `site/liga1/img/garrita.png`.

## IA Responsable (`site/etica-ia/`)

Guía interactiva sobre ética, normatividad y gobernanza de la IA generativa en el Perú y América Latina. La sección "Lo último" se alimenta de `site/etica-ia/data/news.json`, que genera `scripts/fetch_etica_news.py` desde Gestión, El Comercio, Andina, El Peruano, Gob.pe, Infobae Perú, CEPAL y UNESCO (feeds RSS y búsquedas de Google Noticias por sitio). El flujo `etica-ia-news.yml` lo ejecuta a las 06:00, 12:00, 16:00 y 20:00 de Lima y publica el sitio. Si una fuente falla, se conservan sus noticias anteriores y el error queda en `sources` dentro del JSON.

## TIMO Polos Camiseros (`site/timo/`)

Tienda de una sola página (HTML autocontenido): catálogo de 9 colores con filtros, probador con foto (arrastrar, pellizcar, comparar dos colores, ver los 9 colores, descargar imagen), armado de uno o varios packs de 3 con talla por polo, recomendador de talla por medidas, calculadora de margen para distribuidores y pedido armado por WhatsApp. Precios, colores, envíos, códigos y preguntas se editan en el objeto `CONFIG` al inicio del script. Para usar fotos reales del producto, llena el campo `foto` de cada color.
