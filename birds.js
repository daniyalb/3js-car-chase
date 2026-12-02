import * as THREE from 'three';

const FLOCKS = 6;
const SPAN = 500; // flocks wrap around the player within a SPAN x SPAN square

// Bird facing local +X, wingspan about 2.4 units
function buildBird(mat) {
  const bird = new THREE.Group();
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.9, 6), mat);
  body.rotation.z = -Math.PI / 2;
  bird.add(body);

  const wingGeo = new THREE.PlaneGeometry(0.7, 1.2);
  wingGeo.rotateX(-Math.PI / 2); // lay flat, span along z
  wingGeo.translate(0, 0, 0.6);  // pivot at the body
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    const wing = new THREE.Mesh(wingGeo, mat);
    wing.scale.z = side;
    pivot.add(wing);
    bird.add(pivot);
    wings.push({ pivot, side });
  }
  bird.userData.wings = wings;
  return bird;
}

// Flocks of flapping birds that glide over the terrain; heightAt(x, z) gives the ground height
export function createBirds(scene) {
  const mats = [
    new THREE.MeshLambertMaterial({ color: 0x2b2b30, side: THREE.DoubleSide }),
    new THREE.MeshLambertMaterial({ color: 0xf0f0f0, side: THREE.DoubleSide }),
    new THREE.MeshLambertMaterial({ color: 0x6b4a2f, side: THREE.DoubleSide }),
  ];
  const group = new THREE.Group();
  scene.add(group);

  const flocks = [];
  for (let i = 0; i < FLOCKS; i++) {
    const mat = mats[i % mats.length];
    const count = 4 + Math.floor(Math.random() * 4);
    const birds = [];
    for (let k = 0; k < count; k++) {
      const mesh = buildBird(mat);
      mesh.scale.setScalar(1.8);
      group.add(mesh);
      // V formation: alternating sides, trailing further back
      const row = Math.ceil(k / 2), side = k % 2 ? 1 : -1;
      birds.push({
        mesh, phase: Math.random() * 6.28,
        off: new THREE.Vector3(-row * 3.2 + (Math.random() - 0.5), (Math.random() - 0.5) * 1.5, side * row * 2.8),
      });
    }
    flocks.push({
      birds, x: (Math.random() - 0.5) * SPAN, z: (Math.random() - 0.5) * SPAN, y: 40,
      heading: Math.random() * Math.PI * 2, speed: 10 + Math.random() * 6,
      turn: Math.random() * 100, lift: 14 + Math.random() * 40,
    });
  }

  const wrap = v => ((v + SPAN * 1.5) % SPAN + SPAN) % SPAN - SPAN / 2;

  function update(dt, t, px, pz, heightAt) {
    for (const f of flocks) {
      f.heading += Math.sin(t * 0.15 + f.turn) * 0.12 * dt;
      f.x += Math.cos(f.heading) * f.speed * dt;
      f.z -= Math.sin(f.heading) * f.speed * dt;
      f.x = px + wrap(f.x - px);
      f.z = pz + wrap(f.z - pz);
      const targetY = Math.max(heightAt(f.x, f.z), 0) + f.lift;
      f.y += (targetY - f.y) * (1 - Math.exp(-0.8 * dt));

      const c = Math.cos(f.heading), s = Math.sin(f.heading);
      for (const b of f.birds) {
        const bob = Math.sin(t * 1.3 + b.phase) * 0.6;
        b.mesh.position.set(f.x + c * b.off.x + s * b.off.z, f.y + b.off.y + bob, f.z - s * b.off.x + c * b.off.z);
        b.mesh.rotation.y = f.heading;
        const flap = Math.sin(t * 9 + b.phase) * 0.7;
        for (const w of b.mesh.userData.wings) w.pivot.rotation.x = w.side * flap;
      }
    }
  }

  return { update, setVisible(v) { group.visible = v; } };
}
