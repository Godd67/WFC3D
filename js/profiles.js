// js/profiles.js — scene profile registry. Each profile bundles a tile set,
// a WFC config factory, placement rules and the scene dressing (sky, lights,
// camera, legend). main.js drives whichever profile is selected.
import * as THREE from 'three';
import { WFC, GRID, cityCfg } from './wfc.js';
import { TILES, CAT, buildTileMesh } from './tiles.js';
import {
  CCTILES, CATC, GRID_C, countryCfg, flattenHousePlateaus,
  terrainHeightAt, buildTerrainMesh, buildWaterMesh,
} from './country.js';

// ---------- city block (dusk, 3D stacking) ----------
const cityProfile = {
  id: 'city',
  name: 'City block',
  sub: 'Dusk city block: a street grid with sidewalks, rooms & facades, '
    + 'balconies, stairs, drain pipes, fans, AC units, lit windows and hilly parks.',
  grid: GRID,
  camera: { pos: [GRID.x * 0.72, GRID.y * 2.4, GRID.z * 0.82], target: [0, 1.2, 0], maxDistance: 160 },
  scene: {
    background: 0x0b0e14,
    fog: { near: 60, far: 160 },
    hemi: { sky: 0xbfd4ff, ground: 0x30343c, intensity: 0.9 },
    sun: { color: 0xffeedd, intensity: 1.6, pos: [30, 44, 20], shadowHalf: 26, shadowFar: 120 },
    exposure: 1.0,
    plate: { w: GRID.x + 3, h: 0.5, d: GRID.z + 3, y: -0.26, color: 0x232830 },
  },
  legend: [
    ['#3a3f47', 'Street / crosswalk'],
    ['#b9bec6', 'Sidewalk'],
    ['#6fa05a', 'Grass lot'],
    ['#d8cfc2', 'Room floor / facade'],
    ['#8a5a44', 'Entrance door'],
    ['#c9b8a0', 'Balcony floor'],
    ['#9aa3ad', 'External stairs'],
    ['#7d8a94', 'Sewer / drain pipe'],
    ['#5b6470', 'Wall fan / AC unit'],
    ['#8f9aa5', 'Flat roof + HVAC'],
    ['#e0b25a', 'Street lamp / bollard'],
  ],

  makeWFC(rng) { return new WFC(rng, cityCfg); },
  tiles: TILES,
  isAir: (tileIdx) => TILES[tileIdx].cat === CAT.EMPTY,
  isHouse: () => false,
  buildPiece: (tileIdx, rng) => buildTileMesh(TILES[tileIdx], rng),
  needsTerrain: false,
  // flat grid: y is the level index
  position: (cell, nx, nz, ctx) => {
    const x = cell % nx, z = ((cell / nx) | 0) % nz, y = (cell / (nx * nz)) | 0;
    return [x, y, z];
  },
};

// ---------- country side (day, 2D hilly landscape) ----------
const countryProfile = {
  id: 'country',
  name: 'Country side',
  sub: 'Sunny countryside: rolling hills and a winding stream, meadows with '
    + 'flowers, sheep, fences and haystacks — and farms scattered at random: '
    + 'cottages, farmhouses, barns and round towers with cone roofs, one to '
    + 'three floors, in many colours. Hills, stream and layout all come from the seed.',
  grid: GRID_C,
  camera: { pos: [GRID_C.x * 0.85, GRID_C.x * 0.62, GRID_C.z * 0.95], target: [0, 0, 0], maxDistance: 220 },
  scene: {
    background: 0xc9e2f0,
    fog: { near: 80, far: 240 },
    hemi: { sky: 0xbfd9ff, ground: 0x6a7f5a, intensity: 0.85 },
    sun: { color: 0xfff2d0, intensity: 2.3, pos: [34, 48, 24], shadowHalf: 28, shadowFar: 160 },
    exposure: 1.12,
    plate: null, // terrain has its own soil skirt
  },
  legend: [
    ['#5a9e4b', 'Meadow'],
    ['#e4574f', 'Wildflowers'],
    ['#3f7d3a', 'Oak tree'],
    ['#2e5d3b', 'Pine tree'],
    ['#b59a5f', 'Haystack'],
    ['#9a7b52', 'Fence'],
    ['#f0ead8', 'Sheep / lamb'],
    ['#3f7fae', 'Stream'],
    ['#e8dcc0', 'Cottage / farmhouse'],
    ['#9e4b3c', 'Roofs (red / slate / brown)'],
    ['#a9c3d6', 'Round tower, cone roof'],
    ['#b0705a', 'Barn'],
  ],

  makeWFC(rng, seed) { return new WFC(rng, countryCfg(seed)); },
  tiles: CCTILES,
  isAir: () => false,
  isHouse: (tileIdx) => CCTILES[tileIdx].cat === CATC.HOUSE,
  buildPiece: (tileIdx, rng) => {
    const t = CCTILES[tileIdx];
    return t.build(rng) || null;
  },
  needsTerrain: true,
  // piece y follows the terrain surface at the cell centre
  position: (cell, nx, nz, ctx) => {
    const x = cell % nx, z = ((cell / nx) | 0) % nz;
    return [x, terrainHeightAt(ctx.terrain, x, z), z];
  },
  // flatten a 3x3 plateau under a newly placed house; returns true if the
  // terrain mesh must be rebuilt
  onHousePlaced: (ctx, x, z) => {
    flattenHousePlateaus(ctx.terrain, [[x, z]]);
    return true;
  },
  terrainMeshes: (terrain) => {
    const g = buildTerrainMesh(terrain);
    const extras = buildWaterMesh(terrain);
    if (extras) for (const m of (Array.isArray(extras) ? extras : [extras])) g.add(m);
    return g;
  },
};

export const PROFILES = [cityProfile, countryProfile];
export const profileById = (id) => PROFILES.find((p) => p.id === id) || PROFILES[0];