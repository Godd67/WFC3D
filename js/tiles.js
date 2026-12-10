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
  roofDeck: 0x8f9aa5, hvac: 0xaeb6bf,
  fanBlade: 0x39404a, fanHub: 0x6a737e,
  trunk: 0x6b4a32, leaf: 0x4e7d43, leafAlt: 0x5f9150,
  lampGlow: 0xffe2a8, terracotta: 0xb06a4d, wood: 0x9a7248,
  brick: 0x9c5f47,
};

// ---------- caches ----------
const _geo = new Map();
const _mat = new Map();

function mat(color, opts) {
  const key = color + (opts ? JSON.stringify(opts) : '');
  let m = _mat.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial(
      Object.assign({ color, roughness: 0.92, metalness: 0.05 }, opts || {}));
    _mat.set(key, m);
  }
  return m;
}

function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const key = 'b' + w + ',' + h + ',' + d;
  let g = _geo.get(key);
  if (!g) { g = new THREE.BoxGeometry(w, h, d); _geo.set(key, g); }
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  return m;
}

function cyl(rTop, rBot, h, seg, material, x = 0, y = 0, z = 0) {
  const key = 'c' + rTop + ',' + rBot + ',' + h + ',' + seg;
  let g = _geo.get(key);
  if (!g) { g = new THREE.CylinderGeometry(rTop, rBot, h, seg); _geo.set(key, g); }
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  return m;
}

function sph(r, material, x = 0, y = 0, z = 0) {
  const key = 's' + r;
  let g = _geo.get(key);
  if (!g) { g = new THREE.SphereGeometry(r, 10, 8); _geo.set(key, g); }
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  return m;
}

function grp(...children) {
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
  g.add(box(0.96, 0.86, 0.96, plaster, 0, 0.51, 0));           // wall body
  g.add(box(1.0, 0.03, 1.0, mat(PAL.concrete), 0, 0.095, 0));  // storey band
  return g;
}

function windowSide(g, dir, rng) {
  const glass = mat(rng() < 0.82 ? PAL.glass : PAL.glassDark,
    { roughness: 0.3, metalness: 0.35 });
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
  const glass = mat(PAL.glassDark, { roughness: 0.3, metalness: 0.35 });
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

// ---------- tile table ----------
export const CAT = { EMPTY: 0, STREET: 1, SIDEWALK: 2, PLOT: 3, BUILDING: 4, ROOF: 5 };
const GROUND = [CAT.STREET, CAT.SIDEWALK, CAT.PLOT];
export const isGroundCat = (c) => GROUND.includes(c);

export const TILES = [];
function def(id, name, cat, build, extra) {
  TILES.push(Object.assign({ id, name, cat, build, faces: null, blockAbove: false }, extra || {}));
}
const E = [CAT.EMPTY]; // face constraint: neighbour must be air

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

export const TILE_BY_ID = Object.fromEntries(TILES.map((t) => [t.id, t]));

// Build a tile's mesh group (null for air). `variant` randomises details.
export function buildTileMesh(tile, rng) {
  if (!tile || tile.cat === CAT.EMPTY) return null;
  return tile.build(rng);
}