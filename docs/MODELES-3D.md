# Modèles 3D : flux photos → Tripo → .glb

Les pièces en 3D du site (visionneuse `src/components/ui/Viewer3D.astro`) sont des fichiers `.glb`
rangés dans `public/models/<piece>/model3d.glb` et déclarés dans Keystatic (champ « Modèle 3D » de la pièce).
Tant qu'aucun fichier n'est fourni, la visionneuse affiche une forme provisoire en cuir.

## 1. Choisir et préparer la photo

- Une photo **de face**, pièce entière, nette, lumière douce, sans main ni objet devant. Tripo reconstruit
  les côtés et le dos à partir de cette seule vue : plus la face est lisible, plus le volume est juste.
- Détourer et cadrer avec `scripts/modeles-3d/preparer-photo.py` (fond transparent, carré, marge).
  Retirer avec `--effacer` ce qui gênerait la reconstruction : bandoulière posée au sol, décor.

```bash
python -m venv .venv && .venv/bin/pip install "rembg[cpu]" pillow
.venv/bin/python scripts/modeles-3d/preparer-photo.py \
  _sources/photos/brunette-168.jpg _sources/3d/sac-patchwork-face.png \
  --effacer 0,1048,1440,1734 --effacer 0,880,262,1734 --effacer 1250,800,1440,1734
```

## 2. Générer dans Tripo (Tripo Studio, connecteur Tripo3d)

Image → modèle, réglages utilisés pour le sac :

| Réglage | Valeur | Pourquoi |
|---|---|---|
| Famille / version | HD v3.5 (`v3.5-20261108`) | meilleure géométrie, coutures et rabats tenus |
| Texture | oui, **PBR** | couleur + normale (grain, coutures) + rugosité/métal (laiton) |
| Qualité de texture | detailed (4K) | le grain pleine fleur reste lisible après réduction en 2K |
| Delight | oui | retire l'éclairage de la photo, la lumière vient de la scène du site |

Puis exporter en **glb**, textures 4096 px (l'optimisation réduit ensuite).

## 3. Optimiser pour le web

```bash
node scripts/modeles-3d/optimiser-glb.mjs export-tripo.glb public/models/<piece>/model3d.glb --rotation-y 90
```

- ~2 millions de triangles → 80 000 (`--triangles`), textures 2048 px en WebP (`--texture`) ;
- rugosité ramenée dans une plage « cuir » (`--rugosite-min 0.6`) : brute, la carte de Tripo donne un rendu ciré ;
- `--rotation-y` : Tripo oriente parfois la face sur le côté ; tourner de 90/180/270 pour qu'elle regarde la caméra ;
- géométrie compressée meshopt (décodeur Three.js déjà branché dans `src/scripts/viewer3d.ts`). Viser < 3 Mo.

## 4. Vérifier

`npm run dev`, ouvrir la fiche de la pièce : face visible au chargement, ombre sous la pièce,
cuir mat et grain visible en tournant. Déclarer le fichier dans Keystatic si ce n'est pas déjà fait.

## Modèles en place

| Fichier | Pièce | Source | Tripo |
|---|---|---|---|
| `public/models/sac-besace-camille/model3d.glb` | Besace patchwork cognac (fiche « Sac besace Camille ») | photo 168 | HD v3.5, PBR 4K, delight, rotation 90° ; 1,2 Mo |
| `public/models/collaborations/sac-metal-nature.glb` | Sac Metal Nature | — | antérieur à ce flux |
