/**
 * Cadeau d’entreprise : aperçu 3D de la pièce composée (démo technique).
 *
 * Trois pièces modélisées ici en Three.js, aux cotes réelles (en cm) : porte-clés, couverture de vinyle,
 * protège-menu. Chaque pièce a une face « marquée » dont les textures sont cuites à la volée dans des
 * canvas, à chaque changement de composition :
 *  - grain du cuir : photo macro de cuir pleine fleur (carte de relief reprise du projet Michel Valade,
 *    public/textures/cuir-grain-1024.webp : R, G = normale, B = nuance de teinte) ;
 *  - marquage : le logo (ou le texte) est pressé dans le cuir. Hauteur négative, bord adouci, grain écrasé
 *    au fond, cuir bruni (marquage à sec) ou feuille métallique (dorure or ou argent) ;
 *  - couture sellier à la couleur du fil, posée dans un léger sillon.
 * Le reste de la pièce (dos, tranches) reçoit le même grain en mosaïque et une tranche teintée.
 *
 * On fait tourner la pièce à la souris ou au doigt (glisser horizontalement) ; au repos elle oscille
 * doucement face à l'objectif. Mouvement réduit : pièce fixe, pas d'animation de marquage.
 */
import * as THREE from 'three';

export type Marking = 'sec' | 'or' | 'argent' | string;
export type Look = {
  forme: string;
  leather: string;
  thread: string; // '' = ton sur ton
  marking: Marking;
  text: string;
  logo: HTMLCanvasElement | null; // masque alpha du logo déposé
};

const TILE_CM = 5; // largeur de cuir réelle couverte par une tuile de grain
const FACE_PX = 1024; // plus grand côté de la face cuite

/* ------------------------------------------------------------------------- */
/* Formes                                                                     */
/* ------------------------------------------------------------------------- */

/** Rectangle à coins arrondis centré en (cx, cy). */
function roundedRect(w: number, h: number, r: number, cx = 0, cy = 0) {
  const s = new THREE.Shape();
  const x = cx - w / 2, y = cy - h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Porte-clés du croquis : languette à tête ronde, 3,2 × 9 cm. `i` = retrait (couture). */
function keyTag(i = 0) {
  const W = 3.2 - 2 * i, H = 9, R = W / 2, r = Math.max(0.3 - i, 0.05);
  const y0 = -H / 2 + i, yTop = H / 2 - 1.6; // centre de l'arrondi du haut
  const s = new THREE.Shape();
  s.moveTo(-R + r, y0);
  s.lineTo(R - r, y0);
  s.quadraticCurveTo(R, y0, R, y0 + r);
  s.lineTo(R, yTop);
  s.absarc(0, yTop, R, 0, Math.PI, false);
  s.lineTo(-R, y0 + r);
  s.quadraticCurveTo(-R, y0, -R + r, y0);
  return s;
}

type Face = {
  outline: THREE.Shape; // contour de la face (cm)
  stitch?: THREE.Shape; // ligne de couture
  mark: { cx: number; cy: number; w: number; h: number; vertical?: boolean };
  depth?: number; // profondeur du marquage (cm)
  pitch?: number; // pas de couture (cm) ; le fil grossit avec lui
  tile?: number; // cm de cuir par tuile de grain (grain un peu agrandi sur les grandes pièces, pour rester lisible)
};

/* ------------------------------------------------------------------------- */
/* Cuisson des textures                                                       */
/* ------------------------------------------------------------------------- */

const hexRgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const FOIL: Record<string, [number, number, number]> = { or: [224, 186, 110], argent: [214, 217, 222] };

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Flou boîte séparable (3 passes ≈ gaussien) sur un tableau de flottants. */
function blur(src: Float32Array, w: number, h: number, r: number) {
  if (r < 0.5) return src;
  const rad = Math.max(1, Math.round(r));
  const n = 2 * rad + 1;
  const a = Float32Array.from(src);
  const tmp = new Float32Array(src.length);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let acc = 0;
      for (let x = -rad; x <= rad; x++) acc += a[row + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = acc / n;
        acc += a[row + Math.min(w - 1, x + rad + 1)] - a[row + Math.max(0, x - rad)];
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -rad; y <= rad; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = acc / n;
        acc += tmp[Math.min(h - 1, y + rad + 1) * w + x] - tmp[Math.max(0, y - rad) * w + x];
      }
    }
  }
  return a;
}

const alphaOf = (c: HTMLCanvasElement) => {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  const out = new Float32Array(c.width * c.height);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] / 255;
  return out;
};

type Baked = { map: HTMLCanvasElement; normal: HTMLCanvasElement; orm: HTMLCanvasElement; glow: HTMLCanvasElement; height: HTMLCanvasElement };

export const STITCH_PITCH = 0.4; // pas de couture (cm), environ 2,5 points par cm comme en sellerie
/** Trous de piqûre le long de la couture : position et direction de la ligne (cm, repère de la face). */
export function stitchHoles(path: THREE.Shape, pitch = STITCH_PITCH) {
  const n = Math.max(8, Math.round(path.getLength() / pitch));
  const out: { x: number; y: number; a: number }[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const p = path.getPointAt(t), d = path.getTangentAt(t);
    out.push({ x: p.x, y: p.y, a: Math.atan2(d.y, d.x) });
  }
  return out;
}

/**
 * Cuit les textures d'une face : couleur, normale, rugosité/métal, masque de chauffe (lueur du marquage).
 * Repère : la face couvre la boîte englobante du contour, y vers le haut (cm) → canvas y vers le bas.
 */
function bakeFace(face: Face, look: Look, grain: HTMLImageElement, box: THREE.Box2): Baked {
  const wCm = box.max.x - box.min.x, hCm = box.max.y - box.min.y;
  const ppc = FACE_PX / Math.max(wCm, hCm); // pixels par cm
  const W = Math.round(wCm * ppc), H = Math.round(hCm * ppc);
  const toPx = (x: number, y: number): [number, number] => [(x - box.min.x) * ppc, (box.max.y - y) * ppc];

  // 1. Grain en mosaïque, à l'échelle réelle
  const g = canvas(W, H);
  const gc = g.getContext('2d', { willReadFrequently: true })!;
  const pat = gc.createPattern(grain, 'repeat')!;
  pat.setTransform(new DOMMatrix().scale((ppc * (face.tile ?? TILE_CM)) / grain.naturalWidth));
  gc.fillStyle = pat;
  gc.fillRect(0, 0, W, H);
  const G = gc.getImageData(0, 0, W, H).data;

  // 2. Marquage : masque du logo ou du texte dans sa zone
  const m = canvas(W, H);
  const mc = m.getContext('2d', { willReadFrequently: true })!;
  const { cx, cy, w: mw, h: mh, vertical } = face.mark;
  const [px, py] = toPx(cx, cy);
  mc.translate(px, py);
  if (vertical) mc.rotate(Math.PI / 2);
  const bw = (vertical ? mh : mw) * ppc, bh = (vertical ? mw : mh) * ppc; // boîte dans le sens de lecture
  mc.fillStyle = '#000';
  if (look.logo) {
    const k = Math.min(bw / look.logo.width, bh / look.logo.height);
    mc.drawImage(look.logo, (-look.logo.width * k) / 2, (-look.logo.height * k) / 2, look.logo.width * k, look.logo.height * k);
  } else {
    const t = (look.text || 'LOGO').toUpperCase();
    mc.textAlign = 'center';
    mc.textBaseline = 'middle';
    const ls = 0.14; // interlettrage, en em
    const font = (s: number) => `600 ${s}px "Josefin Sans", "Helvetica Neue", Arial, sans-serif`;
    mc.font = font(100);
    const supportsLs = 'letterSpacing' in mc;
    if (supportsLs) (mc as any).letterSpacing = `${ls * 100}px`;
    const tw = mc.measureText(t).width + (supportsLs ? 0 : t.length * ls * 100);
    const size = Math.min((100 * bw) / tw, bh * 0.95);
    mc.font = font(size);
    if (supportsLs) (mc as any).letterSpacing = `${ls * size}px`;
    // Josefin a des capitales basses : on recentre optiquement, et l'interlettrage final est compensé.
    mc.fillText(t, supportsLs ? (ls * size) / 2 : 0, size * 0.06);
  }
  mc.setTransform(1, 0, 0, 1, 0, 0);
  const sharp = alphaOf(m);
  const edge = Math.max(1, 0.04 * ppc); // épaule du fer : ~0,4 mm
  const deboss = blur(sharp, W, H, edge);
  const crisp = blur(sharp, W, H, Math.max(0.6, edge * 0.3));

  // 3. Couture : léger sillon tracé au compas et trous de piqûre (le fil lui-même est en 3D)
  let groove: Float32Array = new Float32Array(W * H);
  let holes: Float32Array = groove;
  if (face.stitch) {
    const pts = face.stitch.getPoints(200).map((p) => toPx(p.x, p.y));
    const s = canvas(W, H);
    const sc = s.getContext('2d', { willReadFrequently: true })!;
    sc.lineCap = 'round';
    sc.strokeStyle = '#000';
    sc.lineWidth = 0.1 * ppc;
    sc.beginPath();
    pts.forEach(([x, y], i) => (i ? sc.lineTo(x, y) : sc.moveTo(x, y)));
    sc.closePath();
    sc.stroke();
    groove = blur(alphaOf(s), W, H, 0.035 * ppc);
    sc.clearRect(0, 0, W, H);
    sc.fillStyle = '#000';
    const sk = (face.pitch ?? STITCH_PITCH) / STITCH_PITCH;
    for (const h of stitchHoles(face.stitch, face.pitch)) {
      const [x, y] = toPx(h.x, h.y);
      sc.beginPath();
      sc.ellipse(x, y, 0.05 * sk * ppc, 0.03 * sk * ppc, -h.a + 0.35, 0, Math.PI * 2);
      sc.fill();
    }
    holes = blur(alphaOf(s), W, H, 0.012 * ppc);
  }

  // 4. Composition pixel par pixel
  const L = hexRgb(look.leather);
  const foil = FOIL[look.marking];
  const out = { map: canvas(W, H), normal: canvas(W, H), orm: canvas(W, H), glow: canvas(W, H), height: canvas(W, H) };
  const ctx = (c: HTMLCanvasElement) => c.getContext('2d')!;
  const iMap = ctx(out.map).createImageData(W, H), iN = ctx(out.normal).createImageData(W, H);
  const iO = ctx(out.orm).createImageData(W, H), iG = ctx(out.glow).createImageData(W, H);
  const iH = ctx(out.height).createImageData(W, H);
  const depth = (face.depth ?? 0.06) * ppc; // profondeur du marquage (px)
  // creux : 1 = fond du marquage ; le sillon et les trous s'y ajoutent
  const hollow = new Float32Array(W * H);
  for (let i = 0; i < hollow.length; i++) hollow[i] = Math.min(1, deboss[i] + groove[i] * 0.3 + holes[i] * 0.8);
  // le cuir refoulé par le fer forme un léger bourrelet autour du marquage, qui accroche la lumière
  const halo = blur(sharp, W, H, edge * 2.6);
  const height = new Float32Array(W * H);
  for (let i = 0; i < height.length; i++) height[i] = (-hollow[i] + Math.max(0, halo[i] - deboss[i]) * 0.35) * depth * 1.5;
  // occlusion : plus un point est sous la moyenne de son voisinage, moins il reçoit de lumière diffuse
  const around = blur(hollow, W, H, 0.12 * ppc);
  const grainK = (face.tile ?? TILE_CM) > TILE_CM ? 1.5 : 1.1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x, o = i * 4;
      const xl = x > 0 ? i - 1 : i, xr = x < W - 1 ? i + 1 : i, yu = y > 0 ? i - W : i, yd = y < H - 1 ? i + W : i;
      const dx = (height[xr] - height[xl]) * 0.5, dy = (height[yd] - height[yu]) * 0.5;
      const flat = 1 - 0.85 * crisp[i]; // le fer écrase le grain au fond du marquage
      let nx = (G[o] / 127.5 - 1) * grainK * flat - dx;
      let ny = (G[o + 1] / 127.5 - 1) * grainK * flat + dy;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      iN.data[o] = (nx * 0.5 + 0.5) * 255;
      iN.data[o + 1] = (ny * 0.5 + 0.5) * 255;
      iN.data[o + 2] = (nz * 0.5 + 0.5) * 255;
      iN.data[o + 3] = 255;

      const det = G[o + 2] / 255 - 0.5; // nuance du grain
      const d = crisp[i];
      let shade = 0.9 + det * 0.55 * flat;
      shade *= 1 - 0.18 * groove[i] - 0.5 * holes[i];
      let r = L[0] * shade, gg = L[1] * shade, b = L[2] * shade;
      let rough = 0.6 + det * 0.18, metal = 0;
      if (foil) {
        const f = Math.min(1, d * 1.15);
        r += (foil[0] * (0.92 + det * 0.1) - r) * f;
        gg += (foil[1] * (0.92 + det * 0.1) - gg) * f;
        b += (foil[2] * (0.92 + det * 0.1) - b) * f;
        rough += (0.2 - rough) * f;
        metal = f;
      } else {
        // marquage à sec : le cuir chauffé fonce et se lustre
        const k = 1 - 0.14 * d;
        r *= k; gg *= k; b *= k;
        rough += (0.42 - rough) * d;
      }
      const ao = Math.max(0.55, 1 - Math.max(0, hollow[i] - around[i]) * 0.9 - hollow[i] * 0.06);
      iMap.data[o] = r; iMap.data[o + 1] = gg; iMap.data[o + 2] = b; iMap.data[o + 3] = 255;
      iO.data[o] = ao * 255; iO.data[o + 1] = rough * 255; iO.data[o + 2] = metal * 255; iO.data[o + 3] = 255;
      const glow = d * 255;
      iG.data[o] = glow; iG.data[o + 1] = glow; iG.data[o + 2] = glow; iG.data[o + 3] = 255;
      const hv = hollow[i] * 255;
      iH.data[o] = hv; iH.data[o + 1] = hv; iH.data[o + 2] = hv; iH.data[o + 3] = 255;
    }
  }
  ctx(out.height).putImageData(iH, 0, 0);
  ctx(out.map).putImageData(iMap, 0, 0);
  ctx(out.normal).putImageData(iN, 0, 0);
  ctx(out.orm).putImageData(iO, 0, 0);
  ctx(out.glow).putImageData(iG, 0, 0);
  return out;
}

/** Tuile de grain seule (dos, tranches) : couleur et normale, 512 px. */
function bakeTile(grain: HTMLImageElement, hex: string, k = 1) {
  const S = 512;
  const g = canvas(S, S);
  const gc = g.getContext('2d', { willReadFrequently: true })!;
  gc.drawImage(grain, 0, 0, S, S);
  const G = gc.getImageData(0, 0, S, S).data;
  const L = hexRgb(hex).map((v) => v * k);
  const map = canvas(S, S), normal = canvas(S, S);
  const iM = map.getContext('2d')!.createImageData(S, S), iN = normal.getContext('2d')!.createImageData(S, S);
  for (let o = 0; o < G.length; o += 4) {
    const det = G[o + 2] / 255 - 0.5;
    const shade = 0.9 + det * 0.55;
    iM.data[o] = L[0] * shade; iM.data[o + 1] = L[1] * shade; iM.data[o + 2] = L[2] * shade; iM.data[o + 3] = 255;
    const nx = G[o] / 127.5 - 1, ny = G[o + 1] / 127.5 - 1, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    iN.data[o] = G[o]; iN.data[o + 1] = G[o + 1]; iN.data[o + 2] = (nz * 0.5 + 0.5) * 255; iN.data[o + 3] = 255;
  }
  map.getContext('2d')!.putImageData(iM, 0, 0);
  normal.getContext('2d')!.putImageData(iN, 0, 0);
  return { map, normal };
}

/* ------------------------------------------------------------------------- */
/* Scène                                                                      */
/* ------------------------------------------------------------------------- */

/** Studio photo blanc et doux (repris du projet Michel Valade) : reflets propres sur la dorure et le cuir. */
function studioEnv() {
  const sc = new THREE.Scene();
  const geo = new THREE.BoxGeometry(12, 8, 12);
  const shade: number[] = [];
  for (let i = 0; i < geo.attributes.position.count; i++) {
    const k = geo.attributes.position.getY(i) > 0 ? 1.1 : 0.55;
    shade.push(k, k, k);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  const walls = ['#ffffff', '#f6f1ea', '#ffffff', '#efe8de', '#ffffff', '#f3eee8'];
  const room = new THREE.Mesh(geo, walls.map((c) => new THREE.MeshBasicMaterial({ color: c, vertexColors: true, side: THREE.BackSide })));
  room.position.y = 2;
  sc.add(room);
  const panel = (w: number, h: number, color: string, k: number, pos: [number, number, number], rot: [number, number, number]) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    p.position.set(...pos);
    p.rotation.set(...rot);
    sc.add(p);
  };
  // grandes boîtes à lumière : un plafonnier, une face, deux bandes latérales (éclairage studio diffus)
  panel(7, 5, '#fffaf4', 2.4, [0, 5.9, 0.5], [Math.PI / 2, 0, 0]);
  panel(6, 4.5, '#ffffff', 1.7, [-1.2, 2.6, 5.9], [0, Math.PI, 0]);
  panel(2.4, 6, '#fff2e2', 2.2, [5.9, 2.2, 1.5], [0, -Math.PI / 2, 0]);
  panel(2.4, 6, '#eef3ff', 1.5, [-5.9, 2.2, 0.5], [0, Math.PI / 2, 0]);
  panel(0.7, 6, '#1c1a18', 1, [2.8, 2, 5.9], [0, Math.PI, 0]); // drapeau noir : un filet sombre dans la dorure
  return sc;
}

type Piece = {
  group: THREE.Group;
  front: THREE.MeshPhysicalMaterial;
  face: Face;
  box: THREE.Box2;
  frontMesh: THREE.Mesh; // porte la face marquée (repère de la parallaxe)
  thread: THREE.MeshStandardMaterial;
  tiled: THREE.MeshPhysicalMaterial[]; // dos (grain en mosaïque)
  edges: THREE.MeshStandardMaterial[]; // tranches teintées
};

export async function mountStudio3D(host: HTMLElement, grainUrl: string) {
  const grain = new Image();
  grain.decoding = 'async';
  grain.src = grainUrl;
  await grain.decode();
  try {
    await document.fonts?.load('600 64px "Josefin Sans"');
  } catch { /* police système */ }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  const cnv = renderer.domElement;
  cnv.className = 'stage__canvas';
  host.appendChild(cnv);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studioEnv(), 0.02).texture;
  scene.environmentIntensity = 1.25;
  pmrem.dispose();
  // Studio : l'essentiel de la lumière vient des boîtes à lumière de l'environnement (diffuse) ;
  // une clé douce en haut à gauche, assez rasante pour dessiner le creux du marquage et les points.
  const key = new THREE.DirectionalLight('#fff6ea', 1.1);
  key.position.set(-3, 4.5, 3);
  const fill = new THREE.DirectionalLight('#ffffff', 0.35);
  fill.position.set(3.5, 1, 4);
  const rim = new THREE.DirectionalLight('#e8eeff', 0.6);
  rim.position.set(3, 2.5, -4);
  scene.add(key, fill, rim, new THREE.HemisphereLight('#fff4e6', '#2a2420', 0.35));

  // ombre de contact douce sous la pièce (fixe, la pièce tourne au-dessus)
  const sh = canvas(256, 256);
  const shc = sh.getContext('2d')!;
  const grad = shc.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(0,0,0,0.75)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.3)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  shc.fillStyle = grad;
  shc.fillRect(0, 0, 256, 256);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sh), transparent: true, depthWrite: false, opacity: 0.55 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = -1;
  scene.add(shadow);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  const pivot = new THREE.Group();
  scene.add(pivot);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const tex = (c: HTMLCanvasElement, srgb = false) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = Math.min(8, maxAniso);
    return t;
  };

  /* ---------------- construction des pièces (cm) ---------------- */

  /** Panneau de cuir extrudé : face avant (marquée ou non), dos en mosaïque, tranche teintée. */
  function slab(shape: THREE.Shape, thick: number, front: THREE.Material, back: THREE.Material, edge: THREE.Material) {
    const bevel = Math.min(0.05, thick * 0.3);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thick - 2 * bevel,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
      curveSegments: 64,
    });
    geo.translate(0, 0, -(thick - 2 * bevel) / 2);
    // Le groupe 0 contient les deux couvercles : on sépare l'avant (z > 0) du dos.
    const caps = geo.groups[0];
    const half = caps.count / 2;
    const firstIsBack = geo.attributes.position.getZ(caps.start) < 0;
    const side = geo.groups[1];
    geo.clearGroups();
    geo.addGroup(caps.start, half, firstIsBack ? 2 : 0);
    geo.addGroup(caps.start + half, half, firstIsBack ? 0 : 2);
    geo.addGroup(side.start, side.count, 1);
    return new THREE.Mesh(geo, [front, edge, back]);
  }

  /**
   * Points de sellier en 3D : un brin de fil couché entre deux trous, en biais comme une couture main
   * au point sellier, sur la face avant (et le dos si `both`). Couleur : matière `thread`.
   */
  function stitches(path: THREE.Shape, thick: number, thread: THREE.Material, both: boolean, pitch = STITCH_PITCH) {
    const holes = stitchHoles(path, pitch);
    const len = pitch * 0.78, r = 0.032 * (pitch / STITCH_PITCH);
    const geo = new THREE.CapsuleGeometry(r, len - 2 * r, 4, 10);
    geo.rotateZ(Math.PI / 2); // brin couché le long de x
    geo.scale(1, 1, 0.75); // un fil tendu s'aplatit un peu
    const count = holes.length * (both ? 2 : 1);
    const mesh = new THREE.InstancedMesh(geo, thread, count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    let k = 0;
    for (const side of both ? [1, -1] : [1]) {
      holes.forEach((h, i) => {
        const nx = holes[(i + 1) % holes.length];
        const slant = side * 0.38; // biais du point sellier
        pos.set((h.x + nx.x) / 2, (h.y + nx.y) / 2, side * (thick / 2 - r * 0.35));
        e.set(0, 0, Math.atan2(nx.y - h.y, nx.x - h.x) + slant);
        q.setFromEuler(e);
        m.compose(pos, q, one);
        mesh.setMatrixAt(k++, m);
      });
    }
    mesh.instanceMatrix.needsUpdate = true;
    return mesh;
  }

  const brass = new THREE.MeshPhysicalMaterial({ color: '#c9a465', metalness: 1, roughness: 0.22, clearcoat: 0.4 });

  /**
   * Face marquée : le creux est rendu par parallaxe (relief occlusion mapping) : en tournant la pièce,
   * on voit les parois du marquage et le fond se décaler, comme un vrai cuir pressé.
   */
  function pressedMaterial() {
    const m = new THREE.MeshPhysicalMaterial({
      roughness: 1, metalness: 1, sheen: 0.35, sheenRoughness: 0.6, clearcoat: 0.08, clearcoatRoughness: 0.6,
      emissive: new THREE.Color('#ff6a1f'), emissiveIntensity: 0, aoMapIntensity: 1,
    });
    const uniforms = {
      uHeight: { value: null as THREE.Texture | null },
      uCamObj: { value: new THREE.Vector3(0, 0, 100) },
      uDepth: { value: new THREE.Vector2(0, 0) },
    };
    m.userData.pom = uniforms;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = position;');
      const head = `#include <common>
varying vec3 vObjPos;
uniform sampler2D uHeight;
uniform vec3 uCamObj;
uniform vec2 uDepth;
vec2 pomOffset(vec2 uv) {
  vec3 V = normalize(uCamObj - vObjPos);
  if (V.z < 0.08) return vec2(0.0);
  vec2 dir = -V.xy / V.z * uDepth;
  const int N = 20;
  float stepH = 1.0 / float(N);
  float layer = 0.0;
  vec2 off = vec2(0.0);
  float h = texture2D(uHeight, uv).r, prevH = h;
  for (int i = 0; i < N; i++) {
    if (layer >= h) break;
    prevH = h;
    layer += stepH;
    off += dir * stepH;
    h = texture2D(uHeight, uv + off).r;
  }
  // affinage linéaire entre les deux dernières couches
  float a = h - layer, b = prevH - (layer - stepH);
  float t = clamp(a / (a - b + 1e-4), 0.0, 1.0);
  return off - dir * stepH * t;
}`;
      let fs = sh.fragmentShader.replace('#include <common>', head);
      const k = fs.indexOf('void main() {') + 'void main() {'.length;
      let body = fs.slice(k);
      for (const v of ['vMapUv', 'vNormalMapUv', 'vRoughnessMapUv', 'vMetalnessMapUv', 'vEmissiveMapUv', 'vAoMapUv']) {
        body = body.split(v).join(`(${v} + pomOff)`);
      }
      sh.fragmentShader = fs.slice(0, k) + '\nvec2 pomOff = pomOffset(vMapUv);\n' + body;
    };
    return m;
  }

  function leatherMats() {
    const front = pressedMaterial();
    const back = new THREE.MeshPhysicalMaterial({ roughness: 0.62, sheen: 0.35, sheenRoughness: 0.6 });
    const edge = new THREE.MeshStandardMaterial({ roughness: 0.42 });
    return { front, back, edge };
  }

  function build(forme: string): Piece {
    const group = new THREE.Group();
    const { front, back, edge } = leatherMats();
    const thread = new THREE.MeshStandardMaterial({ roughness: 0.72 });
    let face: Face;
    let frontMesh: THREE.Mesh;
    if (forme === 'vinyle') {
      // Couverture de vinyle 31,5 cm, disque à moitié sorti
      const S = 31.5;
      face = {
        outline: roundedRect(S, S, 0.35),
        stitch: roundedRect(S - 1.6, S - 1.6, 0.2),
        mark: { cx: 0, cy: 0, w: 15, h: 6 },
        tile: 10,
        depth: 0.09,
        pitch: 0.6,
      };
      frontMesh = slab(face.outline, 0.42, front, back, edge);
      frontMesh.add(stitches(face.stitch!, 0.42, thread, true, face.pitch));
      group.add(frontMesh);
      const disc = new THREE.Group();
      const rings = canvas(1024, 1024);
      const rc = rings.getContext('2d')!;
      rc.fillStyle = '#18181a';
      rc.fillRect(0, 0, 1024, 1024);
      for (let r = 512; r > 170; r -= 1.6) {
        rc.strokeStyle = `rgba(255,255,255,${0.04 + Math.random() * 0.08})`;
        rc.beginPath(); rc.arc(512, 512, r, 0, Math.PI * 2); rc.stroke();
      }
      rc.fillStyle = '#293860';
      rc.beginPath(); rc.arc(512, 512, 170, 0, Math.PI * 2); rc.fill();
      rc.strokeStyle = '#e1be80'; rc.lineWidth = 3;
      rc.beginPath(); rc.arc(512, 512, 150, 0, Math.PI * 2); rc.stroke();
      rc.fillStyle = '#0c0c0d';
      rc.beginPath(); rc.arc(512, 512, 12, 0, Math.PI * 2); rc.fill();
      const vinylTop = new THREE.MeshPhysicalMaterial({ map: tex(rings, true), roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12 });
      const vinylEdge = new THREE.MeshStandardMaterial({ color: '#0c0c0d', roughness: 0.4 });
      const d = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 0.12, 128), [vinylEdge, vinylTop, vinylTop]);
      d.rotation.x = Math.PI / 2;
      disc.add(d);
      disc.position.set(9, 0, 0);
      group.add(disc);
    } else if (forme === 'menu') {
      // Protège-menu ouvert, debout (croquis) : deux plats de 23 × 32 cm reliés par un dos
      const PW = 23, PH = 32, th = 0.35, open = THREE.MathUtils.degToRad(34);
      face = {
        outline: roundedRect(PW, PH, 0.6, PW / 2, PH / 2),
        stitch: roundedRect(PW - 1.4, PH - 1.4, 0.3, PW / 2, PH / 2),
        mark: { cx: PW / 2 + 0.4, cy: PH * 0.6, w: 13, h: 5.5 },
        tile: 9,
        depth: 0.09,
        pitch: 0.6,
      };
      const paperC = canvas(512, 700);
      const pc = paperC.getContext('2d')!;
      pc.fillStyle = '#f4ece0';
      pc.fillRect(0, 0, 512, 700);
      pc.fillStyle = 'rgba(41,56,96,.35)';
      for (let y = 110; y < 640; y += 46) {
        const w = 180 + ((y * 37) % 140);
        pc.fillRect(256 - w / 2, y, w, 7);
      }
      const paper = new THREE.MeshStandardMaterial({ map: tex(paperC, true), roughness: 0.9 });
      const plain = leatherMats();
      // plat avant (logo à l'extérieur) : axe x local vers la droite et vers le fond
      const right = new THREE.Group();
      frontMesh = slab(face.outline, th, front, back, edge);
      frontMesh.add(stitches(face.stitch!, th, thread, true, face.pitch));
      right.add(frontMesh);
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(PW - 2.4, PH - 2.4), paper);
      sheet.position.set(PW / 2 + 0.2, PH / 2, -th / 2 - 0.02);
      sheet.rotation.y = Math.PI;
      right.add(sheet);
      right.rotation.y = open;
      // plat arrière : son couvercle « avant » regarde l'intérieur et porte la page du menu
      const left = new THREE.Group();
      left.add(slab(roundedRect(PW, PH, 0.6, PW / 2, PH / 2), th, plain.back, plain.back, plain.edge));
      const sheet2 = sheet.clone();
      sheet2.position.z = th / 2 + 0.02;
      sheet2.rotation.y = 0;
      left.add(sheet2);
      left.rotation.y = Math.PI - open;
      const spine = new THREE.Mesh(new THREE.CylinderGeometry(th * 0.75, th * 0.75, PH - 0.4, 24), plain.edge);
      spine.position.y = PH / 2;
      group.add(right, left, spine);
      // les matières du plat arrière suivent le cuir choisi
      const backPanel = left.children[0] as THREE.Mesh;
      backPanel.add(stitches(face.stitch!, th, thread, true, face.pitch));
      return finish({ group, front, face, frontMesh, thread, tiled: [back, plain.back], edges: [edge, plain.edge] });
    } else {
      // Porte-clés (défaut) : languette, œillet et anneau laiton
      face = {
        outline: keyTag(),
        stitch: keyTag(0.28),
        mark: { cx: 0, cy: -1.05, w: 2.0, h: 5.6, vertical: true },
        depth: 0.07,
      };
      const hole = new THREE.Path();
      hole.absarc(0, 2.95, 0.3, 0, Math.PI * 2, true);
      face.outline.holes.push(hole);
      frontMesh = slab(face.outline, 0.38, front, back, edge);
      frontMesh.add(stitches(face.stitch!, 0.38, thread, true));
      group.add(frontMesh);
      const eyelet = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.08, 16, 48), brass);
      eyelet.position.set(0, 2.95, 0.2);
      const eyelet2 = eyelet.clone();
      eyelet2.position.z = -0.2;
      const R = 1.5;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.11, 20, 96), brass);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(0, 2.95 + R - 0.15, 0);
      group.add(eyelet, eyelet2, ring);
    }
    return finish({ group, front, face, frontMesh, thread, tiled: [back], edges: [edge] });
  }

  function finish(p: Omit<Piece, 'box'>): Piece {
    const pts = p.face.outline.getPoints(64);
    const box = new THREE.Box2().setFromPoints(pts);
    // centre la pièce sur son pivot
    const b3 = new THREE.Box3().setFromObject(p.group);
    const c = b3.getCenter(new THREE.Vector3());
    p.group.position.sub(c);
    return { ...p, box };
  }

  /* ---------------- habillage ---------------- */

  let piece: Piece | null = null;
  let pieceKey = '';
  let lastLook: Look | null = null;
  const disposeTex = (m: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial) =>
    [m.map, m.normalMap, m.roughnessMap, (m as THREE.MeshPhysicalMaterial).emissiveMap].forEach((t) => t?.dispose());

  function dress(look: Look) {
    if (!piece) return;
    const b = bakeFace(piece.face, look, grain, piece.box);
    const f = piece.front;
    disposeTex(f);
    const wCm = piece.box.max.x - piece.box.min.x, hCm = piece.box.max.y - piece.box.min.y;
    const place = (t: THREE.Texture) => {
      t.repeat.set(1 / wCm, 1 / hCm);
      t.offset.set(-piece!.box.min.x / wCm, -piece!.box.min.y / hCm);
      return t;
    };
    f.map = place(tex(b.map, true));
    f.normalMap = place(tex(b.normal));
    f.roughnessMap = place(tex(b.orm));
    f.metalnessMap = f.roughnessMap;
    f.emissiveMap = place(tex(b.glow));
    f.aoMap = f.roughnessMap;
    const pom = f.userData.pom;
    pom.uHeight.value?.dispose();
    pom.uHeight.value = tex(b.height);
    pom.uDepth.value.set((piece.face.depth ?? 0.06) / wCm, (piece.face.depth ?? 0.06) / hCm);
    const T = look.thread ? new THREE.Color(look.thread) : new THREE.Color(look.leather).multiplyScalar(0.72);
    piece.thread.color.copy(T);
    f.sheenColor = new THREE.Color(look.leather).multiplyScalar(1.6);
    f.needsUpdate = true;

    const tile = bakeTile(grain, look.leather);
    piece.tiled.forEach((m) => {
      disposeTex(m);
      m.map = tex(tile.map, true);
      m.normalMap = tex(tile.normal);
      [m.map, m.normalMap].forEach((t) => { t!.wrapS = t!.wrapT = THREE.RepeatWrapping; t!.repeat.setScalar(1 / (piece!.face.tile ?? TILE_CM)); });
      m.sheenColor = new THREE.Color(look.leather).multiplyScalar(1.6);
      m.needsUpdate = true;
    });
    // tranche teintée et lissée, un ton plus sombre que le cuir
    piece.edges.forEach((m) => m.color.set(look.leather).multiplyScalar(0.55));
  }

  function setPiece(forme: string) {
    if (piece) {
      pivot.remove(piece.group);
      piece.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => {
          if (m !== brass) { disposeTex(m as THREE.MeshPhysicalMaterial); m.dispose(); }
        });
      });
    }
    piece = build(forme);
    pivot.add(piece.group);
    frame();
  }

  /** Cadre la pièce : distance de caméra d'après sa sphère englobante. */
  function frame() {
    if (!piece) return;
    const s = new THREE.Box3().setFromObject(piece.group).getBoundingSphere(new THREE.Sphere());
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const fit = Math.min(1, camera.aspect);
    const dist = (s.radius / Math.sin(fov / 2)) / fit * 1.08;
    camera.position.set(0, s.radius * 0.18, dist);
    camera.near = dist / 20;
    camera.far = dist * 4;
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    const b = new THREE.Box3().setFromObject(piece.group);
    const size = Math.max(b.max.x - b.min.x, b.max.z - b.min.z, s.radius * 0.8);
    shadow.position.set(0, b.min.y - s.radius * 0.08, 0);
    shadow.scale.set(size * 1.3, size * 0.9, 1);
  }

  /* ---------------- rotation ---------------- */

  const BASE_YAW = -0.42, BASE_PITCH = 0.12;
  let yaw = BASE_YAW, pitch = BASE_PITCH, vYaw = 0, vPitch = 0;
  let dragging = false, lastX = 0, lastY = 0, idleSince = performance.now();
  let swingT = 0;
  cnv.style.touchAction = 'pan-y';
  cnv.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX; lastY = e.clientY;
    cnv.setPointerCapture(e.pointerId);
    host.classList.add('is-grabbing');
  });
  cnv.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    vYaw = dx * 0.012;
    vPitch = e.pointerType === 'mouse' ? dy * 0.006 : 0;
    yaw += vYaw;
    pitch = THREE.MathUtils.clamp(pitch + vPitch, -0.6, 0.7);
  });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    idleSince = performance.now();
    host.classList.remove('is-grabbing');
  };
  cnv.addEventListener('pointerup', release);
  cnv.addEventListener('pointercancel', release);

  /* ---------------- marquage à chaud (animation) ---------------- */

  let stampT = -1;
  function stamp() {
    if (reduced || !piece) return;
    stampT = 0;
  }

  /* ---------------- boucle ---------------- */

  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    frame();
  };
  new ResizeObserver(resize).observe(host);
  let visible = true;
  new IntersectionObserver((es) => (visible = es[es.length - 1].isIntersecting)).observe(host);

  let last = performance.now();
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!visible || !piece) return;
    if (!dragging) {
      yaw += vYaw;
      pitch = THREE.MathUtils.clamp(pitch + vPitch, -0.6, 0.7);
      vYaw *= 0.93;
      vPitch *= 0.9;
      // au repos : retour vers la face, puis oscillation lente
      if (!reduced && now - idleSince > 2500 && Math.abs(vYaw) < 0.002) {
        const turns = Math.round((yaw - BASE_YAW) / (Math.PI * 2));
        swingT += dt;
        const target = BASE_YAW + turns * Math.PI * 2 + Math.sin(swingT * 0.45) * 0.38;
        yaw += (target - yaw) * Math.min(1, dt * 1.2);
        pitch += (BASE_PITCH - pitch) * Math.min(1, dt * 1.2);
      }
    }
    pivot.rotation.set(pitch, yaw, 0, 'YXZ');
    pivot.updateMatrixWorld(true);
    piece.frontMesh.worldToLocal(piece.front.userData.pom.uCamObj.value.copy(camera.position));
    if (stampT >= 0) {
      stampT += dt;
      const press = Math.min(1, stampT / 0.35);
      piece.front.normalScale.setScalar(0.25 + 0.75 * press * press);
      piece.front.emissiveIntensity = stampT < 0.35 ? 0 : Math.max(0, 1.6 * (1 - (stampT - 0.35) / 1.1));
      if (stampT > 1.5) { stampT = -1; piece.front.normalScale.setScalar(1); piece.front.emissiveIntensity = 0; }
    }
    renderer.render(scene, camera);
  };
  requestAnimationFrame(loop);

  return {
    /** Applique une composition ; `restamp` rejoue le marquage à chaud. */
    update(look: Look, restamp = false) {
      const changedPiece = look.forme !== pieceKey;
      if (changedPiece) {
        pieceKey = look.forme;
        setPiece(look.forme);
        yaw = BASE_YAW - 0.9; // petite entrée en rotation
        vYaw = reduced ? 0 : 0.045;
        if (reduced) yaw = BASE_YAW;
        idleSince = performance.now();
      }
      const same = lastLook && !changedPiece && JSON.stringify({ ...lastLook, logo: null }) === JSON.stringify({ ...look, logo: null }) && lastLook.logo === look.logo;
      if (!same) dress(look);
      lastLook = { ...look };
      if (restamp || changedPiece) stamp();
      resize();
    },
    stamp,
  };
}
