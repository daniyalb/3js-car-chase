import * as THREE from 'three';
import { buildCar } from './car.js';

// Lane centres relative to the road centre; positive lanes travel towards -z (same as the player's start), negative towards +z
const LANES = [-5.6, -1.9, 1.9, 5.6];
const COUNT = 18;
const RANGE = 320;        // cars live within +-RANGE of the player along z
const MIN_GAP = 40;       // minimum spawn spacing within a lane
const CAR_LEN = 4.2;
const LAUNCH_SPEED = 6;   // relative impact speed (m/s) above which a car is sent flying instead of nudged
const GRAVITY = 28;
const WRECK_TIME = 7;     // seconds a launched car lingers before it is recycled
const COLORS = [0x2a6fdb, 0xf2f2f2, 0x1d1d1f, 0xe8b923, 0x2e9e5b, 0x8e8e93, 0xff7a1a, 0x7b3fc4, 0x00a8a8];

const rand = (a, b) => a + Math.random() * (b - a);

export function createTraffic(scene) {
  let world = null;
  const cars = [];

  for (let i = 0; i < COUNT; i++) {
    const mesh = buildCar(COLORS[i % COLORS.length]);
    mesh.rotation.order = 'YZX';
    mesh.visible = false;
    scene.add(mesh);
    cars.push({ mesh, lane: 0, dir: -1, z: 0, speed: 0, desired: 0, active: false, flying: false });
  }

  // A few real spotlights are handed to the cars nearest the player so their headlights light the road
  const lamps = [];
  for (let i = 0; i < 4; i++) {
    const lamp = new THREE.SpotLight(0xfff0c8, 0, 90, 0.5, 0.6, 2);
    scene.add(lamp, lamp.target);
    lamps.push(lamp);
  }
  let night = 0;

  function setNight(n) {
    night = n;
    cars.forEach(c => c.mesh.userData.setNight(n));
    if (n < 0.01) lamps.forEach(l => { l.intensity = 0; });
  }

  function assignLamps(player) {
    if (night < 0.01) return;
    const near = cars.filter(c => c.active)
      .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z));
    lamps.forEach((lamp, i) => {
      const c = near[i];
      if (!c) { lamp.intensity = 0; return; }
      const h = c.mesh.rotation.y, cos = Math.cos(h), sin = Math.sin(h);
      lamp.position.set(c.x + cos * 2, c.mesh.position.y + 0.9, c.z - sin * 2);
      lamp.target.position.set(c.x + cos * 16, c.mesh.position.y - 0.3, c.z - sin * 16);
      lamp.intensity = 1200 * night;
    });
  }

  function launch(c, player) {
    const pvx = Math.cos(player.heading) * player.speed, pvz = -Math.sin(player.heading) * player.speed;
    const rx = pvx, rz = pvz - c.dir * c.speed;
    const rel = Math.hypot(rx, rz);
    const k = 1.15;
    c.vel = c.vel || new THREE.Vector3();
    c.vel.set(
      Math.min(60, Math.max(-60, rx * k + Math.sign(c.x - player.x) * (3 + rel * 0.15))),
      5 + Math.min(rel, 50) * 0.3,
      Math.min(60, Math.max(-60, rz * k))
    );
    const spin = Math.min(rel, 40) * 0.18;
    c.spin = c.spin || new THREE.Vector3();
    c.spin.set(rand(-spin, spin), rand(-spin, spin) * 0.6, rand(-spin, spin));
    c.active = false;
    c.flying = true;
    c.age = 0;
    c.mesh.rotation.order = 'XYZ';
    c.mesh.position.y = Math.max(c.mesh.position.y, world.height(c.x, c.z) + 1);
  }

  function updateFlying(c, dt) {
    const m = c.mesh;
    c.age += dt;
    c.vel.y -= GRAVITY * dt;
    m.position.addScaledVector(c.vel, dt);
    m.rotation.x += c.spin.x * dt;
    m.rotation.y += c.spin.y * dt;
    m.rotation.z += c.spin.z * dt;

    const ground = world.height(m.position.x, m.position.z) + 1;
    if (m.position.y < ground) {
      m.position.y = ground;
      if (c.vel.y < 0) c.vel.y = -c.vel.y * 0.35;
      if (c.vel.y < 2) c.vel.y = 0;
      const f = Math.exp(-2.5 * dt);
      c.vel.x *= f; c.vel.z *= f;
      c.spin.multiplyScalar(Math.exp(-3 * dt));
    }
    for (const w of m.userData.wheels) w.wheel.rotation.z += c.spin.length() * 0.5 * dt;

    const left = WRECK_TIME - c.age;
    if (left < 0.6) m.scale.setScalar(Math.max(0.001, left / 0.6));
    return left > 0;
  }

  function laneFree(lane, z, self) {
    return cars.every(c => c === self || !c.active || c.lane !== lane || Math.abs(c.z - z) > MIN_GAP);
  }

  // Places a car in a random lane within [zMin, zMax]; stays inactive if no free slot is found
  function spawn(c, zMin, zMax, avoidZ) {
    c.active = false;
    c.mesh.visible = false;
    for (let attempt = 0; attempt < 12; attempt++) {
      const lane = LANES[Math.floor(Math.random() * LANES.length)];
      const z = rand(zMin, zMax);
      if (!laneFree(lane, z, c)) continue;
      if (avoidZ !== undefined && lane === LANES[3] && Math.abs(z - avoidZ) < 40) continue;
      c.lane = lane;
      c.dir = lane > 0 ? -1 : 1;
      c.z = z;
      c.desired = (Math.abs(lane) < 3 ? rand(20, 30) : rand(14, 24));
      c.speed = c.desired;
      c.active = true;
      c.mesh.visible = true;
      place(c, 0);
      return;
    }
  }

  function reset(newWorld, playerZ) {
    world = newWorld;
    cars.forEach(c => {
      c.active = false;
      c.flying = false;
      c.mesh.scale.setScalar(1);
      c.mesh.rotation.order = 'YZX';
    });
    cars.forEach(c => spawn(c, playerZ - RANGE, playerZ + RANGE, playerZ));
  }

  function place(c, dt) {
    const z = c.z;
    const x = world.roadX(z) + c.lane;
    const y = world.roadH(z) + 0.06;
    const slopeZ = (world.roadH(z + 2) - world.roadH(z - 2)) / 4;
    const roadSlope = world.roadSlope(z);
    const m = c.mesh;
    m.position.set(x, y, z);
    m.rotation.y = c.dir < 0 ? Math.atan2(1, -roadSlope) : Math.atan2(-1, roadSlope);
    m.rotation.z = Math.atan(slopeZ * c.dir);
    m.rotation.x = 0;
    for (const w of m.userData.wheels) w.wheel.rotation.z -= (c.speed / 0.45) * dt;
    c.x = x;
  }

  function update(dt, player) {
    if (!world) return;
    const pvz = -Math.sin(player.heading) * player.speed;

    for (const c of cars) {
      if (c.flying) {
        if (!updateFlying(c, dt)) {
          c.flying = false;
          c.mesh.scale.setScalar(1);
          c.mesh.rotation.order = 'YZX';
          const side = Math.random() < 0.5 ? 1 : -1;
          spawn(c, player.z + side * (RANGE - 40), player.z + side * RANGE);
        }
        continue;
      }
      if (!c.active) continue;

      // Car following: limit speed to what keeps a safe gap to whatever is ahead in the lane
      let allowed = c.desired;
      const consider = (gap, leadSpeed) => {
        if (gap < 40) allowed = Math.min(allowed, Math.max(0, leadSpeed + (gap - 10) * 0.8));
      };
      for (const o of cars) {
        if (o === c || !o.active || o.lane !== c.lane) continue;
        const ahead = (o.z - c.z) * c.dir;
        if (ahead > 0) consider(ahead - CAR_LEN, o.speed);
      }
      if (Math.abs(c.x - player.x) < 2.6) {
        const ahead = (player.z - c.z) * c.dir;
        if (ahead > 0) consider(ahead - CAR_LEN, Math.max(0, pvz * c.dir));
      }

      const rate = c.speed > allowed ? 22 : 5;
      const d = rate * dt;
      c.speed += Math.max(-d, Math.min(d, allowed - c.speed));
      c.z += c.dir * c.speed * dt;

      // Wrap cars that leave the window around the player to the opposite edge
      if (c.z > player.z + RANGE) spawn(c, player.z - RANGE, player.z - RANGE + 40);
      else if (c.z < player.z - RANGE) spawn(c, player.z + RANGE - 40, player.z + RANGE);
      if (c.active) place(c, dt);
    }

    // Retry cars that failed to find a free slot
    for (const c of cars) {
      if (!c.active && !c.flying) spawn(c, player.z - RANGE, player.z + RANGE, player.z);
    }

    assignLamps(player);
    return collide(player);
  }

  // Axis-aligned push-out of the player from any car it overlaps; returns true if anything was hit
  function collide(player) {
    let hit = false;
    for (const c of cars) {
      if (!c.active) continue;
      const dx = player.x - c.x, dz = player.z - c.z;
      const px = 1.95 - Math.abs(dx), pz = 4.1 - Math.abs(dz);
      if (px <= 0 || pz <= 0) continue;
      hit = true;
      const rel = Math.hypot(Math.cos(player.heading) * player.speed, -Math.sin(player.heading) * player.speed - c.dir * c.speed);
      if (rel > LAUNCH_SPEED) {
        launch(c, player);
        player.speed *= 0.8;
        continue;
      }
      if (pz / 4.1 < px / 1.95) player.z += Math.sign(dz) * pz;
      else player.x += Math.sign(dx) * px;
      player.speed *= 0.5;
      c.speed = Math.max(0, c.speed - 3);
    }
    return hit;
  }

  return { reset, update, setNight };
}
