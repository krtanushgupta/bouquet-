import * as THREE from 'three';

/**
 * Creates the 3-carpellate superior tulip ovary + short style + 3-lobed reflexed papillose stigma.
 */
export function createPistilGeometry(): {
  ovaryGeo: THREE.BufferGeometry;
  stigmaGeo: THREE.BufferGeometry;
} {
  // Ovary: elongated 3-ribbed prism tapering gently toward the neck
  const segH = 32;
  const segR = 36;
  const rows = segH + 1;
  const cols = segR + 1;
  const positions = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);
  const indices: number[] = [];

  const totalH = 0.37;

  for (let iy = 0; iy < rows; iy++) {
    const v = iy / segH;
    const y = v * totalH;

    // Botanical tulip ovary profile: slightly constricted base, full 3-angled columnar body, narrow neck below stigma
    const profile =
      0.036 * Math.sin(Math.pow(v, 0.7) * Math.PI * 0.92) +
      0.028 * (1.0 - THREE.MathUtils.smoothstep(v, 0.78, 1.0)) +
      0.016;

    for (let ix = 0; ix < cols; ix++) {
      const u = ix / segR;
      const theta = u * Math.PI * 2;
      // 3 prominent rounded carpels + subtle secondary suture grooves
      const carpelTri = 1.0 + Math.cos(theta * 3.0) * 0.14 - Math.pow(Math.abs(Math.sin(theta * 1.5)), 8.0) * 0.06;
      const r = profile * carpelTri * (1.0 - 0.18 * THREE.MathUtils.smoothstep(v, 0.85, 1.0));

      const idx = iy * cols + ix;
      positions[idx * 3] = Math.cos(theta) * r;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = Math.sin(theta) * r;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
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

  const ovaryGeo = new THREE.BufferGeometry();
  ovaryGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  ovaryGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  ovaryGeo.setIndex(indices);
  ovaryGeo.computeVertexNormals();

  // Stigma: 3 curled, frilled crest lobes radiating 120 deg apart at the top of the ovary
  const lobeSegU = 14;
  const lobeSegV = 18;
  const lRows = lobeSegV + 1;
  const lCols = lobeSegU + 1;
  const lobeVerts = lRows * lCols;
  const sPos = new Float32Array(3 * lobeVerts * 3);
  const sUvs = new Float32Array(3 * lobeVerts * 2);
  const sIdx: number[] = [];

  for (let lobe = 0; lobe < 3; lobe++) {
    const baseAngle = (lobe * Math.PI * 2) / 3 + 0.18;
    const vOffset = lobe * lobeVerts;

    for (let iv = 0; iv < lRows; iv++) {
      const v = iv / lobeSegV; // 0 (center) -> 1 (reflexed lobe tip)
      for (let iu = 0; iu < lCols; iu++) {
        const u = (iu / lobeSegU) * 2 - 1; // -1 .. +1 across curled crest
        const absU = Math.abs(u);

        // Radial sweep outward and curling downward at tip
        const rad = 0.012 + v * 0.068;
        const archY = 0.365 + Math.sin(v * Math.PI * 0.88) * 0.038 - Math.pow(v, 2.2) * 0.025;
        // Crested papillose frill curls upward at the margins
        const frillHeight = Math.pow(absU, 1.4) * 0.022 * Math.sin(v * Math.PI);
        const halfW = (0.014 + Math.sin(v * Math.PI) * 0.024) * (1.0 - Math.pow(v, 3.0) * 0.45);
        // Slight tubular thickness around crest
        const domeY = Math.cos(absU * Math.PI * 0.5) * 0.012 * (1.0 - v * 0.4);

        const lx = rad;
        const ly = archY + frillHeight + domeY;
        const lz = u * halfW;

        const cosA = Math.cos(baseAngle);
        const sinA = Math.sin(baseAngle);
        const idx = vOffset + iv * lCols + iu;

        sPos[idx * 3] = lx * cosA - lz * sinA;
        sPos[idx * 3 + 1] = ly;
        sPos[idx * 3 + 2] = lx * sinA + lz * cosA;

        sUvs[idx * 2] = iu / lobeSegU;
        sUvs[idx * 2 + 1] = v;
      }
    }

    for (let iv = 0; iv < lobeSegV; iv++) {
      for (let iu = 0; iu < lobeSegU; iu++) {
        const a = vOffset + iv * lCols + iu;
        const b = a + 1;
        const c = vOffset + (iv + 1) * lCols + iu;
        const d = c + 1;
        sIdx.push(a, c, b);
        sIdx.push(b, c, d);
      }
    }
  }

  const stigmaGeo = new THREE.BufferGeometry();
  stigmaGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  stigmaGeo.setAttribute('uv', new THREE.BufferAttribute(sUvs, 2));
  stigmaGeo.setIndex(sIdx);
  stigmaGeo.computeVertexNormals();

  return { ovaryGeo, stigmaGeo };
}

/**
 * Creates filament and bilobed anther geometry for each of the 6 tulip stamens.
 */
export function createStamenGeometries(isOuter: boolean): {
  filamentGeo: THREE.BufferGeometry;
  antherGeo: THREE.BufferGeometry;
  antherAttachPos: THREE.Vector3;
} {
  const height = isOuter ? 0.25 : 0.285;
  const outward = isOuter ? 0.072 : 0.056;

  // Slightly bowed fleshy tapering filament
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.036, 0.0, 0.0),
    new THREE.Vector3(outward * 0.85, height * 0.38, 0.0),
    new THREE.Vector3(outward, height * 0.78, 0.0),
    new THREE.Vector3(outward * 0.94, height, 0.0),
  ]);

  const segH = 18;
  const segR = 12;
  const rows = segH + 1;
  const cols = segR + 1;
  const fPos = new Float32Array(rows * cols * 3);
  const fUvs = new Float32Array(rows * cols * 2);
  const fIdx: number[] = [];

  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const norm = new THREE.Vector3();
  const binorm = new THREE.Vector3();

  for (let iy = 0; iy < rows; iy++) {
    const v = iy / segH;
    curve.getPointAt(v, pt);
    curve.getTangentAt(v, tan).normalize();
    norm.crossVectors(tan, new THREE.Vector3(0, 0, 1)).normalize();
    binorm.crossVectors(tan, norm).normalize();

    // Tulip filaments are broad & flattened at the base, tapering sharply into the anther socket
    const rRadial = THREE.MathUtils.lerp(0.017, 0.005, Math.pow(v, 0.85));
    const rLateral = THREE.MathUtils.lerp(0.021, 0.006, Math.pow(v, 0.85));

    for (let ix = 0; ix < cols; ix++) {
      const u = ix / segR;
      const theta = u * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      const idx = iy * cols + ix;

      fPos[idx * 3] = pt.x + norm.x * c * rRadial + binorm.x * s * rLateral;
      fPos[idx * 3 + 1] = pt.y + norm.y * c * rRadial + binorm.y * s * rLateral;
      fPos[idx * 3 + 2] = pt.z + norm.z * c * rRadial + binorm.z * s * rLateral;
      fUvs[idx * 2] = u;
      fUvs[idx * 2 + 1] = v;
    }
  }

  for (let iy = 0; iy < segH; iy++) {
    for (let ix = 0; ix < segR; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = (iy + 1) * cols + ix;
      const d = c + 1;
      fIdx.push(a, b, c);
      fIdx.push(b, d, c);
    }
  }

  const filamentGeo = new THREE.BufferGeometry();
  filamentGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
  filamentGeo.setAttribute('uv', new THREE.BufferAttribute(fUvs, 2));
  filamentGeo.setIndex(fIdx);
  filamentGeo.computeVertexNormals();

  // Bilobed oblong anther (2 parallel pollen sacs / thecae with central connective groove)
  const antherH = 0.21;
  const aSegH = 22;
  const aSegR = 24;
  const aRows = aSegH + 1;
  const aCols = aSegR + 1;
  const aPos = new Float32Array(aRows * aCols * 3);
  const aUvs = new Float32Array(aRows * aCols * 2);
  const aIdx: number[] = [];

  for (let iy = 0; iy < aRows; iy++) {
    const v = iy / aSegH;
    const y = v * antherH;
    // Blunt-tapered oblong capsule profile
    const lenProfile = Math.pow(Math.sin(Math.pow(v, 0.92) * Math.PI), 0.42);
    // Slight natural outward arch of anther
    const archX = Math.sin(v * Math.PI) * 0.008;

    for (let ix = 0; ix < aCols; ix++) {
      const u = ix / aSegR;
      const theta = u * Math.PI * 2;
      // Bilobed cross-section (figure-8 peanut / twin thecae with longitudinal dehiscence groove)
      const twinLobe = 0.68 + 0.36 * Math.abs(Math.sin(theta));
      const dehiscenceSlit = 1.0 - 0.16 * Math.exp(-Math.pow(Math.cos(theta) * 6.0, 2.0));
      const rx = Math.cos(theta) * 0.015 * lenProfile * dehiscenceSlit;
      const rz = Math.sin(theta) * 0.024 * lenProfile * twinLobe;

      const idx = iy * aCols + ix;
      aPos[idx * 3] = rx + archX;
      aPos[idx * 3 + 1] = y;
      aPos[idx * 3 + 2] = rz;
      aUvs[idx * 2] = u;
      aUvs[idx * 2 + 1] = v;
    }
  }

  for (let iy = 0; iy < aSegH; iy++) {
    for (let ix = 0; ix < aSegR; ix++) {
      const a = iy * aCols + ix;
      const b = a + 1;
      const c = (iy + 1) * aCols + ix;
      const d = c + 1;
      aIdx.push(a, b, c);
      aIdx.push(b, d, c);
    }
  }

  const antherGeo = new THREE.BufferGeometry();
  antherGeo.setAttribute('position', new THREE.BufferAttribute(aPos, 3));
  antherGeo.setAttribute('uv', new THREE.BufferAttribute(aUvs, 2));
  antherGeo.setIndex(aIdx);
  antherGeo.computeVertexNormals();

  const antherAttachPos = curve.getPointAt(1.0);

  return { filamentGeo, antherGeo, antherAttachPos };
}
