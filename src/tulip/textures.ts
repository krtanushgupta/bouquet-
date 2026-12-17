import * as THREE from 'three';
import { CultivarProfile } from './types';

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2D(xi, yi);
  const b = hash2D(xi + 1, yi);
  const c = hash2D(xi, yi + 1);
  const d = hash2D(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

export interface PetalTextureSet {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  thicknessMap: THREE.DataTexture;
}

export interface FoliageTextureSet {
  leafAlbedoMap: THREE.CanvasTexture;
  leafNormalMap: THREE.DataTexture;
  leafRoughnessMap: THREE.DataTexture;
  stemAlbedoMap: THREE.CanvasTexture;
  stemNormalMap: THREE.DataTexture;
  plinthAlbedoMap: THREE.CanvasTexture;
  plinthRoughnessMap: THREE.DataTexture;
  soilAlbedoMap: THREE.CanvasTexture;
  soilNormalMap: THREE.DataTexture;
  contactShadowMap: THREE.CanvasTexture;
}

function createPetalAlbedoCanvas(cultivar: CultivarProfile, isOuter: boolean, maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const baseCol = new THREE.Color(cultivar.baseHex);
  const midCol = new THREE.Color(cultivar.midHex);
  const tipCol = new THREE.Color(cultivar.tipHex);
  const veinCol = new THREE.Color(cultivar.veinHex);
  const blotchCol = new THREE.Color(cultivar.blotchHex);
  const haloCol = new THREE.Color(cultivar.blotchHaloHex);
  const greenCol = new THREE.Color(cultivar.outerGreenFlush);
  const tmpCol = new THREE.Color();

  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let py = 0; py < h; py++) {
    // v = 0 at base (py = h-1), v = 1 at tip (py = 0)
    const v = 1 - py / (h - 1);
    for (let px = 0; px < w; px++) {
      // u in [-1, 1], 0 is midrib
      const u = (px / (w - 1)) * 2 - 1;
      const absU = Math.abs(u);

      // Longitudinal curved venation radiating from basal claw
      const spreadU = u / (0.28 + 0.72 * Math.pow(v, 0.65));
      const veinFreq = 18.0;
      const veinWarp = (fbm(u * 4.0 + 3.1, v * 5.0 + 1.7, 3) - 0.5) * 0.25;
      const veinWave = Math.sin((spreadU + veinWarp) * Math.PI * veinFreq);
      const primaryVeins = Math.pow(Math.max(0, veinWave), 6.0);
      const fineStriations = Math.pow(Math.max(0, Math.sin((spreadU * 38.0 + veinWarp * 2.0) * Math.PI)), 3.0);

      // Micro epidermal cell shimmer / noise
      const cellNoise = fbm(px * 0.14, py * 0.08, 3);

      // Base-to-tip longitudinal gradient with flame feathering
      const flameMask = fbm(absU * 7.5 + 1.2, v * 4.2 + 2.4, 4);
      const tipProgress = THREE.MathUtils.smoothstep(v + (flameMask - 0.5) * 0.16 + absU * 0.08, 0.12, 0.96);

      tmpCol.copy(baseCol).lerp(midCol, THREE.MathUtils.smoothstep(v, 0.05, 0.52));
      tmpCol.lerp(tipCol, tipProgress);

      // Subtle feathered edge highlight along upper margin
      const marginFlame = THREE.MathUtils.smoothstep(absU, 0.55, 0.98) * THREE.MathUtils.smoothstep(v, 0.3, 0.92);
      tmpCol.lerp(tipCol, marginFlame * 0.45);

      // Midrib + radiating vein pigment modulation
      const midribSoft = Math.exp(-Math.pow(absU * 8.5, 2.0)) * (1.0 - v * 0.65);
      tmpCol.lerp(veinCol, primaryVeins * 0.28 + fineStriations * 0.12);

      // Basal blotch + golden halo inside throat
      const blotchRadius = Math.sqrt(u * u * 1.15 + Math.pow(v / 0.21, 2.0));
      const blotchEdge = blotchRadius + (flameMask - 0.5) * 0.18;
      const haloMask = THREE.MathUtils.smoothstep(blotchEdge, 1.05, 0.72) * (1.0 - THREE.MathUtils.smoothstep(blotchEdge, 0.78, 0.56));
      const coreBlotch = 1.0 - THREE.MathUtils.smoothstep(blotchEdge, 0.56, 0.78);

      tmpCol.lerp(haloCol, haloMask * 0.78);
      tmpCol.lerp(blotchCol, coreBlotch * 0.92);

      // Outer tepals have a subtle greenish-chlorophyll dorsal keel at the base
      if (isOuter) {
        const dorsalGreen = Math.exp(-Math.pow(absU * 4.5, 2.0)) * (1.0 - THREE.MathUtils.smoothstep(v, 0.0, 0.42));
        tmpCol.lerp(greenCol, dorsalGreen * 0.48);
      } else {
        // Inner tepals keep a pale bright midrib crease near base
        tmpCol.lerp(haloCol, midribSoft * 0.15);
      }

      // Organic micro-variation
      const shadeMod = 0.93 + cellNoise * 0.14;
      const r = Math.min(255, Math.max(0, Math.round(tmpCol.r * shadeMod * 255)));
      const g = Math.min(255, Math.max(0, Math.round(tmpCol.g * shadeMod * 255)));
      const b = Math.min(255, Math.max(0, Math.round(tmpCol.b * shadeMod * 255)));

      const idx = (py * w + px) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createPetalDataMaps(maxAniso: number): {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  thicknessMap: THREE.DataTexture;
} {
  const size = 512;
  const heightField = new Float32Array(size * size);
  const roughData = new Uint8Array(size * size * 4);
  const thickData = new Uint8Array(size * size * 4);
  const normData = new Uint8Array(size * size * 4);

  for (let py = 0; py < size; py++) {
    const v = 1 - py / (size - 1);
    for (let px = 0; px < size; px++) {
      const u = (px / (size - 1)) * 2 - 1;
      const absU = Math.abs(u);

      const spreadU = u / (0.28 + 0.72 * Math.pow(v, 0.65));
      const veinWarp = (fbm(u * 4.0 + 3.1, v * 5.0 + 1.7, 3) - 0.5) * 0.25;

      // Raised vascular veins + fine parallel epidermal ridges + micro cellular bumps
      const mainVeins = Math.pow(Math.max(0, Math.sin((spreadU + veinWarp) * Math.PI * 18.0)), 4.0);
      const microRidges = Math.sin((spreadU * 48.0 + veinWarp * 2.0) * Math.PI) * 0.5 + 0.5;
      const cellBump = fbm(px * 0.25, py * 0.18, 2);

      const hVal = mainVeins * 0.55 + microRidges * 0.22 + cellBump * 0.23;
      heightField[py * size + px] = hVal;

      // Roughness: waxy center slightly smoother (0.26), veins & margins slightly velvetier (0.48)
      const baseRough = 0.26 + mainVeins * 0.14 + THREE.MathUtils.smoothstep(absU, 0.65, 1.0) * 0.12 + cellBump * 0.08;
      const roughByte = Math.min(255, Math.max(0, Math.round(baseRough * 255)));

      // Thickness map for subsurface scattering: thick at claw/midrib, gossamer thin at upper edges
      const midribThick = Math.exp(-Math.pow(absU * 4.2, 2.0)) * 0.35;
      const basalThick = (1.0 - THREE.MathUtils.smoothstep(v, 0.0, 0.65)) * 0.55;
      const edgeThin = THREE.MathUtils.smoothstep(absU, 0.45, 0.98) * 0.28 + THREE.MathUtils.smoothstep(v, 0.4, 0.98) * 0.24;
      const thickness = THREE.MathUtils.clamp(0.45 + basalThick + midribThick - edgeThin + mainVeins * 0.1, 0.05, 1.0);
      const thickByte = Math.round(thickness * 255);

      const idx4 = (py * size + px) * 4;
      roughData[idx4] = roughByte;
      roughData[idx4 + 1] = roughByte;
      roughData[idx4 + 2] = roughByte;
      roughData[idx4 + 3] = 255;

      thickData[idx4] = thickByte;
      thickData[idx4 + 1] = thickByte;
      thickData[idx4 + 2] = thickByte;
      thickData[idx4 + 3] = 255;
    }
  }

  // Sobel / finite difference normal map from heightField
  const strength = 2.6;
  for (let py = 0; py < size; py++) {
    const pyUp = Math.max(0, py - 1);
    const pyDn = Math.min(size - 1, py + 1);
    for (let px = 0; px < size; px++) {
      const pxL = Math.max(0, px - 1);
      const pxR = Math.min(size - 1, px + 1);

      const hL = heightField[py * size + pxL];
      const hR = heightField[py * size + pxR];
      const hU = heightField[pyUp * size + px];
      const hD = heightField[pyDn * size + px];

      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const len = Math.sqrt(dx * dx + dy * dy + 1.0);

      const idx4 = (py * size + px) * 4;
      normData[idx4] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      normData[idx4 + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      normData[idx4 + 2] = Math.round(((1.0 / len) * 0.5 + 0.5) * 255);
      normData[idx4 + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(normData, size, size, THREE.RGBAFormat);
  normalMap.anisotropy = maxAniso;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughnessMap.anisotropy = maxAniso;
  roughnessMap.needsUpdate = true;

  const thicknessMap = new THREE.DataTexture(thickData, size, size, THREE.RGBAFormat);
  thicknessMap.anisotropy = maxAniso;
  thicknessMap.needsUpdate = true;

  return { normalMap, roughnessMap, thicknessMap };
}

export function createPetalTextures(cultivar: CultivarProfile, maxAniso: number): {
  outer: PetalTextureSet;
  inner: PetalTextureSet;
  sharedData: {
    normalMap: THREE.DataTexture;
    roughnessMap: THREE.DataTexture;
    thicknessMap: THREE.DataTexture;
  };
} {
  const sharedData = createPetalDataMaps(maxAniso);
  const outerAlbedo = createPetalAlbedoCanvas(cultivar, true, maxAniso);
  const innerAlbedo = createPetalAlbedoCanvas(cultivar, false, maxAniso);

  return {
    sharedData,
    outer: {
      albedoMap: outerAlbedo,
      ...sharedData,
    },
    inner: {
      albedoMap: innerAlbedo,
      ...sharedData,
    },
  };
}

export function updatePetalAlbedoForCultivar(
  outerTex: THREE.CanvasTexture,
  innerTex: THREE.CanvasTexture,
  cultivar: CultivarProfile,
  maxAniso: number,
): { outer: THREE.CanvasTexture; inner: THREE.CanvasTexture } {
  outerTex.dispose();
  innerTex.dispose();
  return {
    outer: createPetalAlbedoCanvas(cultivar, true, maxAniso),
    inner: createPetalAlbedoCanvas(cultivar, false, maxAniso),
  };
}

export function createFoliageAndStageTextures(maxAniso: number): FoliageTextureSet {
  const size = 512;

  // 1. Leaf Albedo + Normal + Roughness (glaucous blue-green tulip foliage with parallel venation)
  const leafCanvas = document.createElement('canvas');
  leafCanvas.width = size;
  leafCanvas.height = size;
  const leafCtx = leafCanvas.getContext('2d')!;
  const leafImg = leafCtx.createImageData(size, size);

  const leafHeight = new Float32Array(size * size);
  const leafNormData = new Uint8Array(size * size * 4);
  const leafRoughData = new Uint8Array(size * size * 4);

  const colDeepGreen = new THREE.Color('#2c4d32');
  const colGlaucous = new THREE.Color('#4d6f50');
  const colVein = new THREE.Color('#64825a');
  const colMargin = new THREE.Color('#7f9466');
  const tmp = new THREE.Color();

  for (let py = 0; py < size; py++) {
    const v = 1 - py / (size - 1);
    for (let px = 0; px < size; px++) {
      const u = (px / (size - 1)) * 2 - 1;
      const absU = Math.abs(u);

      // Parallel leaf veins running longitudinally
      const veinPattern = Math.pow(Math.max(0, Math.sin(u * Math.PI * 22.0)), 4.0);
      const secondaryVein = Math.pow(Math.max(0, Math.sin(u * Math.PI * 44.0 + 0.5)), 3.0);
      const midrib = Math.exp(-Math.pow(absU * 11.0, 2.0));
      const waxMottle = fbm(px * 0.04, py * 0.03, 4);

      tmp.copy(colDeepGreen).lerp(colGlaucous, 0.35 + waxMottle * 0.45);
      tmp.lerp(colVein, veinPattern * 0.28 + midrib * 0.42 + secondaryVein * 0.12);

      // Subtle translucent/yellowish rim at very edge of tulip leaf
      const edgeRim = THREE.MathUtils.smoothstep(absU, 0.88, 0.99);
      tmp.lerp(colMargin, edgeRim * 0.6);

      // Slight darkening toward base sheath
      const sheathShade = 0.78 + 0.22 * THREE.MathUtils.smoothstep(v, 0.0, 0.28);

      const idx4 = (py * size + px) * 4;
      leafImg.data[idx4] = Math.round(tmp.r * sheathShade * 255);
      leafImg.data[idx4 + 1] = Math.round(tmp.g * sheathShade * 255);
      leafImg.data[idx4 + 2] = Math.round(tmp.b * sheathShade * 255);
      leafImg.data[idx4 + 3] = 255;

      const hVal = midrib * 0.4 + veinPattern * 0.35 + secondaryVein * 0.12 + waxMottle * 0.13;
      leafHeight[py * size + px] = hVal;

      // Waxy epicuticular bloom gives soft satin roughness (0.36 - 0.58)
      const rVal = 0.36 + waxMottle * 0.16 + veinPattern * 0.08;
      const rByte = Math.round(THREE.MathUtils.clamp(rVal, 0, 1) * 255);
      leafRoughData[idx4] = rByte;
      leafRoughData[idx4 + 1] = rByte;
      leafRoughData[idx4 + 2] = rByte;
      leafRoughData[idx4 + 3] = 255;
    }
  }
  leafCtx.putImageData(leafImg, 0, 0);

  for (let py = 0; py < size; py++) {
    const pyU = Math.max(0, py - 1);
    const pyD = Math.min(size - 1, py + 1);
    for (let px = 0; px < size; px++) {
      const pxL = Math.max(0, px - 1);
      const pxR = Math.min(size - 1, px + 1);
      const dx = (leafHeight[py * size + pxL] - leafHeight[py * size + pxR]) * 2.4;
      const dy = (leafHeight[pyU * size + px] - leafHeight[pyD * size + px]) * 2.4;
      const len = Math.sqrt(dx * dx + dy * dy + 1.0);
      const idx4 = (py * size + px) * 4;
      leafNormData[idx4] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      leafNormData[idx4 + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      leafNormData[idx4 + 2] = Math.round(((1.0 / len) * 0.5 + 0.5) * 255);
      leafNormData[idx4 + 3] = 255;
    }
  }

  const leafAlbedoMap = new THREE.CanvasTexture(leafCanvas);
  leafAlbedoMap.colorSpace = THREE.SRGBColorSpace;
  leafAlbedoMap.anisotropy = maxAniso;

  const leafNormalMap = new THREE.DataTexture(leafNormData, size, size, THREE.RGBAFormat);
  leafNormalMap.anisotropy = maxAniso;
  leafNormalMap.needsUpdate = true;

  const leafRoughnessMap = new THREE.DataTexture(leafRoughData, size, size, THREE.RGBAFormat);
  leafRoughnessMap.anisotropy = maxAniso;
  leafRoughnessMap.needsUpdate = true;

  // 2. Stem Albedo & Normal (longitudinal striations + waxy glaucous dust + pale base)
  const stemSize = 256;
  const stemCanvas = document.createElement('canvas');
  stemCanvas.width = stemSize;
  stemCanvas.height = stemSize;
  const stemCtx = stemCanvas.getContext('2d')!;
  const stemImg = stemCtx.createImageData(stemSize, stemSize);
  const stemHeight = new Float32Array(stemSize * stemSize);
  const stemNormData = new Uint8Array(stemSize * stemSize * 4);

  const stemBaseCol = new THREE.Color('#7d905d');
  const stemMidCol = new THREE.Color('#476b43');
  const stemTopCol = new THREE.Color('#5a7e4f');

  for (let py = 0; py < stemSize; py++) {
    const v = 1 - py / (stemSize - 1);
    for (let px = 0; px < stemSize; px++) {
      const u = px / (stemSize - 1);
      const striation = Math.sin(u * Math.PI * 36.0) * 0.5 + 0.5;
      const waxNoise = fbm(px * 0.08, py * 0.04, 3);

      tmp.copy(stemBaseCol).lerp(stemMidCol, THREE.MathUtils.smoothstep(v, 0.0, 0.22));
      tmp.lerp(stemTopCol, THREE.MathUtils.smoothstep(v, 0.65, 1.0));
      const mod = 0.88 + striation * 0.1 + waxNoise * 0.12;

      const idx4 = (py * stemSize + px) * 4;
      stemImg.data[idx4] = Math.min(255, Math.round(tmp.r * mod * 255));
      stemImg.data[idx4 + 1] = Math.min(255, Math.round(tmp.g * mod * 255));
      stemImg.data[idx4 + 2] = Math.min(255, Math.round(tmp.b * mod * 255));
      stemImg.data[idx4 + 3] = 255;

      stemHeight[py * stemSize + px] = striation * 0.65 + waxNoise * 0.35;
    }
  }
  stemCtx.putImageData(stemImg, 0, 0);

  for (let py = 0; py < stemSize; py++) {
    const pyU = Math.max(0, py - 1);
    const pyD = Math.min(stemSize - 1, py + 1);
    for (let px = 0; px < stemSize; px++) {
      const pxL = (px - 1 + stemSize) % stemSize;
      const pxR = (px + 1) % stemSize;
      const dx = (stemHeight[py * stemSize + pxL] - stemHeight[py * stemSize + pxR]) * 1.9;
      const dy = (stemHeight[pyU * stemSize + px] - stemHeight[pyD * stemSize + px]) * 1.2;
      const len = Math.sqrt(dx * dx + dy * dy + 1.0);
      const idx4 = (py * stemSize + px) * 4;
      stemNormData[idx4] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      stemNormData[idx4 + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      stemNormData[idx4 + 2] = Math.round(((1.0 / len) * 0.5 + 0.5) * 255);
      stemNormData[idx4 + 3] = 255;
    }
  }

  const stemAlbedoMap = new THREE.CanvasTexture(stemCanvas);
  stemAlbedoMap.colorSpace = THREE.SRGBColorSpace;
  stemAlbedoMap.anisotropy = maxAniso;
  stemAlbedoMap.wrapS = THREE.RepeatWrapping;

  const stemNormalMap = new THREE.DataTexture(stemNormData, stemSize, stemSize, THREE.RGBAFormat);
  stemNormalMap.anisotropy = maxAniso;
  stemNormalMap.wrapS = THREE.RepeatWrapping;
  stemNormalMap.needsUpdate = true;

  // 3. Dark Basalt / Slate Studio Plinth Texture
  const plinthSize = 256;
  const plinthCanvas = document.createElement('canvas');
  plinthCanvas.width = plinthSize;
  plinthCanvas.height = plinthSize;
  const pCtx = plinthCanvas.getContext('2d')!;
  const pImg = pCtx.createImageData(plinthSize, plinthSize);
  const pRoughData = new Uint8Array(plinthSize * plinthSize * 4);

  for (let py = 0; py < plinthSize; py++) {
    for (let px = 0; px < plinthSize; px++) {
      const mineral = fbm(px * 0.06, py * 0.06, 4);
      const fineGrain = hash2D(px, py) * 0.12;
      const lum = 0.065 + mineral * 0.045 + fineGrain * 0.025;
      const idx4 = (py * plinthSize + px) * 4;
      pImg.data[idx4] = Math.round(lum * 255);
      pImg.data[idx4 + 1] = Math.round(lum * 1.03 * 255);
      pImg.data[idx4 + 2] = Math.round(lum * 1.08 * 255);
      pImg.data[idx4 + 3] = 255;

      const rByte = Math.round((0.55 + mineral * 0.3) * 255);
      pRoughData[idx4] = rByte;
      pRoughData[idx4 + 1] = rByte;
      pRoughData[idx4 + 2] = rByte;
      pRoughData[idx4 + 3] = 255;
    }
  }
  pCtx.putImageData(pImg, 0, 0);

  const plinthAlbedoMap = new THREE.CanvasTexture(plinthCanvas);
  plinthAlbedoMap.colorSpace = THREE.SRGBColorSpace;
  plinthAlbedoMap.anisotropy = maxAniso;

  const plinthRoughnessMap = new THREE.DataTexture(pRoughData, plinthSize, plinthSize, THREE.RGBAFormat);
  plinthRoughnessMap.anisotropy = maxAniso;
  plinthRoughnessMap.needsUpdate = true;

  // 4. Soil & Moss Collar Albedo + Normal
  const soilCanvas = document.createElement('canvas');
  soilCanvas.width = 256;
  soilCanvas.height = 256;
  const sCtx = soilCanvas.getContext('2d')!;
  const sImg = sCtx.createImageData(256, 256);
  const sNormData = new Uint8Array(256 * 256 * 4);
  const sHeight = new Float32Array(256 * 256);
  const colSoil = new THREE.Color('#231b15');
  const colMoss = new THREE.Color('#304326');

  for (let py = 0; py < 256; py++) {
    for (let px = 0; px < 256; px++) {
      const clump = fbm(px * 0.11, py * 0.11, 4);
      const grit = hash2D(px * 1.3, py * 1.7);
      const mossMask = THREE.MathUtils.smoothstep(fbm(px * 0.05 + 4.2, py * 0.05 + 1.9, 3), 0.45, 0.72);
      tmp.copy(colSoil).lerp(colMoss, mossMask * 0.7);
      const mod = 0.75 + clump * 0.4 + grit * 0.2;
      const idx4 = (py * 256 + px) * 4;
      sImg.data[idx4] = Math.min(255, Math.round(tmp.r * mod * 255));
      sImg.data[idx4 + 1] = Math.min(255, Math.round(tmp.g * mod * 255));
      sImg.data[idx4 + 2] = Math.min(255, Math.round(tmp.b * mod * 255));
      sImg.data[idx4 + 3] = 255;
      sHeight[py * 256 + px] = clump * 0.7 + grit * 0.3;
    }
  }
  sCtx.putImageData(sImg, 0, 0);

  for (let py = 0; py < 256; py++) {
    const pyU = Math.max(0, py - 1);
    const pyD = Math.min(255, py + 1);
    for (let px = 0; px < 256; px++) {
      const pxL = Math.max(0, px - 1);
      const pxR = Math.min(255, px + 1);
      const dx = (sHeight[py * 256 + pxL] - sHeight[py * 256 + pxR]) * 3.0;
      const dy = (sHeight[pyU * 256 + px] - sHeight[pyD * 256 + px]) * 3.0;
      const len = Math.sqrt(dx * dx + dy * dy + 1.0);
      const idx4 = (py * 256 + px) * 4;
      sNormData[idx4] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      sNormData[idx4 + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      sNormData[idx4 + 2] = Math.round(((1.0 / len) * 0.5 + 0.5) * 255);
      sNormData[idx4 + 3] = 255;
    }
  }

  const soilAlbedoMap = new THREE.CanvasTexture(soilCanvas);
  soilAlbedoMap.colorSpace = THREE.SRGBColorSpace;
  soilAlbedoMap.anisotropy = maxAniso;

  const soilNormalMap = new THREE.DataTexture(sNormData, 256, 256, THREE.RGBAFormat);
  soilNormalMap.anisotropy = maxAniso;
  soilNormalMap.needsUpdate = true;

  // 5. Soft Radial Contact Shadow Map
  const csCanvas = document.createElement('canvas');
  csCanvas.width = 256;
  csCanvas.height = 256;
  const csCtx = csCanvas.getContext('2d')!;
  const grad = csCtx.createRadialGradient(128, 128, 8, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0,0,0,0.85)');
  grad.addColorStop(0.42, 'rgba(0,0,0,0.48)');
  grad.addColorStop(0.78, 'rgba(0,0,0,0.12)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  csCtx.fillStyle = grad;
  csCtx.fillRect(0, 0, 256, 256);
  const contactShadowMap = new THREE.CanvasTexture(csCanvas);

  return {
    leafAlbedoMap,
    leafNormalMap,
    leafRoughnessMap,
    stemAlbedoMap,
    stemNormalMap,
    plinthAlbedoMap,
    plinthRoughnessMap,
    soilAlbedoMap,
    soilNormalMap,
    contactShadowMap,
  };
}

export interface RomanticFloralTextures {
  roseOuter: PetalTextureSet;
  roseInner: PetalTextureSet;
  roseData: {
    normalMap: THREE.DataTexture;
    roughnessMap: THREE.DataTexture;
    thicknessMap: THREE.DataTexture;
  };
  lilyAlbedoMap: THREE.CanvasTexture;
  cherryAlbedoMap: THREE.CanvasTexture;
  woodBarkMap: THREE.CanvasTexture;
}

function createRoseAlbedoCanvas(
  innerHex: string,
  outerHex: string,
  edgeHex: string,
  isInnerWhorl: boolean,
  maxAniso: number,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const cInner = new THREE.Color(innerHex);
  const cOuter = new THREE.Color(outerHex);
  const cEdge = new THREE.Color(edgeHex);
  const cClaw = new THREE.Color('#d8c98a');
  const tmp = new THREE.Color();

  for (let py = 0; py < size; py++) {
    const v = 1 - py / (size - 1);
    for (let px = 0; px < size; px++) {
      const u = (px / (size - 1)) * 2 - 1;
      const absU = Math.abs(u);
      const cell = fbm(px * 0.22, py * 0.16, 3);
      const radialVein = Math.pow(
        Math.max(0, Math.sin((u / (0.35 + v * 0.65)) * Math.PI * 14.0 + cell * 0.6)),
        4.0,
      );

      tmp.copy(isInnerWhorl ? cInner : cOuter);
      tmp.lerp(cInner, (1 - v) * 0.55);
      const rimFactor = THREE.MathUtils.smoothstep(v, 0.56, 0.98) * 0.68 + THREE.MathUtils.smoothstep(absU, 0.62, 0.98) * 0.35;
      tmp.lerp(cEdge, Math.min(1, rimFactor));
      // Subtle chartreuse/ivory nectar claw at very base
      const clawMask = (1 - THREE.MathUtils.smoothstep(v, 0.0, 0.14)) * Math.exp(-absU * absU * 4.5);
      tmp.lerp(cClaw, clawMask * 0.55);

      const mod = 0.92 + cell * 0.12 - radialVein * 0.06;
      const idx = (py * size + px) * 4;
      img.data[idx] = Math.min(255, Math.round(tmp.r * mod * 255));
      img.data[idx + 1] = Math.min(255, Math.round(tmp.g * mod * 255));
      img.data[idx + 2] = Math.min(255, Math.round(tmp.b * mod * 255));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function createRoseDataMaps(maxAniso: number): {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  thicknessMap: THREE.DataTexture;
} {
  const size = 256;
  const hField = new Float32Array(size * size);
  const rData = new Uint8Array(size * size * 4);
  const tData = new Uint8Array(size * size * 4);
  const nData = new Uint8Array(size * size * 4);

  for (let py = 0; py < size; py++) {
    const v = 1 - py / (size - 1);
    for (let px = 0; px < size; px++) {
      const u = (px / (size - 1)) * 2 - 1;
      const absU = Math.abs(u);
      const papillae = fbm(px * 0.42, py * 0.42, 3);
      const veins = Math.pow(Math.max(0, Math.sin((u / (0.35 + v * 0.65)) * Math.PI * 16.0)), 4.0);
      hField[py * size + px] = papillae * 0.55 + veins * 0.45;

      // Rose petals have soft velvety epidermal papillae (roughness ~0.46..0.66)
      const rough = Math.round((0.46 + papillae * 0.16 + veins * 0.06) * 255);
      const thick = THREE.MathUtils.clamp(
        0.58 * (1 - THREE.MathUtils.smoothstep(v, 0.0, 0.72)) -
          THREE.MathUtils.smoothstep(absU, 0.5, 0.98) * 0.25 +
          0.25,
        0.06,
        1.0,
      );
      const thickB = Math.round(thick * 255);

      const idx4 = (py * size + px) * 4;
      rData[idx4] = rough;
      rData[idx4 + 1] = rough;
      rData[idx4 + 2] = rough;
      rData[idx4 + 3] = 255;

      tData[idx4] = thickB;
      tData[idx4 + 1] = thickB;
      tData[idx4 + 2] = thickB;
      tData[idx4 + 3] = 255;
    }
  }

  for (let py = 0; py < size; py++) {
    const pyU = Math.max(0, py - 1);
    const pyD = Math.min(size - 1, py + 1);
    for (let px = 0; px < size; px++) {
      const pxL = Math.max(0, px - 1);
      const pxR = Math.min(size - 1, px + 1);
      const dx = (hField[py * size + pxL] - hField[py * size + pxR]) * 2.2;
      const dy = (hField[pyU * size + px] - hField[pyD * size + px]) * 2.2;
      const len = Math.sqrt(dx * dx + dy * dy + 1.0);
      const idx4 = (py * size + px) * 4;
      nData[idx4] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      nData[idx4 + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      nData[idx4 + 2] = Math.round(((1.0 / len) * 0.5 + 0.5) * 255);
      nData[idx4 + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(nData, size, size, THREE.RGBAFormat);
  normalMap.anisotropy = maxAniso;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(rData, size, size, THREE.RGBAFormat);
  roughnessMap.anisotropy = maxAniso;
  roughnessMap.needsUpdate = true;

  const thicknessMap = new THREE.DataTexture(tData, size, size, THREE.RGBAFormat);
  thicknessMap.anisotropy = maxAniso;
  thicknessMap.needsUpdate = true;

  return { normalMap, roughnessMap, thicknessMap };
}

function createLilyAlbedoCanvas(cultivar: CultivarProfile, maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const cBase = new THREE.Color(cultivar.lilyBaseHex);
  const cTip = new THREE.Color(cultivar.lilyTipHex);
  const cSpot = new THREE.Color(cultivar.lilySpotHex);
  const cNectar = new THREE.Color('#b6cc74');
  const tmp = new THREE.Color();

  for (let py = 0; py < size; py++) {
    const v = 1 - py / (size - 1);
    for (let px = 0; px < size; px++) {
      const u = (px / (size - 1)) * 2 - 1;
      const absU = Math.abs(u);
      tmp.copy(cBase).lerp(cTip, THREE.MathUtils.smoothstep(v, 0.14, 0.85));
      // Pale lime nectar groove at throat
      const groove = Math.exp(-absU * absU * 14.0) * (1 - THREE.MathUtils.smoothstep(v, 0.05, 0.48));
      tmp.lerp(cNectar, groove * 0.72);
      // Oriental lily crimson/rose papillae speckles along inner half
      const speckleZone = THREE.MathUtils.smoothstep(v, 0.14, 0.56) * (1 - THREE.MathUtils.smoothstep(v, 0.52, 0.76)) * (1 - THREE.MathUtils.smoothstep(absU, 0.12, 0.65));
      const dotNoise = hash2D(Math.floor(px * 0.48), Math.floor(py * 0.42));
      if (dotNoise > 0.84 && speckleZone > 0.08) {
        tmp.lerp(cSpot, speckleZone * 0.78);
      }
      const idx = (py * size + px) * 4;
      img.data[idx] = Math.min(255, Math.round(tmp.r * 255));
      img.data[idx + 1] = Math.min(255, Math.round(tmp.g * 255));
      img.data[idx + 2] = Math.min(255, Math.round(tmp.b * 255));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function createCherryAlbedoCanvas(cultivar: CultivarProfile, maxAniso: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const cBase = new THREE.Color(cultivar.cherryBaseHex);
  const cTip = new THREE.Color(cultivar.cherryTipHex);
  const cEye = new THREE.Color('#b8445c');
  const tmp = new THREE.Color();

  for (let py = 0; py < size; py++) {
    const v = 1 - py / (size - 1);
    for (let px = 0; px < size; px++) {
      const u = (px / (size - 1)) * 2 - 1;
      tmp.copy(cBase).lerp(cTip, THREE.MathUtils.smoothstep(v, 0.15, 0.88));
      const eyeMask = (1 - THREE.MathUtils.smoothstep(v, 0.0, 0.22)) * Math.exp(-u * u * 3.5);
      tmp.lerp(cEye, eyeMask * 0.65);
      const idx = (py * size + px) * 4;
      img.data[idx] = Math.min(255, Math.round(tmp.r * 255));
      img.data[idx + 1] = Math.min(255, Math.round(tmp.g * 255));
      img.data[idx + 2] = Math.min(255, Math.round(tmp.b * 255));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function createWoodBarkCanvas(maxAniso: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const cBark = new THREE.Color('#3c2b24');
  const cLenticel = new THREE.Color('#6b5246');
  const tmp = new THREE.Color();

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const grain = fbm(px * 0.12, py * 0.05, 3);
      const lenticel = Math.pow(Math.max(0, Math.sin(py * 0.55 + grain * 4.0)), 14.0) * fbm(px * 0.3, py * 0.2, 2);
      tmp.copy(cBark).lerp(cLenticel, lenticel * 0.7 + grain * 0.22);
      const idx = (py * size + px) * 4;
      img.data[idx] = Math.min(255, Math.round(tmp.r * 255));
      img.data[idx + 1] = Math.min(255, Math.round(tmp.g * 255));
      img.data[idx + 2] = Math.min(255, Math.round(tmp.b * 255));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

export function createRomanticFloralTextures(
  cultivar: CultivarProfile,
  maxAniso: number,
): RomanticFloralTextures {
  const roseData = createRoseDataMaps(maxAniso);
  return {
    roseData,
    roseOuter: {
      albedoMap: createRoseAlbedoCanvas(cultivar.roseInnerHex, cultivar.roseOuterHex, cultivar.roseEdgeHex, false, maxAniso),
      ...roseData,
    },
    roseInner: {
      albedoMap: createRoseAlbedoCanvas(cultivar.roseInnerHex, cultivar.roseOuterHex, cultivar.roseEdgeHex, true, maxAniso),
      ...roseData,
    },
    lilyAlbedoMap: createLilyAlbedoCanvas(cultivar, maxAniso),
    cherryAlbedoMap: createCherryAlbedoCanvas(cultivar, maxAniso),
    woodBarkMap: createWoodBarkCanvas(maxAniso),
  };
}

export function updateRomanticFloralTexturesForCultivar(
  textures: RomanticFloralTextures,
  cultivar: CultivarProfile,
  maxAniso: number,
): void {
  textures.roseOuter.albedoMap.dispose();
  textures.roseInner.albedoMap.dispose();
  textures.lilyAlbedoMap.dispose();
  textures.cherryAlbedoMap.dispose();

  textures.roseOuter.albedoMap = createRoseAlbedoCanvas(
    cultivar.roseInnerHex,
    cultivar.roseOuterHex,
    cultivar.roseEdgeHex,
    false,
    maxAniso,
  );
  textures.roseInner.albedoMap = createRoseAlbedoCanvas(
    cultivar.roseInnerHex,
    cultivar.roseOuterHex,
    cultivar.roseEdgeHex,
    true,
    maxAniso,
  );
  textures.lilyAlbedoMap = createLilyAlbedoCanvas(cultivar, maxAniso);
  textures.cherryAlbedoMap = createCherryAlbedoCanvas(cultivar, maxAniso);
}
