import * as THREE from 'three';

// The car faces local +X; its wheels and steering pivots are exposed on userData.wheels
export function buildCar(color = 0xd62828) {
  const car = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, metalness: 0.6, roughness: 0.3 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fd3ff, metalness: 0.9, roughness: 0.1 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x111111 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(4, 0.8, 1.9), bodyMat);
  body.position.y = 0.8;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2, 0.7, 1.7), glassMat);
  cabin.position.set(-0.2, 1.55, 0);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 1.7), bodyMat);
  roof.position.set(-0.2, 1.93, 0);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.15, 1.8), bodyMat);
  hood.position.set(1.4, 1.27, 0);
  [body, cabin, roof, hood].forEach(m => { m.castShadow = true; car.add(m); });

  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffcc, emissive: 0xffff99, emissiveIntensity: 2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 1.5 });
  for (const z of [-0.65, 0.65]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 0.4), headMat);
    head.position.set(2.0, 0.9, z);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 0.4), tailMat);
    tail.position.set(-2.0, 0.9, z);
    car.add(head, tail);
  }

  // Light beams are only visible at night; setNight(n) fades the glow and beams in for n in [0, 1]
  const beamGeo = new THREE.ConeGeometry(1.7, 16, 16, 1, true);
  beamGeo.translate(0, -8, 0);
  beamGeo.rotateZ(Math.PI / 2); // apex at the lamp, opening towards +X
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff3c4, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const beams = [];
  for (const z of [-0.65, 0.65]) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(2.05, 0.9, z);
    beam.rotation.z = -0.07;
    beam.visible = false;
    car.add(beam);
    beams.push(beam);
  }
  car.userData.setNight = n => {
    headMat.emissiveIntensity = 2 + n * 4;
    tailMat.emissiveIntensity = 1.5 + n * 1.5;
    beamMat.opacity = n * 0.07;
    beams.forEach(b => { b.visible = n > 0.01; });
  };

  const wheels = [];
  const tireGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.35, 24);
  const rimGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.37, 6);
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.9, roughness: 0.2 });
  for (const x of [-1.3, 1.3]) {
    for (const z of [-1.0, 1.0]) {
      const wheel = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, darkMat);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      tire.rotation.x = rim.rotation.x = Math.PI / 2;
      tire.castShadow = true;
      wheel.add(tire, rim);

      const pivot = new THREE.Group();
      pivot.position.set(x, 0.45, z);
      pivot.add(wheel);
      car.add(pivot);
      wheels.push({ wheel, pivot, front: x > 0 });
    }
  }
  car.userData.wheels = wheels;
  return car;
}
