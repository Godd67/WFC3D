// js/main.js — Three.js scene, generation loop and UI wiring (profile-driven)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mulberry32 } from './wfc.js';
import { PROFILES, profileById } from './profiles.js';

const $ = (id) => document.getElementById(id);

// ---------- renderer / scene ----------
const host = $('scene');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 600);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 6;
controls.maxPolarAngle = 1.46;
controls.autoRotateSpeed = 0.8;

// lights (colours/intensity swapped per profile)
const hemi = new THREE.HemisphereLight(0xffffff, 0x30343c, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffeedd, 1.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
scene.add(sun);
scene.add(sun.target);

// base plate (city only) and terrain root (country only)
let plateMesh = null;
const plateRoot = new THREE.Group();
scene.add(plateRoot);
const terrainRoot = new THREE.Group();
scene.add(terrainRoot);
const piecesRoot = new THREE.Group();
scene.add(piecesRoot);

// ---------- profile state ----------
let profile = PROFILES[0];
let NX = 0, NY = 0, NZ = 0, NCELL = 0, CX = 0, CZ = 0;

function applyProfile(p) {
  profile = p;
  NX = p.grid.x; NY = p.grid.y; NZ = p.grid.z;
  NCELL = NX * NY * NZ;
  CX = (NX - 1) / 2; CZ = (NZ - 1) / 2;

  const s = p.scene;
  scene.background = new THREE.Color(s.background);
  scene.fog = new THREE.Fog(s.background, s.fog.near, s.fog.far);
  hemi.color.setHex(s.hemi.sky);
  hemi.groundColor.setHex(s.hemi.ground);
  hemi.intensity = s.hemi.intensity;
  sun.color.setHex(s.sun.color);
  sun.intensity = s.sun.intensity;
  sun.position.set(s.sun.pos[0], s.sun.pos[1], s.sun.pos[2]);
  sun.shadow.camera.left = -s.sun.shadowHalf; sun.shadow.camera.right = s.sun.shadowHalf;
  sun.shadow.camera.top = s.sun.shadowHalf; sun.shadow.camera.bottom = -s.sun.shadowHalf;
  sun.shadow.camera.near = 5; sun.shadow.camera.far = s.sun.shadowFar;
  sun.shadow.camera.updateProjectionMatrix();
  renderer.toneMappingExposure = s.exposure;

  // base plate
  plateRoot.clear();
  plateMesh = null;
  if (s.plate) {
    plateMesh = new THREE.Mesh(
      new THREE.BoxGeometry(s.plate.w, s.plate.h, s.plate.d),
      new THREE.MeshStandardMaterial({ color: s.plate.color, roughness: 1 })
    );
    plateMesh.position.y = s.plate.y;
    plateMesh.receiveShadow = true;
    plateRoot.add(plateMesh);
  }

  // camera framing
  camera.position.set(p.camera.pos[0], p.camera.pos[1], p.camera.pos[2]);
  controls.target.set(p.camera.target[0], p.camera.target[1], p.camera.target[2]);
  controls.maxDistance = p.camera.maxDistance;

  // UI text
  $('uiSub').textContent = p.sub;
  $('legendItems').innerHTML = p.legend
    .map(([c, label]) => `<div class="item"><span class="sw" style="background:${c}"></span>${label}</div>`)
    .join('');
}

// ---------- state ----------
let wfc = null;
let seed = 0;
let attempts = 0;
let released = 0;      // how many collapse records have been turned into meshes
let pieces = 0;        // non-air meshes placed
let solving = false;
let seenBacktracks = 0; // wfc.backtracks at the last mesh sync
const popping = [];    // { obj, t0 } scale-in animations
const placedByCell = new Map(); // cell -> placed object (for terrain re-heighting)
let terrainDirty = false;

function randomSeed() { return (Math.random() * 0xffffffff) >>> 0 || 1; }

function parseSeed(str) {
  const n = parseInt(str, 10);
  if (Number.isFinite(n)) return n >>> 0 || 1;
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
  return h || 1;
}

function setStatus(s) { $('stStatus').textContent = s; }

function clearPieces() {
  piecesRoot.clear();
  popping.length = 0;
  placedByCell.clear();
  released = 0;
  pieces = 0;
}

function placePiece(cell, tileIdx, animate) {
  if (profile.isAir(tileIdx)) return;
  const obj = profile.buildPiece(tileIdx, mulberry32(tileIdx * 2654435761 + cell * 97 + seed));
  if (!obj) return;
  const [x, y, z] = profile.position(cell, NX, NZ, wfc ? wfc.ctx : null);
  obj.position.set(x - CX, y, z - CZ);
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  piecesRoot.add(obj);
  placedByCell.set(cell, obj);
  pieces++;
  if (animate) {
    obj.scale.setScalar(0.01);
    popping.push({ obj, t0: performance.now() + Math.random() * 120 });
  }
}

// Rebuild the country terrain mesh (plateaus changed) and re-height every
// placed piece so nothing floats or sinks.
function rebuildTerrain() {
  terrainDirty = false;
  if (!profile.needsTerrain || !wfc) return;
  terrainRoot.clear();
  terrainRoot.add(profile.terrainMeshes(wfc.ctx.terrain));
  for (const [cell, obj] of placedByCell) {
    const [, y] = profile.position(cell, NX, NZ, wfc.ctx);
    obj.position.y = y;
  }
}

function easeOutBack(t) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

// ---------- generation ----------
function beginAttempt() {
  clearPieces();
  terrainRoot.clear();
  terrainDirty = false;
  wfc = profile.makeWFC(mulberry32(seed), seed);
  if (profile.needsTerrain) {
    terrainRoot.add(profile.terrainMeshes(wfc.ctx.terrain));
  }
  seenBacktracks = 0;
  $('stSeed').textContent = String(seed);
  $('stAttempts').textContent = String(attempts);
  $('stCollapsed').textContent = '0';
  $('stPieces').textContent = '0';
  $('stTotal').textContent = String(NCELL);
  $('bar').style.width = '0%';
}

function startGeneration(s) {
  seed = s >>> 0;
  attempts = 0;
  $('seed').value = String(seed);
  beginAttempt();
  solving = true;
  setStatus($('chkAnim').checked ? 'solving…' : 'solving');
}

function onContradiction() {
  attempts++;
  if (attempts > 24) {
    solving = false;
    setStatus('failed — try another seed');
    return;
  }
  seed = (seed + 0x9e3779b9) >>> 0 || 1;
  beginAttempt();
  setStatus('contradiction — retrying…');
}

function updateStats() {
  $('stCollapsed').textContent = String(wfc.order.length);
  $('stPieces').textContent = String(pieces);
  $('bar').style.width = (100 * Math.min(1, released / NCELL)).toFixed(1) + '%';
}

function releasePieces(cap) {
  let n = 0;
  let houses = 0;
  while (released < wfc.order.length && n < cap) {
    const r = wfc.order[released++];
    placePiece(r.cell, r.tile, $('chkAnim').checked);
    if (profile.isHouse(r.tile)) {
      const x = r.cell % NX, z = ((r.cell / NX) | 0) % NZ;
      if (profile.onHousePlaced(wfc.ctx, x, z)) terrainDirty = true;
      houses++;
    }
    n++;
  }
  if (houses) rebuildTerrain();
}

// ---------- main loop ----------
function tick(now) {
  requestAnimationFrame(tick);

  if (solving && wfc) {
    if ($('chkAnim').checked) {
      const t0 = performance.now();
      while (!wfc.contradiction && !wfc.done && performance.now() - t0 < 8) wfc.step();
      if (wfc.contradiction) { onContradiction(); }
      else {
        if (wfc.backtracks !== seenBacktracks) {
          // the solver rewound some decisions — rebuild all meshes from the
          // (now shorter) collapse order instead of trusting `released`
          seenBacktracks = wfc.backtracks;
          clearPieces();
        }
        releasePieces(160);
        updateStats();
        if (wfc.done && released >= wfc.order.length) {
          solving = false;
          rebuildTerrain();
          setStatus('done — new seed for a new scene');
        }
      }
    } else {
      wfc.runAll();
      if (wfc.contradiction) {
        onContradiction();
      } else {
        while (released < wfc.order.length) {
          const r = wfc.order[released++];
          placePiece(r.cell, r.tile, false);
          if (profile.isHouse(r.tile)) {
            const x = r.cell % NX, z = ((r.cell / NX) | 0) % NZ;
            if (profile.onHousePlaced(wfc.ctx, x, z)) terrainDirty = true;
          }
        }
        rebuildTerrain();
        updateStats();
        solving = false;
        setStatus('done — new seed for a new scene');
      }
    }
  }

  // scale-in pop animations
  for (let i = popping.length - 1; i >= 0; i--) {
    const p = popping[i];
    const t = Math.min(1, (now - p.t0) / 320);
    if (t <= 0) continue;
    p.obj.scale.setScalar(Math.max(0.01, easeOutBack(t)));
    if (t >= 1) popping.splice(i, 1);
  }

  controls.update();
  renderer.render(scene, camera);
}

// ---------- UI ----------
$('btnGen').addEventListener('click', () => startGeneration(randomSeed()));
$('btnSeed').addEventListener('click', () => { $('seed').value = String(randomSeed()); });
$('btnGo').addEventListener('click', () => startGeneration(parseSeed($('seed').value)));
$('seed').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') startGeneration(parseSeed($('seed').value));
});
$('chkOrbit').addEventListener('change', (e) => { controls.autoRotate = e.target.checked; });
$('profile').addEventListener('change', (e) => {
  applyProfile(profileById(e.target.value));
  startGeneration(randomSeed());
});
window.addEventListener('keydown', (e) => {
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  if (e.key.toLowerCase() === 'g' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
    startGeneration(randomSeed());
  }
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- boot ----------
applyProfile(PROFILES[0]);
$('seed').value = String(seed = randomSeed());
setStatus('ready — press Generate');
requestAnimationFrame(tick);
startGeneration(seed);
// debug handle for console inspection / headless checks
window.__WFC = {
  scene, piecesRoot, terrainRoot,
  get wfc() { return wfc; },
  get profile() { return profile.id; },
  profiles: PROFILES.map((p) => p.id),
  get NX() { return NX; },
  get NY() { return NY; },
  get NZ() { return NZ; },
  get CX() { return CX; },
  get CZ() { return CZ; },
  get NCELL() { return NCELL; },
};
window.__WFC_BOOTED = true;
// If the page's boot fallback already fired (slow CDN load), dismiss it now.
document.getElementById('err').style.display = 'none';