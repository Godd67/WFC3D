// js/main.js — Three.js scene, generation loop and UI wiring
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TILES, CAT, buildTileMesh } from './tiles.js';
import { WFC, GRID, mulberry32 } from './wfc.js';

const $ = (id) => document.getElementById(id);
const NX = GRID.x, NZ = GRID.z, NY = GRID.y;
const NCELL = NX * NY * NZ;
const CX = (NX - 1) / 2, CZ = (NZ - 1) / 2;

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
scene.background = new THREE.Color(0x0b0e14);
scene.fog = new THREE.Fog(0x0b0e14, 60, 160);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 500);
camera.position.set(NX * 0.72, NY * 2.4, NZ * 0.82);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.2, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 6;
controls.maxDistance = 160;
controls.maxPolarAngle = 1.46;
controls.autoRotateSpeed = 0.8;

scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x30343c, 0.9));
const sun = new THREE.DirectionalLight(0xffeedd, 1.6);
sun.position.set(30, 44, 20);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -26; sun.shadow.camera.right = 26;
sun.shadow.camera.top = 26; sun.shadow.camera.bottom = -26;
sun.shadow.camera.near = 5; sun.shadow.camera.far = 120;
sun.shadow.bias = -0.0004;
scene.add(sun);

// base plate under the whole block
const base = new THREE.Mesh(
  new THREE.BoxGeometry(NX + 3, 0.5, NZ + 3),
  new THREE.MeshStandardMaterial({ color: 0x232830, roughness: 1 })
);
base.position.y = -0.26;
base.receiveShadow = true;
scene.add(base);

const piecesRoot = new THREE.Group();
scene.add(piecesRoot);

// ---------- state ----------
let wfc = null;
let seed = 0;
let attempts = 0;
let released = 0;      // how many collapse records have been turned into meshes
let pieces = 0;        // non-air meshes placed
let solving = false;
let seenBacktracks = 0; // wfc.backtracks at the last mesh sync
const popping = [];    // { obj, t0 } scale-in animations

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
  released = 0;
  pieces = 0;
}

function placePiece(cell, tileIdx, animate) {
  const tile = TILES[tileIdx];
  if (!tile || tile.cat === CAT.EMPTY) return;
  const obj = buildTileMesh(tile, mulberry32(tileIdx * 2654435761 + cell * 97 + seed));
  if (!obj) return;
  const x = cell % NX, z = ((cell / NX) | 0) % NZ, y = (cell / (NX * NZ)) | 0;
  obj.position.set(x - CX, y, z - CZ);
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  piecesRoot.add(obj);
  pieces++;
  if (animate) {
    obj.scale.setScalar(0.01);
    popping.push({ obj, t0: performance.now() + Math.random() * 120 });
  }
}

function easeOutBack(t) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

// ---------- generation ----------
function beginAttempt() {
  clearPieces();
  wfc = new WFC(mulberry32(seed));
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
  while (released < wfc.order.length && n < cap) {
    const r = wfc.order[released++];
    placePiece(r.cell, r.tile, $('chkAnim').checked);
    n++;
  }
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
          setStatus('done — new seed for a new block');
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
        }
        updateStats();
        solving = false;
        setStatus('done — new seed for a new block');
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
window.addEventListener('keydown', (e) => {
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  if (e.key.toLowerCase() === 'g' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
    startGeneration(randomSeed());
  }
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- boot ----------
$('seed').value = String(seed = randomSeed());
setStatus('ready — press Generate');
requestAnimationFrame(tick);
startGeneration(seed);
// debug handle for console inspection / headless checks
window.__WFC = { scene, piecesRoot, get wfc() { return wfc; }, TILES, CAT, GRID, NX, NZ, CX, CZ };
window.__WFC_BOOTED = true;
// If the page's boot fallback already fired (slow CDN load), dismiss it now.
document.getElementById('err').style.display = 'none';