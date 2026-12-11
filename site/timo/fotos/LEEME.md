# Fotos reales de TIMO

Sube aquí una foto por color. La página las carga sola; no hay que tocar el código.

## Nombres exactos

| Color | Archivo |
|---|---|
| Verde | `verde.jpg` |
| Negro | `negro.jpg` |
| Azul rey | `azul-rey.jpg` |
| Negro grafito | `grafito.jpg` |
| Azul acero | `azul-acero.jpg` |
| Vino | `vino.jpg` |
| Beige | `beige.jpg` |
| Blanco | `blanco.jpg` |
| Celeste | `celeste.jpg` |

También sirve `.webp` o `.png` con el mismo nombre. Todo en minúsculas, con guion y sin tildes ni espacios.

## Cómo deben ser

- Vertical, de unos 1000 x 1250 px (proporción 4:5).
- El mismo encuadre en las 9: modelo de frente, desde el mentón hasta la cadera, y el polo centrado.
- Fondo gris claro o blanco, liso, igual en todas.
- Menos de 300 KB cada una (comprímela en squoosh.app o tinypng.com).

Si falta una foto, ese color sigue mostrando la ilustración.

## Cómo subirlas desde GitHub (sin programas)

1. Abre esta carpeta (`site/timo/fotos`) en github.com.
2. Pulsa "Add file" y luego "Upload files".
3. Arrastra las fotos y pulsa "Commit changes".

## Recortes para el probador (`fotos/recorte/`)

El probador y la guía de tallas usan el polo recortado, sin fondo, piel ni pantalón: `fotos/recorte/<color>.webp` (WebP con transparencia, 640 px de ancho). Se generaron a partir de las fotos de esta carpeta.

Si cambias una foto, hay que regenerar su recorte y actualizar en `CONFIG.recortes` (en `index.html`) tres valores de ese color: `ax` y `ay` (punto del cuello, en px) y `tw` (ancho del torso, en px). Sirven para que todos los colores queden del mismo tamaño y en la misma posición. Si un recorte falta, el probador usa la ilustración de ese color.

## Modelo de ejemplo (`fotos/modelo/`)

Sin foto del cliente, el probador muestra el polo sobre la persona de su propia foto, sin fondo (`fotos/modelo/<color>.webp`). El modelo se mueve, se agranda y gira junto con el polo. Recortes, modelos y valores de `CONFIG.recortes` se regeneran con `python scripts/build_timo_recortes.py CARPETA_FOTOS_ORIGINALES`.
