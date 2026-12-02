import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, smoothstep, ROAD_HALF } from './world.js';

export const CHUNK = 80;
const RES = 40;
const STEP = CHUNK / RES;
const VIEW_RADIUS = 4;
const ROAD_TEX_PERIOD = 12; // world units of road per texture repeat

const col = hex => new THREE.Color(hex);
const PAL = {
  grassA: col('#4a8a37'), grassB: col('#6fae4c'), grassRock: col('#7b766b'),
  sandA: col('#e2bb73'), sandB: col('#d3a05a'), redA: col('#a9502d'), redB: col('#c9784a'),
  snowA: col('#f3f7fb'), snowB: col('#dbe6ee'), snowRock: col('#5d5c63'),
  beach: col('#d9c98c'), seabed: col('#51695f'),
};

function tinted(geo, hex, matrix) {
  const g = geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  const c = col(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
const at = (x, y, z, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));

function buildAssets() {
  const trunk = tinted(new THREE.CylinderGeometry(0.22, 0.34, 1.6, 6), '#5b3d22', at(0, 0.8, 0));
  const cone = (r, h, y, hex) => tinted(new THREE.ConeGeometry(r, h, 7), hex, at(0, y, 0));

  const pine = mergeGeometries([
    trunk, cone(1.7, 2.6, 2.4, '#2c6838'), cone(1.3, 2.3, 3.8, '#32753f'), cone(0.85, 1.9, 5.1, '#3a8247'),
  ]);
  const snowPine = mergeGeometries([
    trunk, cone(1.7, 2.6, 2.4, '#4a7a62'), cone(1.3, 2.3, 3.8, '#e4eef2'), cone(0.85, 1.9, 5.1, '#f5f9fb'),
  ]);
  const sphere = new THREE.SphereGeometry(1, 8, 6);
  const oak = mergeGeometries([
    trunk,
    tinted(sphere, '#4c9a3d', at(0, 3.0, 0, 1.9, 1.5, 1.9)),
    tinted(sphere, '#5fae4a', at(0.7, 3.7, 0.4, 1.2, 1.0, 1.2)),
    tinted(sphere, '#448c37', at(-0.7, 2.6, -0.5, 1.2, 1.0, 1.2)),
  ]);
  const cyl = (r, h, x, y, z, rz = 0) => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(1, 1, 1));
    return tinted(new THREE.CylinderGeometry(r, r, h, 7), '#3f7d3a', m);
  };
  const cactus = mergeGeometries([
    cyl(0.4, 3.4, 0, 1.7, 0),
    cyl(0.22, 1.0, -0.75, 1.6, 0, Math.PI / 2), cyl(0.22, 1.1, -1.2, 2.2, 0),
    cyl(0.22, 0.9, 0.7, 2.0, 0, Math.PI / 2), cyl(0.22, 0.9, 1.1, 2.5, 0),
  ]);
  return { pine, snowPine, oak, cactus, rock: new THREE.IcosahedronGeometry(1, 0) };
}

function makeRoadTexture(maxAniso) {
  const W = 512, H = 256, size = ROAD_HALF * 2;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const px = u => (0.5 + u / size) * W;
  const wpx = w => (w / size) * W;

  g.fillStyle = '#35363b';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) {
    const v = 40 + Math.random() * 40;
    g.fillStyle = `rgba(${v},${v},${v + 4},0.35)`;
    g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }
  // Darker tire tracks in each lane
  g.fillStyle = 'rgba(0,0,0,0.12)';
  for (const lane of [-5.6, -1.9, 1.9, 5.6]) {
    for (const o of [-0.8, 0.8]) g.fillRect(px(lane + o) - wpx(0.45), 0, wpx(0.9), H);
  }
  const line = (u, w, color, y0 = 0, y1 = H) => { g.fillStyle = color; g.fillRect(px(u) - wpx(w) / 2, y0, wpx(w), y1 - y0); };
  line(-7.5, 0.22, '#f1f1f1'); line(7.5, 0.22, '#f1f1f1');
  line(-0.22, 0.14, '#e8b923'); line(0.22, 0.14, '#e8b923');
  const dashEnd = (3 / ROAD_TEX_PERIOD) * H;
  line(-3.75, 0.16, '#f1f1f1', 0, dashEnd); line(3.75, 0.16, '#f1f1f1', 0, dashEnd);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createChunks(scene, renderer, initialWorld) {
  let world = initialWorld;
  const assets = buildAssets();
  const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  const rockMat = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true });
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  const roadMat = new THREE.MeshStandardMaterial({
    map: makeRoadTexture(Math.min(8, renderer.capabilities.getMaxAnisotropy())), roughness: 0.85,
  });
  const postMat = new THREE.MeshStandardMaterial({ roughness: 0.6 });

  const terrain = new Map();
  const roads = new Map();
  const w = { s: 0, g: 0, d: 0 };
  const tmpA = new THREE.Color(), tmpB = new THREE.Color(), tmpC = new THREE.Color(), tmpOut = new THREE.Color();
  const dummy = new THREE.Object3D();

  function terrainColor(x, z, h, ny, out) {
    world.weights(x, z, w);
    const slope = 1 - ny;
    const t = world.noiseV(x * 0.05, z * 0.05) * 0.5 + 0.5;
    out.setRGB(0, 0, 0);

    if (w.g > 0.001) {
      tmpA.copy(PAL.grassA).lerp(PAL.grassB, t);
      tmpA.lerp(PAL.grassRock, Math.max(smoothstep(0.1, 0.28, slope), smoothstep(34, 50, h)));
      out.r += tmpA.r * w.g; out.g += tmpA.g * w.g; out.b += tmpA.b * w.g;
    }
    if (w.d > 0.001) {
      tmpB.copy(PAL.sandA).lerp(PAL.sandB, t);
      tmpC.copy(PAL.redA).lerp(PAL.redB, 0.5 + 0.5 * Math.sin(h * 1.5));
      tmpB.lerp(tmpC, smoothstep(0.12, 0.3, slope));
      out.r += tmpB.r * w.d; out.g += tmpB.g * w.d; out.b += tmpB.b * w.d;
    }
    if (w.s > 0.001) {
      tmpC.copy(PAL.snowA).lerp(PAL.snowB, t * 0.6);
      tmpC.lerp(PAL.snowRock, smoothstep(0.38, 0.62, slope));
      out.r += tmpC.r * w.s; out.g += tmpC.g * w.s; out.b += tmpC.b * w.s;
    }
    out.lerp(PAL.beach, 1 - smoothstep(0.6, 1.6, h));
    out.lerp(PAL.seabed, smoothstep(0.2, -1.5, h));
    return out;
  }

  function buildVegetation(group, cx, cz, x0, z0) {
    const rand = mulberry32(world.seed ^ Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663));
    const lists = { pine: [], snowPine: [], oak: [], cactus: [], rock: [] };
    const minRoadDist = ROAD_HALF * 1.3 + 8;

    for (let n = 0; n < 170; n++) {
      const x = x0 + rand() * CHUNK, z = z0 + rand() * CHUNK;
      const r1 = rand(), r2 = rand(), r3 = rand();
      if (Math.abs(x - world.roadX(z)) < minRoadDist) continue;
      const h = world.height(x, z);
      if (h < 1.5) continue;
      const slope = Math.hypot(world.height(x + 2, z) - h, world.height(x, z + 2) - h) / 2;
      world.weights(x, z, w);
      const forest = smoothstep(-0.2, 0.35, world.forest(x, z));
      const rot = rand() * Math.PI * 2;
      const scale = 0.8 + rand() * 0.9;

      if (slope > 0.45 && r1 < 0.2) {
        lists.rock.push([x, h, z, rot, 0.7 + r2 * 1.3, slope > 1 ? 0.45 : 0.3 + r3 * 0.2]);
      } else if (slope > 0.5) {
        continue;
      } else if (w.g >= w.s && w.g >= w.d) {
        if (h < 40 && r1 < 0.12 + 0.75 * forest) lists[r2 < 0.5 ? 'pine' : 'oak'].push([x, h, z, rot, scale]);
        else if (r1 > 0.97) lists.rock.push([x, h, z, rot, 0.6 + r2, 0.5]);
      } else if (w.s > w.d) {
        if (h < 70 && r1 < 0.45 * forest) lists.snowPine.push([x, h, z, rot, scale]);
        else if (r1 > 0.97) lists.rock.push([x, h, z, rot, 0.6 + r2, 0.5]);
      } else if (r1 < 0.07) lists.cactus.push([x, h, z, rot, scale]);
      else if (r1 > 0.96) lists.rock.push([x, h, z, rot, 0.5 + r2 * 1.2, 0.5]);
    }

    for (const [type, items] of Object.entries(lists)) {
      if (!items.length) continue;
      const isRock = type === 'rock';
      const mesh = new THREE.InstancedMesh(assets[type], isRock ? rockMat : treeMat, items.length);
      items.forEach(([x, y, z, rot, s, flat], i) => {
        dummy.position.set(x, isRock ? y + s * flat * 0.3 : y - 0.1, z);
        dummy.rotation.set(0, rot, 0);
        dummy.scale.set(s, isRock ? s * flat * 2 : s, s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        if (isRock) {
          world.weights(x, z, w);
          mesh.setColorAt(i, tmpOut.set(w.d > 0.5 ? '#9a7b55' : w.s > 0.5 ? '#6d6e75' : '#85827a').offsetHSL(0, 0, (r(i) - 0.5) * 0.1));
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  const r = i => ((i * 9301 + 49297) % 233280) / 233280;

  function buildTerrain(cx, cz) {
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    const M = RES + 3;
    const H = new Float32Array(M * M);
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < M; i++) H[j * M + i] = world.height(x0 + (i - 1) * STEP, z0 + (j - 1) * STEP);
    }

    const V = RES + 1;
    const pos = new Float32Array(V * V * 3), nor = new Float32Array(V * V * 3), colr = new Float32Array(V * V * 3);
    for (let j = 0; j < V; j++) {
      for (let i = 0; i < V; i++) {
        const k = j * V + i;
        const h = H[(j + 1) * M + i + 1];
        let nx = (H[(j + 1) * M + i] - H[(j + 1) * M + i + 2]) / (2 * STEP);
        let nz = (H[j * M + i + 1] - H[(j + 2) * M + i + 1]) / (2 * STEP);
        const len = Math.hypot(nx, 1, nz);
        nx /= len; nz /= len;
        pos[k * 3] = i * STEP; pos[k * 3 + 1] = h; pos[k * 3 + 2] = j * STEP;
        nor[k * 3] = nx; nor[k * 3 + 1] = 1 / len; nor[k * 3 + 2] = nz;
        terrainColor(x0 + i * STEP, z0 + j * STEP, h, 1 / len, tmpOut);
        colr[k * 3] = tmpOut.r; colr[k * 3 + 1] = tmpOut.g; colr[k * 3 + 2] = tmpOut.b;
      }
    }
    const idx = new Uint32Array(RES * RES * 6);
    let p = 0;
    for (let j = 0; j < RES; j++) {
      for (let i = 0; i < RES; i++) {
        const a = j * V + i;
        idx[p++] = a; idx[p++] = a + V; idx[p++] = a + 1;
        idx[p++] = a + 1; idx[p++] = a + V; idx[p++] = a + V + 1;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();

    const group = new THREE.Group();
    group.position.set(x0, 0, z0);
    const mesh = new THREE.Mesh(geo, terrainMat);
    mesh.receiveShadow = true;
    group.add(mesh);
    // Vegetation uses world coordinates, so it lives in a child group offset back to the origin
    const veg = new THREE.Group();
    veg.position.set(-x0, 0, -z0);
    buildVegetation(veg, cx, cz, x0, z0);
    group.add(veg);
    scene.add(group);
    return group;
  }

  function buildRoad(cz) {
    const z0 = cz * CHUNK;
    const rows = CHUNK / STEP + 1;
    const pos = new Float32Array(rows * 2 * 3), uv = new Float32Array(rows * 2 * 2);
    for (let j = 0; j < rows; j++) {
      const z = z0 + j * STEP;
      const cxr = world.roadX(z), hw = world.roadHalfAt(z), y = world.roadH(z) + 0.06;
      pos.set([cxr - hw, y, z, cxr + hw, y, z], j * 6);
      uv.set([0, z / ROAD_TEX_PERIOD, 1, z / ROAD_TEX_PERIOD], j * 4);
    }
    const idx = [];
    for (let j = 0; j < rows - 1; j++) {
      const a = j * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const road = new THREE.Mesh(geo, roadMat);
    road.receiveShadow = true;

    const group = new THREE.Group();
    group.add(road);

    // Roadside delineator posts: white on the right edge, amber on the left
    const spacing = 24;
    const first = Math.ceil(z0 / spacing) * spacing;
    const posts = [];
    for (let z = first; z < z0 + CHUNK; z += spacing) posts.push(z);
    if (posts.length) {
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 1, 0.14), postMat, posts.length * 2);
      posts.forEach((z, i) => {
        const hw = world.roadHalfAt(z) + 0.8, cxr = world.roadX(z), y = world.roadH(z);
        [[-hw, '#f2a62b'], [hw, '#f5f5f5']].forEach(([off, color], s) => {
          dummy.position.set(cxr + off, y + 0.5, z);
          dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          mesh.setMatrixAt(i * 2 + s, dummy.matrix);
          mesh.setColorAt(i * 2 + s, tmpOut.set(color));
        });
      });
      mesh.computeBoundingSphere();
      mesh.castShadow = true;
      group.add(mesh);
    }
    scene.add(group);
    return group;
  }

  function dispose(group) {
    scene.remove(group);
    group.traverse(o => {
      if (o.isInstancedMesh) o.dispose(); // shared geometries are kept
      else if (o.isMesh) o.geometry.dispose();
    });
  }

  function disposeAll() {
    for (const m of [terrain, roads]) { m.forEach(dispose); m.clear(); }
  }

  // Builds missing chunks near (px, pz), nearest first, within a time budget; removes far ones
  function update(px, pz, budgetMs = 6) {
    const ccx = Math.floor(px / CHUNK), ccz = Math.floor(pz / CHUNK);
    const start = performance.now();

    for (let dz = -VIEW_RADIUS; dz <= VIEW_RADIUS; dz++) {
      if (!roads.has(ccz + dz)) roads.set(ccz + dz, buildRoad(ccz + dz));
    }
    const missing = [];
    for (let dz = -VIEW_RADIUS; dz <= VIEW_RADIUS; dz++) {
      for (let dx = -VIEW_RADIUS; dx <= VIEW_RADIUS; dx++) {
        const d = dx * dx + dz * dz;
        if (d > VIEW_RADIUS * VIEW_RADIUS + 2) continue;
        const key = `${ccx + dx},${ccz + dz}`;
        if (!terrain.has(key)) missing.push({ key, cx: ccx + dx, cz: ccz + dz, d });
      }
    }
    missing.sort((a, b) => a.d - b.d);
    for (const m of missing) {
      if (performance.now() - start > budgetMs) break;
      terrain.set(m.key, buildTerrain(m.cx, m.cz));
    }

    for (const [key, g] of terrain) {
      const [cx, cz] = key.split(',').map(Number);
      if (Math.abs(cx - ccx) > VIEW_RADIUS + 1 || Math.abs(cz - ccz) > VIEW_RADIUS + 1) { dispose(g); terrain.delete(key); }
    }
    for (const [cz, g] of roads) {
      if (Math.abs(cz - ccz) > VIEW_RADIUS + 1) { dispose(g); roads.delete(cz); }
    }
  }

  return {
    update,
    setWorld(newWorld) { disposeAll(); world = newWorld; },
  };
}
