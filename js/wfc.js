// js/wfc.js — generic Wave Function Collapse solver (backtracking) + city rules
// Includes backtrack-based recovery: when two independently collapsed tiles
// impose contradictory constraints on a third cell, the solver unwinds the
// most recent decisions (undo log) and retries with different tile choices.
// The solver is parameterised by a config so profiles can supply their own
// grid, tile table, weights and adjacency rules (see js/profiles.js).
import { TILES, CAT, isGroundCat } from './tiles.js';

export const GRID = { x: 25, y: 8, z: 25 };

// directions: 0=+x  1=-x  2=+y  3=-y  4=+z  5=-z
const DX = [1, -1, 0, 0, 0, 0];
const DY = [0, 0, 1, -1, 0, 0];
const DZ = [0, 0, 0, 0, 1, -1];
const OPP = [1, 0, 3, 2, 5, 4];
// tile face dirs (tiles.js): 0=+x 1=-x 2=+z 3=-z  →  wfc dir
const FACE_DIR = [0, 1, -1, -1, 2, 3];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------- zone weights ----------------
// Road lines every 6 cells (x%6==0 or z%6==0) -> street grid.
// Ring around road lines (x%6==1 or 5, same for z) -> sidewalk + props.
// Everything else -> building lots.
function isRoadLine(x, z) { return x % 6 === 0 || z % 6 === 0; }
function isRing(x, z) {
  return (x % 6 === 1 || x % 6 === 5 || z % 6 === 1 || z % 6 === 5);
}

export function weightFor(tile, x, y, z) {
  const road = isRoadLine(x, z), ring = isRing(x, z);

  if (y === 0) {
    if (road) {
      if (tile.id === 'street') return 10;
      if (tile.id === 'crosswalk') return 2.5;
      if (tile.id === 'sidewalk') return 1.5;
      return 0;
    }
    if (ring) {
      if (tile.id === 'sidewalk') return 10;
      if (tile.id === 'lamp') return 2;
      if (tile.id === 'bollards') return 1.5;
      if (tile.id === 'planter') return 1.5;
      if (tile.id === 'bench') return 1;
      return 0;
    }
    // interior ground: building lots compete with green park plots
    if (tile.cat === CAT.PLOT) return 10;
    switch (tile.id) {
      case 'park_meadow': return 1.6;
      case 'park_trees': return 1.2;
      case 'park_hill': return 1.0;
      case 'park_pond': return 0.7;
      case 'park_path': return 0.5;
      default: return 0;
    }
  }

  // above ground: road corridors AND the sidewalk ring stay clear air, so
  // buildings/roofs only ever sit on interior lots (never float over streets)
  if (road || ring) return tile.id === 'empty' ? 1 : 0;
  if (tile.cat === CAT.PARK) return 0;        // parks never rise above ground level
  if (isGroundCat(tile.cat)) return 0;
  // extra air at floor level lets WFC carve notches into building footprints
  if (tile.cat === CAT.EMPTY) return y === 1 ? 2.2 : 1.2;
  if (tile.cat === CAT.ROOF) {
    // Buildings are capped at y=5 and roofs need BUILDING directly below, so
    // a roof can never exist at y>=7. When the storey above collapses to EMPTY
    // the BUILDING candidates here are pruned (BUILDING.up forbids air), so
    // each storey competes as {ROOF tiles, EMPTY}: the roof weight below sets
    // the per-storey cap probability q(y) = Wroof/(Wroof+Wair). A ramp (low at
    // y=6, high at y=2) yields a mixed skyline of 2..6 storey buildings
    // instead of uniform towers. Pitched roofs stay the signature of low,
    // small houses: strong at y<=2, barely alive above so they never crown
    // tall towers (kept > 0 so storey candidate counts stay ordered).
    if (y >= 7) return 0;
    const ramp = y === 6 ? 0.07 : y === 5 ? 0.14 : y === 4 ? 0.26 : y === 3 ? 0.62 : 0.85;
    let w = 0;
    switch (tile.id) {
      case 'roof': w = 3; break;
      case 'roof_hvac': w = 2; break;
      case 'roof_access': w = y === 1 ? 1 : 2; break;
      case 'roof_pitched': w = y <= 2 ? 3.5 : 0.6; break;
      case 'roof_garden': w = 1.5; break;
      case 'roof_solar': w = 1.5; break;
      default: return 0;
    }
    return w * ramp;
  }

  // BUILDING family
  if (y >= 6) return 0;                       // height cap
  switch (tile.id) {
    case 'facade': return 5;
    case 'wall': return 1.5;
    case 'corner': return 1.0;
    case 'corner_notch': return 0.7;
    case 'door': return y === 1 ? 2 : 0;      // entrances only at ground level
    default:
      if (tile.id.startsWith('balcony')) return 1.2;
      if (tile.id.startsWith('stairs')) return 0.6;
      if (tile.id.startsWith('pipe')) return 0.8;
      if (tile.id.startsWith('fan')) return 0.7;
      if (tile.id.startsWith('ac')) return 0.9;
      return 0;
  }
}

// ---------------- compatibility ----------------
// Can tile A (at cell c) face tile B (at c + dir)?
export function compatible(A, dir, B) {
  const up = dir === 2, down = dir === 3;

  // per-tile face constraints (balconies/stairs/pipes/fans need open air in front);
  // tile face dirs are 0=+x 1=-x 2=+z 3=-z, mapped onto wfc dirs via FACE_DIR
  if (A.faces) {
    const fd = FACE_DIR[dir];
    if (fd >= 0) {
      const f = A.faces[fd];
      if (f && f.indexOf(B.cat) < 0) return false;
    }
  }

  // Air is a wildcard sideways (buildings may border open space), but the
  // vertical rules below still apply, so nothing floats and every building
  // gets capped by a roof.
  if (!up && !down && (A.cat === CAT.EMPTY || B.cat === CAT.EMPTY)) return true;
  switch (A.cat) {
    case CAT.EMPTY:
      // nothing may float above air (checked from the air cell upward)
      if (up) return B.cat === CAT.EMPTY;
      return true;

    case CAT.STREET:
      if (up) return B.cat === CAT.EMPTY;
      if (down) return true;
      return B.cat === CAT.STREET || B.cat === CAT.SIDEWALK || B.cat === CAT.PLOT;

    case CAT.SIDEWALK:
      if (up) {
        if (A.blockAbove) return B.cat === CAT.EMPTY;      // lamps/planters stay open
        return B.cat === CAT.EMPTY || B.cat === CAT.BUILDING || B.cat === CAT.ROOF;
      }
      if (down) return true;
      return B.cat === CAT.SIDEWALK || B.cat === CAT.STREET || B.cat === CAT.PLOT || B.cat === CAT.PARK;

    case CAT.PLOT:
      if (up) return B.cat === CAT.EMPTY || B.cat === CAT.BUILDING;
      if (down) return true;
      return B.cat === CAT.PLOT || B.cat === CAT.SIDEWALK || B.cat === CAT.STREET || B.cat === CAT.PARK;

    case CAT.BUILDING:
      if (down) return B.cat === CAT.BUILDING || B.cat === CAT.PLOT || B.cat === CAT.SIDEWALK;
      if (up) return B.cat === CAT.BUILDING || B.cat === CAT.ROOF;   // must be stacked / capped
      return B.cat === CAT.BUILDING || B.cat === CAT.ROOF;

    case CAT.ROOF:
      if (down) return B.cat === CAT.BUILDING;             // roofs sit on buildings
      if (up) return B.cat === CAT.EMPTY;
      return B.cat === CAT.ROOF || B.cat === CAT.BUILDING;

    case CAT.PARK:
      // parks are ground cover only: nothing may build above them, and they
      // merge with each other or border lots / sidewalk rings
      if (up) return B.cat === CAT.EMPTY;
      if (down) return true;
      return B.cat === CAT.PARK || B.cat === CAT.PLOT || B.cat === CAT.SIDEWALK;
  }
  return true;
}

// ---------------- solver ----------------
export class WFC {
  // cfg: { nx, ny, nz, tiles, weightFor(tile,x,y,z,ctx) -> weight,
  //        compatible(A,dir,B) -> bool, ctx? }
  // Cells with a single candidate (weight 0 everywhere but one tile) are
  // forced during initialization/propagation; no pre-placement needed.
  constructor(rng, cfg) {
    cfg = cfg || cityCfg;
    this.cfg = cfg;
    this.rng = rng;
    this.nx = cfg.nx; this.ny = cfg.ny; this.nz = cfg.nz;
    this.tiles = cfg.tiles;
    this.NT = this.tiles.length;
    this.NCELL = this.nx * this.ny * this.nz;
    this.weightFor = cfg.weightFor;
    this.compatible = cfg.compatible;
    this.ctx = cfg.ctx || null;
    this.poss = new Uint8Array(this.NCELL * this.NT);   // possibility flags
    this.count = new Int16Array(this.NCELL);
    this.collapsed = new Uint8Array(this.NCELL);
    this.tileOf = new Int16Array(this.NCELL).fill(-1);
    this.order = [];                          // collapse order for animation
    this.contradiction = false;
    this.stack = [];                          // propagation work stack
    this.frames = [];                         // decision frames (backtracking)
    this.backtracks = 0;                      // frames unwound so far (UI resync signal)
    this.logJ = new Int32Array(this.NCELL);        // undo log: poss[j*NT+t] zeroed
    this.logT = new Int32Array(this.NCELL);
    this.logN = 0;
    this._nCollapsed = 0;

    for (let i = 0; i < this.NCELL; i++) this._initCell(i);
  }

  _idx(x, y, z) { return (y * this.nz + z) * this.nx + x; }

  _initCell(i) {
    const x = i % this.nx, z = ((i / this.nx) | 0) % this.nz, y = (i / (this.nx * this.nz)) | 0;
    const base = i * this.NT;
    let c = 0;
    for (let t = 0; t < this.NT; t++) {
      if (this.weightFor(this.tiles[t], x, y, z, this.ctx) > 0) { this.poss[base + t] = 1; c++; }
    }
    this.count[i] = c;
    if (c === 0) this.contradiction = true;
  }

  get done() { return this._nCollapsed === this.NCELL || this.contradiction; }

  _logPush(j, t) {
    if (this.logN === this.logJ.length) {
      const a = new Int32Array(this.logJ.length * 2); a.set(this.logJ); this.logJ = a;
      const b = new Int32Array(this.logT.length * 2); b.set(this.logT); this.logT = b;
    }
    this.logJ[this.logN] = j;
    this.logT[this.logN] = t;
    this.logN++;
  }

  // Collapse cell i with tile t. Records a decision frame so the choice can
  // be undone later; zeroes (and logs) every other candidate of the cell.
  _collapse(i, t) {
    this.frames.push({ i, t, logStart: this.logN });
    const base = i * this.NT;
    for (let u = 0; u < this.NT; u++) {
      if (u !== t && this.poss[base + u]) { this.poss[base + u] = 0; this._logPush(i, u); }
    }
    this.collapsed[i] = 1;
    this.tileOf[i] = t;
    this.count[i] = 1;
    this._nCollapsed++;
    this.order.push({ cell: i, tile: t });
  }

  // Undo decisions back to the most recent frame whose cell still has
  // untried candidates. Returns true if a retry is possible, false when the
  // whole decision history is exhausted (genuine contradiction).
  _backtrack() {
    while (this.frames.length) {
      const f = this.frames.pop();
      this.backtracks++;
      for (let k = this.logN - 1; k >= f.logStart; k--) {
        const j = this.logJ[k], t = this.logT[k];
        this.poss[j * this.NT + t] = 1;
        this.count[j]++;
      }
      this.logN = f.logStart;
      this.collapsed[f.i] = 0;
      this.tileOf[f.i] = -1;
      this._nCollapsed--;
      const e = this.order[this.order.length - 1];
      if (e && e.cell === f.i) this.order.pop();
      // forbid the tile that failed here; the caller retries with the rest
      this.poss[f.i * this.NT + f.t] = 0;
      this.count[f.i]--;
      if (this.count[f.i] > 0) return true;
    }
    return false;
  }

  // Pick the global min-entropy cell, collapse it, then propagate.
  _tryCollapse() {
    let best = -1, bestCount = 999, ties = 0;
    for (let i = 0; i < this.NCELL; i++) {
      if (this.collapsed[i]) continue;
      const c = this.count[i];
      if (c < bestCount) { bestCount = c; best = i; ties = 1; }
      else if (c === bestCount) {
        ties++;
        if (this.rng() * ties < 1) { best = i; bestCount = c; }
      }
      if (c === 1) break; // can't do better
    }
    if (best < 0) return null;

    const x = best % this.nx, z = ((best / this.nx) | 0) % this.nz, y = (best / (this.nx * this.nz)) | 0;
    // weighted random choice among possibilities
    const base = best * this.NT;
    let total = 0;
    const cand = [];
    for (let t = 0; t < this.NT; t++) {
      if (this.poss[base + t]) {
        const w = this.weightFor(this.tiles[t], x, y, z, this.ctx);
        total += w; cand.push([t, w]);
      }
    }
    let pick = this.rng() * total, tile = cand[0][0];
    for (const [t, w] of cand) { pick -= w; if (pick <= 0) { tile = t; break; } }

    this._collapse(best, tile);
    this._propagate(best);
    return this.order[this.order.length - 1];
  }

  // One public step. Contradictions raised during propagation are resolved
  // internally by backtracking; only a fully exhausted history leaves
  // contradiction=true for the caller (retry with a new seed).
  step() {
    let guard = 0;
    for (;;) {
      while (this.contradiction) {
        // Unwind recent decisions; _backtrack() returns true only when the
        // whole grid is consistent again, so the stale flag can be cleared.
        // An exhausted history leaves contradiction=true for the caller.
        if (guard++ > 4096 || !this._backtrack()) return null;
        this.contradiction = false;
      }
      const rec = this._tryCollapse();
      if (!this.contradiction) return rec;   // success, or null when fully collapsed
    }
  }

  _propagate(start) {
    this.stack.length = 0;
    this.stack.push(start);
    while (this.stack.length) {
      const i = this.stack.pop();
      const ti = this.tileOf[i];
      if (ti < 0) continue;                 // safety: never propagate from an uncollapsed cell
      const A = this.tiles[ti];
      const x = i % this.nx, z = ((i / this.nx) | 0) % this.nz, y = (i / (this.nx * this.nz)) | 0;
      for (let d = 0; d < 6; d++) {
        const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d];
        if (nx < 0 || nx >= this.nx || ny < 0 || ny >= this.ny || nz < 0 || nz >= this.nz) continue;
        const j = this._idx(nx, ny, nz);
        if (this.collapsed[j]) continue;
        const base = j * this.NT;
        let removed = 0;
        for (let t = 0; t < this.NT; t++) {
          if (!this.poss[base + t]) continue;
          const cand = this.tiles[t];
          if (!this.compatible(A, d, cand) || !this.compatible(cand, OPP[d], A)) {
            this.poss[base + t] = 0;
            this._logPush(j, t);
            removed++;
          }
        }
        if (removed) {
          this.count[j] -= removed;
          if (this.count[j] === 0) { this.contradiction = true; return; }
          if (this.count[j] === 1) {
            // forced cell — collapse it now so propagation can continue from it
            let sole = -1;
            for (let t = 0; t < this.NT; t++) if (this.poss[base + t]) { sole = t; break; }
            if (sole >= 0) {
              this._collapse(j, sole);
              this.stack.push(j);
            }
          }
        }
      }
    }
  }

  runAll() {
    let guard = 0;
    // step() always either collapses a cell, unwinds frames, or leaves the
    // grid contradictory — so this loop always makes progress or terminates.
    while (!this.contradiction && !this.done && guard++ < this.NCELL * 64) this.step();
    if (!this.contradiction && !this.done) this.contradiction = true; // safety valve
    return this;
  }
}

// ---------------- city profile config ----------------
// The original city-block rules (zone weights + adjacency). Registered as a
// profile in js/profiles.js; WFC defaults to it so `new WFC(rng)` keeps working.
export const cityCfg = {
  nx: GRID.x, ny: GRID.y, nz: GRID.z,
  tiles: TILES,
  weightFor,
  compatible,
};