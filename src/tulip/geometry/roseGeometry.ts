import * as THREE from 'three';

export interface RosePetalSpec {
  index: number;
  whorl: number; // 0 = inner spiral bud, 1 = inner cup, 2 = mid ruffled, 3 = outer recurved
  azimuth: number;
  radius: number;
  baseY: number;
  height: number;
  width: number;
  baseCup: number;
  scrollCurl: number;
  openTilt: number;
  budTilt: number;
  ruffleFreq: number;
  ruffleAmp: number;
  bloomLag: number;
  phase: number;
}

const GOLDEN_ANGLE = 2.399963229728653; // 137.507764° phyllotaxis

export function createRosePetalSpecs(petalCount = 26): RosePetalSpec[] {
  const specs: RosePetalSpec[] = [];
  for (let i = 0; i < petalCount; i++) {
    const t = i / (petalCount - 1);
    const whorl = i < 6 ? 0 : i < 12 ? 1 : i < 19 ? 2 : 3;
    const jitter = Math.sin(i * 4.31) * 0.12;
    const azimuth = i * GOLDEN_ANGLE + jitter;

    const radius = 0.014 + Math.pow(t, 1.25) * 0.105;
    const baseY = 0.018 - t * 0.032;
    const height = 0.27 + t * 0.15 + Math.sin(i * 2.7) * 0.014;
    const width = 0.16 + t * 0.24 + Math.cos(i * 3.1) * 0.014;

    // Inner whorls stay tightly upright to form classic high-centered rose spiral heart
    const budTilt = THREE.MathUtils.lerp(0.02, 0.16, Math.pow(t, 1.3));
    const openTilt =
      whorl === 0
        ? THREE.MathUtils.lerp(0.06, 0.18, t * 4)
        : whorl === 1
          ? THREE.MathUtils.lerp(0.18, 0.42, (t - 0.23) * 4)
          : whorl === 2
            ? THREE.MathUtils.lerp(0.42, 0.74, (t - 0.46) * 3.5)
            : THREE.MathUtils.lerp(0.74, 1.06, (t - 0.73) * 3.7);

    specs.push({
      index: i,
      whorl,
      azimuth,
      radius,
      baseY,
      height,
      width,
      baseCup: THREE.MathUtils.lerp(0.56, 0.34, t),
      scrollCurl: THREE.MathUtils.lerp(0.1, 0.62, Math.pow(t, 1.1)),
      openTilt,
      budTilt,
      ruffleFreq: 2.0 + (i % 3),
      ruffleAmp: 0.007 + t * 0.015,
      bloomLag: -0.06 + t * 0.18,
      phase: i * 1.17,
    });
  }
  return specs;
}

/**
 * Evaluates a thick, sculpted rose petal mid-surface with heart-shaped upper contour,
 * deep concave base, and signature recurved scrolled upper lips.
 */
export function evaluateRosePetalMidSurface(
  spec: RosePetalSpec,
  u: number, // [-1..1]
  v: number, // [0..1]
  bloom: number, // [0..1]
  out: THREE.Vector3,
): THREE.Vector3 {
  const b = THREE.MathUtils.clamp(bloom, 0, 1);
  const absU = Math.abs(u);

  // Obcordate / rounded heart-tipped rose petal silhouette
  const baseNeck = 0.24 + 0.76 * Math.sin(Math.pow(v, 0.68) * Math.PI * 0.86);
  const shoulderExpand = Math.pow(THREE.MathUtils.smoothstep(v, 0.25, 0.88), 0.7) * 0.16;
  const upperNotch = 1.0 - Math.exp(-Math.pow(absU * 4.5, 2.0)) * THREE.MathUtils.smoothstep(v, 0.78, 1.0) * 0.07;
  const halfW = spec.width * 0.5 * (baseNeck + shoulderExpand);

  const tilt = THREE.MathUtils.lerp(spec.budTilt, spec.openTilt, b);
  const yRaw = v * spec.height * upperNotch;

  // Deep bowl curvature around flower axis + spiral overlap twist in inner whorls
  const cupStrength = spec.baseCup * (1.14 - b * 0.28);
  const bowlDepth = -cupStrength * spec.width * 0.44 * (1.0 - u * u) * Math.sin(v * Math.PI * 0.92);
  const spiralWrap = (1 - spec.whorl * 0.24) * 0.036 * u * Math.sin(v * Math.PI);

  // Signature rose petal recurved/scrolled upper edge outward
  const lipZone = THREE.MathUtils.smoothstep(v, 0.58, 1.0);
  const marginAccent = 0.55 + 0.45 * Math.pow(absU, 1.25);
  const scrollAmt = spec.scrollCurl * (0.24 + 0.76 * b) * Math.pow(lipZone, 1.7) * marginAccent;

  // Subtle organic margin undulation (avoids manufactured symmetry)
  const edgeWave =
    Math.sin(u * Math.PI * spec.ruffleFreq + spec.phase) *
    spec.ruffleAmp *
    THREE.MathUtils.smoothstep(v, 0.35, 1.0) *
    (0.4 + 0.6 * absU);

  const lx = u * halfW;
  const ly = yRaw - scrollAmt * 0.04;
  const lz = bowlDepth + spiralWrap + scrollAmt * 0.135 + edgeWave;

  // Rotate petal forward/outward around its basal attachment hinge (x-axis)
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  const ry = ly * cosT - lz * sinT;
  const rz = ly * sinT + lz * cosT;

  return out.set(lx, ry, rz);
}

/**
 * Builds a closed volumetric rose petal BufferGeometry with Bud (target 0) and
 * Full Open (target 1) morph targets plus custom aTepalCoord attribute for SSS.
 */
export function createRosePetalGeometry(spec: RosePetalSpec): THREE.BufferGeometry {
  const segU = 14;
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

  const pMid = new THREE.Vector3();
  const pBud = new THREE.Vector3();
  const pOpen = new THREE.Vector3();
  const pU = new THREE.Vector3();
  const pV = new THREE.Vector3();
  const nRest = new THREE.Vector3();
  const nBud = new THREE.Vector3();
  const nOpen = new THREE.Vector3();

  const computeNormal = (u: number, v: number, bloom: number, target: THREE.Vector3) => {
    const eps = 0.02;
    evaluateRosePetalMidSurface(spec, u, v, bloom, pMid);
    evaluateRosePetalMidSurface(spec, Math.min(1, u + eps), v, bloom, pU);
    evaluateRosePetalMidSurface(spec, u, Math.min(1, v + eps), bloom, pV);
    if (u + eps > 1) {
      evaluateRosePetalMidSurface(spec, u - eps, v, bloom, pU);
      pU.subVectors(pMid, pU);
    } else {
      pU.sub(pMid);
    }
    if (v + eps > 1) {
      evaluateRosePetalMidSurface(spec, u, v - eps, bloom, pV);
      pV.subVectors(pMid, pV);
    } else {
      pV.sub(pMid);
    }
    return target.crossVectors(pU, pV).normalize();
  };

  for (let side = 0; side < 2; side++) {
    const sign = side === 0 ? 1 : -1;
    const baseOffset = side * sideVerts;

    for (let r = 0; r < rows; r++) {
      const v = r / segV;
      for (let c = 0; c < cols; c++) {
        const u = (c / segU) * 2 - 1;
        const idx = baseOffset + r * cols + c;
        const i3 = idx * 3;
        const i2 = idx * 2;

        // Taper thickness cleanly at edges and upper tip so petal reads silky-thin
        const edgeFade = Math.sin(THREE.MathUtils.clamp((1 - Math.abs(u)) * 1.15, 0, 1) * Math.PI * 0.5);
        const tipFade = 1.0 - THREE.MathUtils.smoothstep(v, 0.55, 1.0) * 0.72;
        const halfThick = 0.0028 * (0.2 + 0.8 * edgeFade) * tipFade;

        evaluateRosePetalMidSurface(spec, u, v, 0.52, pMid);
        computeNormal(u, v, 0.52, nRest);
        restPos[i3] = pMid.x + nRest.x * sign * halfThick;
        restPos[i3 + 1] = pMid.y + nRest.y * sign * halfThick;
        restPos[i3 + 2] = pMid.z + nRest.z * sign * halfThick;

        evaluateRosePetalMidSurface(spec, u, v, 0.0, pBud);
        computeNormal(u, v, 0.0, nBud);
        budDelta[i3] = pBud.x + nBud.x * sign * halfThick - restPos[i3];
        budDelta[i3 + 1] = pBud.y + nBud.y * sign * halfThick - restPos[i3 + 1];
        budDelta[i3 + 2] = pBud.z + nBud.z * sign * halfThick - restPos[i3 + 2];

        evaluateRosePetalMidSurface(spec, u, v, 1.0, pOpen);
        computeNormal(u, v, 1.0, nOpen);
        openDelta[i3] = pOpen.x + nOpen.x * sign * halfThick - restPos[i3];
        openDelta[i3 + 1] = pOpen.y + nOpen.y * sign * halfThick - restPos[i3 + 1];
        openDelta[i3 + 2] = pOpen.z + nOpen.z * sign * halfThick - restPos[i3 + 2];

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

  const budAttr = new THREE.BufferAttribute(budDelta, 3);
  const openAttr = new THREE.BufferAttribute(openDelta, 3);
  geo.morphAttributes.position = [budAttr, openAttr];
  geo.morphTargetsRelative = true;
  geo.computeBoundingSphere();

  return geo;
}

/**
 * Rose Calyx (urn-shaped hip) and 5 reflexed pointed sepals beneath the corolla.
 */
export function createRoseCalyxAndSepals(): {
  calyxGeo: THREE.BufferGeometry;
  sepalGeo: THREE.BufferGeometry;
} {
  const pts = [
    new THREE.Vector2(0.0, -0.14),
    new THREE.Vector2(0.022, -0.12),
    new THREE.Vector2(0.056, -0.07),
    new THREE.Vector2(0.068, -0.02),
    new THREE.Vector2(0.052, 0.018),
    new THREE.Vector2(0.0, 0.024),
  ];
  const calyxGeo = new THREE.LatheGeometry(pts, 20);
  calyxGeo.computeVertexNormals();

  // Single pointed arching sepal geometry
  const segU = 6;
  const segV = 10;
  const cols = segU + 1;
  const rows = segV + 1;
  const pos = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const coords = new Float32Array(cols * rows * 2);

  for (let r = 0; r < rows; r++) {
    const v = r / segV;
    const width = 0.042 * Math.sin(Math.pow(1 - v, 0.72) * Math.PI * 0.85) * (1 - v * 0.78);
    const len = v * 0.22;
    const archOut = Math.pow(v, 1.35) * 0.14;
    for (let c = 0; c < cols; c++) {
      const u = (c / segU) * 2 - 1;
      const idx = r * cols + c;
      pos[idx * 3] = u * width;
      pos[idx * 3 + 1] = len * 0.55 - archOut * 0.55;
      pos[idx * 3 + 2] = archOut + (1 - u * u) * 0.01;
      uvs[idx * 2] = c / segU;
      uvs[idx * 2 + 1] = v;
      coords[idx * 2] = u;
      coords[idx * 2 + 1] = v;
    }
  }
  const idxArr: number[] = [];
  for (let r = 0; r < segV; r++) {
    for (let c = 0; c < segU; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      idxArr.push(a, b, d, b, e, d);
    }
  }
  const sepalGeo = new THREE.BufferGeometry();
  sepalGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sepalGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  sepalGeo.setAttribute('aLeafCoord', new THREE.BufferAttribute(coords, 2));
  sepalGeo.setIndex(idxArr);
  sepalGeo.computeVertexNormals();

  return { calyxGeo, sepalGeo };
}

/**
 * Serrated ovate compound rose leaflet geometry.
 */
export function createRoseLeafletGeometry(length = 0.28, maxWidth = 0.15): THREE.BufferGeometry {
  const segU = 8;
  const segV = 14;
  const cols = segU + 1;
  const rows = segV + 1;
  const pos = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const coords = new Float32Array(cols * rows * 2);

  for (let r = 0; r < rows; r++) {
    const v = r / segV;
    const outline = Math.sin(Math.pow(v, 0.72) * Math.PI);
    // Subtle serrated margin teeth along upper 75% of leaflet
    const serration = 1.0 + Math.sin(v * Math.PI * 16.0) * 0.065 * THREE.MathUtils.smoothstep(v, 0.15, 0.92);
    const halfW = maxWidth * 0.5 * outline * serration;
    const y = v * length * 0.35 - Math.pow(v, 1.8) * length * 0.28;
    const z = v * length * 0.88;

    for (let c = 0; c < cols; c++) {
      const u = (c / segU) * 2 - 1;
      const idx = r * cols + c;
      const midribFold = Math.abs(u) * 0.012 * outline;
      pos[idx * 3] = u * halfW;
      pos[idx * 3 + 1] = y + midribFold;
      pos[idx * 3 + 2] = z;
      uvs[idx * 2] = c / segU;
      uvs[idx * 2 + 1] = v;
      coords[idx * 2] = u;
      coords[idx * 2 + 1] = v;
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
  geo.setAttribute('aLeafCoord', new THREE.BufferAttribute(coords, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an organic woody stem curve for roses, lilies, or cherry twigs.
 */
export function createWoodyStemCurve(
  points: THREE.Vector3[],
  baseRadius: number,
  topRadius: number,
  radialSegs = 12,
  tubularSegs = 28,
): {
  curve: THREE.CatmullRomCurve3;
  geometry: THREE.BufferGeometry;
  restPositions: Float32Array;
  uvs: Float32Array;
  topPosition: THREE.Vector3;
  topTangent: THREE.Vector3;
} {
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
  const frames = curve.computeFrenetFrames(tubularSegs, false);

  const vertCount = (tubularSegs + 1) * (radialSegs + 1);
  const pos = new Float32Array(vertCount * 3);
  const uv = new Float32Array(vertCount * 2);
  const pt = new THREE.Vector3();
  const nVec = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, pt);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = THREE.MathUtils.lerp(baseRadius, topRadius, Math.pow(t, 0.72));

    for (let j = 0; j <= radialSegs; j++) {
      const theta = (j / radialSegs) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      nVec.set(0, 0, 0).addScaledVector(N, cosT).addScaledVector(B, sinT);
      const idx = i * (radialSegs + 1) + j;
      pos[idx * 3] = pt.x + nVec.x * r;
      pos[idx * 3 + 1] = pt.y + nVec.y * r;
      pos[idx * 3 + 2] = pt.z + nVec.z * r;
      uv[idx * 2] = j / radialSegs;
      uv[idx * 2 + 1] = t;
    }
  }

  const indices: number[] = [];
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * (radialSegs + 1) + j;
      const b = (i + 1) * (radialSegs + 1) + j;
      const c = (i + 1) * (radialSegs + 1) + (j + 1);
      const d = i * (radialSegs + 1) + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return {
    curve,
    geometry,
    restPositions: new Float32Array(pos),
    uvs: new Float32Array(uv),
    topPosition: curve.getPointAt(1),
    topTangent: curve.getTangentAt(1).normalize(),
  };
}
