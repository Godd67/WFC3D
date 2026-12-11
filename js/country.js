// js/country.js — "Country side" profile: hilly green landscape, scattered
// farms (1–3 floors, varied colours and roof styles, some round with cone roofs),
// sheep, fences, trees and small streams.
// NOTE: must not import wfc.js (circular: wfc.js imports this file's config).
import * as THREE from 'three';
import { mat, box, cyl, sph, cone, grp, windowGlass } from './tiles.js';

// ---------- seeded terrain ----------
// Smooth height field made of random sinusoids; a meandering stream is carved
// through it. Everything derives from one mulberry32(seed) so a seed fully
// determines hills, stream path and (via the WFC rng) the scene layout.

const AMP = 1.35;        // hill amplitude
const STREAM_DEPTH = 0.85;
const STREAM_HALF_WIDTH = 0.85;
const TRIB_HALF_WIDTH = 0.5;   // tributaries are narrower than the main channel
const TRIB_DEPTH = 0.55;       // and shallower, so inflows read as minor streams
const ROAD_HALF_WIDTH = 0.55;  // dirt roads: wide, shallow depressions
const ROAD_DEPTH = 0.18;

function makeNoise(seed, nx, nz) {
  const r = (function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })(seed);

  // 5 wave components: random direction, wavelength, phase, amplitude
  const waves = [];
  for (let i = 0; i < 5; i++) {
    const ang = r() * Math.PI * 2;
    waves.push({
      kx: Math.cos(ang) * (0.09 + r() * 0.16),
      kz: Math.sin(ang) * (0.09 + r() * 0.16),
      phase: r() * Math.PI * 2,
      amp: 0.35 + r() * 0.65,
    });
  }
  // stream meander: x = cx + Σ sin(z * f + p) * a
  const stream = {
    cx: 0.35 * 0 + r(),              // normalised centre around the middle
    f1: 0.10 + r() * 0.08, p1: r() * Math.PI * 2, a1: 3 + r() * 3,
    f2: 0.23 + r() * 0.10, p2: r() * Math.PI * 2, a2: 1.2 + r() * 1.6,
  };

  const heightAt = (x, z, nx, nz) => {
    let h = 0;
    for (const w of waves) h += Math.sin(x * w.kx + z * w.kz + w.phase) * w.amp;
    h *= AMP / waves.length * 2.2;
    return h;
  };

  // stream centre x-position (world units) at a given z
  const streamX = (z, nx, nz) => {
    const span = nx - 1;
    let cx = (stream.cx - 0.5) * span;
    cx += Math.sin(z * stream.f1 + stream.p1) * stream.a1;
    cx += Math.sin(z * stream.f2 + stream.p2) * stream.a2;
    return cx;
  };

  // distance from (x,z) to the stream centreline
  const streamDist = (x, z, nx, nz) => {
    // sample a few z points around the cell to get the true nearest distance
    let best = Infinity;
    for (let dz = -2; dz <= 2; dz++) {
      const zz = z + dz * 0.5;
      const d = Math.abs(x - streamX(zz, nx, nz));
      if (d < best) best = d;
    }
    return best;
  };

  // tributary inflows: 1–2 substreams that curve in from the map edge and merge
  // into the main stream. Each path is a quadratic Bezier sampled into a
  // polyline; t runs 0 at the edge source to 1 at the merge point.
  const cz0 = (nz - 1) / 2;
  const tributaries = [];
  const nTrib = r() < 0.45 ? 2 : 1;
  for (let i = 0; i < nTrib; i++) {
    const side = r() < 0.5 ? -1 : 1;                 // edge the inflow comes from
    const zm = 2 + r() * (nz - 4);                   // merge z (cell coords)
    const ze = Math.max(0.5, Math.min(nz - 1.5, zm + (r() - 0.5) * 10));
    const xe = side < 0 ? -1.2 : nx - 1 + 1.2;       // just outside the grid
    const xm = streamX(zm - cz0, nx, nz) + (nx - 1) / 2; // merge on centreline, cell coords
    const bend = (r() - 0.5) * 7;                    // bow the path
    const cxp = (xe + xm) / 2 + bend * 0.35;
    const czp = (ze + zm) / 2 + bend * side;
    const pts = [];
    const N = 26;
    for (let s = 0; s <= N; s++) {
      const t = s / N, u = 1 - t;
      pts.push({
        x: u * u * xe + 2 * u * t * cxp + t * t * xm,
        z: u * u * ze + 2 * u * t * czp + t * t * zm,
        t,
      });
    }
    tributaries.push({ pts, merge: { x: xm, z: zm } });
  }

  // country roads: one long dirt track crossing the map, gently winding, from
  // one edge to the opposite side. Like the streams it is carved into the
  // terrain, but much shallower and rendered as a dirt ribbon.
  const roadSide = r() < 0.5 ? -1 : 1;
  const road = {
    from: { x: roadSide < 0 ? -1.2 : nx - 1 + 1.2, z: 2 + r() * (nz - 4) },
    to: { x: roadSide < 0 ? nx - 1 + 1.2 : -1.2, z: 2 + r() * (nz - 4) },
    bend: (r() - 0.5) * 8,
    pts: [],
  };
  {
    const cxp = (road.from.x + road.to.x) / 2 + road.bend * 0.4;
    const czp = (road.from.z + road.to.z) / 2 + road.bend;
    const N = 30;
    for (let s = 0; s <= N; s++) {
      const t = s / N, u = 1 - t;
      road.pts.push({
        x: u * u * road.from.x + 2 * u * t * cxp + t * t * road.to.x,
        z: u * u * road.from.z + 2 * u * t * czp + t * t * road.to.z,
        t,
      });
    }
  }

  // nearest distance from (x,z) to a tributary polyline + path parameter t
  const tribInfo = (x, z, trib) => {
    let best = Infinity, bt = 0;
    const pts = trib.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const abx = b.x - a.x, abz = b.z - a.z;
      const len2 = abx * abx + abz * abz || 1e-9;
      let u = ((x - a.x) * abx + (z - a.z) * abz) / len2;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const dx = x - (a.x + abx * u), dz = z - (a.z + abz * u);
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < best) { best = d; bt = a.t + (b.t - a.t) * u; }
    }
    return { d: best, t: bt };
  };

  // nearest distance from (x,z) to the road polyline
  const roadInfo = (x, z) => tribInfo(x, z, { pts: road.pts });

  return { heightAt, streamX, streamDist, tributaries, tribInfo, road, roadInfo };
}

// Terrain model for one seed+grid: hills + carved stream, then house plateaus
// are flattened once the WFC solution reveals which cells hold houses.
export function makeTerrain(seed, nx, nz) {
  const noise = makeNoise(seed, nx, nz);
  const H = new Float32Array(nx * nz);

  // base hills
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++)
      H[z * nx + x] = noise.heightAt(x - (nx - 1) / 2, z - (nz - 1) / 2, nx, nz);

  // stream mask + carving
  const streamMask = new Uint8Array(nx * nz);
  for (let z = 0; z < nz; z++) {
    for (let x = 0; x < nx; x++) {
      const d = noise.streamDist(x - (nx - 1) / 2, z - (nz - 1) / 2, nx, nz);
      if (d < STREAM_HALF_WIDTH) {
        streamMask[z * nx + x] = 1;
        const t = 1 - d / STREAM_HALF_WIDTH;               // 0..1 at centre
        H[z * nx + x] -= STREAM_DEPTH * t;
      }
    }
  }

  // tributary carving + mask: inflows merge into the main channel. Over the
  // last stretch of each path the bed eases back up (smoothstep taper) so the
  // inflow meets the main stream without a step in the water surface.
  const tributaries = noise.tributaries;
  for (const trib of tributaries) {
    for (let z = 0; z < nz; z++) {
      for (let x = 0; x < nx; x++) {
        const { d, t } = noise.tribInfo(x, z, trib);
        if (d < TRIB_HALF_WIDTH) {
          streamMask[z * nx + x] = 1;
          const prof = 1 - d / TRIB_HALF_WIDTH;            // 0..1 at centre
          const k = Math.min(1, Math.max(0, (1 - t) / 0.5));
          const ease = k * k * (3 - 2 * k);                // smoothstep taper
          H[z * nx + x] -= TRIB_DEPTH * prof * ease;
        }
      }
    }
  }

  // road carving + mask: shallow dirt depressions, kept out of the stream bed
  // so the two never overlap. Roads win ties over the stream mask.
  const roadMask = new Uint8Array(nx * nz);
  const road = noise.road;
  for (let z = 0; z < nz; z++) {
    for (let x = 0; x < nx; x++) {
      const { d } = noise.roadInfo(x, z);
      if (d < ROAD_HALF_WIDTH) {
        roadMask[z * nx + x] = 1;
        if (!streamMask[z * nx + x]) {
          const prof = 1 - d / ROAD_HALF_WIDTH;
          H[z * nx + x] -= ROAD_DEPTH * prof;
        }
      }
    }
  }

  return { H, streamMask, roadMask, noise, tributaries, road, nx, nz };
}

// Flatten a 3x3 plateau around each house cell so houses sit level. Road
// depressions are left untouched so a road passing a farm keeps its shape.
export function flattenHousePlateaus(terrain, houseCells) {
  const { H, nx, nz, roadMask } = terrain;
  const isRoad = (x, z) => roadMask && roadMask[z * nx + x];
  for (const [hx, hz] of houseCells) {
    let sum = 0, n = 0;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = hx + dx, z = hz + dz;
        if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
        if (isRoad(x, z)) continue;
        sum += H[z * nx + x]; n++;
      }
    if (!n) continue;
    const avg = sum / n;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = hx + dx, z = hz + dz;
        if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
        if (isRoad(x, z)) continue;
        H[z * nx + x] = avg;
      }
  }
}

// Bilinear sample of the height field at grid coords (fractional cell units).
export function terrainHeightAt(terrain, gx, gz) {
  const { H, nx, nz } = terrain;
  const x = Math.max(0, Math.min(nx - 1.001, gx));
  const z = Math.max(0, Math.min(nz - 1.001, gz));
  const x0 = Math.floor(x), z0 = Math.floor(z);
  const fx = x - x0, fz = z - z0;
  const h00 = H[z0 * nx + x0], h10 = H[z0 * nx + x0 + 1];
  const h01 = H[(z0 + 1) * nx + x0], h11 = H[(z0 + 1) * nx + x0 + 1];
  return h00 * (1 - fx) * (1 - fz) + h10 * fx * (1 - fz) + h01 * (1 - fx) * fz + h11 * fx * fz;
}

// ---------- country palette ----------
const CPAL = {
  grass: 0x5a9e4b, grassDark: 0x4a8a3e, grassLight: 0x6cb054,
  soil: 0x8a7352, sand: 0xc9b98a, water: 0x3f7fae,
  road: 0x9c7b4f, roadDark: 0x7a5c38,
  leaf: 0x3f7d3a, leafDark: 0x2f6330, pine: 0x2e5d3b, trunk: 0x6d4c2f,
  fence: 0x9a7b52, sheep: 0xf0ead8, sheepDark: 0x2b2b2b,
  stone: 0x8d8d85, flower1: 0xe4574f, flower2: 0xf2c14e, flower3: 0xb06ad4,
  roofRed: 0x9e4b3c, roofBrown: 0x6e4a33, roofSlate: 0x54626e, roofThatch: 0xb59a5f,
  wallCream: 0xe8dcc0, wallWhite: 0xf2f0e8, wallPink: 0xe3b7a0, wallMint: 0xbfd8c2,
  wallYellow: 0xe6c87a, wallBlue: 0xa9c3d6, wallBrick: 0xb0705a,
  concreteDark: 0x555555,
};

// ---------- country tiles ----------
export const CATC = { GROUND: 0, HOUSE: 1, PROP: 2 };
const G = CATC.GROUND, HOUSE = CATC.HOUSE, PROP = CATC.PROP;

export const CCTILES = [];
function cdef(id, name, cat, build, extra) {
  CCTILES.push(Object.assign({ id, name, cat, build, faces: null, blockAbove: false }, extra || {}));
}

// ground variants
cdef('meadow', 'Meadow', G, () => null);
cdef('flowers', 'Wildflowers', G, (rng) => {
  const g = grp();
  const colors = [CPAL.flower1, CPAL.flower2, CPAL.flower3];
  const n = 6 + Math.floor(rng() * 6);
  for (let i = 0; i < n; i++) {
    const c = colors[Math.floor(rng() * colors.length)];
    g.add(cyl(0.015, 0.02, 0.16, 4, mat(CPAL.grassDark),
      (rng() - 0.5) * 0.8, 0.18, (rng() - 0.5) * 0.8));
    g.add(sph(0.05, mat(c), (rng() - 0.5) * 0.8, 0.28, (rng() - 0.5) * 0.8));
  }
  return g;
});
cdef('bigtree', 'Oak tree', G, (rng) => {
  const g = grp();
  g.add(cyl(0.12, 0.17, 1.1, 7, mat(CPAL.trunk), 0, 0.65, 0));
  const r = 0.55 + rng() * 0.2;
  g.add(sph(r, mat(rng() < 0.5 ? CPAL.leaf : CPAL.leafDark), 0, 1.55, 0));
  g.add(sph(r * 0.7, mat(CPAL.leafDark), r * 0.5, 1.35, -r * 0.35));
  g.add(sph(r * 0.6, mat(CPAL.leaf), -r * 0.5, 1.7, r * 0.4));
  return g;
});
cdef('pinetree', 'Pine tree', G, (rng) => {
  const g = grp();
  g.add(cyl(0.09, 0.13, 0.7, 6, mat(CPAL.trunk), 0, 0.45, 0));
  const h = 1.5 + rng() * 0.6;
  g.add(cone(0.55, h * 0.55, 8, mat(CPAL.pine), 0, 0.8 + h * 0.27, 0));
  g.add(cone(0.42, h * 0.5, 8, mat(CPAL.pine), 0, 0.8 + h * 0.62, 0));
  g.add(cone(0.28, h * 0.45, 8, mat(CPAL.pine), 0, 0.8 + h * 0.95, 0));
  return g;
});
cdef('haystack', 'Haystack', G, () => {
  const g = grp();
  g.add(cyl(0.28, 0.34, 0.5, 10, mat(CPAL.roofThatch), 0, 0.35, 0));
  g.add(cone(0.36, 0.3, 10, mat(CPAL.roofThatch), 0, 0.75, 0));
  return g;
});
cdef('rocks', 'Rocks', G, (rng) => {
  const g = grp();
  for (let i = 0; i < 3 + Math.floor(rng() * 3); i++) {
    const s = 0.08 + rng() * 0.14;
    g.add(sph(s, mat(CPAL.stone), (rng() - 0.5) * 0.7, s * 0.7, (rng() - 0.5) * 0.7));
  }
  return g;
});

// stream
cdef('stream', 'Stream', G, () => null); // water plane drawn by terrain mesh

// dirt road: flat ground tile; the dirt ribbon is drawn by buildWaterMesh
cdef('road', 'Dirt road', G, () => null);

// fence (decorative; rules keep it away from houses via weights)
cdef('fence', 'Fence', PROP, () => {
  const g = grp();
  for (let i = -2; i <= 2; i++)
    g.add(box(0.06, 0.42, 0.06, mat(CPAL.fence), i * 0.22, 0.31, 0));
  g.add(box(0.96, 0.05, 0.05, mat(CPAL.fence), 0, 0.42, 0));
  g.add(box(0.96, 0.05, 0.05, mat(CPAL.fence), 0, 0.22, 0));
  return g;
});

// sheep
function buildSheep(rng) {
  const g = grp();
  const wool = mat(CPAL.sheep);
  g.add(sph(0.17, wool, 0, 0.24, 0));
  g.add(sph(0.11, wool, 0.14, 0.3, 0.08));
  g.add(sph(0.07, mat(CPAL.sheepDark), 0.2, 0.22, 0.12)); // head
  for (const [lx, lz] of [[-0.1, -0.08], [-0.1, 0.08], [0.1, -0.08], [0.1, 0.08]])
    g.add(cyl(0.02, 0.02, 0.18, 5, mat(CPAL.sheepDark), lx, 0.09, lz));
  return g;
}
cdef('sheep1', 'Sheep', PROP, buildSheep);
cdef('sheep2', 'Sheep pair', PROP, (rng) => {
  const a = buildSheep(rng); a.position.x = -0.22;
  const b = buildSheep(rng); b.position.x = 0.22; b.rotation.y = Math.PI;
  return grp(a, b);
});
cdef('lamb', 'Lamb', PROP, (rng) => {
  const g = buildSheep(rng);
  g.scale.setScalar(0.65);
  return g;
});

// ---------- houses ----------
// All houses share one footprint (1 cell); floors, width, colours, roof style
// and quirks (porches, side wings, rear extensions, bell towers, silos) are
// rolled at build time, so the same tile id produces many different houses
// with varied horizontal profiles.

function houseWalls(w, d, floors, wallMat, rng) {
  const g = grp();
  const fh = 0.5; // floor height
  const body = box(w, floors * fh, d, wallMat, 0, floors * fh / 2, 0);
  g.add(body);
  // windows per floor
  const winMat = windowGlass(rng);
  const perSide = Math.max(1, Math.floor(w / 0.45));
  for (let f = 0; f < floors; f++) {
    const y = f * fh + fh * 0.55;
    for (let i = 0; i < perSide; i++) {
      const x = (i - (perSide - 1) / 2) * (w / perSide);
      g.add(box(0.16, 0.2, 0.03, winMat, x, y, d / 2 + 0.005));
      g.add(box(0.16, 0.2, 0.03, winMat, x, y, -d / 2 - 0.005));
    }
    // side windows
    g.add(box(0.03, 0.2, 0.16, winMat, w / 2 + 0.005, y, 0));
    g.add(box(0.03, 0.2, 0.16, winMat, -w / 2 - 0.005, y, 0));
  }
  // door
  g.add(box(0.2, 0.34, 0.04, mat(CPAL.trunk), 0, 0.17, d / 2 + 0.01));
  return g;
}

function gableRoof(w, d, roofMat, overhang = 0.12) {
  const g = grp();
  const rw = w + overhang * 2, rd = d + overhang * 2;
  // triangular prism via two sloped boxes is fiddly; use a 4-sided cone look:
  // simpler — a box rotated 45° gives a diamond; instead use ConeGeometry with
  // 4 segments scaled to look like a hip roof.
  const roof = cone(rw * 0.72, 0.42, 4, roofMat, 0, 0.21, 0);
  roof.rotation.y = Math.PI / 4;
  roof.scale.z = rd / rw;
  g.add(roof);
  return g;
}

// Shed roof: one tilted slab — used for porches, wings and lean-tos so the
// horizontal extensions don't all repeat the main gable. tilt is signed;
// axis 'z' slopes along x (side wings), 'x' slopes along z (front/back).
function shedRoof(w, d, roofMat, tilt, axis) {
  const m = box(w + 0.08, 0.04, d + 0.08, roofMat, 0, 0, 0);
  if (axis === 'z') m.rotation.z = tilt; else m.rotation.x = tilt;
  return m;
}

function cottage(rng) {
  const floors = 1 + Math.floor(rng() * 2); // 1–2
  const w = 0.5 + rng() * 0.2;              // varied width per build
  const d = 0.55 + rng() * 0.12;
  const wallColors = [CPAL.wallCream, CPAL.wallWhite, CPAL.wallYellow, CPAL.wallPink];
  const wallMat = mat(wallColors[Math.floor(rng() * wallColors.length)]);
  const roofMats = [CPAL.roofRed, CPAL.roofBrown, CPAL.roofSlate, CPAL.roofThatch];
  const roofMat = mat(roofMats[Math.floor(rng() * roofMats.length)]);
  const g = grp();
  g.add(box(0.94, 0.9, 0.94, mat(CPAL.concreteDark), 0, -0.45, 0)); // foundation skirt
  g.add(houseWalls(w, d, floors, wallMat, rng));
  const roof = gableRoof(w, d, roofMat);
  roof.position.y = floors * 0.5;
  g.add(roof);
  if (rng() < 0.6) { // chimney
    g.add(box(0.1, 0.35, 0.1, mat(CPAL.wallBrick), w * 0.3, floors * 0.5 + 0.35, -d * 0.2));
  }
  // front porch: low shed roof on two posts
  if (rng() < 0.4) {
    const pw = Math.min(0.8, w + 0.1), pd = 0.2;
    const postMat = mat(CPAL.fence);
    g.add(box(0.05, 0.5, 0.05, postMat, -pw / 2 + 0.05, 0.25, d / 2 + pd - 0.04));
    g.add(box(0.05, 0.5, 0.05, postMat, pw / 2 - 0.05, 0.25, d / 2 + pd - 0.04));
    const pr = shedRoof(pw, pd, roofMat, 0.25, 'x');
    pr.position.set(0, 0.55, d / 2 + pd / 2);
    g.add(pr);
  }
  // side wing: one-storey annex attached sideways for a longer horizontal look
  if (rng() < 0.55) {
    const ww = 0.2 + rng() * 0.1;
    const wd = d * (0.6 + rng() * 0.3);
    const side = rng() < 0.5 ? -1 : 1;
    const wx = side * (w / 2 + ww / 2 - 0.02);
    const wh = 0.42;
    g.add(box(ww, wh, wd, wallMat, wx, wh / 2, 0));
    const wr = shedRoof(ww, wd, roofMat, -side * 0.4, 'z');
    wr.position.set(wx, wh + 0.05, 0);
    g.add(wr);
    g.add(box(0.03, 0.16, 0.14, windowGlass(rng), wx + side * (ww / 2 + 0.005), 0.24, 0));
  }
  return g;
}

function farmhouse(rng) {
  const floors = 1 + Math.floor(rng() * 3); // 1–3
  const w = 0.55 + rng() * 0.2;             // varied width per build
  const d = 0.45 + rng() * 0.15;
  const wallColors = [CPAL.wallWhite, CPAL.wallCream, CPAL.wallMint, CPAL.wallBlue, CPAL.wallBrick];
  const wallMat = mat(wallColors[Math.floor(rng() * wallColors.length)]);
  const roofMats = [CPAL.roofSlate, CPAL.roofBrown, CPAL.roofRed];
  const roofMat = mat(roofMats[Math.floor(rng() * roofMats.length)]);
  const g = grp();
  g.add(box(0.94, 0.9, 0.94, mat(CPAL.concreteDark), 0, -0.45, 0));
  g.add(houseWalls(w, d, floors, wallMat, rng));
  const roof = gableRoof(w, d, roofMat, 0.16);
  roof.position.y = floors * 0.5;
  roof.scale.x = 1.15;
  g.add(roof);
  if (rng() < 0.5) {
    g.add(box(0.1, 0.4, 0.1, mat(CPAL.wallBrick), -w * 0.3, floors * 0.5 + 0.4, d * 0.15));
  }
  // rear wing: long one-storey extension behind the main block — the classic
  // sprawling farm silhouette. Width varies per build.
  if (rng() < 0.5) {
    const ww = w * (0.8 + rng() * 0.4), wd = 0.25 + rng() * 0.12;
    const wz = -(d / 2 + wd / 2 - 0.02);
    g.add(box(ww, 0.45, wd, wallMat, 0, 0.225, wz));
    const wr = shedRoof(ww, wd, roofMat, -0.35, 'x');
    wr.position.set(0, 0.5, wz);
    g.add(wr);
    g.add(box(0.16, 0.16, 0.03, windowGlass(rng), ww * 0.3, 0.24, wz - wd / 2 - 0.005));
  }
  // cupola on the ridge of taller farmhouses
  if (floors >= 2 && rng() < 0.3) {
    const cy = floors * 0.5 + 0.42;
    g.add(box(0.12, 0.12, 0.12, mat(CPAL.wallWhite), 0, cy, 0));
    g.add(cone(0.11, 0.1, 4, roofMat, 0, cy + 0.11, 0));
    g.children[g.children.length - 1].rotation.y = Math.PI / 4;
  }
  return g;
}

function roundTower(rng) {
  // cylindrical house under a cone roof — the "round" country style
  const floors = 1 + Math.floor(rng() * 2);
  const r = 0.34;
  const wallColors = [CPAL.wallCream, CPAL.wallWhite, CPAL.wallMint, CPAL.wallYellow];
  const wallMat = mat(wallColors[Math.floor(rng() * wallColors.length)]);
  const roofMat = mat(rng() < 0.5 ? CPAL.roofRed : CPAL.roofSlate);
  const g = grp();
  g.add(box(0.94, 0.9, 0.94, mat(CPAL.concreteDark), 0, -0.45, 0));
  const h = floors * 0.5;
  g.add(cyl(r, r * 1.05, h, 12, wallMat, 0, h / 2, 0));
  // ring of windows
  const winMat = windowGlass(rng);
  for (let f = 0; f < floors; f++) {
    const y = f * 0.5 + 0.3;
    for (let a = 0; a < 6; a++) {
      const ang = a * Math.PI / 3;
      g.add(box(0.14, 0.18, 0.03, winMat, Math.sin(ang) * (r + 0.01), y, Math.cos(ang) * (r + 0.01)));
      g.children[g.children.length - 1].rotation.y = ang;
    }
  }
  g.add(cone(r + 0.14, 0.55, 12, roofMat, 0, h + 0.27, 0));
  // occasional rectangular annex glued to the tower side
  if (rng() < 0.4) {
    const ww = 0.22 + rng() * 0.1, wd = 0.28;
    const side = rng() < 0.5 ? -1 : 1;
    const wx = side * (r + ww / 2 - 0.03);
    g.add(box(ww, h * 0.8, wd, wallMat, wx, h * 0.4, 0));
    const wr = shedRoof(ww, wd, roofMat, -side * 0.4, 'z');
    wr.position.set(wx, h * 0.8 + 0.04, 0);
    g.add(wr);
  }
  return g;
}

function barn(rng) {
  // wide red barn with a gambrel-ish roof; quirks: bell tower, silo, lean-to
  const g = grp();
  g.add(box(0.94, 0.9, 0.94, mat(CPAL.concreteDark), 0, -0.45, 0));
  const wallMat = mat(CPAL.wallBrick); // reddish
  const bw = 0.55 + rng() * 0.2;       // varied barn width per build
  const bd = 0.5 + rng() * 0.12;
  const bh = 0.5 + rng() * 0.12;
  g.add(box(bw, bh, bd, wallMat, 0, bh / 2, 0));
  // white trim door
  g.add(box(0.24, 0.4, 0.03, mat(CPAL.wallWhite), 0, 0.2, bd / 2 + 0.01));
  // roof: two sloped slabs
  const roofMat = mat(rng() < 0.6 ? CPAL.roofSlate : CPAL.roofBrown);
  const s1 = box(bw + 0.1, 0.05, bd * 0.75, roofMat, 0, bh + 0.16, -bd * 0.25); s1.rotation.x = 0.5;
  const s2 = box(bw + 0.1, 0.05, bd * 0.75, roofMat, 0, bh + 0.16, bd * 0.25); s2.rotation.x = -0.5;
  g.add(s1, s2);
  g.add(box(bw + 0.1, 0.06, 0.1, roofMat, 0, bh + 0.3, 0)); // ridge
  // bell tower: tall narrow tower off the ridge with a belfry opening, a small
  // bell and a pyramidal cap — the classic barn quirk.
  if (rng() < 0.55) {
    const th = 0.55 + rng() * 0.25;
    const tx = (rng() - 0.5) * bw * 0.4;
    g.add(box(0.14, th, 0.14, wallMat, tx, bh + th / 2, 0));
    g.add(box(0.17, 0.11, 0.17, mat(CPAL.trunk), tx, bh + th - 0.09, 0)); // belfry frame
    g.add(box(0.06, 0.07, 0.06, mat(CPAL.wallYellow), tx, bh + th - 0.09, 0)); // bell
    g.add(cone(0.14, 0.18, 4, roofMat, tx, bh + th + 0.09, 0));
    g.children[g.children.length - 1].rotation.y = Math.PI / 4;
  }
  // silo: cylindrical grain bin attached to one end
  if (rng() < 0.4) {
    const sr = 0.1 + rng() * 0.03;
    const side = rng() < 0.5 ? -1 : 1;
    const sx = side * (bw / 2 + sr + 0.02);
    const sh = bh + 0.2 + rng() * 0.2;
    g.add(cyl(sr, sr, sh, 10, mat(CPAL.stone), sx, sh / 2, 0));
    g.add(cone(sr + 0.02, 0.12, 10, roofMat, sx, sh + 0.06, 0));
  }
  // lean-to annex along the back wall
  if (rng() < 0.35) {
    const aw = bw * (0.6 + rng() * 0.3), ad = 0.2 + rng() * 0.08;
    const az = -(bd / 2 + ad / 2 - 0.02);
    g.add(box(aw, 0.3, ad, wallMat, 0, 0.15, az));
    const ar = shedRoof(aw, ad, roofMat, -0.35, 'x');
    ar.position.set(0, 0.34, az);
    g.add(ar);
  }
  return g;
}

cdef('cottage', 'Cottage', HOUSE, cottage);
cdef('farmhouse', 'Farmhouse', HOUSE, farmhouse);
cdef('roundtower', 'Round tower', HOUSE, roundTower);
cdef('barn', 'Barn', HOUSE, barn);

// ---------- WFC config ----------
// 2D grid (ny = 1), every cell filled — no air category. Houses are single-cell
// props (floors/colour/roof rolled at build time). Streams are forced onto the
// carved stream cells via weights; HOUSE is incompatible with HOUSE so farms
// stay spaced apart.

export const GRID_C = { x: 30, y: 1, z: 30 };

export function countryCfg(seed) {
  const nx = GRID_C.x, nz = GRID_C.z;
  const terrain = makeTerrain(seed, nx, nz);
  const streamMask = terrain.streamMask;
  const roadMask = terrain.roadMask;

  return {
    nx, ny: 1, nz,
    tiles: CCTILES,
    ctx: { terrain, streamMask, roadMask },
    compatible(A, dir, B) {
      if (A.cat === HOUSE && B.cat === HOUSE) return false; // space farms out
      return true;
    },
    weightFor(tile, x, y, z) {
      const i = z * nx + x;
      if (streamMask[i]) return tile.id === 'stream' ? 40 : 0; // water only
      if (roadMask[i]) return tile.id === 'road' ? 40 : 0;     // dirt road only
      switch (tile.id) {
        case 'meadow': return 9;
        case 'flowers': return 2.2;
        case 'bigtree': return 1.1;  // fewer, more spaced-out trees
        case 'pinetree': return 0.9;
        case 'haystack': return 1.2;
        case 'rocks': return 1.0;
        case 'fence': return 1.6;
        case 'sheep1': return 1.8;
        case 'sheep2': return 1.0;
        case 'lamb': return 0.8;
        case 'cottage': return 0.22;
        case 'farmhouse': return 0.18;
        case 'roundtower': return 0.12;
        case 'barn': return 0.08;
        case 'road': return 0;       // roads only on carved road cells
        default: return 0;
      }
    },
  };
}

// ---------- terrain mesh ----------
// Indexed (nx+1)x(nz+1) corner grid; vertex height = mean of adjacent cells,
// vertex colours = grass variation, sandy banks near the stream, muddy bed.

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function buildTerrainMesh(terrain) {
  const { H, streamMask, roadMask, noise, nx, nz } = terrain;
  const group = new THREE.Group();

  const pos = [];
  const col = [];
  const idx = [];
  const cA = new THREE.Color(CPAL.grassDark);
  const cB = new THREE.Color(CPAL.grass);
  const cC = new THREE.Color(CPAL.grassLight);
  const cSand = new THREE.Color(CPAL.sand);
  const cMud = new THREE.Color(CPAL.soil);
  const cRoad = new THREE.Color(CPAL.road);
  const cRoadDark = new THREE.Color(CPAL.roadDark);
  const tmp = new THREE.Color();

  const vertexHeight = (gx, gz) => {
    // average of up to 4 adjacent cells
    let sum = 0, n = 0;
    for (const [dx, dz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
      const x = gx + dx, z = gz + dz;
      if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
      sum += H[z * nx + x]; n++;
    }
    return sum / n;
  };
  const nearStream = (gx, gz) => {
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = gx + dx, z = gz + dz;
        if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
        if (streamMask[z * nx + x]) return true;
      }
    return false;
  };
  const nearRoad = (gx, gz) => {
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = gx + dx, z = gz + dz;
        if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
        if (roadMask[z * nx + x]) return true;
      }
    return false;
  };

  for (let gz = 0; gz <= nz; gz++) {
    for (let gx = 0; gx <= nx; gx++) {
      const h = vertexHeight(gx, gz);
      pos.push(gx - (nx - 1) / 2 - 0.5, h, gz - (nz - 1) / 2 - 0.5);

      // colour: height-mixed grass + jitter, sand near water, mud in the bed
      const t = Math.max(0, Math.min(1, (h + AMP) / (2 * AMP)));
      tmp.copy(t < 0.5 ? cA : cB).lerp(t < 0.5 ? cB : cC, t < 0.5 ? t * 2 : (t - 0.5) * 2);
      const j = hash2(gx, gz);
      tmp.offsetHSL(0, 0, (j - 0.5) * 0.08);
      if (nearStream(gx, gz)) {
        tmp.lerp(cSand, 0.55);
        // mud where the vertex sits mostly inside the carved bed
        let bedCount = 0, tot = 0;
        for (const [dx, dz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
          const x = gx + dx, z = gz + dz;
          if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
          tot++;
          if (streamMask[z * nx + x]) bedCount++;
        }
        if (bedCount === tot) tmp.lerp(cMud, 0.7);
      }
      if (nearRoad(gx, gz)) {
        tmp.lerp(cRoad, 0.45);
        // darker packed dirt where the vertex sits mostly inside the road bed
        let rc = 0, tot = 0;
        for (const [dx, dz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
          const x = gx + dx, z = gz + dz;
          if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
          tot++;
          if (roadMask[z * nx + x]) rc++;
        }
        if (rc === tot) tmp.lerp(cRoadDark, 0.6);
      }
      col.push(tmp.r, tmp.g, tmp.b);
    }
  }

  for (let gz = 0; gz < nz; gz++) {
    for (let gx = 0; gx < nx; gx++) {
      const a = gz * (nx + 1) + gx;
      const b = a + 1, c = a + (nx + 1), d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.95, metalness: 0,
  }));
  ground.receiveShadow = true;
  group.add(ground);

  // soil skirt around the border so the slab does not look hollow
  const skirtPos = [], skirtIdx = [];
  let minH = Infinity;
  for (let i = 0; i < H.length; i++) if (H[i] < minH) minH = H[i];
  const base = minH - 1.2;
  const border = [];
  for (let gx = 0; gx <= nx; gx++) border.push([gx, 0]);
  for (let gz = 1; gz <= nz; gz++) border.push([nx, gz]);
  for (let gx = nx - 1; gx >= 0; gx--) border.push([gx, nz]);
  for (let gz = nz - 1; gz >= 1; gz--) border.push([0, gz]);
  for (const [gx, gz] of border) {
    skirtPos.push(gx - (nx - 1) / 2 - 0.5, vertexHeight(gx, gz), gz - (nz - 1) / 2 - 0.5);
    skirtPos.push(gx - (nx - 1) / 2 - 0.5, base, gz - (nz - 1) / 2 - 0.5);
  }
  for (let i = 0; i < border.length; i++) {
    const a = i * 2, b = ((i + 1) % border.length) * 2;
    skirtIdx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPos, 3));
  skirtGeo.setIndex(skirtIdx);
  skirtGeo.computeVertexNormals();
  group.add(new THREE.Mesh(skirtGeo, new THREE.MeshStandardMaterial({
    color: CPAL.soil, roughness: 1, metalness: 0, side: THREE.DoubleSide,
  })));

  return group;
}

// ---------- water & dirt roads ----------
// Ribbons following the main stream centreline, each tributary inflow and the
// country road. The water surface is lifted above the banks: per sample the
// highest terrain point under (and just beyond) the ribbon width is found and
// the surface sits slightly above it, so streams never sink under the sand.
// Roads hug their shallow carved beds instead, reading as sunken dirt tracks.
export function buildWaterMesh(terrain) {
  const { noise, tributaries, road, nx, nz } = terrain;
  const cx0 = (nx - 1) / 2, cz0 = (nz - 1) / 2;
  const waterPos = [], waterIdx = [];
  const roadPos = [], roadIdx = [];

  // one ribbon: samples are {x, z} in cell coords. reach widens the
  // perpendicular search for the surface height — water (reach 1.35) clears
  // the banks; roads (reach 0) hug the bed centreline. Returns the new vi.
  const addRibbon = (samples, halfW, lift, pos, idx, reach, vi) => {
    let prevValid = false;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const valid = s.x > -0.4 && s.x < nx - 0.6;
      if (!valid) { prevValid = false; continue; }
      // path direction → perpendicular offsets across the ribbon
      const a = samples[Math.max(0, i - 1)];
      const b = samples[Math.min(samples.length - 1, i + 1)];
      let tx = b.x - a.x, tz = b.z - a.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const px = -tz, pz = tx;
      // highest terrain point across (and beyond) the ribbon width
      let bank = terrainHeightAt(terrain, s.x, s.z);
      for (const k of [-reach, -reach * 0.45, reach * 0.45, reach]) {
        const h = terrainHeightAt(terrain, s.x + px * halfW * k, s.z + pz * halfW * k);
        if (h > bank) bank = h;
      }
      const y = bank + lift;
      pos.push(s.x - cx0 - halfW, y, s.z - cz0 - 0.5);
      pos.push(s.x - cx0 + halfW, y, s.z - cz0 - 0.5);
      if (prevValid) {
        idx.push(vi - 2, vi, vi - 1, vi - 1, vi, vi + 1);
      }
      prevValid = true;
      vi += 2;
    }
    return vi;
  };

  // main stream ribbon — surface just above the banks, never under the sand
  const mainSamples = [];
  for (let gz = -0.5; gz <= nz - 0.5 + 1e-6; gz += 0.3) {
    mainSamples.push({ x: noise.streamX(gz - cz0, nx, nz) + cx0, z: gz });
  }
  let wvi = addRibbon(mainSamples, STREAM_HALF_WIDTH * 1.05, 0.03, waterPos, waterIdx, 1.35, 0);

  // tributary ribbons — narrower; the bed eases into the main channel near
  // each merge (see makeTerrain), so the inflow meets the main stream flush.
  for (const trib of tributaries) {
    wvi = addRibbon(trib.pts, TRIB_HALF_WIDTH * 1.05, 0.03, waterPos, waterIdx, 1.35, wvi);
  }

  // country road ribbon — dirt, hugging the shallow carved bed
  addRibbon(road.pts, ROAD_HALF_WIDTH * 0.85, 0.04, roadPos, roadIdx, 0, 0);

  const meshes = [];
  if (waterPos.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(waterPos, 3));
    geo.setIndex(waterIdx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: CPAL.water, roughness: 0.25, metalness: 0.1,
      transparent: true, opacity: 0.85, side: THREE.DoubleSide,
    }));
    mesh.name = 'stream-water';
    meshes.push(mesh);
  }
  if (roadPos.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
    geo.setIndex(roadIdx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: CPAL.road, roughness: 0.95, metalness: 0, side: THREE.DoubleSide,
    }));
    mesh.name = 'country-road';
    meshes.push(mesh);
  }
  return meshes.length ? meshes : null;
}