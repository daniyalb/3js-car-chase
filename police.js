import * as THREE from 'three';
import { buildCar } from './car.js';
import { WATER_LEVEL } from './world.js';

export const MAX_WANTED = 5;
const POOL = MAX_WANTED;
const BUST_HITS = 6;          // police rams needed to arrest the player
const HIT_COOLDOWN = 0.7;     // seconds between counted rams
const WANTED_COOLDOWN = 2.5;  // seconds between wanted increases from crashes
const EVADE_DIST = 90;        // nearest cop must be further than this for evasion to count
const EVADE_TIME = 10;        // seconds of evasion to lose one star
const LOSE_DIST = 320;        // cops further than this are repositioned
const TURN_RATE = 2.4;

const clamp = THREE.MathUtils.clamp;

function buildPoliceCar() {
  const car = buildCar(0x0e0e12);
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.4 });
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.3, 1.94), white);
  stripe.position.set(0, 0.85, 0);
  const redMat = new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff0000, emissiveIntensity: 0 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x2050ff, emissive: 0x0030ff, emissiveIntensity: 0 });
  const red = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.7), redMat);
  red.position.set(-0.2, 2.05, -0.45);
  const blue = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.7), blueMat);
  blue.position.set(-0.2, 2.05, 0.45);
  car.add(stripe, red, blue);
  car.userData.siren = { redMat, blueMat };
  car.rotation.order = 'YZX';
  return car;
}

export function createPolice(scene, hud) {
  let world = null;
  const cops = [];
  for (let i = 0; i < POOL; i++) {
    const mesh = buildPoliceCar();
    mesh.visible = false;
    scene.add(mesh);
    cops.push({ mesh, active: false, x: 0, z: 0, y: 0, heading: 0, speed: 0, phase: Math.random() * 6, pitch: 0, roll: 0 });
  }

  const S = { wanted: 0, hits: 0, busted: false, evade: 0, hitCd: 0, wantedCd: 0, spawnCd: 0, evading: false };
  const sample = (x, z) => world.height(x, z);

  function render() {
    hud.setWanted(S.wanted, S.evading);
    hud.setDamage(S.wanted > 0 ? S.hits / BUST_HITS : 0);
    hud.setBusted(S.busted);
  }

  function clear() {
    cops.forEach(c => { c.active = false; c.mesh.visible = false; });
    Object.assign(S, { wanted: 0, hits: 0, busted: false, evade: 0, hitCd: 0, wantedCd: 0, spawnCd: 0, evading: false });
    render();
  }

  // Puts a cop on the road 120-180 units away from the player, facing them
  function spawnCop(c, player) {
    const side = Math.random() < 0.65 ? -1 : 1; // prefer behind: the player normally drives towards -z
    const z = player.z - side * (120 + Math.random() * 60);
    const lane = Math.random() < 0.5 ? 5.6 : 1.9;
    c.x = world.roadX(z) + lane;
    c.z = z;
    c.y = world.height(c.x, c.z);
    c.heading = Math.atan2(-(player.z - c.z), player.x - c.x);
    c.speed = 20;
    c.active = true;
    c.mesh.visible = true;
  }

  function addWanted() {
    if (S.busted || S.wantedCd > 0) return;
    S.wantedCd = WANTED_COOLDOWN;
    S.wanted = Math.min(MAX_WANTED, S.wanted + 1);
    S.evade = 0;
    render();
  }

  function setNight(n) {
    cops.forEach(c => c.mesh.userData.setNight(n));
  }

  function chase(c, dt, player, maxSpeed) {
    const dx = player.x - c.x, dz = player.z - c.z;
    const dist = Math.hypot(dx, dz);
    let tx = player.x, tz = player.z;
    // Far away: follow the road towards the player instead of cutting across mountains
    if (dist > 60) {
      const zt = c.z + Math.sign(dz || 1) * Math.min(45, Math.abs(dz));
      tx = world.roadX(zt) + (c.x - world.roadX(c.z) > 0 ? 5.6 : -5.6);
      tz = zt;
    } else {
      const lead = Math.min(0.6, dist / 40);
      tx += Math.cos(player.heading) * player.speed * lead;
      tz -= Math.sin(player.heading) * player.speed * lead;
    }
    const want = Math.atan2(-(tz - c.z), tx - c.x);
    let err = want - c.heading;
    err = Math.atan2(Math.sin(err), Math.cos(err));
    const turn = TURN_RATE * clamp(0.35 + c.speed / 15, 0.35, 1);
    c.heading += clamp(err, -turn * dt, turn * dt);

    const onRoad = Math.abs(c.x - world.roadX(c.z)) < 10;
    let target = maxSpeed * (onRoad ? 1 : 0.7) * (1 - Math.min(0.5, Math.max(0, Math.sin(c.pitch)) * 1.2));
    if (Math.abs(err) > 1.0) target *= 0.5; // slow down for sharp turns
    c.speed += clamp(target - c.speed, -30 * dt, 16 * dt);
    c.x += Math.cos(c.heading) * c.speed * dt;
    c.z -= Math.sin(c.heading) * c.speed * dt;
  }

  function place(c, dt, t) {
    const cs = Math.cos(c.heading), sn = Math.sin(c.heading);
    const fx = cs * 1.3, fz = -sn * 1.3, rx = sn, rz = cs;
    const hF = sample(c.x + fx, c.z + fz), hB = sample(c.x - fx, c.z - fz);
    const hR = sample(c.x + rx, c.z + rz), hL = sample(c.x - rx, c.z - rz);
    const onRoad = Math.abs(c.x - world.roadX(c.z)) < 10;
    const ty = Math.max((hF + hB + hR + hL) / 4 + (onRoad ? 0.06 : 0), WATER_LEVEL - 0.25);
    const k = 1 - Math.exp(-14 * dt);
    c.y += (ty - c.y) * k;
    c.pitch += (Math.atan2(hF - hB, 2.6) - c.pitch) * k;
    c.roll += (-Math.atan2(hR - hL, 2.0) - c.roll) * k;
    const m = c.mesh;
    m.position.set(c.x, c.y, c.z);
    m.rotation.set(c.roll, c.heading, c.pitch);
    for (const w of m.userData.wheels) w.wheel.rotation.z -= (c.speed / 0.45) * dt;
    const flash = Math.floor((t + c.phase) * 7) % 2 === 0;
    const { redMat, blueMat } = m.userData.siren;
    redMat.emissiveIntensity = flash ? 4 : 0.1;
    blueMat.emissiveIntensity = flash ? 0.1 : 4;
  }

  // Cops ram the player: each counted ram damages the arrest meter
  function ram(c, player) {
    const dx = c.x - player.x, dz = c.z - player.z;
    const cs = Math.cos(player.heading), sn = Math.sin(player.heading);
    const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
    const px = 3.9 - Math.abs(lx), pz = 1.95 - Math.abs(lz);
    if (px <= 0 || pz <= 0) return;
    // Push apart along the axis of least penetration, mostly moving the cop
    const ax = px < pz * 2 ? 1 : 0;
    const push = ax ? Math.sign(lx || 1) * px : Math.sign(lz || 1) * pz;
    const wx = ax ? cs : sn, wz = ax ? -sn : cs;
    c.x += wx * push * 0.7; c.z += wz * push * 0.7;
    player.x -= wx * push * 0.3; player.z -= wz * push * 0.3;
    if (S.hitCd <= 0) {
      S.hitCd = HIT_COOLDOWN;
      S.hits++;
      player.speed *= 0.8;
      c.speed *= 0.4;
      hud.flash();
      if (S.hits >= BUST_HITS) S.busted = true;
      render();
    }
  }

  function update(dt, t, player) {
    if (!world) return;
    S.hitCd = Math.max(0, S.hitCd - dt);
    S.wantedCd = Math.max(0, S.wantedCd - dt);

    if (S.wanted === 0) return;

    const desired = S.wanted;
    const maxSpeed = 30 + 2 * S.wanted;
    S.spawnCd -= dt;
    const live = cops.filter(c => c.active);
    if (live.length < desired && S.spawnCd <= 0 && !S.busted) {
      spawnCop(cops.find(c => !c.active), player);
      S.spawnCd = 1.2;
    }

    let nearest = Infinity;
    for (const c of cops) {
      if (!c.active) continue;
      if (S.busted) c.speed = Math.max(0, c.speed - 25 * dt);
      else chase(c, dt, player, maxSpeed);

      for (const o of cops) {
        if (o === c || !o.active) continue;
        const sx = c.x - o.x, sz = c.z - o.z, d = Math.hypot(sx, sz);
        if (d < 4.5 && d > 0.01) { c.x += sx / d * (4.5 - d) * 0.5; c.z += sz / d * (4.5 - d) * 0.5; }
      }
      if (!S.busted) ram(c, player);

      const dist = Math.hypot(c.x - player.x, c.z - player.z);
      nearest = Math.min(nearest, dist);
      if (dist > LOSE_DIST) spawnCop(c, player);
      place(c, dt, t);
    }

    // Evading: keep the nearest cop far away for long enough to shed a star
    S.evading = !S.busted && nearest > EVADE_DIST;
    if (S.evading) {
      S.evade += dt;
      if (S.evade >= EVADE_TIME) {
        S.evade = 0;
        S.wanted--;
        if (S.wanted === 0) { clear(); return; }
        const extra = cops.filter(c => c.active).sort((a, b) =>
          Math.hypot(b.x - player.x, b.z - player.z) - Math.hypot(a.x - player.x, a.z - player.z));
        for (let i = 0; i < extra.length - S.wanted; i++) { extra[i].active = false; extra[i].mesh.visible = false; }
        render();
      }
    } else if (nearest < EVADE_DIST - 20) {
      S.evade = 0;
    }
    hud.setEvade(S.evade / EVADE_TIME);
  }

  function reset(newWorld) {
    world = newWorld;
    clear();
  }

  return {
    reset, update, addWanted, setNight,
    get busted() { return S.busted; },
    get wanted() { return S.wanted; },
  };
}
