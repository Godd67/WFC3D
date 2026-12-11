// js/tiles.js — procedural 3D tile builders + tile definitions
import * as THREE from 'three';

// ---------- palette ----------
export const PAL = {
  asphalt: 0x3a3f47, asphaltAlt: 0x33373e,
  lineYellow: 0xe8c14a, lineWhite: 0xdde2e8,
  concrete: 0xb9bec6, concreteDark: 0x9aa0a8, curb: 0x878d96,
  grass: 0x6fa05a, grassDark: 0x5d8a4c, dirt: 0x7a5f43,
  plaster: [0xd8cfc2, 0xc9b8a2, 0xb7c4cc, 0xd6b9a4, 0xc4c9d2],
  glass: 0x2a3947, glassDark: 0x1d2733,
  door: 0x7c4a33, doorAlt: 0x4a5a6a,
  metal: 0x9aa3ad, metalDark: 0x565f6a, metalLight: 0xc2c9d1,
  roofDeck: 0x8f9aa5, hvac: 0xaeb6bf, solar: 0x274b7a,
  fanBlade: 0x39404a, fanHub: 0x6a737e,
  trunk: 0x6b4a32, leaf: 0x4e7d43, leafAlt: 0x5f9150,
  lampGlow: 0xffe2a8, terracotta: 0xb06a4d, wood: 0x9a7248,
  brick: 0x9c5f47,
  pond: 0x4d7fa0, flowerA: 0xe46a6a, flowerB: 0xe8c14a, flowerC: 0xc77bd4,
};

// ---------- caches ----------
const _geo = new Map();
const _mat = new Map();

export function mat(color, opts) {
  const key = color + (opts ? JSON.stringify(opts) : '');
  let m = _mat.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial(
      Object.assign({ color, roughness: 0.92, metalness: 0.05 }, opts || {}));
    _mat.set(key, m);
  }
  return m;
}

export function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const key = 'b' + w + ',' + h + ',' + d;
  let g = _geo.get(key);
  if (!g) { g = new THREE.BoxGeometry(w, h, d); _geo.set(key, g); }
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  return m;
}

export function cyl(rTop, rBot, h, seg, material, x = 0, y = 0, z = 0) {
  const key = 'c' + rTop + ',' + rBot + ',' + h + ',' + seg;
  let g = _geo.get(key);
  if (!g) { g = new THREE.CylinderGeometry(rTop, rBot, h, seg); _geo.set(key, g); }
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  return m;
}

export function sph(r, material, x = 0, y = 0, z = 0) {
  const key = 's' + r;
  let g = _geo.get(key);
  if (!g) { g = new THREE.SphereGeometry(r, 10, 8); _geo.set(key, g); }
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  return m;
}

export function cone(r, h, seg, material, x = 0, y = 0, z = 0) {
  const key = 'k' + r + ',' + h + ',' + seg;
  let g = _geo.get(key);
  if (!g) { g = new THREE.ConeGeometry(r, h, seg); _geo.set(key, g); }
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  return m;
}

export function grp(...children) {
  const g = new THREE.Group();
  for (const c of children) g.add(c);
  return g;
}

// ---------- street / ground ----------
function buildStreet(rng) {
  const g = grp(box(1, 0.1, 1, mat(rng() < 0.5 ? PAL.asphalt : PAL.asphaltAlt), 0, 0.05, 0));
  if (rng() < 0.55) {                       // dashed centre line along x
    for (const x of [-0.33, 0, 0.33])
      g.add(box(0.2, 0.014, 0.05, mat(PAL.lineYellow), x, 0.102, 0));
  }
  if (rng() < 0.18) {                       // manhole
    g.add(cyl(0.09, 0.09, 0.012, 12, mat(PAL.metalDark), 0.25, 0.101, 0.22));
  }
  return g;
}

function buildCrosswalk(rng) {
  const g = grp(box(1, 0.1, 1, mat(PAL.asphalt), 0, 0.05, 0));
  for (let i = 0; i < 5; i++)               // zebra bars
    g.add(box(0.62, 0.014, 0.09, mat(PAL.lineWhite), 0, 0.102, -0.32 + i * 0.16));
  return g;
}

function buildSidewalk(rng) {
  const g = grp(box(1, 0.12, 1, mat(PAL.concrete), 0, 0.06, 0));
  g.add(box(1, 0.014, 0.025, mat(PAL.curb), 0, 0.122, -0.24));
  g.add(box(1, 0.014, 0.025, mat(PAL.curb), 0, 0.122, 0.24));
  if (rng() < 0.25)                         // utility cover
    g.add(cyl(0.1, 0.1, 0.014, 12, mat(PAL.metalDark), -0.28, 0.122, 0.3));
  return g;
}

function buildLot(rng) {
  const g = grp(box(1, 0.1, 1, mat(rng() < 0.7 ? PAL.grass : PAL.grassDark), 0, 0.05, 0));
  for (let i = 0; i < 3; i++) {             // dirt patches
    const s = 0.12 + rng() * 0.16;
    g.add(box(s, 0.012, s * (0.7 + rng() * 0.6), mat(PAL.dirt),
      (rng() - 0.5) * 0.7, 0.101, (rng() - 0.5) * 0.7));
  }
  if (rng() < 0.3) {                        // small bush
    g.add(sph(0.13, mat(PAL.leafAlt), (rng() - 0.5) * 0.5, 0.16, (rng() - 0.5) * 0.5));
  }
  return g;
}

// ---------- parks (unoccupied green squares) ----------
function tree(rng, x, y, z, s = 1) {
  const g = new THREE.Group();
  const h = (0.3 + rng() * 0.22) * s;
  g.add(cyl(0.032 * s, 0.05 * s, h, 7, mat(PAL.trunk), 0, h / 2, 0));
  const leaf = mat(rng() < 0.5 ? PAL.leaf : PAL.leafAlt);
  g.add(sph(0.15 * s, leaf, 0, h + 0.08 * s, 0));
  g.add(sph(0.1 * s, leaf, 0.08 * s, h, 0.05 * s));
  g.add(sph(0.09 * s, leaf, -0.07 * s, h + 0.02 * s, -0.05 * s));
  g.position.set(x, y, z);
  return g;
}

function parkBase(rng) {
  const g = new THREE.Group();
  g.add(box(1, 0.1, 1, mat(rng() < 0.6 ? PAL.grass : PAL.grassDark), 0, 0.05, 0));
  return g;
}

function buildParkMeadow(rng) {
  const g = grp(parkBase(rng));
  const cols = [PAL.flowerA, PAL.flowerB, PAL.flowerC];
  for (let i = 0; i < 7; i++) {             // wildflowers
    const c = cols[(rng() * cols.length) | 0];
    g.add(sph(0.035, mat(c), (rng() - 0.5) * 0.8, 0.13, (rng() - 0.5) * 0.8));
  }
  if (rng() < 0.5)                          // bush
    g.add(sph(0.12, mat(PAL.leafAlt), (rng() - 0.5) * 0.5, 0.16, (rng() - 0.5) * 0.5));
  return g;
}

function buildParkHill(rng) {
  const g = grp(parkBase(rng));
  const mound = sph(0.44, mat(rng() < 0.5 ? PAL.grass : PAL.grassDark), 0, 0.06, 0);
  mound.scale.set(1, 0.5, 1);               // squashed grassy hill
  g.add(mound);
  const mound2 = sph(0.26, mat(PAL.grassDark), 0.22, 0.05, -0.18);
  mound2.scale.set(1, 0.45, 1);
  g.add(mound2);
  if (rng() < 0.7)                          // tree crowning the hill
    g.add(tree(rng, (rng() - 0.5) * 0.15, 0.24, (rng() - 0.5) * 0.15, 0.75));
  return g;
}

function buildParkTrees(rng) {
  const g = grp(parkBase(rng));
  const n = 2 + ((rng() * 2) | 0);
  for (let i = 0; i < n; i++)
    g.add(tree(rng, (rng() - 0.5) * 0.6, 0.1, (rng() - 0.5) * 0.6, 0.8 + rng() * 0.5));
  if (rng() < 0.4)
    g.add(sph(0.1, mat(PAL.leafAlt), (rng() - 0.5) * 0.7, 0.15, (rng() - 0.5) * 0.7));
  return g;
}

function buildParkPond(rng) {
  const g = grp(parkBase(rng));
  const px = (rng() - 0.5) * 0.2, pz = (rng() - 0.5) * 0.2;
  g.add(cyl(0.34, 0.38, 0.06, 18, mat(PAL.pond, { roughness: 0.25, metalness: 0.1 }), px, 0.1, pz));
  for (let i = 0; i < 7; i++) {             // stone ring
    const a = (i / 7) * Math.PI * 2 + rng() * 0.3;
    g.add(sph(0.045, mat(PAL.concreteDark), px + Math.cos(a) * 0.38, 0.11, pz + Math.sin(a) * 0.38));
  }
  g.add(tree(rng, px + 0.42, 0.1, pz - 0.3, 0.9));
  for (let i = 0; i < 3; i++) {             // reeds
    const a = rng() * Math.PI * 2;
    g.add(cyl(0.014, 0.02, 0.22, 5, mat(PAL.leaf), px + Math.cos(a) * 0.3, 0.2, pz + Math.sin(a) * 0.3));
  }
  return g;
}

function buildParkPath(rng) {
  const g = grp(parkBase(rng));
  const strip = box(1.0, 0.025, 0.28, mat(PAL.dirt), 0, 0.112, 0);
  if (rng() < 0.5) strip.rotation.y = Math.PI / 2;
  g.add(strip);
  g.add(tree(rng, (rng() - 0.5) * 0.4, 0.1, (rng() - 0.5) * 0.4 + (rng() < 0.5 ? 0.3 : -0.3), 0.85));
  if (rng() < 0.5)
    g.add(sph(0.1, mat(PAL.leafAlt), (rng() - 0.5) * 0.6, 0.15, (rng() - 0.5) * 0.6));
  return g;
}

// ---------- sidewalk props (street delimiters) ----------
function buildLamp(rng) {
  const g = grp(buildSidewalk(rng));
  const px = -0.33, pz = -0.33;
  g.add(cyl(0.03, 0.045, 0.8, 8, mat(PAL.metalDark), px, 0.52, pz));
  g.add(box(0.24, 0.035, 0.035, mat(PAL.metalDark), px + 0.12, 0.9, pz));
  g.add(box(0.14, 0.05, 0.09, mat(PAL.lampGlow, { emissive: PAL.lampGlow, emissiveIntensity: 0.85, roughness: 0.4 }),
    px + 0.22, 0.875, pz));
  return g;
}

function buildBollards(rng) {
  const g = grp(buildSidewalk(rng));
  for (const x of [-0.3, 0, 0.3]) {
    g.add(cyl(0.045, 0.055, 0.34, 10, mat(PAL.metalDark), x, 0.29, 0.33));
    g.add(cyl(0.047, 0.047, 0.03, 10, mat(PAL.lineYellow), x, 0.42, 0.33));
  }
  return g;
}

function buildPlanter(rng) {
  const g = grp(buildSidewalk(rng));
  g.add(box(0.52, 0.26, 0.52, mat(PAL.terracotta), 0, 0.25, 0));
  g.add(box(0.44, 0.02, 0.44, mat(PAL.dirt), 0, 0.385, 0));
  g.add(sph(0.17, mat(PAL.leaf), 0, 0.5, 0));
  g.add(sph(0.1, mat(PAL.leafAlt), 0.14, 0.44, -0.1));
  return g;
}

function buildBench(rng) {
  const g = grp(buildSidewalk(rng));
  g.add(box(0.06, 0.2, 0.3, mat(PAL.metalDark), -0.28, 0.22, 0));
  g.add(box(0.06, 0.2, 0.3, mat(PAL.metalDark), 0.28, 0.22, 0));
  g.add(box(0.72, 0.05, 0.3, mat(PAL.wood), 0, 0.345, 0));
  g.add(box(0.72, 0.18, 0.04, mat(PAL.wood), 0, 0.47, -0.14));
  return g;
}

// ---------- building helpers ----------
// dirs: 0=+x  1=-x  2=+z  3=-z   (group rotation applied afterwards)
const ROT_Y = [0, Math.PI, -Math.PI / 2, Math.PI / 2];
const WALL = 0.48; // half width of the wall shell

function shell(rng) {
  const g = new THREE.Group();
  const plaster = mat(PAL.plaster[(rng() * PAL.plaster.length) | 0]);
  g.add(box(1, 0.08, 1, mat(PAL.concreteDark), 0, 0.04, 0));   // floor slab
  // foundation skirt: spans local y -0.9..0 so the bottom storey (grid y=1)
  // reaches down to the lot-slab top (world 0.1) instead of floating; on upper
  // floors it is hidden inside the storey below. Inset 0.94 < 0.96 wall body
  // to avoid coplanar sides with the floor beneath.
  g.add(box(0.94, 0.9, 0.94, mat(PAL.concreteDark), 0, -0.45, 0));
  g.add(box(0.96, 0.86, 0.96, plaster, 0, 0.51, 0));           // wall body
  g.add(box(1.0, 0.03, 1.0, mat(PAL.concrete), 0, 0.095, 0));  // storey band
  return g;
}

// randomly lit room windows: warm emissive panes against the dark glass
const LIT_GLASS = [0xffd98a, 0xffe9c0, 0xf7f3e6]; // warm amber, warm white, cool white
export function windowGlass(rng) {
  if (rng() < 0.35) {
    const c = LIT_GLASS[(rng() * LIT_GLASS.length) | 0];
    return mat(c, { emissive: c, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.1 });
  }
  return mat(rng() < 0.82 ? PAL.glass : PAL.glassDark, { roughness: 0.3, metalness: 0.35 });
}

function windowSide(g, dir, rng) {
  const glass = windowGlass(rng);
  const w = 0.52, h = 0.42, t = 0.05, y = 0.55;
  let m, sill;
  if (dir === 0) { m = box(t, h, w, glass, WALL + 0.005, y, 0); sill = box(0.07, 0.03, w + 0.06, mat(PAL.concrete), WALL + 0.02, y - h / 2 - 0.015, 0); }
  if (dir === 1) { m = box(t, h, w, glass, -WALL - 0.005, y, 0); sill = box(0.07, 0.03, w + 0.06, mat(PAL.concrete), -WALL - 0.02, y - h / 2 - 0.015, 0); }
  if (dir === 2) { m = box(w, h, t, glass, 0, y, WALL + 0.005); sill = box(w + 0.06, 0.03, 0.07, mat(PAL.concrete), 0, y - h / 2 - 0.015, WALL + 0.02); }
  if (dir === 3) { m = box(w, h, t, glass, 0, y, -WALL - 0.005); sill = box(w + 0.06, 0.03, 0.07, mat(PAL.concrete), 0, y - h / 2 - 0.015, -WALL - 0.02); }
  g.add(m); g.add(sill);
  if (rng() < 0.4) { // mullion
    if (dir === 0 || dir === 1) g.add(box(0.055, h, 0.03, mat(PAL.concreteDark), m.position.x, y, 0));
    else g.add(box(0.03, h, 0.055, mat(PAL.concreteDark), 0, y, m.position.z));
  }
}

function buildFacade(rng) {
  const g = shell(rng);
  for (let d = 0; d < 4; d++) windowSide(g, d, rng);
  return g;
}

function buildWall(rng) {
  const g = shell(rng);
  if (rng() < 0.5) g.add(box(0.16, 0.1, 0.05, mat(PAL.metalDark), 0.2, 0.75, WALL + 0.01)); // vent
  return g;
}

function buildDoor(rng) {
  const g = shell(rng);
  for (let d = 0; d < 3; d++) windowSide(g, d, rng);      // windows on x-, -x, -z
  const doorMat = mat(rng() < 0.5 ? PAL.door : PAL.doorAlt);
  g.add(box(0.44, 0.72, 0.05, mat(PAL.concreteDark), 0, 0.44, WALL - 0.02));  // frame
  g.add(box(0.34, 0.62, 0.06, doorMat, 0, 0.39, WALL - 0.01));               // door leaf
  g.add(sph(0.02, mat(PAL.metalLight), 0.12, 0.4, WALL + 0.03));             // handle
  g.add(box(0.5, 0.03, 0.2, mat(PAL.metalDark), 0, 0.8, WALL + 0.08));       // awning
  g.add(box(0.42, 0.05, 0.24, mat(PAL.concrete), 0, 0.105, WALL - 0.14));    // step (inside cell)
  return g;
}

function buildBalcony(rng, dir) {
  const g = shell(rng);
  for (let d = 0; d < 4; d++) if (d !== dir) windowSide(g, d, rng);
  // glass door onto the balcony (axis-aligned per dir)
  const glass = windowGlass(rng); // room light may spill onto the balcony door
  if (dir === 0) g.add(box(0.05, 0.62, 0.36, glass, WALL, 0.4, 0));
  if (dir === 1) g.add(box(0.05, 0.62, 0.36, glass, -WALL, 0.4, 0));
  if (dir === 2) g.add(box(0.36, 0.62, 0.05, glass, 0, 0.4, WALL));
  if (dir === 3) g.add(box(0.36, 0.62, 0.05, glass, 0, 0.4, -WALL));
  // balcony slab + railing: built for +x, then rotated as a subgroup
  const railM = mat(PAL.metal);
  const bal = new THREE.Group();
  bal.add(box(0.5, 0.07, 0.8, mat(PAL.concrete), WALL + 0.25, 0.075, 0));
  bal.add(box(0.04, 0.44, 0.8, railM, WALL + 0.48, 0.33, 0));
  bal.add(box(0.5, 0.44, 0.04, railM, WALL + 0.25, 0.33, 0.38));
  bal.add(box(0.5, 0.44, 0.04, railM, WALL + 0.25, 0.33, -0.38));
  bal.add(box(0.05, 0.04, 0.8, railM, WALL + 0.48, 0.56, 0));
  bal.rotation.y = ROT_Y[dir];
  g.add(bal);
  return g;
}

function buildStairs(rng, dir) {
  const g = shell(rng);
  for (let d = 0; d < 4; d++) if (d !== dir) windowSide(g, d, rng);
  // fire-escape style staircase hugging the +x facade, climbing along z
  const stepM = mat(PAL.concreteDark);
  const st = new THREE.Group();
  for (let i = 0; i < 7; i++)
    st.add(box(0.3, 0.05, 0.13, stepM, WALL + 0.16, 0.14 + i * 0.125, -0.36 + i * 0.12));
  st.add(box(0.3, 0.06, 0.2, mat(PAL.concrete), WALL + 0.16, 0.97, 0.4));    // top landing
  const railM = mat(PAL.metal);
  const rail = box(0.03, 0.03, 1.0, railM, WALL + 0.3, 0.62, 0);
  rail.rotation.x = -0.72;                                                   // sloped handrail
  st.add(rail);
  st.add(cyl(0.02, 0.02, 0.4, 6, railM, WALL + 0.3, 0.35, -0.4));            // posts
  st.add(cyl(0.02, 0.02, 0.4, 6, railM, WALL + 0.3, 0.85, 0.36));
  st.rotation.y = ROT_Y[dir];
  g.add(st);
  return g;
}

function buildPipe(rng, dir) {
  const g = shell(rng);
  for (let d = 0; d < 4; d++) if (d !== dir) windowSide(g, d, rng);
  const pipeM = mat(PAL.metal, { roughness: 0.55, metalness:0.4 });
  const dark = mat(PAL.metalDark);
  // vertical sewer/drain stack (continuous across floors), built for +x
  const pp = new THREE.Group();
  pp.add(cyl(0.055, 0.055, 0.98, 10, pipeM, WALL + 0.06, 0.49, 0.22));
  pp.add(box(0.08, 0.035, 0.035, dark, WALL + 0.03, 0.3, 0.22));            // brackets
  pp.add(box(0.08, 0.035, 0.035, dark, WALL + 0.03, 0.72, 0.22));
  pp.add(box(0.1, 0.05, 0.1, dark, WALL + 0.06, 0.955, 0.22));              // top flange
  pp.add(cyl(0.04, 0.04, 0.3, 8, pipeM, WALL + 0.06, 0.12, -0.18));         // thin vent pipe
  pp.rotation.y = ROT_Y[dir];
  g.add(pp);
  return g;
}

function buildWallFan(rng, dir) {
  const g = shell(rng);
  for (let d = 0; d < 4; d++) if (d !== dir) windowSide(g, d, rng);
  const dark = mat(PAL.metalDark, { roughness: 0.6, metalness: 0.4 });
  // big industrial exhaust fan on the facade, built for +x
  const fan = new THREE.Group();
  const housing = cyl(0.24, 0.24, 0.1, 18, dark, WALL + 0.05, 0.55, 0);
  housing.rotation.z = Math.PI / 2;
  fan.add(housing);
  const disc = cyl(0.2, 0.2, 0.04, 18, mat(PAL.fanHub), WALL + 0.07, 0.55, 0);
  disc.rotation.z = Math.PI / 2;
  fan.add(disc);
  for (let i = 0; i < 4; i++) {
    const blade = box(0.02, 0.36, 0.08, mat(PAL.fanBlade), WALL + 0.095, 0.55, 0);
    blade.rotation.x = i * Math.PI / 4 + Math.PI / 8;
    fan.add(blade);
  }
  const hub = cyl(0.05, 0.05, 0.06, 10, mat(PAL.metalLight), WALL + 0.1, 0.55, 0);
  hub.rotation.z = Math.PI / 2;
  fan.add(hub);
  fan.add(box(0.06, 0.05, 0.3, dark, WALL + 0.02, 0.32, 0));                // mount
  fan.rotation.y = ROT_Y[dir];
  g.add(fan);
  return g;
}

function buildAcUnit(rng, dir) {
  const g = shell(rng);
  for (let d = 0; d < 4; d++) if (d !== dir) windowSide(g, d, rng);
  const body = new THREE.Group();
  body.add(box(0.16, 0.36, 0.42, mat(PAL.hvac), WALL + 0.08, 0.5, 0));
  const fan = cyl(0.13, 0.13, 0.02, 14, mat(PAL.fanBlade), WALL + 0.17, 0.5, 0);
  fan.rotation.z = Math.PI / 2;
  body.add(fan);
  const hub = cyl(0.04, 0.04, 0.03, 8, mat(PAL.metalLight), WALL + 0.18, 0.5, 0);
  hub.rotation.z = Math.PI / 2;
  body.add(hub);
  body.add(box(0.05, 0.06, 0.36, mat(PAL.metalDark), WALL + 0.02, 0.3, 0));  // bracket
  body.rotation.y = ROT_Y[dir];
  g.add(body);
  return g;
}

function buildCorner(rng) {
  // open on +x and +z: a corner bay held up by a column
  const g = new THREE.Group();
  const plaster = mat(PAL.plaster[(rng() * PAL.plaster.length) | 0]);
  g.add(box(1, 0.08, 1, mat(PAL.concreteDark), 0, 0.04, 0));       // floor slab
  g.add(box(0.94, 0.9, 0.94, mat(PAL.concreteDark), 0, -0.45, 0)); // foundation skirt
  g.add(box(0.07, 0.86, 0.96, plaster, -0.445, 0.51, 0));          // -x wall
  g.add(box(0.9, 0.86, 0.07, plaster, 0.03, 0.51, -0.445));        // -z wall
  g.add(box(0.96, 0.03, 0.96, mat(PAL.concrete), 0, 0.095, 0));    // storey band
  windowSide(g, 1, rng);
  windowSide(g, 3, rng);
  g.add(cyl(0.05, 0.06, 0.86, 8, mat(PAL.concreteDark), 0.42, 0.51, 0.42)); // corner column
  return g;
}

function buildCornerNotch(rng) {
  // recessed porch along -x: the body is pulled back, opening a covered niche
  const g = new THREE.Group();
  const plaster = mat(PAL.plaster[(rng() * PAL.plaster.length) | 0]);
  g.add(box(1, 0.08, 1, mat(PAL.concreteDark), 0, 0.04, 0));        // floor slab
  g.add(box(0.94, 0.9, 0.94, mat(PAL.concreteDark), 0, -0.45, 0));  // foundation skirt
  g.add(box(0.66, 0.86, 0.96, plaster, 0.15, 0.51, 0));             // body recessed from -x
  g.add(box(1.0, 0.03, 1.0, mat(PAL.concrete), 0, 0.095, 0));       // storey band
  g.add(box(0.05, 0.42, 0.52, windowGlass(rng),
    -0.185, 0.55, -0.18));                                          // window on recessed face
  g.add(box(0.05, 0.62, 0.34, mat(rng() < 0.5 ? PAL.door : PAL.doorAlt),
    -0.175, 0.39, 0.22));                                           // door in the recess
  g.add(box(0.16, 0.03, 0.4, mat(PAL.metalDark), -0.13, 0.8, 0.22));// awning
  return g;
}

// ---------- roofs ----------
function roofBase(rng) {
  const g = new THREE.Group();
  g.add(box(1, 0.12, 1, mat(PAL.roofDeck), 0, 0.06, 0));
  const par = mat(PAL.concrete);
  g.add(box(0.07, 0.2, 1, par, 0.465, 0.22, 0));
  g.add(box(0.07, 0.2, 1, par, -0.465, 0.22, 0));
  g.add(box(1, 0.2, 0.07, par, 0, 0.22, 0.465));
  g.add(box(1, 0.2, 0.07, par, 0, 0.22, -0.465));
  return g;
}

function buildRoof(rng) {
  const g = roofBase(rng);
  g.add(box(0.3, 0.16, 0.3, mat(PAL.hvac), -0.22, 0.2, 0.18));              // small AC
  g.add(cyl(0.1, 0.1, 0.02, 12, mat(PAL.fanBlade), -0.22, 0.29, 0.18));
  g.add(cyl(0.06, 0.07, 0.3, 10, mat(PAL.metal), 0.24, 0.27, -0.2));        // vent stack
  g.add(box(0.16, 0.03, 0.16, mat(PAL.metalDark), 0.24, 0.43, -0.2));
  if (rng() < 0.4) g.add(box(0.22, 0.1, 0.14, mat(PAL.metalDark), 0.1, 0.17, 0.25));
  return g;
}

function buildRoofHvac(rng) {
  const g = roofBase(rng);
  g.add(box(0.56, 0.3, 0.44, mat(PAL.hvac), 0, 0.27, 0));                   // big HVAC unit
  g.add(cyl(0.17, 0.17, 0.03, 16, mat(PAL.fanBlade), -0.12, 0.435, 0));
  g.add(cyl(0.05, 0.05, 0.04, 10, mat(PAL.metalLight), -0.12, 0.45, 0));
  g.add(cyl(0.07, 0.07, 0.24, 10, mat(PAL.metal), 0.2, 0.54, 0.12));        // duct
  g.add(box(0.18, 0.04, 0.18, mat(PAL.metalDark), 0.2, 0.67, 0.12));
  return g;
}

function buildRoofAccess(rng) {
  const g = roofBase(rng);
  g.add(box(0.46, 0.5, 0.46, mat(PAL.plaster[0]), 0.14, 0.37, -0.14));      // stairwell exit
  g.add(box(0.3, 0.4, 0.04, mat(PAL.door), 0.14, 0.32, 0.11));
  g.add(box(0.52, 0.04, 0.52, mat(PAL.concrete), 0.14, 0.64, -0.14));
  g.add(cyl(0.05, 0.05, 0.22, 8, mat(PAL.metal), -0.25, 0.23, 0.2));
  return g;
}

function buildRoofPitched(rng) {
  const g = new THREE.Group();
  g.add(box(1, 0.12, 1, mat(PAL.roofDeck), 0, 0.06, 0));                     // deck
  const roofM = mat(rng() < 0.65 ? PAL.terracotta : PAL.brick);
  const pyr = cone(0.74, 0.44, 4, roofM, 0, 0.34, 0);
  pyr.rotation.y = Math.PI / 4;                                             // pyramid aligned to the tile
  g.add(pyr);
  g.add(sph(0.045, mat(PAL.metalDark), 0, 0.58, 0));                        // finial
  if (rng() < 0.5) {                                                        // small chimney
    const cx = rng() < 0.5 ? 0.3 : -0.3, cz = rng() < 0.5 ? 0.25 : -0.25;
    g.add(box(0.12, 0.3, 0.12, mat(PAL.brick), cx, 0.3, cz));
    g.add(box(0.16, 0.04, 0.16, mat(PAL.concreteDark), cx, 0.46, cz));
  }
  return g;
}

function buildRoofGarden(rng) {
  const g = roofBase(rng);
  const bedM = mat(PAL.wood), soilM = mat(PAL.dirt);
  g.add(box(0.34, 0.1, 0.66, bedM, -0.26, 0.17, -0.05));                // planter bed A
  g.add(box(0.28, 0.05, 0.6, soilM, -0.26, 0.22, -0.05));
  g.add(box(0.62, 0.1, 0.28, bedM, 0.16, 0.17, 0.3));                   // planter bed B
  g.add(box(0.56, 0.05, 0.22, soilM, 0.16, 0.22, 0.3));
  const leafM = mat(rng() < 0.5 ? PAL.leaf : PAL.leafAlt);
  for (let i = 0; i < 4; i++) {                                          // shrubs in bed A
    const r = 0.045 + rng() * 0.035;
    g.add(sph(r, leafM, -0.26 + (rng() - 0.5) * 0.16, 0.25 + r * 0.6, -0.05 + (rng() - 0.5) * 0.5));
  }
  const flowerM = mat(rng() < 0.5 ? PAL.flowerA : (rng() < 0.6 ? PAL.flowerB : PAL.flowerC));
  for (let i = 0; i < 3; i++) {                                          // flowers in bed B
    g.add(sph(0.025, flowerM, 0.16 + (rng() - 0.5) * 0.44, 0.27, 0.3 + (rng() - 0.5) * 0.14));
  }
  if (rng() < 0.55) {                                                    // one small tree
    g.add(cyl(0.025, 0.035, 0.2, 8, mat(PAL.trunk), 0.3, 0.22, -0.28));
    g.add(sph(0.11, mat(PAL.leafAlt), 0.3, 0.38, -0.28));
  }
  return g;
}

function buildRoofSolar(rng) {
  const g = roofBase(rng);
  const panelM = mat(PAL.solar, { roughness: 0.35, metalness: 0.55 });
  const frameM = mat(PAL.metalDark);
  for (let i = 0; i < 2; i++) {                                          // two rows of panels
    const z = -0.16 + i * 0.34;
    const p = box(0.72, 0.03, 0.3, panelM, 0, 0.26, z);
    p.rotation.x = 0.3;                                                  // tilted toward +z
    g.add(p);
    g.add(box(0.04, 0.14, 0.04, frameM, -0.3, 0.19, z + 0.1));          // legs
    g.add(box(0.04, 0.14, 0.04, frameM, 0.3, 0.19, z + 0.1));
  }
  g.add(box(0.12, 0.16, 0.09, mat(PAL.metal), 0.32, 0.2, 0.3));         // inverter
  g.add(cyl(0.02, 0.02, 0.16, 6, mat(PAL.metalDark), 0.32, 0.16, 0.22));
  return g;
}

// ---------- tile table ----------
export const CAT = { EMPTY: 0, STREET: 1, SIDEWALK: 2, PLOT: 3, BUILDING: 4, ROOF: 5, PARK: 6 };
const GROUND = [CAT.STREET, CAT.SIDEWALK, CAT.PLOT];
export const isGroundCat = (c) => GROUND.includes(c);

export const TILES = [];
function def(id, name, cat, build, extra) {
  TILES.push(Object.assign({ id, name, cat, build, faces: null, blockAbove: false }, extra || {}));
}
const E = [CAT.EMPTY]; // face constraint: neighbour must be air
const BR = [CAT.BUILDING, CAT.ROOF]; // face constraint: neighbour must be built-up

def('empty', 'Air', CAT.EMPTY, () => null);
def('street', 'Street', CAT.STREET, buildStreet);
def('crosswalk', 'Crosswalk', CAT.STREET, buildCrosswalk);
def('sidewalk', 'Sidewalk', CAT.SIDEWALK, buildSidewalk);
def('lot', 'Grass lot', CAT.PLOT, buildLot);
def('lamp', 'Street lamp', CAT.SIDEWALK, buildLamp, { blockAbove: true });
def('bollards', 'Bollards', CAT.SIDEWALK, buildBollards, { blockAbove: true });
def('planter', 'Planter', CAT.SIDEWALK, buildPlanter, { blockAbove: true });
def('bench', 'Bench', CAT.SIDEWALK, buildBench, { blockAbove: true });
def('facade', 'Room floor / facade', CAT.BUILDING, buildFacade);
def('wall', 'Plain wall floor', CAT.BUILDING, buildWall);
def('door', 'Entrance', CAT.BUILDING, buildDoor);
def('corner', 'Corner bay', CAT.BUILDING, buildCorner, { faces: { 0: BR, 2: BR } });
def('corner_notch', 'Recessed porch', CAT.BUILDING, buildCornerNotch, { faces: { 1: E } });
def('balcony_px', 'Balcony +X', CAT.BUILDING, (r) => buildBalcony(r, 0), { faces: { 0: E } });
def('balcony_mx', 'Balcony -X', CAT.BUILDING, (r) => buildBalcony(r, 1), { faces: { 1: E } });
def('balcony_pz', 'Balcony +Z', CAT.BUILDING, (r) => buildBalcony(r, 2), { faces: { 2: E } });
def('balcony_mz', 'Balcony -Z', CAT.BUILDING, (r) => buildBalcony(r, 3), { faces: { 3: E } });
def('stairs_px', 'External stairs +X', CAT.BUILDING, (r) => buildStairs(r, 0), { faces: { 0: E } });
def('stairs_mx', 'External stairs -X', CAT.BUILDING, (r) => buildStairs(r, 1), { faces: { 1: E } });
def('stairs_pz', 'External stairs +Z', CAT.BUILDING, (r) => buildStairs(r, 2), { faces: { 2: E } });
def('stairs_mz', 'External stairs -Z', CAT.BUILDING, (r) => buildStairs(r, 3), { faces: { 3: E } });
def('pipe_px', 'Drain pipe +X', CAT.BUILDING, (r) => buildPipe(r, 0), { faces: { 0: E } });
def('pipe_mx', 'Drain pipe -X', CAT.BUILDING, (r) => buildPipe(r, 1), { faces: { 1: E } });
def('pipe_pz', 'Drain pipe +Z', CAT.BUILDING, (r) => buildPipe(r, 2), { faces: { 2: E } });
def('pipe_mz', 'Drain pipe -Z', CAT.BUILDING, (r) => buildPipe(r, 3), { faces: { 3: E } });
def('fan_px', 'Wall fan +X', CAT.BUILDING, (r) => buildWallFan(r, 0), { faces: { 0: E } });
def('fan_mx', 'Wall fan -X', CAT.BUILDING, (r) => buildWallFan(r, 1), { faces: { 1: E } });
def('fan_pz', 'Wall fan +Z', CAT.BUILDING, (r) => buildWallFan(r, 2), { faces: { 2: E } });
def('fan_mz', 'Wall fan -Z', CAT.BUILDING, (r) => buildWallFan(r, 3), { faces: { 3: E } });
def('ac_px', 'AC unit +X', CAT.BUILDING, (r) => buildAcUnit(r, 0), { faces: { 0: E } });
def('ac_mx', 'AC unit -X', CAT.BUILDING, (r) => buildAcUnit(r, 1), { faces: { 1: E } });
def('ac_pz', 'AC unit +Z', CAT.BUILDING, (r) => buildAcUnit(r, 2), { faces: { 2: E } });
def('ac_mz', 'AC unit -Z', CAT.BUILDING, (r) => buildAcUnit(r, 3), { faces: { 3: E } });
def('roof', 'Flat roof', CAT.ROOF, buildRoof);
def('roof_hvac', 'Roof + HVAC', CAT.ROOF, buildRoofHvac);
def('roof_access', 'Roof stairwell', CAT.ROOF, buildRoofAccess);
def('roof_pitched', 'Pitched roof', CAT.ROOF, buildRoofPitched);
def('roof_garden', 'Roof garden', CAT.ROOF, buildRoofGarden);
def('roof_solar', 'Roof solar', CAT.ROOF, buildRoofSolar);
def('park_meadow', 'Park meadow', CAT.PARK, buildParkMeadow);
def('park_hill', 'Park hill', CAT.PARK, buildParkHill);
def('park_trees', 'Park grove', CAT.PARK, buildParkTrees);
def('park_pond', 'Park pond', CAT.PARK, buildParkPond);
def('park_path', 'Park path', CAT.PARK, buildParkPath);

export const TILE_BY_ID = Object.fromEntries(TILES.map((t) => [t.id, t]));

// Build a tile's mesh group (null for air). `variant` randomises details.
export function buildTileMesh(tile, rng) {
  if (!tile || tile.cat === CAT.EMPTY) return null;
  return tile.build(rng);
}