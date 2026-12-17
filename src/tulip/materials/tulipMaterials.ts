import * as THREE from 'three';
import { CultivarProfile } from '../types';
import { FoliageTextureSet, PetalTextureSet } from '../textures';

export interface SharedLightState {
  keyDir: THREE.Vector3;
  backDir: THREE.Vector3;
  keyColor: THREE.Color;
  backColor: THREE.Color;
}

export interface PetalShaderUniforms {
  uTime: { value: number };
  uWindStrength: { value: number };
  uWindDir: { value: THREE.Vector2 };
  uFlutterPhase: { value: number };
  uFlutterAmp: { value: number };
  uWetness: { value: number };
  uThicknessMap: { value: THREE.Texture };
  uSssColor: { value: THREE.Color };
  uKeyLightDir: { value: THREE.Vector3 };
  uBackLightDir: { value: THREE.Vector3 };
  uKeyLightColor: { value: THREE.Color };
  uBackLightColor: { value: THREE.Color };
}

export interface LeafShaderUniforms {
  uTime: { value: number };
  uWindStrength: { value: number };
  uWindDir: { value: THREE.Vector2 };
  uPhase: { value: number };
  uWetness: { value: number };
  uKeyLightDir: { value: THREE.Vector3 };
  uBackLightDir: { value: THREE.Vector3 };
}

export function createPetalMaterial(
  textures: PetalTextureSet,
  cultivar: CultivarProfile,
  phaseOffset: number,
  sharedLights: SharedLightState,
  options?: {
    sssColorHex?: string;
    sheenColorHex?: string;
    doubleSided?: boolean;
    sheen?: number;
    clearcoat?: number;
    flutterAmp?: number;
  },
): { material: THREE.MeshPhysicalMaterial; uniforms: PetalShaderUniforms } {
  const sssHex = options?.sssColorHex ?? cultivar.sssColorHex;
  const sheenHex = options?.sheenColorHex ?? cultivar.tipHex;
  const uniforms: PetalShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.32 },
    uWindDir: { value: new THREE.Vector2(1, 0.35).normalize() },
    uFlutterPhase: { value: phaseOffset },
    uFlutterAmp: { value: options?.flutterAmp ?? 0.014 },
    uWetness: { value: 0.0 },
    uThicknessMap: { value: textures.thicknessMap },
    uSssColor: { value: new THREE.Color(sssHex) },
    uKeyLightDir: { value: sharedLights.keyDir },
    uBackLightDir: { value: sharedLights.backDir },
    uKeyLightColor: { value: sharedLights.keyColor },
    uBackLightColor: { value: sharedLights.backColor },
  };

  const material = new THREE.MeshPhysicalMaterial({
    map: textures.albedoMap,
    normalMap: textures.normalMap,
    normalScale: new THREE.Vector2(0.72, 0.72),
    roughnessMap: textures.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    ior: 1.42,
    reflectivity: 0.42,
    clearcoat: options?.clearcoat ?? 0.22,
    clearcoatRoughness: 0.3,
    sheen: options?.sheen ?? 0.46,
    sheenRoughness: 0.56,
    sheenColor: new THREE.Color(sheenHex),
    side: options?.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    envMapIntensity: 0.95,
  });

  material.customProgramCacheKey = () =>
    options?.doubleSided ? 'tulip-petal-sss-v2-ds' : 'tulip-petal-sss-v2';

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aTepalCoord;
        uniform float uTime;
        uniform float uWindStrength;
        uniform float uFlutterPhase;
        uniform float uFlutterAmp;
        varying vec2 vTepalCoord;
        varying vec2 vPetalUv;
        varying vec3 vSssWorldNormal;
        varying vec3 vSssViewDir;
        `,
      )
      .replace(
        '#include <morphtarget_vertex>',
        `#include <morphtarget_vertex>
        vTepalCoord = aTepalCoord;
        vPetalUv = uv;
        float vLen = clamp(aTepalCoord.y, 0.0, 1.0);
        float uLat = aTepalCoord.x;
        float gust = 0.45 + 0.55 * uWindStrength;
        float wave1 = sin(uTime * 1.9 + uFlutterPhase + vLen * 3.1 + uLat * 1.3);
        float wave2 = cos(uTime * 3.1 - uFlutterPhase * 1.4 + vLen * 5.2);
        float marginLift = (0.35 + 0.65 * pow(abs(uLat), 1.6)) * pow(vLen, 1.55);
        float flutterDisp = (wave1 * 0.65 + wave2 * 0.35) * uFlutterAmp * gust * marginLift;
        transformed += objectNormal * flutterDisp;
        `,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 sssWorldPos = modelMatrix * vec4(transformed, 1.0);
        vSssWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vSssViewDir = normalize(cameraPosition - sssWorldPos.xyz);
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uThicknessMap;
        uniform vec3 uSssColor;
        uniform vec3 uKeyLightDir;
        uniform vec3 uBackLightDir;
        uniform vec3 uKeyLightColor;
        uniform vec3 uBackLightColor;
        uniform float uWetness;
        varying vec2 vTepalCoord;
        varying vec2 vPetalUv;
        varying vec3 vSssWorldNormal;
        varying vec3 vSssViewDir;
        `,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= mix(1.0, 0.87, uWetness);
        `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor *= mix(1.0, 0.42, uWetness);
        `,
      )
      .replace(
        '#include <opaque_fragment>',
        `
        vec3 nW = normalize(vSssWorldNormal);
        if (!gl_FrontFacing) nW = -nW;
        vec3 vW = normalize(vSssViewDir);
        float bioThickness = texture2D(uThicknessMap, vPetalUv).r;

        vec3 absorptionCoeff = max(vec3(0.35), (vec3(1.0) - uSssColor) * 3.8 + vec3(0.45));
        vec3 beerTransmittance = exp(-bioThickness * absorptionCoeff * 1.45);
        float thinMargin = clamp(1.06 - bioThickness * 0.78, 0.12, 0.98);

        vec3 backHalf = normalize(-uBackLightDir + nW * 0.42);
        float backScatter = pow(clamp(dot(vW, backHalf), 0.0, 1.0), 2.15);
        float backFacingMask = clamp(0.45 - 0.55 * dot(nW, uBackLightDir), 0.18, 1.0);

        vec3 keyHalf = normalize(-uKeyLightDir + nW * 0.46);
        float keyForward = pow(clamp(dot(vW, keyHalf), 0.0, 1.0), 2.75) * 0.58;

        float terminatorWrap = pow(1.0 - abs(dot(nW, uKeyLightDir)), 2.0) * 0.18;
        float rimGlow = pow(1.0 - abs(dot(vW, nW)), 2.4) * 0.28;

        vec3 scatterAlbedo = mix(diffuseColor.rgb, uSssColor * (0.45 + diffuseColor.rgb * 1.15), 0.68);
        vec3 backContrib = scatterAlbedo * uBackLightColor * (backScatter * backFacingMask * 2.15 + rimGlow * 0.45);
        vec3 keyContrib = scatterAlbedo * uKeyLightColor * (keyForward * 0.85 + terminatorWrap * 0.42);
        outgoingLight += (backContrib + keyContrib) * beerTransmittance * thinMargin;

        #include <opaque_fragment>
        `,
      );
  };

  return { material, uniforms };
}

export function createLeafMaterial(
  textures: FoliageTextureSet,
  phaseOffset: number,
  sharedLights: { keyDir: THREE.Vector3; backDir: THREE.Vector3 },
): { material: THREE.MeshPhysicalMaterial; uniforms: LeafShaderUniforms } {
  const uniforms: LeafShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.32 },
    uWindDir: { value: new THREE.Vector2(1, 0.35).normalize() },
    uPhase: { value: phaseOffset },
    uWetness: { value: 0.0 },
    uKeyLightDir: { value: sharedLights.keyDir },
    uBackLightDir: { value: sharedLights.backDir },
  };

  const material = new THREE.MeshPhysicalMaterial({
    map: textures.leafAlbedoMap,
    normalMap: textures.leafNormalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.leafRoughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    ior: 1.45,
    clearcoat: 0.16,
    clearcoatRoughness: 0.42,
    sheen: 0.28,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color('#86a57d'),
    side: THREE.FrontSide,
    envMapIntensity: 0.8,
  });

  material.customProgramCacheKey = () => 'tulip-leaf-sss-v1';

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aLeafCoord;
        uniform float uTime;
        uniform float uWindStrength;
        uniform float uPhase;
        varying vec2 vLeafCoord;
        varying vec3 vLeafWorldNormal;
        varying vec3 vLeafViewDir;
        `,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLeafCoord = aLeafCoord;
        float vL = clamp(aLeafCoord.y, 0.0, 1.0);
        float uL = aLeafCoord.x;
        float windAmp = 0.008 + 0.026 * uWindStrength;
        float tipFlex = pow(vL, 1.7);
        float ripple = sin(uTime * 1.45 + uPhase + vL * 2.8) * 0.7 + cos(uTime * 2.3 - uPhase + uL * 1.5) * 0.3;
        transformed.z += ripple * windAmp * tipFlex;
        transformed.x += sin(uTime * 1.1 + uPhase * 0.7 + vL * 2.1) * windAmp * 0.55 * tipFlex;
        `,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 leafWorldPos = modelMatrix * vec4(transformed, 1.0);
        vLeafWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vLeafViewDir = normalize(cameraPosition - leafWorldPos.xyz);
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uKeyLightDir;
        uniform vec3 uBackLightDir;
        uniform float uWetness;
        varying vec2 vLeafCoord;
        varying vec3 vLeafWorldNormal;
        varying vec3 vLeafViewDir;
        `,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= mix(1.0, 0.84, uWetness);
        `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor *= mix(1.0, 0.45, uWetness);
        `,
      )
      .replace(
        '#include <opaque_fragment>',
        `
        vec3 lnW = normalize(vLeafWorldNormal);
        vec3 lvW = normalize(vLeafViewDir);
        float thinLeaf = 0.25 + 0.45 * smoothstep(0.3, 1.0, abs(vLeafCoord.x)) + 0.3 * smoothstep(0.4, 1.0, vLeafCoord.y);
        float backChl = pow(clamp(dot(lvW, normalize(-uBackLightDir + lnW * 0.35)), 0.0, 1.0), 2.5);
        float keyChl = pow(clamp(dot(lvW, normalize(-uKeyLightDir + lnW * 0.4)), 0.0, 1.0), 2.6) * 0.45;
        vec3 chlColor = vec3(0.38, 0.56, 0.22);
        outgoingLight += chlColor * diffuseColor.rgb * thinLeaf * (backChl * 0.85 + keyChl * 0.5);
        #include <opaque_fragment>
        `,
      );
  };

  return { material, uniforms };
}

export function createStemMaterial(textures: FoliageTextureSet): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    map: textures.stemAlbedoMap,
    normalMap: textures.stemNormalMap,
    normalScale: new THREE.Vector2(0.36, 0.36),
    roughness: 0.38,
    metalness: 0.0,
    clearcoat: 0.18,
    clearcoatRoughness: 0.42,
    sheen: 0.2,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color('#8ea885'),
    envMapIntensity: 0.78,
  });
}

export interface InteriorMaterials {
  ovaryMat: THREE.MeshPhysicalMaterial;
  stigmaMat: THREE.MeshPhysicalMaterial;
  filamentMat: THREE.MeshPhysicalMaterial;
  antherMat: THREE.MeshPhysicalMaterial;
  pollenMat: THREE.MeshStandardMaterial;
}

export function createInteriorMaterials(cultivar: CultivarProfile): InteriorMaterials {
  const ovaryMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#9fb56b'),
    roughness: 0.36,
    metalness: 0.0,
    clearcoat: 0.28,
    clearcoatRoughness: 0.35,
    sheen: 0.2,
    sheenColor: new THREE.Color('#d2dfa4'),
  });

  const stigmaMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#e5deb1'),
    roughness: 0.28,
    metalness: 0.0,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24,
    sheen: 0.35,
    sheenColor: new THREE.Color('#f6efd2'),
  });

  const filamentMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(cultivar.stamenHex).lerp(new THREE.Color('#7f9250'), 0.35),
    roughness: 0.34,
    metalness: 0.0,
    clearcoat: 0.22,
    clearcoatRoughness: 0.4,
  });

  const antherMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(cultivar.stamenHex),
    roughness: 0.74,
    metalness: 0.02,
    sheen: 0.75,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(cultivar.pollenHex),
  });

  const pollenMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(cultivar.pollenHex),
    roughness: 0.88,
    metalness: 0.0,
  });

  return { ovaryMat, stigmaMat, filamentMat, antherMat, pollenMat };
}

export function createDropletMaterial(isSoftwareGl: boolean): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#d8eeff'),
    roughness: 0.02,
    metalness: isSoftwareGl ? 0.15 : 0.0,
    ior: 1.333,
    reflectivity: 0.95,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transmission: isSoftwareGl ? 0 : 0.94,
    thickness: 0.12,
    attenuationColor: new THREE.Color('#e3f4ff'),
    attenuationDistance: 1.2,
    transparent: true,
    opacity: isSoftwareGl ? 0.36 : 1.0,
    depthWrite: !isSoftwareGl,
    envMapIntensity: 1.5,
  });
}

export function createCherryAndBabysBreathMaterials(
  cherryAlbedoMap: THREE.CanvasTexture,
  woodBarkMap: THREE.CanvasTexture,
) {
  const cherryPetalMat = new THREE.MeshPhysicalMaterial({
    map: cherryAlbedoMap,
    roughness: 0.34,
    metalness: 0.0,
    sheen: 0.55,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color('#ffeef2'),
    clearcoat: 0.1,
    side: THREE.DoubleSide,
    envMapIntensity: 0.9,
  });

  const cherryBudMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#df9aa6'),
    roughness: 0.42,
    sheen: 0.35,
    sheenColor: new THREE.Color('#fce6eb'),
  });

  const cherryWoodMat = new THREE.MeshStandardMaterial({
    map: woodBarkMap,
    roughness: 0.78,
    metalness: 0.02,
  });

  const babysBreathMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f7f4ee'),
    roughness: 0.42,
    sheen: 0.48,
    sheenColor: new THREE.Color('#ffffff'),
    side: THREE.DoubleSide,
    envMapIntensity: 0.85,
  });

  const babysBreathPedicelMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#667e58'),
    roughness: 0.58,
    metalness: 0.0,
  });

  return {
    cherryPetalMat,
    cherryBudMat,
    cherryWoodMat,
    babysBreathMat,
    babysBreathPedicelMat,
  };
}
