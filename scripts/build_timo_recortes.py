"""Genera los recortes del probador de TIMO a partir de las fotos originales de cada color.

Para cada color produce:
  site/timo/fotos/recorte/<id>.webp  el polo solo (sin fondo, piel ni pantalón)
  site/timo/fotos/modelo/<id>.webp   la persona completa sin fondo, que va debajo del polo
y escribe en la salida estándar el bloque CONFIG.recortes con el punto del cuello (ax, ay),
el ancho del torso (tw) y la posición de la capa del modelo (mx, my), en px del recorte.

Uso:
  pip install "rembg[cpu]" opencv-python-headless pillow
  python scripts/build_timo_recortes.py CARPETA_FOTOS_ORIGINALES

La carpeta debe tener <id>.jpg para cada color (verde.jpg, negro.jpg, azul-rey.jpg...).
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image
from rembg import new_session, remove

COLORES = ['verde', 'negro', 'azul-rey', 'grafito', 'azul-acero', 'vino', 'beige', 'blanco', 'celeste']
# Ajustes por foto: hem = altura (fracción) donde empieza el pantalón; cr/ymin = umbrales de piel;
# t = tolerancia de color del polo; mode 'sub' = persona menos piel y pantalón (para el blanco).
AJUSTES = {
    'negro': {'hem': 0.885},
    'grafito': {'hem': 0.855},
    'vino': {'cr': 150, 'ymin': 95, 'hem': 0.85},
    'beige': {'cr': 146, 't': 13},
    'blanco': {'mode': 'sub', 'cr': 136},
}
ANCHO = 640
RAIZ = os.path.join(os.path.dirname(__file__), '..', 'site', 'timo', 'fotos')


def mascara_polo(img, person, o):
    h, w = img.shape[:2]
    L = cv2.cvtColor(img, cv2.COLOR_BGR2LAB).astype(np.float32)
    cx0, cx1, cy0, cy1 = o.get('chest', [.30, .55, .42, .55])
    ref = np.median(L[int(h * cy0):int(h * cy1), int(w * cx0):int(w * cx1)].reshape(-1, 3), axis=0)
    d = np.linalg.norm(L - ref, axis=2)
    t = o.get('t', 16)
    ycc = cv2.cvtColor(img, cv2.COLOR_BGR2YCrCb).astype(np.int16)
    if o.get('mode') == 'sub':
        piel = (ycc[..., 1] > o.get('cr', 138)) & (ycc[..., 0] > 60)
        m = ((person > .5) & ~piel & (L[..., 0] > o.get('dark', 110))).astype(np.uint8) * 255
        if 'hem' in o:
            m[int(h * o['hem']):, :] = 0
    else:
        piel = ((ycc[..., 0] > o.get('ymin', 70)) & (ycc[..., 1] > o.get('cr', 138)) & (ycc[..., 1] < 185)
                & (ycc[..., 2] > 75) & (ycc[..., 2] < 130) & (d > t * 1.3))
        croma = np.hypot(L[..., 1] - 128, L[..., 2] - 128)
        blanco = (L[..., 0] > 200) & (croma < 10)
        mask = np.full((h, w), cv2.GC_PR_BGD, np.uint8)
        mask[d < t * 1.8] = cv2.GC_PR_FGD
        cerca = cv2.dilate((d < t).astype(np.uint8), np.ones((25, 25), np.uint8)) > 0
        mask[blanco & cerca] = cv2.GC_PR_FGD  # rayas blancas de cuello y mangas
        mask[int(h * cy0):int(h * cy1), int(w * cx0):int(w * cx1)] = cv2.GC_FGD
        mask[piel] = cv2.GC_BGD
        mask[person < .25] = cv2.GC_BGD
        if 'hem' in o:
            mask[int(h * o['hem']):, :] = cv2.GC_BGD
        bgd, fgd = np.zeros((1, 65)), np.zeros((1, 65))
        cv2.grabCut(img, mask, None, bgd, fgd, 6, cv2.GC_INIT_WITH_MASK)
        m = np.where((mask == 1) | (mask == 3), 255, 0).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, lb, st, _ = cv2.connectedComponentsWithStats(m)
    if n > 1:
        m = np.where(lb == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA]), 255, 0).astype(np.uint8)
    n, lb, st, _ = cv2.connectedComponentsWithStats(255 - m)
    for i in range(1, n):
        x, y, ww, hh, a = st[i]
        if x > 0 and y > 0 and x + ww < w and y + hh < h and a < 0.02 * h * w:
            m[lb == i] = 255
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    a = cv2.GaussianBlur(m, (0, 0), 1.0).astype(np.float32) / 255
    return np.minimum(a, np.clip(person * 1.4, 0, 1))


def caja(alpha, pad, w, h):
    ys, xs = np.where(alpha > .5)
    return max(0, xs.min() - pad), max(0, ys.min() - pad), min(w, xs.max() + pad), min(h, ys.max() + pad)


def main(origen):
    sesion = new_session('u2net_human_seg')
    os.makedirs(os.path.join(RAIZ, 'recorte'), exist_ok=True)
    os.makedirs(os.path.join(RAIZ, 'modelo'), exist_ok=True)
    meta = {}
    for cid in COLORES:
        pil = Image.open(os.path.join(origen, cid + '.jpg')).convert('RGB')
        pil = pil.resize((900, round(pil.height * 900 / pil.width)), Image.LANCZOS)
        img = cv2.cvtColor(np.array(pil), cv2.COLOR_RGB2BGR)
        h, w = img.shape[:2]
        person = np.array(remove(pil, session=sesion, only_mask=True)).astype(np.float32) / 255
        a = mascara_polo(img, person, AJUSTES.get(cid, {}))
        x0, y0, x1, y1 = caja(a, 6, w, h)
        k = ANCHO / (x1 - x0)
        # Polo
        polo = np.dstack([img, (a * 255).astype(np.uint8)])[y0:y1, x0:x1]
        polo = cv2.resize(polo, (ANCHO, round((y1 - y0) * k)), interpolation=cv2.INTER_AREA)
        Image.fromarray(cv2.cvtColor(polo, cv2.COLOR_BGRA2RGBA)).save(
            os.path.join(RAIZ, 'recorte', cid + '.webp'), 'WEBP', quality=86, method=6)
        # Modelo: persona sin fondo, con los bordes superior e inferior difuminados
        pa = np.clip(person * 1.15, 0, 1)
        px0, py0, px1, py1 = caja(pa, 4, w, h)
        rampa = max(20, int(.07 * (py1 - py0)))
        ys = np.arange(h, dtype=np.float32)
        fade = np.clip((ys - py0) / rampa, 0, 1) * np.clip((py1 - 1 - ys) / rampa, 0, 1)
        pa = pa * fade[:, None]
        modelo = np.dstack([img, (pa * 255).astype(np.uint8)])[py0:py1, px0:px1]
        modelo = cv2.resize(modelo, (round((px1 - px0) * k), round((py1 - py0) * k)), interpolation=cv2.INTER_AREA)
        Image.fromarray(cv2.cvtColor(modelo, cv2.COLOR_BGRA2RGBA)).save(
            os.path.join(RAIZ, 'modelo', cid + '.webp'), 'WEBP', quality=80, method=6)
        # Medidas en px del recorte
        al = polo[..., 3] > 128
        filas = np.where(al.any(1))[0]
        top, bot = filas.min(), filas.max()
        # Cuello: centro entre las dos puntas del cuello (10 % superior del polo)
        banda = np.where(al[top:top + int(.10 * al.shape[0])].any(0))[0]
        fila = al[int(top + .60 * (bot - top))]
        xs = np.where(fila)[0]
        meta[cid] = {'ax': round((banda.min() + banda.max()) / 2, 1), 'ay': round(float(top + .05 * al.shape[0]), 1),
                     'tw': float(xs.max() - xs.min()),
                     'mx': round((px0 - x0) * k, 1), 'my': round((py0 - y0) * k, 1)}
        print(cid, meta[cid], file=sys.stderr)
    print(json.dumps(meta, indent=1))


if __name__ == '__main__':
    main(sys.argv[1])
