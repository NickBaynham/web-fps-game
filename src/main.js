import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { groundHeightAt } from './groundHeight.js';

const WORLD_HALF = 42;
const PLAYER_HEIGHT = 1.65;
const PLAYER_RADIUS = 0.45;
const GRAVITY = 28;
const JUMP_SPEED = 9;
const MOVE_SPEED = 12;
const ENEMY_COUNT = 5;
const ENEMY_SPEED = 1.55;
/** How much of motion is toward the player vs perpendicular weave (0..1). */
const ENEMY_CHASE_BLEND = 0.2;
const ENEMY_STRAFE_BLEND = 0.95;
/** Radians per second — strafe phase advances faster = busier side-to-side motion. */
const ENEMY_WANDER_RATE = 0.75;
/** Walk cycle advances with distance moved (rad per world unit) — ~0.52m per full stride. */
const ENEMY_WALK_PHASE_PER_METER = (Math.PI * 2) / 0.52;
const ENEMY_LEG_SWING_AMP = 0.5;
const ENEMY_WALK_BOB_AMP = 0.056;
const ENEMY_WALK_SWAY_AMP = 0.036;
const ENEMY_ARM_SWING_RATIO = 0.34;
const ENEMY_WALK_IDLE_DECAY = 0.84;
const ENEMY_SPAWN_MIN_DIST = 26;
const ENEMY_SPAWN_MAX_DIST = WORLD_HALF - 5;
const ENEMY_ATTACK_RANGE = 2.2;
const ENEMY_DPS = 22;
const ENEMY_MUZZLE_FLASH_MS = 80;
const ENEMY_FIRE_VISUAL_MS = 105;
const FIRE_COOLDOWN = 0.14;
const DAMAGE_PER_HIT = 34;
const TRACER_MISS_LEN = 92;
const TRACER_DURATION_MS = 72;
const TRACER_HIT_COLOR = 0xffe066;
const TRACER_MISS_COLOR = 0x7ab8ff;
const DEATH_FALL_MS = 820;
const BLOOD_DURATION_HIT_MS = 400;
const BLOOD_DURATION_KILL_MS = 560;

const _urlDebug = new URLSearchParams(window.location.search).get('debug');
const DEBUG =
  import.meta.env.VITE_DEBUG === 'true' ||
  _urlDebug === '1' ||
  _urlDebug === 'true';

function dbg(...args) {
  if (DEBUG) console.log('[muzzle-flash]', ...args);
}

const blocker = document.getElementById('blocker');
const instructions = document.getElementById('instructions');
const hud = document.getElementById('hud');
const healthEl = document.getElementById('health');
const enemiesEl = document.getElementById('enemies');
const messageEl = document.getElementById('message');

function createWebGLRendererWithFallback() {
  try {
    const attempts = [
      { antialias: true, powerPreference: 'default', alpha: true },
      { antialias: false, powerPreference: 'default', alpha: true },
      { antialias: false, powerPreference: 'high-performance', alpha: true },
      { antialias: false, powerPreference: 'low-power', alpha: true },
      { antialias: false, powerPreference: 'default', alpha: false },
    ];

    for (const params of attempts) {
      try {
        const r = new THREE.WebGLRenderer(params);
        if (r.getContext()) return r;
        r.dispose();
      } catch {
        /* Three.js can throw during context setup; try next config */
      }
    }

    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2', {
        alpha: true,
        depth: true,
        stencil: false,
        antialias: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false,
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
      });
      if (gl) {
        try {
          const r = new THREE.WebGLRenderer({ canvas, context: gl });
          if (r.getContext()) return r;
          r.dispose();
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* ignore */
    }
  } catch {
    /* Any unexpected error while probing WebGL */
  }

  return null;
}

function showWebglUnavailable() {
  hud.hidden = true;
  blocker.style.display = 'flex';
  instructions.innerHTML = '';

  const h = document.createElement('h1');
  h.className = 'game-title';
  h.textContent = 'Muzzle Flash';
  instructions.appendChild(h);

  const lead = document.createElement('p');
  lead.className = 'webgl-error-lead';
  lead.textContent =
    'WebGL could not start in this Chrome tab. That can still happen on http://localhost if hardware acceleration is off, a GPU driver fails to initialize (common on Windows: “BindToCurrentSequence”), or Chrome was launched with --disable-gpu.';
  instructions.appendChild(lead);

  const fix = document.createElement('p');
  fix.className = 'webgl-error-fix';
  fix.textContent =
    'Things to try: Chrome → Settings → System → turn on “Use graphics acceleration” and relaunch. Open chrome://gpu and check that WebGL is not “Disabled”. Update your graphics drivers. Try Firefox or Edge. Close remote-desktop-only sessions if the GPU is blocked.';
  instructions.appendChild(fix);

  const url = document.createElement('p');
  url.className = 'webgl-error-url';
  url.textContent = `This tab: ${window.location.href}`;
  instructions.appendChild(url);
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b8d8);
scene.fog = new THREE.Fog(0x87b8d8, 28, 95);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.08, 220);

const renderer = createWebGLRendererWithFallback();
const haveGl = Boolean(renderer?.getContext());

if (!haveGl) {
  showWebglUnavailable();
} else {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);
}

const hemi = new THREE.HemisphereLight(0xb8d4f0, 0x3d4f3a, 0.55);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff5e6, 1.05);
sun.position.set(40, 72, 24);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 0.5;
sun.shadow.camera.far = 200;
sun.shadow.camera.left = -70;
sun.shadow.camera.right = 70;
sun.shadow.camera.top = 70;
sun.shadow.camera.bottom = -70;
scene.add(sun);

const groundGeo = new THREE.PlaneGeometry(WORLD_HALF * 2.2, WORLD_HALF * 2.2, 48, 48);
const pos = groundGeo.attributes.position;
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i);
  const y = pos.getY(i);
  const z = 0.35 * Math.sin(x * 0.08) * Math.cos(y * 0.08);
  pos.setZ(i, z);
}
groundGeo.computeVertexNormals();
const groundMat = new THREE.MeshStandardMaterial({
  color: 0x4a6b4e,
  roughness: 0.92,
  metalness: 0.05,
  flatShading: true,
});
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

function makeWall(x, z, w, d, h) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshStandardMaterial({ color: 0x5c6b7a, roughness: 0.88 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.isObstacle = true;
  scene.add(mesh);
  return mesh;
}

const obstacles = [];
obstacles.push(makeWall(-18, -8, 10, 3, 4));
obstacles.push(makeWall(12, 14, 14, 3, 5));
obstacles.push(makeWall(22, -18, 4, 16, 3.5));
obstacles.push(makeWall(-8, 22, 20, 4, 4));
obstacles.push(makeWall(0, -22, 8, 6, 3));

const borderMat = new THREE.MeshStandardMaterial({ color: 0x3d4a56, roughness: 0.95 });
for (const [sx, sz] of [
  [WORLD_HALF, 0],
  [-WORLD_HALF, 0],
  [0, WORLD_HALF],
  [0, -WORLD_HALF],
]) {
  const isX = Math.abs(sx) > Math.abs(sz);
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(isX ? 2 : WORLD_HALF * 2 + 2, 10, isX ? WORLD_HALF * 2 + 2 : 2),
    borderMat,
  );
  mesh.position.set(sx, 5, sz);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  scene.add(mesh);
}

const playerObject = new THREE.Object3D();
playerObject.position.set(0, PLAYER_HEIGHT + groundHeightAt(0, 18), 18);
scene.add(playerObject);
playerObject.add(camera);

const controls = new PointerLockControls(
  camera,
  haveGl && renderer ? renderer.domElement : blocker,
);

function patchPointerLockApi(ctrl) {
  const el = ctrl.domElement;
  const doc = el.ownerDocument;
  ctrl.lock = function lockPointer() {
    const req = el.requestPointerLock || el.mozRequestPointerLock || el.webkitRequestPointerLock;
    if (typeof req === 'function') req.call(el);
  };
  ctrl.unlock = function unlockPointer() {
    const exit = doc.exitPointerLock || doc.mozExitPointerLock || doc.webkitExitPointerLock;
    if (typeof exit === 'function') exit.call(doc);
  };
}
patchPointerLockApi(controls);

const raycaster = new THREE.Raycaster();
raycaster.far = 220;
const _shootOrigin = new THREE.Vector3();
const _shootDir = new THREE.Vector3();
const _tracerEnd = new THREE.Vector3();
const _deathFallQuat = new THREE.Quaternion();
const _deathFallAxis = new THREE.Vector3(1, 0, 0);

const activeTracers = [];
const bloodBursts = [];

function spawnTracer(from, to, isHit, timeMs) {
  const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
  const mat = new THREE.LineBasicMaterial({
    color: isHit ? TRACER_HIT_COLOR : TRACER_MISS_COLOR,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const line = new THREE.Line(geo, mat);
  scene.add(line);
  activeTracers.push({
    line,
    geo,
    mat,
    until: timeMs + TRACER_DURATION_MS,
    startOpacity: 0.92,
  });
}

function updateTracers(timeMs) {
  for (let i = activeTracers.length - 1; i >= 0; i--) {
    const tr = activeTracers[i];
    const left = tr.until - timeMs;
    if (left <= 0) {
      scene.remove(tr.line);
      tr.geo.dispose();
      tr.mat.dispose();
      activeTracers.splice(i, 1);
      continue;
    }
    tr.mat.opacity = tr.startOpacity * (left / TRACER_DURATION_MS);
  }
}

function spawnBloodSplatter(worldPoint, worldNormal, timeMs, isKill) {
  const count = isKill ? 24 : 14;
  const duration = isKill ? BLOOD_DURATION_KILL_MS : BLOOD_DURATION_HIT_MS;
  const positions = new Float32Array(count * 3);
  const vels = [];
  const n = worldNormal.lengthSq() > 1e-8 ? worldNormal.clone().normalize() : new THREE.Vector3(0, 1, 0);
  const tan = new THREE.Vector3(-n.z, 0, n.x);
  if (tan.lengthSq() < 1e-6) tan.set(1, 0, 0);
  tan.normalize();
  const bit = new THREE.Vector3().crossVectors(n, tan).normalize();

  const spread = isKill ? 5.2 : 3.8;
  const upBias = isKill ? 3.2 : 2.4;
  for (let i = 0; i < count; i++) {
    positions[i * 3] = worldPoint.x + (Math.random() - 0.5) * 0.05;
    positions[i * 3 + 1] = worldPoint.y + (Math.random() - 0.5) * 0.05;
    positions[i * 3 + 2] = worldPoint.z + (Math.random() - 0.5) * 0.05;

    const dir = new THREE.Vector3()
      .addScaledVector(n, 0.35 + Math.random() * 0.85)
      .addScaledVector(tan, (Math.random() - 0.5) * 2.2)
      .addScaledVector(bit, (Math.random() - 0.5) * 2.2);
    dir.normalize();
    const speed = spread * (0.45 + Math.random());
    vels.push(
      new THREE.Vector3(
        dir.x * speed + (Math.random() - 0.5) * 0.6,
        dir.y * speed + Math.random() * upBias,
        dir.z * speed + (Math.random() - 0.5) * 0.6,
      ),
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: isKill ? 0x5c0a0d : 0x8b1520,
    size: isKill ? 0.16 : 0.13,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  scene.add(pts);
  bloodBursts.push({
    pts,
    geo,
    mat,
    vels,
    until: timeMs + duration,
    duration,
    startOpacity: 0.94,
  });
}

function updateBloodSplatter(timeMs, dt) {
  const g = 11;
  for (let i = bloodBursts.length - 1; i >= 0; i--) {
    const b = bloodBursts[i];
    const left = b.until - timeMs;
    if (left <= 0) {
      scene.remove(b.pts);
      b.geo.dispose();
      b.mat.dispose();
      bloodBursts.splice(i, 1);
      continue;
    }
    const pos = b.geo.attributes.position.array;
    for (let j = 0; j < b.vels.length; j++) {
      const v = b.vels[j];
      v.y -= g * dt;
      pos[j * 3] += v.x * dt;
      pos[j * 3 + 1] += v.y * dt;
      pos[j * 3 + 2] += v.z * dt;
    }
    b.geo.attributes.position.needsUpdate = true;
    b.mat.opacity = b.startOpacity * (left / b.duration);
  }
}

function updateEnemyDeathAnimations(timeMs) {
  for (const e of enemies) {
    if (e.userData.health > 0) continue;
    const start = e.userData.deathFallStart;
    if (start == null) continue;
    const prog = Math.min(1, (timeMs - start) / DEATH_FALL_MS);
    _deathFallQuat.setFromAxisAngle(_deathFallAxis, -prog * prog * 1.28);
    e.quaternion.copy(e.userData.deathBaseQuat).multiply(_deathFallQuat);
    e.position.y = e.userData.deathBaseY - prog * prog * 0.62;
    if (prog >= 1) {
      e.visible = false;
    }
  }
}

function clearCombatVfx() {
  for (const tr of activeTracers) {
    scene.remove(tr.line);
    tr.geo.dispose();
    tr.mat.dispose();
  }
  activeTracers.length = 0;
  for (const b of bloodBursts) {
    scene.remove(b.pts);
    b.geo.dispose();
    b.mat.dispose();
  }
  bloodBursts.length = 0;
}

const MUZZLE_FLASH_MS = 95;

function createMuzzleFlashVfx() {
  const group = new THREE.Group();
  group.visible = false;
  group.position.set(0.22, -0.16, -0.44);

  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xff8833,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffee,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const halo = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), haloMat);
  halo.rotation.y = Math.PI;
  halo.position.z = 0.02;

  function addCorePlane(mat, w, h, rz) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.rotation.y = Math.PI;
    m.rotation.z = rz;
    m.position.z = -0.02;
    group.add(m);
    return m;
  }

  addCorePlane(coreMat, 0.16, 0.16, 0);
  addCorePlane(coreMat, 0.16, 0.16, Math.PI / 2);
  group.add(halo);

  const light = new THREE.PointLight(0xffcc99, 2.4, 4.5);
  light.position.set(0, 0, -0.06);
  group.add(light);

  return { group, haloMat, coreMat, light };
}

const muzzleFlashVfx = createMuzzleFlashVfx();
camera.add(muzzleFlashVfx.group);
let muzzleFlashUntil = 0;
let muzzleFlashRoll = 0;

function triggerMuzzleFlash(now) {
  muzzleFlashUntil = now + MUZZLE_FLASH_MS;
  muzzleFlashRoll = (Math.random() - 0.5) * 0.75;
  muzzleFlashVfx.group.visible = true;
  muzzleFlashVfx.group.scale.setScalar(1);
  muzzleFlashVfx.coreMat.opacity = 0.95;
  muzzleFlashVfx.haloMat.opacity = 0.55;
  muzzleFlashVfx.light.intensity = 2.4;
}

function updateMuzzleFlash(now) {
  const { group, coreMat, haloMat, light } = muzzleFlashVfx;
  if (!group.visible) return;
  const left = muzzleFlashUntil - now;
  if (left <= 0) {
    group.visible = false;
    return;
  }
  const f = left / MUZZLE_FLASH_MS;
  coreMat.opacity = 0.95 * f;
  haloMat.opacity = 0.55 * f;
  light.intensity = 2.4 * f;
  group.rotation.z = muzzleFlashRoll * f;
  group.scale.setScalar(0.72 + 0.55 * (1 - f));
}

/** Active movement key codes (WASD + arrows); avoids releasing one axis when both are held. */
const moveKeysHeld = new Set();
/** Shift keys for jump (either can be held). */
const jumpKeysHeld = new Set();

let velocityY = 0;
let onGround = true;
let lastFire = 0;
let playerHealth = 100;
let gameOver = false;
let won = false;

const enemies = [];

/** Shared plastic toy-soldier materials (do not dispose per-enemy). */
const toyMats = {
  green: new THREE.MeshStandardMaterial({
    color: 0x3f7a3a,
    roughness: 0.32,
    metalness: 0.06,
  }),
  greenDeep: new THREE.MeshStandardMaterial({
    color: 0x2a4f28,
    roughness: 0.4,
    metalness: 0.05,
  }),
  skin: new THREE.MeshStandardMaterial({
    color: 0xc4a080,
    roughness: 0.48,
    metalness: 0,
  }),
  boot: new THREE.MeshStandardMaterial({
    color: 0x141a16,
    roughness: 0.62,
    metalness: 0.08,
  }),
  gun: new THREE.MeshStandardMaterial({
    color: 0x2c3230,
    roughness: 0.38,
    metalness: 0.42,
  }),
};

const _enemyLookAt = new THREE.Vector3();

function toyPart(parent, geometry, material, pos, rotation = null, scale = null) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.copy(pos);
  if (rotation != null) {
    if (typeof rotation === 'number') mesh.rotation.y = rotation;
    else mesh.rotation.set(rotation.x ?? 0, rotation.y ?? 0, rotation.z ?? 0);
  }
  if (scale) mesh.scale.set(scale.x, scale.y, scale.z);
  parent.add(mesh);
  return mesh;
}

function randomSpawnPoint() {
  const angle = Math.random() * Math.PI * 2;
  const dist = ENEMY_SPAWN_MIN_DIST + Math.random() * (ENEMY_SPAWN_MAX_DIST - ENEMY_SPAWN_MIN_DIST);
  return new THREE.Vector3(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
}

function createEnemyMuzzleFlashVfx() {
  const group = new THREE.Group();
  group.visible = false;
  group.position.set(0.26, 0.83, 0.7);

  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xff5522,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffdd,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  function addPlane(w, h, mat, rz, z) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.rotation.y = Math.PI;
    m.rotation.z = rz;
    m.position.z = z;
    group.add(m);
  }

  addPlane(0.2, 0.2, haloMat, 0, 0.01);
  addPlane(0.09, 0.09, coreMat, 0, -0.018);
  addPlane(0.09, 0.09, coreMat, Math.PI / 2, -0.018);

  const light = new THREE.PointLight(0xff8844, 1.1, 2.2);
  light.position.z = -0.03;
  group.add(light);

  return {
    group,
    haloMat,
    coreMat,
    light,
    until: 0,
    roll: 0,
    lastBurstTime: -1e9,
  };
}

function triggerEnemyMuzzleBurst(muzzle, now) {
  muzzle.until = now + ENEMY_MUZZLE_FLASH_MS;
  muzzle.roll = (Math.random() - 0.5) * 0.55;
  muzzle.group.visible = true;
  muzzle.group.scale.setScalar(1);
  muzzle.haloMat.opacity = 0.6;
  muzzle.coreMat.opacity = 0.92;
  muzzle.light.intensity = 1.1;
}

function updateEnemyMuzzleFlashVfx(muzzle, now) {
  if (!muzzle.group.visible) return;
  const left = muzzle.until - now;
  if (left <= 0) {
    muzzle.group.visible = false;
    return;
  }
  const f = left / ENEMY_MUZZLE_FLASH_MS;
  muzzle.haloMat.opacity = 0.6 * f;
  muzzle.coreMat.opacity = 0.92 * f;
  muzzle.light.intensity = 1.1 * f;
  muzzle.group.rotation.z = muzzle.roll * f;
  muzzle.group.scale.setScalar(0.6 + 0.5 * (1 - f));
}

function updateAllEnemyMuzzleFlashes(now) {
  for (const e of enemies) {
    const m = e.userData.muzzleVfx;
    if (!m) continue;
    if (e.userData.health <= 0) {
      m.group.visible = false;
      continue;
    }
    updateEnemyMuzzleFlashVfx(m, now);
  }
}

function createEnemyMesh() {
  const group = new THREE.Group();
  const { green: g, greenDeep: gd, skin, boot: bt, gun } = toyMats;

  // Local +Z is forward; Object3D.lookAt rotates so +Z points at the target.
  const zF = 1;

  toyPart(group, new THREE.BoxGeometry(0.15, 0.09, 0.2), bt, new THREE.Vector3(-0.1, 0.045, 0.02 * zF));
  toyPart(group, new THREE.BoxGeometry(0.15, 0.09, 0.2), bt, new THREE.Vector3(0.1, 0.045, 0.02 * zF));

  // Legs (hollow plastic look — chunky blocks like molded toy figures)
  const leftLeg = toyPart(group, new THREE.BoxGeometry(0.18, 0.5, 0.2), g, new THREE.Vector3(-0.1, 0.34, 0));
  const rightLeg = toyPart(group, new THREE.BoxGeometry(0.18, 0.5, 0.2), g, new THREE.Vector3(0.1, 0.34, 0));
  group.userData.leftLeg = leftLeg;
  group.userData.rightLeg = rightLeg;

  // Torso
  toyPart(group, new THREE.BoxGeometry(0.48, 0.46, 0.26), g, new THREE.Vector3(0, 0.86, 0));

  // Waist / belt
  toyPart(group, new THREE.BoxGeometry(0.5, 0.07, 0.28), gd, new THREE.Vector3(0, 0.615, 0));

  // Shoulder pads (slight toy silhouette)
  toyPart(group, new THREE.BoxGeometry(0.52, 0.12, 0.22), gd, new THREE.Vector3(0, 1.08, 0));

  // Left arm (at side) — swings opposite to left leg for a walk read
  const leftArm = toyPart(group, new THREE.BoxGeometry(0.12, 0.38, 0.12), g, new THREE.Vector3(-0.34, 0.92, 0.04 * zF));
  group.userData.leftArm = leftArm;
  // Right upper arm + forearm (aiming pose)
  toyPart(group, new THREE.BoxGeometry(0.12, 0.22, 0.12), g, new THREE.Vector3(0.28, 1.02, 0), { y: -0.35 });
  toyPart(group, new THREE.BoxGeometry(0.11, 0.12, 0.28), g, new THREE.Vector3(0.32, 0.78, 0.18 * zF));

  // Neck
  toyPart(group, new THREE.CylinderGeometry(0.08, 0.09, 0.1, 8), skin, new THREE.Vector3(0, 1.27, 0));

  // Head (exposed plastic face)
  toyPart(group, new THREE.SphereGeometry(0.14, 12, 10), skin, new THREE.Vector3(0, 1.4, 0.02 * zF));

  // Helmet — domed, slightly oversized like stamped vinyl toys
  toyPart(
    group,
    new THREE.SphereGeometry(0.16, 12, 10),
    gd,
    new THREE.Vector3(0, 1.48, 0),
    0,
    new THREE.Vector3(1.05, 0.72, 1.08),
  );
  toyPart(group, new THREE.TorusGeometry(0.15, 0.025, 8, 16), gd, new THREE.Vector3(0, 1.38, 0.1 * zF), {
    x: Math.PI / 2,
  });

  // Rifle — chunky molded stock + barrel
  toyPart(group, new THREE.BoxGeometry(0.06, 0.09, 0.55), gun, new THREE.Vector3(0.26, 0.82, 0.32 * zF));
  toyPart(group, new THREE.BoxGeometry(0.05, 0.06, 0.14), gun, new THREE.Vector3(0.26, 0.86, 0.58 * zF));
  toyPart(group, new THREE.BoxGeometry(0.04, 0.05, 0.08), gun, new THREE.Vector3(0.26, 0.8, 0.05 * zF));

  const muzzle = createEnemyMuzzleFlashVfx();
  group.add(muzzle.group);
  group.userData.muzzleVfx = muzzle;

  return group;
}

function spawnEnemies() {
  for (let i = 0; i < ENEMY_COUNT; i++) {
    const mesh = createEnemyMesh();
    const p = randomSpawnPoint();
    mesh.position.copy(p);
    mesh.userData.health = 100;
    mesh.userData.velocity = new THREE.Vector3();
    mesh.userData.strafePhase = Math.random() * Math.PI * 2;
    mesh.userData.wanderSeed = Math.random() * Math.PI * 2;
    mesh.userData.walkPhase = Math.random() * Math.PI * 2;
    scene.add(mesh);
    enemies.push(mesh);
  }
  dbg('enemies-spawned', { count: ENEMY_COUNT });
}

function clearEnemies() {
  for (const e of enemies) {
    scene.remove(e);
    const muzzle = e.userData.muzzleVfx;
    if (muzzle) {
      muzzle.haloMat.dispose();
      muzzle.coreMat.dispose();
    }
    e.traverse((c) => {
      if (c.isMesh && c.geometry) c.geometry.dispose();
    });
  }
  enemies.length = 0;
}

function resetGame() {
  clearCombatVfx();
  clearEnemies();
  playerHealth = 100;
  gameOver = false;
  won = false;
  velocityY = 0;
  onGround = true;
  playerObject.position.set(0, PLAYER_HEIGHT + groundHeightAt(0, 18), 18);
  playerObject.rotation.set(0, 0, 0);
  spawnEnemies();
  messageEl.hidden = true;
  messageEl.textContent = '';
  messageEl.className = 'message';
  updateHud();

  moveKeysHeld.clear();
  jumpKeysHeld.clear();
  controls.unlock();
   blocker.style.display = 'flex';
  instructions.style.display = 'block';
  hud.hidden = true;
  dbg('round-restart', { enemies: ENEMY_COUNT });
}

function updateHud() {
  healthEl.textContent = `Health: ${Math.max(0, Math.ceil(playerHealth))}`;
  const alive = enemies.filter((e) => e.userData.health > 0).length;
  enemiesEl.textContent = `Targets: ${alive}`;
}

function showEndMessage(text, cls) {
  messageEl.textContent = text;
  messageEl.className = `message ${cls}`;
  messageEl.hidden = false;
}

function getEnemyRootFromObject(obj) {
  let o = obj;
  while (o && o !== scene) {
    if (typeof o.userData.health === 'number') return o;
    o = o.parent;
  }
  return null;
}

function tryShoot(now) {
  if (gameOver || !controls.isLocked) return;
  if (now - lastFire < FIRE_COOLDOWN * 1000) return;
  lastFire = now;

  scene.updateMatrixWorld(true);
  camera.getWorldPosition(_shootOrigin);
  camera.getWorldDirection(_shootDir);
  raycaster.set(_shootOrigin, _shootDir);

  const alive = enemies.filter((e) => e.userData.health > 0);
  const hits = raycaster.intersectObjects(alive, true);

  let tracerHit = false;
  _tracerEnd.copy(_shootOrigin).addScaledVector(_shootDir, TRACER_MISS_LEN);
  if (hits.length > 0) {
    tracerHit = true;
    _tracerEnd.copy(hits[0].point);
  }
  spawnTracer(_shootOrigin, _tracerEnd, tracerHit, now);

  if (hits.length > 0) {
    const root = getEnemyRootFromObject(hits[0].object);
    if (root && root.userData.health > 0) {
      const hit = hits[0];
      const n = hit.face
        ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
        : _shootDir.clone().multiplyScalar(-1);
      const hpBefore = root.userData.health;
      root.userData.health -= DAMAGE_PER_HIT;
      const hpAfter = root.userData.health;
      const idx = enemies.indexOf(root);
      spawnBloodSplatter(hit.point, n, now, hpAfter <= 0);
      dbg('hit', {
        enemyIndex: idx,
        damage: DAMAGE_PER_HIT,
        hpBefore,
        hpAfter,
        distance: Number(hit.distance.toFixed(3)),
      });
      if (hpAfter <= 0) {
        root.userData.deathBaseQuat = root.quaternion.clone();
        root.userData.deathBaseY = root.position.y;
        root.userData.deathFallStart = now;
        const m = root.userData.muzzleVfx;
        if (m) m.group.visible = false;
        const remaining = enemies.filter((e) => e.userData.health > 0).length;
        dbg('elimination', { enemyIndex: idx, remainingTargets: remaining });
      }
      updateHud();
    } else {
      dbg('shot-no-damage', { reason: root ? 'invalid-target' : 'no-root' });
    }
  } else {
    dbg('shot-miss');
  }

  triggerMuzzleFlash(now);
}

function circleVsAabb(px, pz, cx, cz, hw, hd) {
  const nx = Math.max(cx - hw, Math.min(px, cx + hw));
  const nz = Math.max(cz - hd, Math.min(pz, cz + hd));
  const dx = px - nx;
  const dz = pz - nz;
  return dx * dx + dz * dz < PLAYER_RADIUS * PLAYER_RADIUS;
}

function resolvePlayerObstacles() {
  let { x, y, z } = playerObject.position;
  const max = WORLD_HALF - PLAYER_RADIUS - 1;
  x = THREE.MathUtils.clamp(x, -max, max);
  z = THREE.MathUtils.clamp(z, -max, max);

  for (const box of obstacles) {
    const b = box.geometry.parameters;
    const cx = box.position.x;
    const cz = box.position.z;
    const hw = b.width / 2 + PLAYER_RADIUS;
    const hd = b.depth / 2 + PLAYER_RADIUS;
    if (circleVsAabb(x, z, cx, cz, hw, hd)) {
      const dx = x - cx;
      const dz = z - cz;
      if (Math.abs(dx) > Math.abs(dz)) {
        x = cx + Math.sign(dx) * hw;
      } else {
        z = cz + Math.sign(dz) * hd;
      }
    }
  }
  playerObject.position.set(x, y, z);
}

function onKeyDown(e) {
  switch (e.code) {
    case 'KeyW':
    case 'ArrowUp':
      if (e.code === 'ArrowUp' && controls.isLocked) e.preventDefault();
      moveKeysHeld.add(e.code);
      break;
    case 'KeyS':
    case 'ArrowDown':
      if (e.code === 'ArrowDown' && controls.isLocked) e.preventDefault();
      moveKeysHeld.add(e.code);
      break;
    case 'KeyA':
    case 'ArrowLeft':
      if (e.code === 'ArrowLeft' && controls.isLocked) e.preventDefault();
      moveKeysHeld.add(e.code);
      break;
    case 'KeyD':
    case 'ArrowRight':
      if (e.code === 'ArrowRight' && controls.isLocked) e.preventDefault();
      moveKeysHeld.add(e.code);
      break;
    case 'Space':
      if (!controls.isLocked && !gameOver && !won) {
        e.preventDefault();
        tryRequestPointerLock();
        break;
      }
      if (controls.isLocked) e.preventDefault();
      tryShoot(performance.now());
      break;
    case 'ShiftLeft':
    case 'ShiftRight':
      if (controls.isLocked) e.preventDefault();
      jumpKeysHeld.add(e.code);
      break;
    case 'KeyR':
      if (gameOver || won) resetGame();
      break;
    default:
      break;
  }
}

function onKeyUp(e) {
  switch (e.code) {
    case 'KeyW':
    case 'ArrowUp':
      moveKeysHeld.delete(e.code);
      break;
    case 'KeyS':
    case 'ArrowDown':
      moveKeysHeld.delete(e.code);
      break;
    case 'KeyA':
    case 'ArrowLeft':
      moveKeysHeld.delete(e.code);
      break;
    case 'KeyD':
    case 'ArrowRight':
      moveKeysHeld.delete(e.code);
      break;
    case 'ShiftLeft':
    case 'ShiftRight':
      jumpKeysHeld.delete(e.code);
      break;
    default:
      break;
  }
}

document.addEventListener('keydown', onKeyDown);
document.addEventListener('keyup', onKeyUp);

function enterPlayMode() {
  instructions.style.display = 'none';
  blocker.style.display = 'none';
  hud.hidden = false;
}

function tryRequestPointerLock() {
  if (gameOver || won) return;
  if (controls.isLocked || document.pointerLockElement) return;
  controls.lock();
}

blocker.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  tryRequestPointerLock();
});

controls.addEventListener('lock', () => {
  enterPlayMode();
  dbg('game-start', { pointerLock: true });
});

document.addEventListener('pointerlockerror', () => {
  dbg('pointer-lock-error');
  if (DEBUG) console.warn('[muzzle-flash] Pointer lock failed (permissions, iframe, or unsupported browser).');
});

if (haveGl && !window.isSecureContext) {
  const note = document.createElement('p');
  note.className = 'insecure-context-note';
  note.textContent =
    'Pointer lock needs a secure page. Open this game via https:// or http://localhost (not file://).';
  instructions.appendChild(note);
}

controls.addEventListener('unlock', () => {
  moveKeysHeld.clear();
  jumpKeysHeld.clear();
  if (!gameOver && !won) {
    blocker.style.display = 'flex';
    instructions.style.display = 'block';
    dbg('game-pause', { pointerLock: false, reason: 'menu' });
  } else {
    dbg('pointer-unlock', { gameOver, won });
  }
  hud.hidden = gameOver || won ? false : true;
});

document.body.addEventListener('mousedown', (e) => {
  if (e.button === 0) tryShoot(performance.now());
});

spawnEnemies();
updateHud();

let prev = performance.now();

function animate(now) {
  if (haveGl) requestAnimationFrame(animate);
  if (!haveGl) return;
  const t = typeof now === 'number' ? now : performance.now();
  const dt = Math.min(0.05, (t - prev) / 1000);
  prev = t;

  updateMuzzleFlash(t);
  updateAllEnemyMuzzleFlashes(t);
  updateTracers(t);
  updateBloodSplatter(t, dt);
  updateEnemyDeathAnimations(t);

  if (controls.isLocked && !gameOver && !won) {
    const dir = new THREE.Vector3();
    controls.getDirection(dir);
    dir.y = 0;
    dir.normalize();
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();

    const move = new THREE.Vector3();
    if (moveKeysHeld.has('KeyW') || moveKeysHeld.has('ArrowUp')) move.add(dir);
    if (moveKeysHeld.has('KeyS') || moveKeysHeld.has('ArrowDown')) move.sub(dir);
    if (moveKeysHeld.has('KeyD') || moveKeysHeld.has('ArrowRight')) move.add(right);
    if (moveKeysHeld.has('KeyA') || moveKeysHeld.has('ArrowLeft')) move.sub(right);
    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(MOVE_SPEED * dt);
      playerObject.position.x += move.x;
      playerObject.position.z += move.z;
      resolvePlayerObstacles();
    }

    if (onGround && jumpKeysHeld.size > 0) {
      velocityY = JUMP_SPEED;
      onGround = false;
    }

    velocityY -= GRAVITY * dt;
    playerObject.position.y += velocityY * dt;

    const floorY = PLAYER_HEIGHT + groundHeightAt(playerObject.position.x, playerObject.position.z);
    if (playerObject.position.y <= floorY) {
      playerObject.position.y = floorY;
      velocityY = 0;
      onGround = true;
    }

    const p = playerObject.position;
    for (const e of enemies) {
      if (e.userData.health <= 0) continue;
      const ex = e.position.x;
      const ez = e.position.z;
      const dx = p.x - ex;
      const dz = p.z - ez;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < ENEMY_ATTACK_RANGE && dist > 0.01) {
        playerHealth -= ENEMY_DPS * dt;
        const m = e.userData.muzzleVfx;
        if (m && t - m.lastBurstTime >= ENEMY_FIRE_VISUAL_MS) {
          triggerEnemyMuzzleBurst(m, t);
          m.lastBurstTime = t;
        }
      }

      const moving = dist > 0.4;
      if (moving) {
        const towardNx = dx / dist;
        const towardNz = dz / dist;
        const perpX = -towardNz;
        const perpZ = towardNx;

        const rateJitter =
          ENEMY_WANDER_RATE *
          (0.75 + 0.35 * Math.sin(t * 0.0009 + e.userData.wanderSeed));
        e.userData.strafePhase += dt * rateJitter;
        const weave = Math.sin(e.userData.strafePhase + e.userData.wanderSeed);

        let vx = towardNx * ENEMY_CHASE_BLEND + perpX * weave * ENEMY_STRAFE_BLEND;
        let vz = towardNz * ENEMY_CHASE_BLEND + perpZ * weave * ENEMY_STRAFE_BLEND;
        const vlen = Math.hypot(vx, vz);
        if (vlen > 1e-6) {
          vx /= vlen;
          vz /= vlen;
        }
        e.position.x += vx * ENEMY_SPEED * dt;
        e.position.z += vz * ENEMY_SPEED * dt;
        e.userData.walkPhase += ENEMY_SPEED * dt * ENEMY_WALK_PHASE_PER_METER;
      }

      const { leftLeg, rightLeg, leftArm } = e.userData;
      if (leftLeg && rightLeg) {
        if (moving) {
          const swing = Math.sin(e.userData.walkPhase) * ENEMY_LEG_SWING_AMP;
          leftLeg.rotation.x = swing;
          rightLeg.rotation.x = -swing;
          if (leftArm) leftArm.rotation.x = -swing * ENEMY_ARM_SWING_RATIO;
        } else {
          leftLeg.rotation.x *= ENEMY_WALK_IDLE_DECAY;
          rightLeg.rotation.x *= ENEMY_WALK_IDLE_DECAY;
          if (leftArm) leftArm.rotation.x *= ENEMY_WALK_IDLE_DECAY;
        }
      }

      const baseY = groundHeightAt(e.position.x, e.position.z);
      const bob = moving ? Math.abs(Math.sin(e.userData.walkPhase)) * ENEMY_WALK_BOB_AMP : 0;
      e.position.y = baseY + bob;
      if (dist > 0.02) {
        _enemyLookAt.set(p.x, e.position.y + 0.9 - bob * 0.35, p.z);
        e.lookAt(_enemyLookAt);
        if (moving) {
          e.rotateZ(Math.sin(e.userData.walkPhase * 2) * ENEMY_WALK_SWAY_AMP);
        }
      }
    }

    if (playerHealth <= 0 && !gameOver) {
      gameOver = true;
      controls.unlock();
      showEndMessage('Eliminated — Press R to retry', 'lose');
      dbg('game-over', { outcome: 'lose', playerHealth: 0 });
    }

    const alive = enemies.filter((e) => e.userData.health > 0).length;
    if (alive === 0 && !won && !gameOver) {
      won = true;
      controls.unlock();
      showEndMessage('Sector clear — Press R for another round', 'win');
      dbg('game-over', { outcome: 'win', remainingTargets: 0 });
    }

    updateHud();
  }

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  if (!haveGl) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

if (haveGl) requestAnimationFrame(animate);
