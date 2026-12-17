import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { SharedLightState } from '../materials/tulipMaterials';
import { FoliageTextureSet } from '../textures';
import { LightingMood } from '../types';

interface StudioEnvironmentProps {
  textures: FoliageTextureSet;
  isSoftwareGl: boolean;
  lightingMood: LightingMood;
  sharedLights: SharedLightState;
}

const SUN_KEY = new THREE.Color('#fff1df');
const SUN_BACK = new THREE.Color('#ffddb8');
const SUN_HEMI_SKY = new THREE.Color('#8faed4');
const SUN_FILL = new THREE.Color('#a9c4eb');
const SUN_BG = new THREE.Color('#090a0d');
const SUN_TOP = new THREE.Color('#181a20');
const SUN_MID = new THREE.Color('#0c0e12');
const SUN_BOT = new THREE.Color('#060709');

const MOON_KEY = new THREE.Color('#c7dbff');
const MOON_BACK = new THREE.Color('#a8c4ff');
const MOON_HEMI_SKY = new THREE.Color('#445e92');
const MOON_FILL = new THREE.Color('#6b88c4');
const MOON_BG = new THREE.Color('#040711');
const MOON_TOP = new THREE.Color('#0d1629');
const MOON_MID = new THREE.Color('#060a14');
const MOON_BOT = new THREE.Color('#03050a');

const _targetKey = new THREE.Color();
const _targetBack = new THREE.Color();
const _targetHemi = new THREE.Color();
const _targetFill = new THREE.Color();
const _targetBg = new THREE.Color();
const _targetTop = new THREE.Color();
const _targetMid = new THREE.Color();
const _targetBot = new THREE.Color();

export function StudioEnvironment({
  textures,
  isSoftwareGl,
  lightingMood,
  sharedLights,
}: StudioEnvironmentProps) {
  const { gl, scene } = useThree();

  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const fillLightRef = useRef<THREE.DirectionalLight | null>(null);
  const backLightRef = useRef<THREE.DirectionalLight | null>(null);
  const cupLightRef = useRef<THREE.PointLight | null>(null);

  useEffect(() => {
    const pmremGenerator = new THREE.PMREMGenerator(gl);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.background = new THREE.Color('#090a0d');
    scene.fog = new THREE.FogExp2(0x090a0d, 0.072);
    pmremGenerator.dispose();

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
    }

    return () => {
      scene.environment = null;
      envTex.dispose();
    };
  }, [gl, scene, isSoftwareGl]);

  const {
    backdropGeo,
    backdropMat,
    floorGeo,
    floorMat,
    contactGeo,
    contactMat,
    plinthGeo,
    plinthMat,
    soilGeo,
    soilMat,
    keyTarget,
    fillTarget,
    backTarget,
  } = useMemo(() => {
    const bGeo = new THREE.SphereGeometry(22, 32, 24);
    const bMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: SUN_TOP.clone() },
        uMidColor: { value: SUN_MID.clone() },
        uBotColor: { value: SUN_BOT.clone() },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uBotColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp((vWorldPos.y + 4.0) / 14.0, 0.0, 1.0);
          vec3 col = mix(uBotColor, uMidColor, smoothstep(0.0, 0.45, h));
          col = mix(col, uTopColor, smoothstep(0.45, 1.0, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const fGeo = new THREE.CircleGeometry(10, 64);
    fGeo.rotateX(-Math.PI / 2);
    const fMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#090a0d'),
      roughness: 0.92,
      metalness: 0.04,
      transparent: true,
      alphaMap: textures.contactShadowMap,
    });

    const cGeo = new THREE.PlaneGeometry(4.2, 4.2);
    cGeo.rotateX(-Math.PI / 2);
    const cMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    // Widened basalt plinth supporting the full multi-species romantic bouquet
    const plinthProfile = [
      new THREE.Vector2(0.0, -0.14),
      new THREE.Vector2(1.06, -0.14),
      new THREE.Vector2(1.08, -0.12),
      new THREE.Vector2(1.04, -0.018),
      new THREE.Vector2(1.0, 0.0),
      new THREE.Vector2(0.86, 0.0),
      new THREE.Vector2(0.82, -0.024),
      new THREE.Vector2(0.0, -0.024),
    ];
    const pGeo = new THREE.LatheGeometry(plinthProfile, 64);
    const pMat = new THREE.MeshStandardMaterial({
      map: textures.plinthAlbedoMap,
      roughnessMap: textures.plinthRoughnessMap,
      roughness: 0.9,
      metalness: 0.08,
      envMapIntensity: 0.62,
    });

    const sGeo = new THREE.SphereGeometry(0.84, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.52);
    sGeo.scale(1.0, 0.11, 1.0);
    const sMat = new THREE.MeshStandardMaterial({
      map: textures.soilAlbedoMap,
      normalMap: textures.soilNormalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.94,
      metalness: 0.0,
    });

    const kTarget = new THREE.Object3D();
    kTarget.position.set(0, 2.2, 0);
    const fiTarget = new THREE.Object3D();
    fiTarget.position.set(0, 2.1, 0);
    const baTarget = new THREE.Object3D();
    baTarget.position.set(0, 2.55, 0);

    return {
      backdropGeo: bGeo,
      backdropMat: bMat,
      floorGeo: fGeo,
      floorMat: fMat,
      contactGeo: cGeo,
      contactMat: cMat,
      plinthGeo: pGeo,
      plinthMat: pMat,
      soilGeo: sGeo,
      soilMat: sMat,
      keyTarget: kTarget,
      fillTarget: fiTarget,
      backTarget: baTarget,
    };
  }, [textures]);

  useEffect(() => {
    return () => {
      backdropGeo.dispose();
      backdropMat.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      contactGeo.dispose();
      contactMat.dispose();
      plinthGeo.dispose();
      plinthMat.dispose();
      soilGeo.dispose();
      soilMat.dispose();
    };
  }, [
    backdropGeo,
    backdropMat,
    floorGeo,
    floorMat,
    contactGeo,
    contactMat,
    plinthGeo,
    plinthMat,
    soilGeo,
    soilMat,
  ]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.08);
    const lerpAlpha = Math.min(1, dt * 3.5);
    const isMoon = lightingMood === 'moonlit';

    _targetKey.copy(isMoon ? MOON_KEY : SUN_KEY);
    _targetBack.copy(isMoon ? MOON_BACK : SUN_BACK);
    _targetHemi.copy(isMoon ? MOON_HEMI_SKY : SUN_HEMI_SKY);
    _targetFill.copy(isMoon ? MOON_FILL : SUN_FILL);
    _targetBg.copy(isMoon ? MOON_BG : SUN_BG);
    _targetTop.copy(isMoon ? MOON_TOP : SUN_TOP);
    _targetMid.copy(isMoon ? MOON_MID : SUN_MID);
    _targetBot.copy(isMoon ? MOON_BOT : SUN_BOT);

    if (keyLightRef.current) {
      keyLightRef.current.color.lerp(_targetKey, lerpAlpha);
      keyLightRef.current.intensity = THREE.MathUtils.damp(
        keyLightRef.current.intensity,
        isMoon ? 1.85 : 2.65,
        4.0,
        dt,
      );
    }
    if (backLightRef.current) {
      backLightRef.current.color.lerp(_targetBack, lerpAlpha);
      backLightRef.current.intensity = THREE.MathUtils.damp(
        backLightRef.current.intensity,
        isMoon ? 2.55 : 3.2,
        4.0,
        dt,
      );
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.color.lerp(_targetHemi, lerpAlpha);
      hemiLightRef.current.intensity = THREE.MathUtils.damp(
        hemiLightRef.current.intensity,
        isMoon ? 0.56 : 0.72,
        4.0,
        dt,
      );
    }
    if (fillLightRef.current) {
      fillLightRef.current.color.lerp(_targetFill, lerpAlpha);
      fillLightRef.current.intensity = THREE.MathUtils.damp(
        fillLightRef.current.intensity,
        isMoon ? 0.85 : 0.75,
        4.0,
        dt,
      );
    }
    if (cupLightRef.current) {
      cupLightRef.current.color.lerp(_targetKey, lerpAlpha);
      cupLightRef.current.intensity = THREE.MathUtils.damp(
        cupLightRef.current.intensity,
        isMoon ? 0.65 : 0.9,
        4.0,
        dt,
      );
    }

    if (scene.background instanceof THREE.Color) {
      scene.background.lerp(_targetBg, lerpAlpha);
    }
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.lerp(_targetBg, lerpAlpha);
    }

    backdropMat.uniforms.uTopColor.value.lerp(_targetTop, lerpAlpha);
    backdropMat.uniforms.uMidColor.value.lerp(_targetMid, lerpAlpha);
    backdropMat.uniforms.uBotColor.value.lerp(_targetBot, lerpAlpha);

    sharedLights.keyColor.lerp(_targetKey, lerpAlpha);
    sharedLights.backColor.lerp(_targetBack, lerpAlpha);
  });

  return (
    <group>
      <mesh geometry={backdropGeo} material={backdropMat} />
      <mesh geometry={floorGeo} material={floorMat} position={[0, -0.14, 0]} receiveShadow />
      <mesh geometry={contactGeo} material={contactMat} position={[0, -0.136, 0]} />
      <mesh geometry={plinthGeo} material={plinthMat} castShadow receiveShadow />
      <mesh geometry={soilGeo} material={soilMat} position={[0, -0.02, 0]} receiveShadow />

      <primitive object={keyTarget} />
      <primitive object={fillTarget} />
      <primitive object={backTarget} />

      <directionalLight
        ref={keyLightRef}
        color={0xfff1df}
        intensity={2.65}
        position={[2.8, 4.9, 3.1]}
        target={keyTarget}
        castShadow={!isSoftwareGl}
        shadow-mapSize={[isSoftwareGl ? 1024 : 2048, isSoftwareGl ? 1024 : 2048]}
        shadow-camera-near={1.0}
        shadow-camera-far={12.0}
        shadow-camera-left={-2.8}
        shadow-camera-right={2.8}
        shadow-camera-top={3.9}
        shadow-camera-bottom={-2.1}
        shadow-bias={-0.0004}
        shadow-normalBias={0.016}
        shadow-radius={3.2}
      />

      <hemisphereLight ref={hemiLightRef} args={[0x8faed4, 0x181512, 0.72]} />

      <directionalLight
        ref={fillLightRef}
        color={0xa9c4eb}
        intensity={0.75}
        position={[-3.4, 2.8, 2.2]}
        target={fillTarget}
      />

      <directionalLight
        ref={backLightRef}
        color={0xffddb8}
        intensity={3.2}
        position={[-1.6, 3.8, -3.4]}
        target={backTarget}
      />

      <pointLight
        ref={cupLightRef}
        color={0xfff5e6}
        intensity={0.9}
        position={[0.15, 4.2, 0.35]}
        distance={5.0}
        decay={1.5}
      />

      {!isSoftwareGl && (
        <>
          <rectAreaLight
            color={0xfff6eb}
            intensity={2.3}
            width={1.9}
            height={3.2}
            position={[2.8, 3.1, 1.4]}
            onUpdate={(self) => self.lookAt(0, 2.5, 0)}
          />
          <rectAreaLight
            color={0xd9e8ff}
            intensity={1.8}
            width={2.2}
            height={2.6}
            position={[-2.6, 3.0, -1.8]}
            onUpdate={(self) => self.lookAt(0, 2.4, 0)}
          />
        </>
      )}
    </group>
  );
}
