import * as THREE from 'three';

export interface StemCurveData {
  curve: THREE.CatmullRomCurve3;
  height: number;
  topPosition: THREE.Vector3;
  topTangent: THREE.Vector3;
  topQuaternion: THREE.Quaternion;
}

export interface LeafSpec {
  index: number;
  attachT: number; // parameter along stem (0..1)
  azimuth: number; // angle around stem
  length: number;
  maxHalfWidth: number;
  archAngle: number; // initial outward tilt from stem
  droopAmount: number; // outward curvature down toward tip
  twistAmount: number;
  waveFreq: number;
  waveAmp: number;
}

export const LEAF_SPECS: LeafSpec[] = [
  // Leaf 0: Broad, sweeping basal tulip leaf sheathing near the soil
  {
    index: 0,
    attachT: 0.045,
    azimuth: 0.55,
    length: 2.38,
    maxHalfWidth: 0.285,
    archAngle: 0.32,
    droopAmount: 0.42,
    twistAmount: 0.28,
    waveFreq: 5.5,
    waveAmp: 0.032,
  },
  // Leaf 1: Opposite cauline leaf rising gracefully mid-stem
  {
    index: 1,
    attachT: 0.16,
    azimuth: 3.15,
    length: 2.05,
    maxHalfWidth: 0.225,
    archAngle: 0.27,
    droopAmount: 0.34,
    twistAmount: -0.34,
    waveFreq: 6.4,
    waveAmp: 0.026,
  },
  // Leaf 2: Slender upper bract-like leaf framing the upper stem
  {
    index: 2,
    attachT: 0.42,
    azimuth: 5.05,
    length: 1.42,
    maxHalfWidth: 0.145,
    archAngle: 0.22,
    droopAmount: 0.25,
    twistAmount: 0.22,
    waveFreq: 4.8,
    waveAmp: 0.016,
  },
];

export function createStemCurveData(): StemCurveData {
  // Subtle organic S-curve so the flower has natural botanical poise
  const points = [
    new THREE.Vector3(0.0, 0.0, 0.0),
    new THREE.Vector3(-0.035, 0.65, 0.025),
    new THREE.Vector3(-0.02, 1.38, 0.045),
    new THREE.Vector3(0.035, 2.08, 0.015),
    new THREE.Vector3(0.025, 2.66, -0.01),
  ];
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
  const topPosition = curve.getPointAt(1.0);
  const topTangent = curve.getTangentAt(1.0).normalize();
  const topQuaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), topTangent);

  return {
    curve,
    height: 2.66,
    topPosition,
    topTangent,
    topQuaternion,
  };
}

export function getStemRadiusAt(t: number): number {
  // Slightly wider fleshy base, gentle taper up the stem, subtle node swelling near receptacle
  const baseThick = 0.068 * (1.0 - THREE.MathUtils.smoothstep(t, 0.0, 0.22));
  const midTaper = THREE.MathUtils.lerp(0.056, 0.043, t);
  const receptacleSwell = Math.pow(THREE.MathUtils.smoothstep(t, 0.9, 1.0), 1.6) * 0.024;
  return baseThick * 0.18 + midTaper + receptacleSwell;
}

export function createStemGeometry(stemData: StemCurveData): THREE.BufferGeometry {
  const segH = 72;
  const segR = 24;
  const cols = segR + 1;
  const rows = segH + 1;

  const positions = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();

  for (let iy = 0; iy < rows; iy++) {
    const t = iy / segH;
    stemData.curve.getPointAt(t, pt);
    stemData.curve.getTangentAt(t, tangent).normalize();

    // Stable parallel transport frame along gentle vertical curve
    normal.crossVectors(tangent, new THREE.Vector3(0, 0, 1));
    if (normal.lengthSq() < 0.0001) normal.set(1, 0, 0);
    else normal.normalize();
    binormal.crossVectors(tangent, normal).normalize();
    // Ensure up-alignment is ignored cleanly
    void up;

    const baseR = getStemRadiusAt(t);

    for (let ix = 0; ix < cols; ix++) {
      const u = ix / segR;
      const theta = u * Math.PI * 2;

      // Subtle botanical longitudinal fluting (10 soft vascular ridges) + slight organic ovality
      const flute = 1.0 + Math.sin(theta * 10.0 + t * 1.4) * 0.022 + Math.cos(theta * 2.0 + t * 0.8) * 0.035;
      const r = baseR * flute;

      const cos = Math.cos(theta);
      const sin = Math.sin(theta);

      const vx = pt.x + (normal.x * cos + binormal.x * sin) * r;
      const vy = pt.y + (normal.y * cos + binormal.y * sin) * r;
      const vz = pt.z + (normal.z * cos + binormal.z * sin) * r;

      const idx = iy * cols + ix;
      positions[idx * 3] = vx;
      positions[idx * 3 + 1] = vy;
      positions[idx * 3 + 2] = vz;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = t;
    }
  }

  for (let iy = 0; iy < segH; iy++) {
    for (let ix = 0; ix < segR; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = (iy + 1) * cols + ix;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeTangents();
  return geo;
}

/**
 * Green botanical receptacle / perianth torus collar at the top of the stem.
 */
export function createReceptacleGeometry(): THREE.BufferGeometry {
  const points: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.045),
    new THREE.Vector2(0.056, -0.04),
    new THREE.Vector2(0.072, -0.018),
    new THREE.Vector2(0.068, 0.008),
    new THREE.Vector2(0.052, 0.025),
    new THREE.Vector2(0.0, 0.028),
  ];
  const geo = new THREE.LatheGeometry(points, 28);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Evaluates a point on the mid-surface of an elongated, clasping tulip leaf.
 * Local frame origin = stem attachment point.
 * +Y = upward along leaf axis, +Z = outward radially away from stem.
 */
export function evaluateLeafMidSurface(
  spec: LeafSpec,
  stemRadiusAtAttach: number,
  u: number, // -1 .. +1 across width
  v: number, // 0 (sheath) .. 1 (tip)
  outPos: THREE.Vector3,
): void {
  const absU = Math.abs(u);

  // Clasping sheath wraps around the stem at v=0, opening into a broad U/V-keeled lanceolate blade
  const sheathFactor = 1.0 - THREE.MathUtils.smoothstep(v, 0.0, 0.24);
  const widthProfile =
    sheathFactor * 0.14 +
    Math.pow(Math.sin(Math.pow(v, 0.62) * Math.PI), 0.72) * spec.maxHalfWidth * (1.0 - 0.18 * Math.pow(v, 3.0));

  // Wrap angle around stem at base, flattening out into a V-folded channel along the blade
  const wrapAngle = u * (sheathFactor * 1.45 + (1.0 - sheathFactor) * 0.42);
  const keelDepth = (0.048 * (1.0 - v * 0.7) + 0.018) * Math.pow(absU, 1.35);

  // Spine path: rises from attachment, arches gracefully outward and droops slightly at tip
  const tilt = spec.archAngle * v + spec.droopAmount * Math.pow(v, 2.05);
  const spineZ = Math.sin(tilt) * spec.length * v * 0.85;
  const spineY = Math.cos(tilt * 0.82) * spec.length * v;

  // Gentle organic twist along leaf length
  const twist = spec.twistAmount * Math.pow(v, 1.15);
  const cosT = Math.cos(twist);
  const sinT = Math.sin(twist);

  // Undulating wavy leaf margins characteristic of tulips
  const marginMask = Math.pow(absU, 1.8) * THREE.MathUtils.smoothstep(v, 0.14, 0.94);
  const marginWave = Math.sin(v * Math.PI * spec.waveFreq + spec.index * 1.7) * spec.waveAmp * marginMask;

  // Parallel vein micro-corrugation in mesh
  const veinRib = Math.sin(u * Math.PI * 10.0) * 0.0028 * (1.0 - absU * 0.5) * Math.sin(v * Math.PI);

  // Sheath offset hugs stem radius at v=0
  const baseWrapX = Math.sin(wrapAngle) * (stemRadiusAtAttach * sheathFactor + widthProfile * (1.0 - sheathFactor));
  const baseWrapZ =
    (Math.cos(wrapAngle) - 1.0) * stemRadiusAtAttach * sheathFactor * 0.85 -
    keelDepth * (1.0 - sheathFactor) +
    marginWave +
    veinRib;

  const rx = baseWrapX * cosT - baseWrapZ * sinT;
  const rz = baseWrapX * sinT + baseWrapZ * cosT;

  outPos.set(rx, spineY, stemRadiusAtAttach * 0.85 + spineZ + rz);
}

/**
 * Builds a closed solid 3D tulip leaf BufferGeometry with midrib thickness,
 * U-folded channel, wavy margins, and custom aLeafCoord attribute for wind bending.
 */
export function createTulipLeafGeometry(spec: LeafSpec, stemData: StemCurveData): THREE.BufferGeometry {
  const segU = 22;
  const segV = 48;
  const cols = segU + 1;
  const rows = segV + 1;
  const faceVertCount = cols * rows;
  const totalVerts = faceVertCount * 2;

  const stemRadius = getStemRadiusAt(spec.attachT);
  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const leafCoords = new Float32Array(totalVerts * 2);

  const midGrid: THREE.Vector3[] = new Array(faceVertCount);
  for (let iv = 0; iv < rows; iv++) {
    const v = iv / segV;
    for (let iu = 0; iu < cols; iu++) {
      const u = (iu / segU) * 2 - 1;
      const p = new THREE.Vector3();
      evaluateLeafMidSurface(spec, stemRadius, u, v, p);
      midGrid[iv * cols + iu] = p;
    }
  }

  const pL = new THREE.Vector3();
  const pR = new THREE.Vector3();
  const pD = new THREE.Vector3();
  const pU = new THREE.Vector3();
  const tU = new THREE.Vector3();
  const tV = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let iv = 0; iv < rows; iv++) {
    const v = iv / segV;
    const ivD = Math.max(0, iv - 1);
    const ivU = Math.min(segV, iv + 1);

    for (let iu = 0; iu < cols; iu++) {
      const u = (iu / segU) * 2 - 1;
      const absU = Math.abs(u);
      const iuL = Math.max(0, iu - 1);
      const iuR = Math.min(segU, iu + 1);

      const idx = iv * cols + iu;
      const center = midGrid[idx];

      pL.copy(midGrid[iv * cols + iuL]);
      pR.copy(midGrid[iv * cols + iuR]);
      pD.copy(midGrid[ivD * cols + iu]);
      pU.copy(midGrid[ivU * cols + iu]);

      tU.subVectors(pR, pL);
      tV.subVectors(pU, pD);
      normal.crossVectors(tV, tU).normalize();
      if (normal.lengthSq() < 0.001) normal.set(0, 0, 1);

      // Thick fleshy midrib keel protruding more on abaxial (+Z) underside
      const midrib = Math.exp(-Math.pow(absU * 6.0, 2.0)) * 0.013 * (1.0 - v * 0.72);
      const lamina = 0.0065 * (1.0 - 0.55 * v) * Math.sqrt(Math.max(0.02, 1.0 - Math.pow(absU, 3.8)));
      const isPerimeter = iu === 0 || iu === segU || iv === segV;

      const offsetOut = isPerimeter ? 0 : lamina + midrib * 1.15;
      const offsetIn = isPerimeter ? 0 : lamina + midrib * 0.35;

      // Abaxial (outer/underside)
      positions[idx * 3] = center.x + normal.x * offsetOut;
      positions[idx * 3 + 1] = center.y + normal.y * offsetOut;
      positions[idx * 3 + 2] = center.z + normal.z * offsetOut;

      // Adaxial (inner/topside)
      const bIdx = faceVertCount + idx;
      positions[bIdx * 3] = center.x - normal.x * offsetIn;
      positions[bIdx * 3 + 1] = center.y - normal.y * offsetIn;
      positions[bIdx * 3 + 2] = center.z - normal.z * offsetIn;

      const uCoord = iu / segU;
      uvs[idx * 2] = uCoord;
      uvs[idx * 2 + 1] = v;
      uvs[bIdx * 2] = uCoord;
      uvs[bIdx * 2 + 1] = v;

      leafCoords[idx * 2] = u;
      leafCoords[idx * 2 + 1] = v;
      leafCoords[bIdx * 2] = u;
      leafCoords[bIdx * 2 + 1] = v;
    }
  }

  const indices: number[] = [];
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * cols + iu;
      const b = a + 1;
      const c = (iv + 1) * cols + iu;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = faceVertCount + iv * cols + iu;
      const b = a + 1;
      const c = faceVertCount + (iv + 1) * cols + iu;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }
  // Close base sheath edge
  for (let iu = 0; iu < segU; iu++) {
    const fA = iu;
    const fB = iu + 1;
    const bA = faceVertCount + iu;
    const bB = faceVertCount + iu + 1;
    indices.push(fA, fB, bA);
    indices.push(fB, bB, bA);
  }

  // Note: stemData kept in signature for clean attachment calibration
  void stemData;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('aLeafCoord', new THREE.BufferAttribute(leafCoords, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeTangents();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
