import * as THREE from 'three';

/**
 * Oriental Lily (Lilium orientalis) Tepal Geometry
 * Sculpted trumpet-to-recurved star silhouette with wavy margins, central nectar groove,
 * and morph targets (0 = tight striped bud, 1 = sweeping recurved open star).
 */
export function createLilyTepalGeometry(isOuter: boolean): THREE.BufferGeometry {
  const segU = 12;
  const segV = 18;
  const cols = segU + 1;
  const rows = segV + 1;
  const sideVerts = cols * rows;
  const totalVerts = sideVerts * 2;

  const restPos = new Float32Array(totalVerts * 3);
  const budDelta = new Float32Array(totalVerts * 3);
  const openDelta = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const coords = new Float32Array(totalVerts * 2);

  const length = isOuter ? 0.56 : 0.54;
  const maxW = isOuter ? 0.145 : 0.175;

  const evalPoint = (u: number, v: number, bloom: number, out: THREE.Vector3) => {
    const b = THREE.MathUtils.clamp(bloom, 0, 1);
    const absU = Math.abs(u);
    // Lanceolate lily tepal narrowing cleanly into pointed tip
    const widthEnv = Math.sin(Math.pow(v, 0.65) * Math.PI) * (1.0 - Math.pow(v, 3.5) * 0.32);
    const halfW = maxW * widthEnv;

    // Gentle wavy ruffled margin along outer half
    const marginRuffle =
      Math.sin(v * Math.PI * 6.0) * 0.011 * THREE.MathUtils.smoothstep(absU, 0.35, 1.0) * THREE.MathUtils.smoothstep(v, 0.2, 0.92);

    // Central nectary furrow + lateral keel convexity
    const keel = -0.016 * Math.exp(-Math.pow(u * 2.8, 2.0)) * Math.sin(v * Math.PI);

    // Trumpet sweep + recurved outer tip
    const baseTilt = THREE.MathUtils.lerp(0.14, isOuter ? 0.88 : 0.8, b);
    const flareOut = THREE.MathUtils.lerp(0.03, 0.32, b) * Math.pow(v, 1.75);
    const tipRecurve = THREE.MathUtils.lerp(0.0, 0.14, b) * Math.pow(THREE.MathUtils.smoothstep(v, 0.55, 1.0), 1.6);

    const ly = v * length - tipRecurve * 0.65;
    const lz = flareOut + tipRecurve + keel + marginRuffle;
    const lx = u * halfW;

    const c = Math.cos(baseTilt);
    const s = Math.sin(baseTilt);
    return out.set(lx, ly * c - lz * s, ly * s + lz * c);
  };

  const pMid = new THREE.Vector3();
  const pBud = new THREE.Vector3();
  const pOpen = new THREE.Vector3();
  const pU = new THREE.Vector3();
  const pV = new THREE.Vector3();
  const nVec = new THREE.Vector3();

  const evalNormal = (u: number, v: number, bloom: number, out: THREE.Vector3) => {
    const eps = 0.02;
    evalPoint(u, v, bloom, pMid);
    evalPoint(Math.min(1, u + eps), v, bloom, pU);
    evalPoint(u, Math.min(1, v + eps), bloom, pV);
    if (u + eps > 1) {
      evalPoint(u - eps, v, bloom, pU);
      pU.subVectors(pMid, pU);
    } else {
      pU.sub(pMid);
    }
    if (v + eps > 1) {
      evalPoint(u, v - eps, bloom, pV);
      pV.subVectors(pMid, pV);
    } else {
      pV.sub(pMid);
    }
    return out.crossVectors(pU, pV).normalize();
  };

  for (let side = 0; side < 2; side++) {
    const sign = side === 0 ? 1 : -1;
    const offset = side * sideVerts;
    for (let r = 0; r < rows; r++) {
      const v = r / segV;
      for (let c = 0; c < cols; c++) {
        const u = (c / segU) * 2 - 1;
        const idx = offset + r * cols + c;
        const i3 = idx * 3;
        const i2 = idx * 2;
        const edgeFade = Math.sin(THREE.MathUtils.clamp((1 - Math.abs(u)) * 1.15, 0, 1) * Math.PI * 0.5);
        const thick = 0.0026 * (0.25 + 0.75 * edgeFade) * (1 - v * 0.55);

        evalPoint(u, v, 0.52, pMid);
        evalNormal(u, v, 0.52, nVec);
        restPos[i3] = pMid.x + nVec.x * sign * thick;
        restPos[i3 + 1] = pMid.y + nVec.y * sign * thick;
        restPos[i3 + 2] = pMid.z + nVec.z * sign * thick;

        evalPoint(u, v, 0.0, pBud);
        evalNormal(u, v, 0.0, nVec);
        budDelta[i3] = pBud.x + nVec.x * sign * thick - restPos[i3];
        budDelta[i3 + 1] = pBud.y + nVec.y * sign * thick - restPos[i3 + 1];
        budDelta[i3 + 2] = pBud.z + nVec.z * sign * thick - restPos[i3 + 2];

        evalPoint(u, v, 1.0, pOpen);
        evalNormal(u, v, 1.0, nVec);
        openDelta[i3] = pOpen.x + nVec.x * sign * thick - restPos[i3];
        openDelta[i3 + 1] = pOpen.y + nVec.y * sign * thick - restPos[i3 + 1];
        openDelta[i3 + 2] = pOpen.z + nVec.z * sign * thick - restPos[i3 + 2];

        uvs[i2] = c / segU;
        uvs[i2 + 1] = v;
        coords[i2] = u;
        coords[i2 + 1] = v;
      }
    }
  }

  const indices: number[] = [];
  for (let r = 0; r < segV; r++) {
    for (let c = 0; c < segU; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, b, d, b, e, d);

      const a2 = sideVerts + a;
      const b2 = sideVerts + b;
      const d2 = sideVerts + d;
      const e2 = sideVerts + e;
      indices.push(a2, d2, b2, b2, d2, e2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(restPos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aTepalCoord', new THREE.BufferAttribute(coords, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.morphAttributes.position = [
    new THREE.BufferAttribute(budDelta, 3),
    new THREE.BufferAttribute(openDelta, 3),
  ];
  geo.morphTargetsRelative = true;
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Cherry Blossom (Prunus serrulata) Notched Sakura Petal Geometry with morph targets.
 */
export function createCherryPetalGeometry(length = 0.135, width = 0.11): THREE.BufferGeometry {
  const segU = 8;
  const segV = 10;
  const cols = segU + 1;
  const rows = segV + 1;
  const totalVerts = cols * rows;

  const restPos = new Float32Array(totalVerts * 3);
  const budDelta = new Float32Array(totalVerts * 3);
  const openDelta = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const coords = new Float32Array(totalVerts * 2);

  const evalSakura = (u: number, v: number, bloom: number, out: THREE.Vector3) => {
    const absU = Math.abs(u);
    const widthEnv = Math.sin(Math.pow(v, 0.58) * Math.PI * 0.88);
    // Signature sakura apical V-notch at center tip
    const sakuraNotch = 1.0 - Math.exp(-Math.pow(absU * 5.0, 2.0)) * THREE.MathUtils.smoothstep(v, 0.72, 1.0) * 0.15;
    const halfW = width * 0.5 * widthEnv;
    const tilt = THREE.MathUtils.lerp(0.28, 1.18, bloom);
    const cup = -0.018 * (1 - u * u) * Math.sin(v * Math.PI);

    const lx = u * halfW;
    const ly = v * length * sakuraNotch;
    const lz = cup + Math.pow(v, 2.0) * 0.018 * bloom;

    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    return out.set(lx, ly * c - lz * s, ly * s + lz * c);
  };

  const p = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pO = new THREE.Vector3();

  for (let r = 0; r < rows; r++) {
    const v = r / segV;
    for (let c = 0; c < cols; c++) {
      const u = (c / segU) * 2 - 1;
      const idx = r * cols + c;
      const i3 = idx * 3;
      const i2 = idx * 2;

      evalSakura(u, v, 0.52, p);
      restPos[i3] = p.x;
      restPos[i3 + 1] = p.y;
      restPos[i3 + 2] = p.z;

      evalSakura(u, v, 0.0, pB);
      budDelta[i3] = pB.x - p.x;
      budDelta[i3 + 1] = pB.y - p.y;
      budDelta[i3 + 2] = pB.z - p.z;

      evalSakura(u, v, 1.0, pO);
      openDelta[i3] = pO.x - p.x;
      openDelta[i3 + 1] = pO.y - p.y;
      openDelta[i3 + 2] = pO.z - p.z;

      uvs[i2] = c / segU;
      uvs[i2 + 1] = v;
      coords[i2] = u;
      coords[i2 + 1] = v;
    }
  }

  const indices: number[] = [];
  for (let r = 0; r < segV; r++) {
    for (let c = 0; c < segU; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, b, d, b, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(restPos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aTepalCoord', new THREE.BufferAttribute(coords, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.morphAttributes.position = [
    new THREE.BufferAttribute(budDelta, 3),
    new THREE.BufferAttribute(openDelta, 3),
  ];
  geo.morphTargetsRelative = true;
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Baby's Breath (Gypsophila paniculata) 5-petal star micro-floret geometry for InstancedMesh.
 */
export function createBabysBreathFloretGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  for (let p = 0; p < 5; p++) {
    const angle = (p / 5) * Math.PI * 2;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const perpX = -sinA;
    const perpZ = cosA;

    const rInner = 0.005;
    const rMid = 0.019;
    const rTip = 0.032;
    const wMid = 0.012;
    const yTilt = 0.014;

    const pts = [
      [cosA * rInner, 0, sinA * rInner],
      [cosA * rMid + perpX * wMid, yTilt * 0.65, sinA * rMid + perpZ * wMid],
      [cosA * rTip, yTilt, sinA * rTip],
      [cosA * rMid - perpX * wMid, yTilt * 0.65, sinA * rMid - perpZ * wMid],
    ];

    for (const pt of pts) {
      positions.push(pt[0], pt[1], pt[2]);
      normals.push(0, 1, 0);
    }

    indices.push(vertOffset, vertOffset + 1, vertOffset + 2, vertOffset, vertOffset + 2, vertOffset + 3);
    vertOffset += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates delicate branching panicle pedicels connecting Baby's Breath florets
 * smoothly back down to the woody panicle stem so florets never look detached.
 */
export function createBabysBreathPedicelGeometry(
  floretOffsets: THREE.Vector3[],
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  const branchHub = new THREE.Vector3(0, -0.26, 0);
  const mid = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < floretOffsets.length; i++) {
    const tip = floretOffsets[i];
    // Intermediate fork point along panicle spray
    mid.set(tip.x * 0.42, tip.y - 0.14 - (i % 3) * 0.03, tip.z * 0.42);
    const segments: Array<[THREE.Vector3, THREE.Vector3, number, number]> = [
      [branchHub, mid, 0.0042, 0.0026],
      [mid, tip, 0.0026, 0.0016],
    ];

    for (const [p0, p1, r0, r1] of segments) {
      dir.subVectors(p1, p0).normalize();
      side.crossVectors(dir, up);
      if (side.lengthSq() < 0.0001) side.set(1, 0, 0);
      side.normalize();
      const ortho = new THREE.Vector3().crossVectors(dir, side).normalize();

      const ringSides = 4;
      for (let k = 0; k < ringSides; k++) {
        const a = (k / ringSides) * Math.PI * 2;
        const nx = Math.cos(a) * side.x + Math.sin(a) * ortho.x;
        const ny = Math.cos(a) * side.y + Math.sin(a) * ortho.y;
        const nz = Math.cos(a) * side.z + Math.sin(a) * ortho.z;

        positions.push(p0.x + nx * r0, p0.y + ny * r0, p0.z + nz * r0);
        normals.push(nx, ny, nz);

        positions.push(p1.x + nx * r1, p1.y + ny * r1, p1.z + nz * r1);
        normals.push(nx, ny, nz);
      }

      for (let k = 0; k < ringSides; k++) {
        const kNext = (k + 1) % ringSides;
        const a0 = vertOffset + k * 2;
        const a1 = a0 + 1;
        const b0 = vertOffset + kNext * 2;
        const b1 = b0 + 1;
        indices.push(a0, a1, b0, b0, a1, b1);
      }
      vertOffset += ringSides * 2;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Delicate curved falling petal geometry for atmospheric drifting rose/sakura petals.
 */
export function createFallingPetalGeometry(): THREE.BufferGeometry {
  const segU = 5;
  const segV = 6;
  const cols = segU + 1;
  const rows = segV + 1;
  const pos = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);

  for (let r = 0; r < rows; r++) {
    const v = r / segV;
    const width = 0.042 * Math.sin(Math.pow(v, 0.68) * Math.PI);
    const y = (v - 0.5) * 0.088;
    const curl = Math.pow(v - 0.4, 2.0) * 0.018;
    for (let c = 0; c < cols; c++) {
      const u = (c / segU) * 2 - 1;
      const idx = r * cols + c;
      pos[idx * 3] = u * width;
      pos[idx * 3 + 1] = curl - u * u * 0.01;
      pos[idx * 3 + 2] = y;
      uvs[idx * 2] = c / segU;
      uvs[idx * 2 + 1] = v;
    }
  }

  const indices: number[] = [];
  for (let r = 0; r < segV; r++) {
    for (let c = 0; c < segU; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, b, d, b, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
