import * as THREE from 'three';

export interface TepalSpec {
  index: number;
  isOuter: boolean;
  azimuth: number; // angle around receptacle (radians)
  baseRadius: number;
  baseY: number;
  length: number;
  widthScale: number;
  twistSeed: number;
  asymSeed: number;
  wavePhase: number;
  bloomLag: number; // slight natural timing offset during bloom
}

export const TEPAL_SPECS: TepalSpec[] = [
  // Outer whorl (3 sepals): slightly narrower, firmer, lower attachment, opens slightly earlier
  {
    index: 0,
    isOuter: true,
    azimuth: 0.04,
    baseRadius: 0.058,
    baseY: -0.022,
    length: 1.08,
    widthScale: 0.94,
    twistSeed: 0.06,
    asymSeed: 0.05,
    wavePhase: 0.4,
    bloomLag: -0.06,
  },
  // Inner whorl (3 petals): slightly broader, more cupped, higher attachment
  {
    index: 1,
    isOuter: false,
    azimuth: (Math.PI * 2) / 6 + 0.05,
    baseRadius: 0.043,
    baseY: 0.004,
    length: 1.05,
    widthScale: 1.06,
    twistSeed: -0.05,
    asymSeed: -0.04,
    wavePhase: 1.7,
    bloomLag: 0.05,
  },
  {
    index: 2,
    isOuter: true,
    azimuth: (Math.PI * 2) / 3 - 0.03,
    baseRadius: 0.057,
    baseY: -0.019,
    length: 1.1,
    widthScale: 0.96,
    twistSeed: -0.04,
    asymSeed: 0.03,
    wavePhase: 2.9,
    bloomLag: -0.03,
  },
  {
    index: 3,
    isOuter: false,
    azimuth: (Math.PI * 3) / 3 - 0.04,
    baseRadius: 0.044,
    baseY: 0.006,
    length: 1.04,
    widthScale: 1.08,
    twistSeed: 0.05,
    asymSeed: 0.06,
    wavePhase: 4.1,
    bloomLag: 0.08,
  },
  {
    index: 4,
    isOuter: true,
    azimuth: (Math.PI * 4) / 3 + 0.03,
    baseRadius: 0.059,
    baseY: -0.024,
    length: 1.07,
    widthScale: 0.93,
    twistSeed: 0.03,
    asymSeed: -0.05,
    wavePhase: 5.2,
    bloomLag: -0.04,
  },
  {
    index: 5,
    isOuter: false,
    azimuth: (Math.PI * 5) / 3 + 0.02,
    baseRadius: 0.042,
    baseY: 0.003,
    length: 1.06,
    widthScale: 1.04,
    twistSeed: -0.06,
    asymSeed: -0.03,
    wavePhase: 0.9,
    bloomLag: 0.06,
  },
];

/**
 * Evaluates a point on the mid-surface of a tulip tepal in the tepal's local coordinate frame.
 * Local frame origin = tepal attachment claw on receptacle.
 * +Y = upward along flower axis
 * +Z = outward radially away from flower center (abaxial side is +Z, adaxial inner cup is -Z)
 * +X = lateral width across the petal
 */
export function evaluateTepalMidSurface(
  spec: TepalSpec,
  u: number, // -1 .. +1 across width
  v: number, // 0 (claw base) .. 1 (apex tip)
  bloomState: number, // 0 = closed bud, 0.45 = classic goblet, 1 = open star
  outPos: THREE.Vector3,
): void {
  const b = THREE.MathUtils.clamp(bloomState, 0, 1);
  const absU = Math.abs(u);

  // Botanical tulip tepal width envelope: narrow claw -> wide obovate belly around v=0.58 -> rounded/sub-acuminate apex
  const clawWidth = 0.048;
  const maxHalfWidth = (spec.isOuter ? 0.305 : 0.345) * spec.widthScale;
  const bellyCurve = Math.pow(Math.sin(Math.pow(v, 0.72) * Math.PI), 0.78);
  // Outer tepals taper slightly sharper at apex; inner tepals stay fuller near top
  const tipSharpness = spec.isOuter ? 1.0 - 0.14 * Math.pow(v, 3.0) : 1.0 - 0.05 * Math.pow(v, 3.5);
  const asymWidthMod = 1.0 + spec.asymSeed * u * Math.sin(v * Math.PI);

  const halfW = (clawWidth * (1.0 - v * 0.7) + maxHalfWidth * bellyCurve * tipSharpness) * asymWidthMod;
  const xBase = u * halfW;

  // Spine curve (radial outward Z and height Y along v)
  // Smoothly interpolate spine profile across bud (0), goblet (0.45), and open (1.0)
  // At bloom=0: outer tepals wrap slightly farther out than inner tepals so there is zero clipping
  const budBelly = spec.isOuter ? 0.255 : 0.215;
  const budTipZ = spec.isOuter ? 0.025 : -0.008;
  const budArc = Math.sin(v * Math.PI) * budBelly + v * budTipZ - Math.pow(v, 2.5) * 0.06;
  const budY = v * spec.length * (1.0 - 0.055 * Math.pow(v, 2.2));

  // Classic goblet (0.45): iconic rounded tulip cup, curving slightly inward at tip
  const gobBelly = spec.isOuter ? 0.37 : 0.33;
  const gobOut = Math.sin(Math.pow(v, 0.78) * Math.PI * 0.84) * gobBelly + Math.pow(v, 1.4) * (spec.isOuter ? 0.26 : 0.19);
  const gobY = v * spec.length * 0.94 - Math.pow(v, 2.2) * 0.09;

  // Open bloom (1.0): wide sunlit bowl with graceful outward reflexed tip (S-curve)
  const openTilt = spec.isOuter ? 0.86 : 0.68;
  const openOut =
    Math.sin(v * Math.PI * 0.65) * 0.24 +
    Math.pow(v, 1.15) * openTilt +
    Math.pow(Math.max(0, v - 0.55), 2.0) * (spec.isOuter ? 0.42 : 0.26);
  const openY = v * spec.length * (spec.isOuter ? 0.62 : 0.72) - Math.pow(Math.max(0, v - 0.5), 2.1) * (spec.isOuter ? 0.38 : 0.22);

  let spineZ: number;
  let spineY: number;
  if (b <= 0.45) {
    const t = THREE.MathUtils.smoothstep(b, 0, 0.45);
    spineZ = THREE.MathUtils.lerp(budArc, gobOut, t);
    spineY = THREE.MathUtils.lerp(budY, gobY, t);
  } else {
    const t = THREE.MathUtils.smoothstep(b, 0.45, 1.0);
    spineZ = THREE.MathUtils.lerp(gobOut, openOut, t);
    spineY = THREE.MathUtils.lerp(gobY, openY, t);
  }

  // Transverse spoon cupping: petals cup inward (-Z) around the flower center, flattening as bloom opens
  const cupStrength = THREE.MathUtils.lerp(
    spec.isOuter ? 0.185 : 0.165,
    spec.isOuter ? 0.055 : 0.085,
    THREE.MathUtils.smoothstep(b, 0.0, 1.0),
  );
  const cupProfile = Math.pow(absU, 1.85) * Math.sin(Math.pow(v, 0.65) * Math.PI * 0.92);
  const cupZ = -cupStrength * cupProfile;

  // Prominent dorsal midrib keel on the abaxial side (especially lower half of outer tepals)
  const midribStrength = (spec.isOuter ? 0.022 : 0.012) * Math.exp(-Math.pow(absU * 4.5, 2.0)) * (1.0 - v * 0.7);

  // Organic edge ruffling & undulation along upper margins
  const edgeMask = Math.pow(absU, 2.2) * THREE.MathUtils.smoothstep(v, 0.25, 0.95);
  const marginWave =
    (Math.sin(v * 11.5 + spec.wavePhase + u * 2.2) * 0.014 +
      Math.cos(v * 19.0 - spec.wavePhase * 0.7) * 0.006) *
    edgeMask *
    (0.45 + 0.55 * b);

  // Subtle imbricate spiral twist so adjacent petals overlap naturally
  const twistAngle = spec.twistSeed * Math.sin(v * Math.PI * 0.85) * (1.15 - 0.5 * b);
  const cosT = Math.cos(twistAngle);
  const sinT = Math.sin(twistAngle);

  // Subtle natural tip lean / asymmetry
  const leanX = spec.asymSeed * 0.09 * Math.pow(v, 1.6);

  // Subtle longitudinal vein corrugation in geometry for crisp macro oblique lighting
  const veinRib = Math.sin(u * Math.PI * 9.0) * 0.0022 * Math.sin(v * Math.PI) * (1.0 - absU * 0.6);

  const localX = xBase + leanX;
  const localZ = spineZ + cupZ + midribStrength + marginWave + veinRib;

  const rotatedX = localX * cosT - localZ * sinT;
  const rotatedZ = localX * sinT + localZ * cosT;

  outPos.set(rotatedX, spineY, rotatedZ);
}

/**
 * Evaluates local thickness at (u, v) for solid double-sided petal shell.
 */
function evaluateTepalThickness(spec: TepalSpec, u: number, v: number): number {
  const absU = Math.abs(u);
  const clawThick = (1.0 - THREE.MathUtils.smoothstep(v, 0.0, 0.45)) * 0.014;
  const midribThick = Math.exp(-Math.pow(absU * 3.8, 2.0)) * (spec.isOuter ? 0.009 : 0.006) * (1.0 - v * 0.75);
  const baseLamina = 0.0055 * (1.0 - 0.45 * v);
  // Smoothly taper to a rounded biological rim at |u| -> 1 and v -> 1
  const edgeTaper = Math.sqrt(Math.max(0.02, 1.0 - Math.pow(absU, 4.0))) * Math.sqrt(Math.max(0.04, 1.0 - Math.pow(v, 5.0)));
  return (baseLamina + clawThick + midribThick) * edgeTaper;
}

/**
 * Builds a closed solid 3D petal BufferGeometry with:
 * - Adaxial (inner) + Abaxial (outer) faces + smooth welded perimeter edge
 * - Base state at bloom = 0.45 (classic goblet)
 * - Morph target 0 at bloom = 0.0 (tightly wrapped bud)
 * - Morph target 1 at bloom = 1.0 (fully open sunlit bloom)
 * - Custom attributes: aTepalCoord (u, v) for shader-level micro-veins & translucency
 */
export function createTepalGeometry(spec: TepalSpec): THREE.BufferGeometry {
  const segU = 24; // lateral resolution
  const segV = 38; // longitudinal resolution
  const cols = segU + 1;
  const rows = segV + 1;
  const faceVertCount = cols * rows;
  const totalVerts = faceVertCount * 2; // front (abaxial +Z) and back (adaxial -Z)

  const buildPositionsForBloom = (bloomVal: number): Float32Array => {
    const pos = new Float32Array(totalVerts * 3);
    const midGrid: THREE.Vector3[] = new Array(faceVertCount);

    for (let iv = 0; iv < rows; iv++) {
      const v = iv / segV;
      for (let iu = 0; iu < cols; iu++) {
        const u = (iu / segU) * 2 - 1;
        const p = new THREE.Vector3();
        evaluateTepalMidSurface(spec, u, v, bloomVal, p);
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
        // Cross product such that normal points toward +Z (abaxial outer surface)
        normal.crossVectors(tV, tU).normalize();
        if (normal.lengthSq() < 0.001) normal.set(0, 0, 1);

        const halfT = evaluateTepalThickness(spec, u, v) * 0.5;
        const isPerimeter = iu === 0 || iu === segU || iv === segV;
        const offset = isPerimeter ? 0 : halfT;

        // Front / Abaxial outer face
        pos[idx * 3] = center.x + normal.x * offset;
        pos[idx * 3 + 1] = center.y + normal.y * offset;
        pos[idx * 3 + 2] = center.z + normal.z * offset;

        // Back / Adaxial inner face
        const bIdx = faceVertCount + idx;
        pos[bIdx * 3] = center.x - normal.x * offset;
        pos[bIdx * 3 + 1] = center.y - normal.y * offset;
        pos[bIdx * 3 + 2] = center.z - normal.z * offset;
      }
    }

    return pos;
  };

  const basePositions = buildPositionsForBloom(0.45);
  const budPositions = buildPositionsForBloom(0.0);
  const openPositions = buildPositionsForBloom(1.0);

  const uvs = new Float32Array(totalVerts * 2);
  const tepalCoords = new Float32Array(totalVerts * 2);

  for (let iv = 0; iv < rows; iv++) {
    const v = iv / segV;
    for (let iu = 0; iu < cols; iu++) {
      const u = iu / segU;
      const idx = iv * cols + iu;
      const bIdx = faceVertCount + idx;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
      uvs[bIdx * 2] = u;
      uvs[bIdx * 2 + 1] = v;

      tepalCoords[idx * 2] = u * 2 - 1;
      tepalCoords[idx * 2 + 1] = v;
      tepalCoords[bIdx * 2] = u * 2 - 1;
      tepalCoords[bIdx * 2 + 1] = v;
    }
  }

  const indices: number[] = [];
  // Front (abaxial) triangles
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
  // Back (adaxial) triangles (reversed winding)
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
  // Stitch bottom claw cap (iv = 0) so the petal base is closed
  for (let iu = 0; iu < segU; iu++) {
    const fA = iu;
    const fB = iu + 1;
    const bA = faceVertCount + iu;
    const bB = faceVertCount + iu + 1;
    indices.push(fA, fB, bA);
    indices.push(fB, bB, bA);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(basePositions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('aTepalCoord', new THREE.BufferAttribute(tepalCoords, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Build matching morph normals for accurate lighting & SSS during bloom transitions
  const computeNormalsForPositions = (posArr: Float32Array): Float32Array => {
    const tempGeo = new THREE.BufferGeometry();
    tempGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    tempGeo.setIndex(indices);
    tempGeo.computeVertexNormals();
    const normArr = new Float32Array((tempGeo.attributes.normal as THREE.BufferAttribute).array);
    tempGeo.dispose();
    return normArr;
  };

  const budNormals = computeNormalsForPositions(budPositions);
  const openNormals = computeNormalsForPositions(openPositions);

  geometry.morphTargetsRelative = false;
  geometry.morphAttributes.position = [
    new THREE.BufferAttribute(budPositions, 3),
    new THREE.BufferAttribute(openPositions, 3),
  ];
  geometry.morphAttributes.normal = [
    new THREE.BufferAttribute(budNormals, 3),
    new THREE.BufferAttribute(openNormals, 3),
  ];

  // Compute tangents for crisp normal mapping on vascular veins
  geometry.computeTangents();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return geometry;
}

/**
 * Helper used by the watering & raycasting systems to compute an exact 3D point & normal
 * on a tepal given its current effective bloom value.
 */
export function evaluateTepalPointAndNormal(
  spec: TepalSpec,
  u: number,
  v: number,
  bloomVal: number,
  isOuterFace: boolean,
  outPos: THREE.Vector3,
  outNormal: THREE.Vector3,
): void {
  const eps = 0.015;
  const pC = new THREE.Vector3();
  const pU = new THREE.Vector3();
  const pV = new THREE.Vector3();

  evaluateTepalMidSurface(spec, u, v, bloomVal, pC);
  evaluateTepalMidSurface(spec, THREE.MathUtils.clamp(u + eps, -1, 1), v, bloomVal, pU);
  evaluateTepalMidSurface(spec, u, THREE.MathUtils.clamp(v + eps, 0, 1), bloomVal, pV);

  const dU = pU.sub(pC);
  const dV = pV.sub(pC);
  outNormal.crossVectors(dV, dU).normalize();
  if (!isOuterFace) outNormal.negate();

  const halfT = evaluateTepalThickness(spec, u, v) * 0.5;
  outPos.copy(pC).addScaledVector(outNormal, halfT);
}
