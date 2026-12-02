import * as THREE from 'three';
import { createWorld, WATER_LEVEL } from './world.js';
import { createChunks } from './chunks.js';
import { buildCar } from './car.js';
import { createTraffic } from './traffic.js';
import { createBirds } from './birds.js';
import { createPolice, MAX_WANTED } from './police.js';

const params = new URLSearchParams(location.search);
let world = createWorld(Number(params.get('seed')) || Math.floor(Math.random() * 1e6) + 1);

const SKY = { g: new THREE.Color('#8ccdf0'), d: new THREE.Color('#ecd3a2'), s: new THREE.Color('#cfdde8') };
const skyColor = new THREE.Color(SKY.g);

const scene = new THREE.Scene();
scene.background = skyColor;
scene.fog = new THREE.Fog(skyColor, 70, 340);

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.3, 700);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const speedEl = document.getElementById('speed');
const infoEl = document.getElementById('info');

// Lights
const hemi = new THREE.HemisphereLight(0xffffff, 0x667766, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 300 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.5;
scene.add(sun, sun.target);

// Water follows the car; terrain below WATER_LEVEL shows as lakes
const water = new THREE.Mesh(
  new THREE.PlaneGeometry(2400, 2400),
  new THREE.MeshStandardMaterial({ color: 0x2b78a8, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.82 })
);
water.rotation.x = -Math.PI / 2;
water.position.y = WATER_LEVEL;
scene.add(water);

// Clouds wrap around the car
const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, transparent: true, opacity: 0.92 });
const CLOUD_SPAN = 1200;
const clouds = [];
for (let i = 0; i < 28; i++) {
  const c = new THREE.Group();
  for (let k = 0; k < 5; k++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), cloudMat);
    puff.position.set((Math.random() - 0.5) * 50, Math.random() * 6, (Math.random() - 0.5) * 20);
    puff.scale.set(14 + Math.random() * 14, 6 + Math.random() * 4, 10 + Math.random() * 8);
    c.add(puff);
  }
  c.userData.off = new THREE.Vector2(Math.random() * CLOUD_SPAN, Math.random() * CLOUD_SPAN);
  c.userData.y = 150 + Math.random() * 90;
  scene.add(c);
  clouds.push(c);
}

// Day/night: `night` eases between 0 (day) and 1 (night); T toggles
const NIGHT_SKY = new THREE.Color('#060b1f');
const DAY = { hemi: new THREE.Color(0xffffff), sun: new THREE.Color(0xfff2dd), cloud: new THREE.Color(0xffffff) };
const NIGHT = { hemi: new THREE.Color(0x7083c0), sun: new THREE.Color(0x7f95d8), cloud: new THREE.Color(0x2b3350) };
let night = 0, nightTarget = 0;

const STAR_RADIUS = 600;
const starPos = new Float32Array(1500 * 3);
for (let i = 0; i < 1500; i++) {
  const u = Math.random() * Math.PI * 2, v = Math.acos(Math.random() * 0.97);
  starPos.set([STAR_RADIUS * Math.sin(v) * Math.cos(u), STAR_RADIUS * Math.cos(v), STAR_RADIUS * Math.sin(v) * Math.sin(u)], i * 3);
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, sizeAttenuation: false, fog: false, transparent: true, opacity: 0, depthWrite: false });
const stars = new THREE.Points(starGeo, starMat);
stars.frustumCulled = false;
stars.visible = false;
scene.add(stars);

const car = buildCar();
car.rotation.order = 'YZX'; // heading, then pitch, then roll
scene.add(car);

const headlights = [-0.65, 0.65].map(z => {
  const lamp = new THREE.SpotLight(0xfff0c8, 0, 110, 0.55, 0.6, 2);
  lamp.position.set(2.1, 0.9, z);
  lamp.target.position.set(18, -0.3, z);
  car.add(lamp, lamp.target);
  return lamp;
});

const chunks = createChunks(scene, renderer, world);
const traffic = createTraffic(scene);
const birds = createBirds(scene);

// Wanted-level HUD: stars at the top right, red bar = arrest progress, blue bar = progress to losing a star
const wantedEl = document.getElementById('wanted');
const starsEl = document.getElementById('stars');
const damageBar = document.getElementById('damage');
const evadeBar = document.getElementById('evade');
const flashEl = document.getElementById('flash');
const bustedEl = document.getElementById('busted');
starsEl.innerHTML = '<span class="star">★</span>'.repeat(MAX_WANTED);
let flashTimer = 0;
const hud = {
  setWanted(n, evading) {
    [...starsEl.children].forEach((el, i) => el.classList.toggle('on', i < n));
    wantedEl.classList.toggle('evading', n > 0 && evading);
    damageBar.classList.toggle('show', n > 0);
    evadeBar.classList.toggle('show', n > 0);
    document.getElementById('damageLabel').textContent = n > 0 ? 'ARREST' : '';
    if (n === 0) hud.setEvade(0);
  },
  setDamage(f) { damageBar.firstElementChild.style.width = `${f * 100}%`; },
  setEvade(f) { evadeBar.firstElementChild.style.width = `${f * 100}%`; },
  setBusted(b) { bustedEl.classList.toggle('show', b); },
  flash() {
    flashEl.classList.add('on');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => flashEl.classList.remove('on'), 80);
  },
};
const police = createPolice(scene, hud);

// Driving
const keys = new Set();
addEventListener('keydown', e => {
  keys.add(e.code);
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  if (e.code === 'KeyN' && !e.repeat) newWorld();
  if (e.code === 'KeyR' && !e.repeat) respawn(state.z, police.busted);
  if (e.code === 'KeyT' && !e.repeat) nightTarget = nightTarget ? 0 : 1;
});
addEventListener('keyup', e => keys.delete(e.code));

// Middle mouse drag orbits the camera around the car; it eases back behind the car on release
const orbit = { yaw: 0, pitch: 0, active: false };
const ELEV = Math.atan2(4.5, 9), CAM_DIST = Math.hypot(9, 4.5);
renderer.domElement.addEventListener('mousedown', e => {
  if (e.button === 1) { e.preventDefault(); orbit.active = true; }
});
addEventListener('mouseup', e => { if (e.button === 1) orbit.active = false; });
addEventListener('mousemove', e => {
  if (!orbit.active) return;
  orbit.yaw -= e.movementX * 0.006;
  orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + e.movementY * 0.006, -ELEV - 0.1, 1.2);
});
renderer.domElement.addEventListener('auxclick', e => e.preventDefault());
addEventListener('blur', () => keys.clear());

const ACCEL = 14, BRAKE = 24, DRAG = 3, MAX_SPEED = 38, MAX_REVERSE = 8;
const WHEELBASE = 2.6, MAX_STEER = 0.55, STEER_RATE = 3;
const state = { x: 0, z: 0, heading: Math.PI / 2, speed: 0, steer: 0, y: 0 };
const camTarget = new THREE.Vector3();
const dir = new THREE.Vector3();
const timer = new THREE.Timer();
let ground = { onRoad: true, y: 0 };

function groundAt(x, z) {
  const onRoad = Math.abs(x - world.roadX(z)) < world.roadHalfAt(z);
  return { onRoad, y: world.height(x, z) + (onRoad ? 0.06 : 0) };
}

// Places the car in the right-hand lane at z, facing along the road (towards -z)
function respawn(z, clearWanted = true) {
  state.z = z;
  state.x = world.roadX(z) + 5.6;
  state.heading = Math.atan2(1, -world.roadSlope(z));
  state.speed = 0;
  state.steer = 0;
  state.y = world.roadH(z) + 0.06;
  car.position.set(state.x, state.y, state.z);
  car.rotation.set(0, state.heading, 0);
  dir.set(Math.cos(state.heading), 0, -Math.sin(state.heading));
  camera.position.copy(car.position).addScaledVector(dir, -9).setY(state.y + 4.5);
  chunks.update(state.x, state.z, 1000);
  traffic.reset(world, state.z);
  if (clearWanted) police.reset(world);
}

function newWorld() {
  world = createWorld(Math.floor(Math.random() * 1e6) + 1);
  history.replaceState(null, '', `?seed=${world.seed}`);
  chunks.setWorld(world);
  respawn(0);
}

respawn(Number(params.get('z')) || 0);

const wgt = { s: 0, g: 0, d: 0 };
const target = new THREE.Color();
const sample = (x, z) => world.height(x, z);

function animate() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.05);
  const t = timer.getElapsed();

  const busted = police.busted;
  const fwd = !busted && (keys.has('KeyW') || keys.has('ArrowUp'));
  const back = !busted && (keys.has('KeyS') || keys.has('ArrowDown'));
  const left = !busted && (keys.has('KeyA') || keys.has('ArrowLeft'));
  const right = !busted && (keys.has('KeyD') || keys.has('ArrowRight'));
  const handbrake = busted || keys.has('Space');

  if (fwd) state.speed += (state.speed < 0 ? BRAKE : ACCEL) * dt;
  if (back) state.speed -= (state.speed > 0 ? BRAKE : ACCEL * 0.6) * dt;
  if (!fwd && !back) {
    const d = DRAG * dt;
    state.speed = Math.abs(state.speed) <= d ? 0 : state.speed - Math.sign(state.speed) * d;
  }
  if (handbrake) {
    const d = BRAKE * 1.5 * dt;
    state.speed = Math.abs(state.speed) <= d ? 0 : state.speed - Math.sign(state.speed) * d;
  }
  // Rolling resistance: low on asphalt, heavy on grass/sand/snow, very heavy in water
  const resistance = state.y < WATER_LEVEL - 0.1 ? 2.5 : ground.onRoad ? 0 : 0.3;
  state.speed -= state.speed * resistance * dt;
  state.speed = THREE.MathUtils.clamp(state.speed, -MAX_REVERSE, MAX_SPEED);

  const limit = MAX_STEER / (1 + Math.abs(state.speed) / 12);
  const steerTarget = ((left ? 1 : 0) - (right ? 1 : 0)) * limit;
  state.steer += THREE.MathUtils.clamp(steerTarget - state.steer, -STEER_RATE * dt, STEER_RATE * dt);

  // Bicycle model; the car's forward axis is local +X
  state.heading += (state.speed / WHEELBASE) * Math.tan(state.steer) * dt;
  const cos = Math.cos(state.heading), sin = Math.sin(state.heading);
  state.x += cos * state.speed * dt;
  state.z -= sin * state.speed * dt;

  if (traffic.update(dt, state)) police.addWanted();
  police.update(dt, t, state);

  // Sample the terrain under the four wheels to set height, pitch and roll
  const fx = cos * 1.3, fz = -sin * 1.3, rx = sin * 1.0, rz = cos * 1.0;
  const hF = sample(state.x + fx, state.z + fz), hB = sample(state.x - fx, state.z - fz);
  const hR = sample(state.x + rx, state.z + rz), hL = sample(state.x - rx, state.z - rz);
  ground = groundAt(state.x, state.z);
  const roadBoost = ground.onRoad ? 0.06 : 0;
  const targetY = Math.max((hF + hB + hR + hL) / 4 + roadBoost, WATER_LEVEL - 0.25);
  const pitch = Math.atan2(hF - hB, 2.6);
  const roll = -Math.atan2(hR - hL, 2.0) + state.steer * (state.speed / MAX_SPEED) * 0.15;
  const k = 1 - Math.exp(-14 * dt);

  // Gravity along the slope
  state.speed -= 9.8 * Math.sin(pitch) * 0.6 * dt;

  state.y += (targetY - state.y) * k;
  car.position.set(state.x, state.y, state.z);
  car.rotation.y = state.heading;
  car.rotation.z += (pitch + (fwd ? 0.02 : back ? -0.02 : 0) - car.rotation.z) * k;
  car.rotation.x += (roll - car.rotation.x) * k;

  for (const w of car.userData.wheels) {
    w.wheel.rotation.z -= (state.speed / 0.45) * dt;
    w.pivot.rotation.y = w.front ? state.steer : 0;
  }

  // Terrain streaming
  chunks.update(state.x, state.z, 5);

  // Chase camera that stays above the ground; orbit offsets come from the middle mouse button
  if (!orbit.active) {
    const back = 1 - Math.exp(-3 * dt);
    orbit.yaw -= orbit.yaw * back;
    orbit.pitch -= orbit.pitch * back;
  }
  dir.set(cos, 0, -sin);
  const elev = ELEV + orbit.pitch;
  const camAngle = state.heading + orbit.yaw;
  const desired = car.position.clone();
  desired.x -= Math.cos(camAngle) * Math.cos(elev) * CAM_DIST;
  desired.z += Math.sin(camAngle) * Math.cos(elev) * CAM_DIST;
  desired.y += Math.sin(elev) * CAM_DIST;
  desired.y = Math.max(desired.y, sample(desired.x, desired.z) + 2.5, WATER_LEVEL + 2);
  camera.position.lerp(desired, 1 - Math.exp(-(orbit.active ? 14 : 5) * dt));
  camera.position.y = Math.max(camera.position.y, sample(camera.position.x, camera.position.z) + 1.8);
  camTarget.copy(car.position).addScaledVector(dir, 4 * Math.max(0, Math.cos(orbit.yaw))).setY(state.y + 1);
  camera.lookAt(camTarget);

  // Lighting, water and clouds follow the car
  const step = THREE.MathUtils.clamp(nightTarget - night, -dt / 3, dt / 3);
  night += step;
  const n = night * night * (3 - 2 * night);
  hemi.intensity = THREE.MathUtils.lerp(0.9, 0.22, n);
  hemi.color.lerpColors(DAY.hemi, NIGHT.hemi, n);
  sun.intensity = THREE.MathUtils.lerp(2.2, 0.2, n);
  sun.color.lerpColors(DAY.sun, NIGHT.sun, n);
  cloudMat.color.lerpColors(DAY.cloud, NIGHT.cloud, n);
  headlights.forEach(l => { l.intensity = 1500 * n; });
  car.userData.setNight(n);
  traffic.setNight(n);
  police.setNight(n);
  birds.setVisible(n < 0.5);
  stars.visible = n > 0.01;
  starMat.opacity = n;
  stars.position.set(state.x, 0, state.z);
  sun.position.set(state.x + 60, state.y + 90, state.z + 40);
  sun.target.position.copy(car.position);
  water.position.x = state.x;
  water.position.z = state.z;
  birds.update(dt, t, state.x, state.z, sample);
  for (const c of clouds) {
    const o = c.userData.off;
    c.position.set(
      state.x + ((((o.x - state.x) % CLOUD_SPAN) + CLOUD_SPAN * 1.5) % CLOUD_SPAN) - CLOUD_SPAN / 2,
      c.userData.y,
      state.z + ((((o.y - state.z) % CLOUD_SPAN) + CLOUD_SPAN * 1.5) % CLOUD_SPAN) - CLOUD_SPAN / 2
    );
  }

  // Sky and fog tint follow the biome
  world.weights(state.x, state.z, wgt);
  target.setRGB(0, 0, 0);
  for (const b of ['g', 'd', 's']) target.r += SKY[b].r * wgt[b], target.g += SKY[b].g * wgt[b], target.b += SKY[b].b * wgt[b];
  target.lerp(NIGHT_SKY, n);
  skyColor.lerp(target, 1 - Math.exp(-1.5 * dt));

  speedEl.textContent = Math.round(Math.abs(state.speed) * 3.6) + ' km/h';
  infoEl.textContent = `${world.biomeName(state.x, state.z)} · seed ${world.seed}`;

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
animate();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
