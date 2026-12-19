/**
 * Étape 3 du flux photos → Tripo → .glb : allège le .glb exporté par Tripo pour le web.
 *
 *   node scripts/modeles-3d/optimiser-glb.mjs <export-tripo.glb> <public/models/x/model3d.glb> [options]
 *
 *   --triangles 80000   nombre de triangles visé (Tripo livre ~2 millions : invisible au-delà de ~80 000 à l'écran)
 *   --texture 2048      côté maximal des textures PBR (couleur, normale, rugosité/métal), converties en WebP
 *   --rotation-y 90     tourne la pièce (degrés) pour que la face avant regarde la caméra au chargement
 *   --rugosite-min 0.6  ramène la rugosité générée dans une plage « cuir » (Tripo la livre vers 0,5 :
 *                       rendu ciré, presque plastique) ; 0 pour garder la carte telle quelle
 *
 * Sortie : géométrie compressée en meshopt (décodeur Three.js branché dans src/scripts/viewer3d.ts),
 * textures WebP, pièce posée au sol et centrée. Viser moins de 3 Mo par modèle.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, textureCompress, meshopt, center, getSceneVertexCount, VertexCountMethod } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { statSync } from 'node:fs';

const [src, out, ...rest] = process.argv.slice(2);
if (!src || !out) {
  console.error('Usage : node scripts/modeles-3d/optimiser-glb.mjs <entree.glb> <sortie.glb> [--triangles N] [--texture N] [--rotation-y deg]');
  process.exit(1);
}
const opt = (name, def) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? Number(rest[i + 1]) : def;
};
const triangles = opt('triangles', 80000);
const textureSize = opt('texture', 2048);
const rotationY = opt('rotation-y', 0);
const roughMin = opt('rugosite-min', 0.6);

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const doc = await io.read(src);
const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
const countTris = () =>
  doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((k, p) => k + (p.getIndices()?.getCount() ?? 0) / 3, 0), 0);

const before = countTris();
const ratio = Math.min(1, triangles / Math.max(before, 1));

if (rotationY) {
  const a = (rotationY * Math.PI) / 180;
  scene.listChildren().forEach((n) => n.setRotation([0, Math.sin(a / 2), 0, Math.cos(a / 2)]));
}

// Rugosité « cuir » : canal vert de la carte métal/rugosité remappé de [0,1] vers [roughMin,1].
if (roughMin > 0) {
  for (const mat of doc.getRoot().listMaterials()) {
    const tex = mat.getMetallicRoughnessTexture();
    if (!tex) continue;
    const img = await sharp(tex.getImage())
      .linear([1, 1 - roughMin, 1], [0, roughMin * 255, 0])
      .png()
      .toBuffer();
    tex.setImage(new Uint8Array(img)).setMimeType('image/png');
  }
}

await doc.transform(
  dedup(),
  weld(),
  simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.002, lockBorder: true }),
  center({ pivot: 'below' }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [textureSize, textureSize], quality: 88 }),
  prune(),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' })
);
await io.write(out, doc);

const mb = (statSync(out).size / 1024 / 1024).toFixed(2);
console.log(`${out} : ${Math.round(before).toLocaleString('fr-FR')} → ${Math.round(countTris()).toLocaleString('fr-FR')} triangles, ${mb} Mo`);
