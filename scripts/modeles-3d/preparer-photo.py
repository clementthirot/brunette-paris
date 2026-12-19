"""
Prépare une photo de pièce pour Tripo (étape 1 du flux photos → Tripo → .glb).

Détoure la pièce (rembg, modèle isnet-general-use), retire éventuellement des zones
(une bandoulière posée au sol, un accessoire de décor…), recadre au plus près et
centre le tout sur un carré transparent avec une marge : c'est le format que Tripo lit le mieux.

    python -m venv .venv && .venv/bin/pip install "rembg[cpu]" pillow
    .venv/bin/python scripts/modeles-3d/preparer-photo.py \
        _sources/photos/brunette-168.jpg _sources/3d/sac-patchwork-face.png \
        --effacer 0,1048,1440,1734 --effacer 0,880,262,1734 --effacer 1250,800,1440,1734

--effacer x1,y1,x2,y2 (en pixels de la photo d'origine) se répète autant que nécessaire.
"""
import argparse
from PIL import Image, ImageDraw
from rembg import remove, new_session

p = argparse.ArgumentParser()
p.add_argument('source')
p.add_argument('sortie')
p.add_argument('--effacer', action='append', default=[], help='x1,y1,x2,y2 à retirer du détourage')
p.add_argument('--seuil', type=int, default=140, help='opacité minimale gardée (0-255)')
p.add_argument('--marge', type=int, default=80, help='marge transparente autour de la pièce (px)')
a = p.parse_args()

photo = Image.open(a.source).convert('RGB')
detour = remove(photo, session=new_session('isnet-general-use')).convert('RGBA')
masque = detour.split()[3].point(lambda v: 255 if v > a.seuil else 0)
d = ImageDraw.Draw(masque)
for zone in a.effacer:
    d.rectangle([int(v) for v in zone.split(',')], fill=0)
detour.putalpha(masque)
detour = detour.crop(masque.getbbox())
cote = max(detour.size) + 2 * a.marge
carre = Image.new('RGBA', (cote, cote), (255, 255, 255, 0))
carre.paste(detour, ((cote - detour.width) // 2, (cote - detour.height) // 2), detour)
carre.save(a.sortie)
print(f'{a.sortie} : {cote}×{cote} px')
