import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { addAfterEffect, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Bloom, DepthOfField, EffectComposer, ToneMapping, Vignette } from '@react-three/postprocessing';
import { DepthOfFieldEffect, ToneMappingMode } from 'postprocessing';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';

import {
  CAMERA_PRESETS,
  CameraPresetId,
  CULTIVARS,
  FocusInfo,
  SpeciesMode,
  TulipSimulationState,
} from '../types';
import {
  createFoliageAndStageTextures,
  createPetalTextures,
  createRomanticFloralTextures,
  updatePetalAlbedoForCultivar,
  updateRomanticFloralTexturesForCultivar,
} from '../textures';
import { createTepalGeometry, TEPAL_SPECS } from '../geometry/petalGeometry';
import {
  createReceptacleGeometry,
  createStemCurveData,
  createStemGeometry,
  createTulipLeafGeometry,
  LEAF_SPECS,
} from '../geometry/stemAndLeavesGeometry';
import { createPistilGeometry, createStamenGeometries } from '../geometry/interiorGeometry';
import {
  createDropletMaterial,
  createInteriorMaterials,
  createLeafMaterial,
  createPetalMaterial,
  createStemMaterial,
  SharedLightState,
} from '../materials/tulipMaterials';
import {
  BotanicalAnimationEngine,
  LeafRigNode,
  PetalRigNode,
  StamenRigNode,
  TulipRig,
} from '../systems/animationEngine';
import { WateringSystem } from '../systems/wateringSystem';
import { ArrangementManager } from '../systems/arrangementManager';
import { AtmosphereParticleSystem } from '../systems/atmosphereSystem';
import { StudioEnvironment } from './StudioEnvironment';

export interface TulipSceneHandle {
  triggerWatering: () => void;
  resetAll: () => void;
  setCameraPreset: (preset: CameraPresetId) => void;
}

interface TulipSceneContentProps {
  state: TulipSimulationState;
  isSoftwareGl: boolean;
  onBloomChange: (bloom: number) => void;
  onHoverPetalChange: (petalIndex: number | null) => void;
  onFocusChange: (info: FocusInfo) => void;
}

const _sharedKeyDir = new THREE.Vector3(2.8, 2.7, 3.1).normalize();
const _sharedBackDir = new THREE.Vector3(-1.6, 1.1, -3.4).normalize();
const _upVec = new THREE.Vector3(0, 0, 1);
const _hitNormalWorld = new THREE.Vector3();
const _normalMatrix = new THREE.Matrix3();
const _extraHeads: THREE.Vector3[] = [];

const TULIP_ARRANGE_POS = new THREE.Vector3(-0.14, 0, -0.02);
const TULIP_SOLO_POS = new THREE.Vector3(0, 0, 0);

function afterDrawSync(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  delayMs: number,
  cb: () => void,
): () => void {
  let cancelled = false;
  let timerId = 0;

  if ('fenceSync' in gl) {
    const gl2 = gl as WebGL2RenderingContext;
    const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl2.flush();
    const poll = () => {
      if (cancelled) {
        if (sync) gl2.deleteSync(sync);
        return;
      }
      const status = sync && gl2.getSyncParameter(sync, gl2.SYNC_STATUS);
      if (status === gl2.UNSIGNALED) {
        timerId = window.setTimeout(poll, 8);
        return;
      }
      if (sync) gl2.deleteSync(sync);
      timerId = window.setTimeout(() => {
        if (!cancelled) cb();
      }, delayMs);
    };
    timerId = window.setTimeout(poll, 8);
  } else {
    timerId = window.setTimeout(() => {
      if (!cancelled) cb();
    }, delayMs);
  }

  return () => {
    cancelled = true;
    clearTimeout(timerId);
  };
}

function getSpeciesDefaultTarget(mode: SpeciesMode, preset: typeof CAMERA_PRESETS[0]): [number, number, number] {
  if (mode === 'rose') return [0.0, 2.28, 0.04];
  if (mode === 'lily') return [0.0, 2.34, 0.02];
  if (mode === 'cherry') return [0.04, 2.15, 0.0];
  return preset.target;
}

export const TulipSceneContent = forwardRef<TulipSceneHandle, TulipSceneContentProps>(
  function TulipSceneContent(
    { state, isSoftwareGl, onBloomChange, onHoverPetalChange, onFocusChange },
    ref,
  ) {
    const { gl, camera, invalidate } = useThree();
    const controlsRef = useRef<OrbitControlsImpl | null>(null);
    const dofRef = useRef<DepthOfFieldEffect | null>(null);
    const reticleRef = useRef<THREE.Mesh | null>(null);

    const stateRef = useRef(state);
    stateRef.current = state;

    const callbacksRef = useRef({ onBloomChange, onHoverPetalChange, onFocusChange });
    callbacksRef.current = { onBloomChange, onHoverPetalChange, onFocusChange };

    const initialPreset = CAMERA_PRESETS.find((p) => p.id === state.cameraPreset) ?? CAMERA_PRESETS[0];
    const camPosGoal = useRef(new THREE.Vector3(...initialPreset.position));
    const camTargetGoal = useRef(new THREE.Vector3(...initialPreset.target));
    const camFovGoal = useRef(initialPreset.fov);
    const camTransitioning = useRef(false);

    const dofTargetGoal = useRef(new THREE.Vector3(...initialPreset.target));
    const dofTargetCurrent = useRef(new THREE.Vector3(...initialPreset.target));
    const focusTargetTransitioning = useRef(false);
    const reticleAge = useRef(99);
    const currentFocusLabel = useRef('Portrait');

    useEffect(() => {
      if (!isSoftwareGl) return;
      let disposed = false;
      let cancelPending: (() => void) | null = null;
      let pending = false;

      const unsubscribe = addAfterEffect(() => {
        if (disposed || pending) return;
        const needsTick =
          !stateRef.current.paused ||
          camTransitioning.current ||
          focusTargetTransitioning.current ||
          reticleAge.current < 1.1;
        if (!needsTick) return;

        pending = true;
        const context = gl.getContext() as WebGL2RenderingContext;
        cancelPending = afterDrawSync(context, 260, () => {
          pending = false;
          if (!disposed) invalidate();
        });
      });

      invalidate();
      return () => {
        disposed = true;
        unsubscribe();
        cancelPending?.();
      };
    }, [gl, invalidate, isSoftwareGl]);

    const bundle = useMemo(() => {
      const maxAniso = Math.min(8, gl.capabilities.getMaxAnisotropy());
      const cultivar = CULTIVARS[stateRef.current.cultivar];
      const foliageTextures = createFoliageAndStageTextures(maxAniso);
      const petalTextures = createPetalTextures(cultivar, maxAniso);
      const floralTextures = createRomanticFloralTextures(cultivar, maxAniso);

      const sharedLights: SharedLightState = {
        keyDir: _sharedKeyDir,
        backDir: _sharedBackDir,
        keyColor: new THREE.Color('#fff1df'),
        backColor: new THREE.Color('#ffddb8'),
      };

      const stemMaterial = createStemMaterial(foliageTextures);
      const interiorMaterials = createInteriorMaterials(cultivar);
      const dropletMaterial = createDropletMaterial(isSoftwareGl);

      const geometriesToDispose: THREE.BufferGeometry[] = [];
      const materialsToDispose: THREE.Material[] = [
        stemMaterial,
        dropletMaterial,
        interiorMaterials.ovaryMat,
        interiorMaterials.stigmaMat,
        interiorMaterials.filamentMat,
        interiorMaterials.antherMat,
        interiorMaterials.pollenMat,
      ];

      const rootGroup = new THREE.Group();
      rootGroup.position.copy(TULIP_ARRANGE_POS);

      // 1. Tulip Stem
      const stemCurve = createStemCurveData();
      const stemGeo = createStemGeometry(stemCurve);
      geometriesToDispose.push(stemGeo);
      const stemRestPositions = new Float32Array((stemGeo.attributes.position as THREE.BufferAttribute).array);
      const stemUvs = new Float32Array((stemGeo.attributes.uv as THREE.BufferAttribute).array);

      const stemMesh = new THREE.Mesh(stemGeo, stemMaterial);
      stemMesh.castShadow = true;
      stemMesh.receiveShadow = true;
      stemMesh.userData.partLabel = 'Tulip Stem';
      rootGroup.add(stemMesh);

      // 2. Tulip Flower Head Group
      const flowerHeadGroup = new THREE.Group();
      flowerHeadGroup.position.copy(stemCurve.topPosition);
      flowerHeadGroup.quaternion.copy(stemCurve.topQuaternion);
      rootGroup.add(flowerHeadGroup);

      const receptacleGeo = createReceptacleGeometry();
      geometriesToDispose.push(receptacleGeo);
      const receptacleMesh = new THREE.Mesh(receptacleGeo, stemMaterial);
      receptacleMesh.castShadow = true;
      receptacleMesh.receiveShadow = true;
      receptacleMesh.userData.partLabel = 'Tulip Receptacle';
      flowerHeadGroup.add(receptacleMesh);

      // 3. Six Individually Modeled Tulip Tepals
      const petals: PetalRigNode[] = [];
      for (const spec of TEPAL_SPECS) {
        const geo = createTepalGeometry(spec);
        geometriesToDispose.push(geo);

        const texSet = spec.isOuter ? petalTextures.outer : petalTextures.inner;
        const { material, uniforms } = createPetalMaterial(texSet, cultivar, spec.wavePhase, sharedLights);
        materialsToDispose.push(material);

        const mesh = new THREE.Mesh(geo, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.petalIndex = spec.index;
        mesh.userData.partLabel = `Tulip · ${spec.isOuter ? 'Outer Tepal' : 'Inner Petal'} ${spec.index + 1}`;

        const pivotGroup = new THREE.Group();
        pivotGroup.rotation.y = spec.azimuth;
        mesh.position.set(0, spec.baseY, spec.baseRadius);
        pivotGroup.add(mesh);
        flowerHeadGroup.add(pivotGroup);

        petals.push({
          index: spec.index,
          mesh,
          uniforms,
          baseAzimuth: spec.azimuth,
          baseRadius: spec.baseRadius,
          baseY: spec.baseY,
          nudgePos: 0,
          nudgeVel: 0,
          hoverTarget: 0,
          hoverCurrent: 0,
          effectiveBloom: 0.52,
        });
      }

      // 4. Tulip Reproductive Interior
      const pistilGroup = new THREE.Group();
      pistilGroup.position.y = 0.012;
      const { ovaryGeo, stigmaGeo } = createPistilGeometry();
      geometriesToDispose.push(ovaryGeo, stigmaGeo);

      const ovaryMesh = new THREE.Mesh(ovaryGeo, interiorMaterials.ovaryMat);
      ovaryMesh.castShadow = true;
      ovaryMesh.receiveShadow = true;
      ovaryMesh.userData.partLabel = 'Tulip Ovary';
      pistilGroup.add(ovaryMesh);

      const stigmaMesh = new THREE.Mesh(stigmaGeo, interiorMaterials.stigmaMat);
      stigmaMesh.castShadow = true;
      stigmaMesh.receiveShadow = true;
      stigmaMesh.userData.partLabel = 'Tulip Stigma';
      pistilGroup.add(stigmaMesh);
      flowerHeadGroup.add(pistilGroup);

      const stamens: StamenRigNode[] = [];
      const outerStamen = createStamenGeometries(true);
      const innerStamen = createStamenGeometries(false);
      geometriesToDispose.push(
        outerStamen.filamentGeo,
        outerStamen.antherGeo,
        innerStamen.filamentGeo,
        innerStamen.antherGeo,
      );

      const pollenDustGeo = new THREE.SphereGeometry(0.0022, 5, 4);
      geometriesToDispose.push(pollenDustGeo);

      for (let i = 0; i < 6; i++) {
        const isOuter = i % 2 === 0;
        const spec = TEPAL_SPECS[i];
        const stamenParts = isOuter ? outerStamen : innerStamen;

        const sGroup = new THREE.Group();
        sGroup.position.y = 0.01;
        sGroup.rotation.y = spec.azimuth + 0.04;

        const innerTiltGroup = new THREE.Group();
        const baseRotZ = isOuter ? -0.05 : -0.02;
        innerTiltGroup.rotation.z = baseRotZ;

        const filamentMesh = new THREE.Mesh(stamenParts.filamentGeo, interiorMaterials.filamentMat);
        filamentMesh.castShadow = true;
        filamentMesh.userData.partLabel = `Tulip Filament ${i + 1}`;
        innerTiltGroup.add(filamentMesh);

        const antherMesh = new THREE.Mesh(stamenParts.antherGeo, interiorMaterials.antherMat);
        antherMesh.position.copy(stamenParts.antherAttachPos);
        antherMesh.rotation.z = -0.05;
        antherMesh.castShadow = true;
        antherMesh.userData.partLabel = `Tulip Anther ${i + 1}`;
        innerTiltGroup.add(antherMesh);

        const pollenInst = new THREE.InstancedMesh(pollenDustGeo, interiorMaterials.pollenMat, 16);
        const dummy = new THREE.Object3D();
        for (let g = 0; g < 16; g++) {
          const side = g % 2 === 0 ? 1 : -1;
          const frac = (g / 15) * 0.78 + 0.11;
          dummy.position.set(
            stamenParts.antherAttachPos.x + Math.sin(frac * Math.PI) * 0.008 + side * 0.006,
            stamenParts.antherAttachPos.y + frac * 0.2,
            stamenParts.antherAttachPos.z + side * 0.014,
          );
          dummy.scale.setScalar(0.65 + ((g * 7) % 5) * 0.15);
          dummy.updateMatrix();
          pollenInst.setMatrixAt(g, dummy.matrix);
        }
        pollenInst.instanceMatrix.needsUpdate = true;
        pollenInst.userData.partLabel = `Tulip Pollen · Anther ${i + 1}`;
        innerTiltGroup.add(pollenInst);

        sGroup.add(innerTiltGroup);
        flowerHeadGroup.add(sGroup);

        stamens.push({
          group: innerTiltGroup,
          baseRotZ,
          isOuter,
          phase: i * 1.15,
        });
      }

      // 5. Three Tulip Leaves
      const leaves: LeafRigNode[] = [];
      const pt = new THREE.Vector3();
      const leafNames = ['Tulip Basal Leaf', 'Tulip Cauline Leaf', 'Tulip Upper Leaf'];
      for (const lSpec of LEAF_SPECS) {
        const leafGeo = createTulipLeafGeometry(lSpec, stemCurve);
        geometriesToDispose.push(leafGeo);

        const { material, uniforms } = createLeafMaterial(foliageTextures, lSpec.index * 1.9, sharedLights);
        materialsToDispose.push(material);

        const leafMesh = new THREE.Mesh(leafGeo, material);
        leafMesh.castShadow = true;
        leafMesh.receiveShadow = true;
        leafMesh.userData.partLabel = leafNames[lSpec.index] ?? 'Tulip Leaf';

        const leafGroup = new THREE.Group();
        stemCurve.curve.getPointAt(lSpec.attachT, pt);
        leafGroup.position.copy(pt);
        leafGroup.rotation.y = lSpec.azimuth;
        leafGroup.add(leafMesh);
        rootGroup.add(leafGroup);

        leaves.push({
          index: lSpec.index,
          group: leafGroup,
          mesh: leafMesh,
          uniforms,
          attachT: lSpec.attachT,
          basePos: pt.clone(),
          baseQuat: leafGroup.quaternion.clone(),
          swayOffset: 0,
          swayVel: 0,
        });
      }

      const rig: TulipRig = {
        rootGroup,
        stemMesh,
        stemRestPositions,
        stemUvs,
        stemCurve,
        flowerHeadGroup,
        petals,
        leaves,
        stamens,
        pistilGroup,
      };

      const animEngine = new BotanicalAnimationEngine();
      animEngine.setTargetBloom(stateRef.current.bloom);
      animEngine.setWindStrength(stateRef.current.windStrength);

      const wateringSystem = new WateringSystem(dropletMaterial);
      geometriesToDispose.push(
        wateringSystem.fallingMesh.geometry,
        wateringSystem.clingingMesh.geometry,
      );

      const arrangementManager = new ArrangementManager(
        cultivar,
        foliageTextures,
        floralTextures,
        sharedLights,
      );
      const atmosphereSystem = new AtmosphereParticleSystem(cultivar);

      const reticleGeo = new THREE.RingGeometry(0.032, 0.044, 32);
      const reticleMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#f4eadc'),
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthTest: false,
      });
      geometriesToDispose.push(reticleGeo);
      materialsToDispose.push(reticleMat);

      return {
        sharedLights,
        foliageTextures,
        petalTextures,
        floralTextures,
        interiorMaterials,
        rig,
        animEngine,
        wateringSystem,
        arrangementManager,
        atmosphereSystem,
        reticleGeo,
        reticleMat,
        geometriesToDispose,
        materialsToDispose,
      };
    }, [gl, isSoftwareGl]);

    // Dispose all GPU resources cleanly on unmount
    useEffect(() => {
      return () => {
        for (const g of bundle.geometriesToDispose) g.dispose();
        for (const m of bundle.materialsToDispose) m.dispose();
        bundle.petalTextures.outer.albedoMap.dispose();
        bundle.petalTextures.inner.albedoMap.dispose();
        bundle.petalTextures.sharedData.normalMap.dispose();
        bundle.petalTextures.sharedData.roughnessMap.dispose();
        bundle.petalTextures.sharedData.thicknessMap.dispose();

        bundle.floralTextures.roseOuter.albedoMap.dispose();
        bundle.floralTextures.roseInner.albedoMap.dispose();
        bundle.floralTextures.roseData.normalMap.dispose();
        bundle.floralTextures.roseData.roughnessMap.dispose();
        bundle.floralTextures.roseData.thicknessMap.dispose();
        bundle.floralTextures.lilyAlbedoMap.dispose();
        bundle.floralTextures.cherryAlbedoMap.dispose();
        bundle.floralTextures.woodBarkMap.dispose();

        Object.values(bundle.foliageTextures).forEach((tex) => tex.dispose());
        bundle.arrangementManager.dispose();
        bundle.atmosphereSystem.dispose();
      };
    }, [bundle]);

    useEffect(() => {
      bundle.animEngine.setTargetBloom(state.bloom);
      if (isSoftwareGl) invalidate();
    }, [bundle, invalidate, isSoftwareGl, state.bloom]);

    useEffect(() => {
      bundle.animEngine.setWindStrength(state.windStrength);
      if (isSoftwareGl) invalidate();
    }, [bundle, invalidate, isSoftwareGl, state.windStrength]);

    useEffect(() => {
      if (isSoftwareGl) invalidate();
    }, [invalidate, isSoftwareGl, state.paused, state.autoBloom, state.lightingMood]);

    // Sync Species Mode visibility & framing
    useEffect(() => {
      const mode = state.speciesMode;
      const isTulipVisible = mode === 'arrangement' || mode === 'tulip';
      bundle.rig.rootGroup.visible = isTulipVisible;
      bundle.rig.rootGroup.position.copy(mode === 'tulip' ? TULIP_SOLO_POS : TULIP_ARRANGE_POS);
      bundle.arrangementManager.setSpeciesMode(mode);
      bundle.wateringSystem.setArrangementSpread(mode === 'arrangement' ? 0.92 : 0.45);

      const preset = CAMERA_PRESETS.find((p) => p.id === stateRef.current.cameraPreset) ?? CAMERA_PRESETS[0];
      const nextTarget = getSpeciesDefaultTarget(mode, preset);
      camTargetGoal.current.set(...nextTarget);
      dofTargetGoal.current.set(...nextTarget);
      if (isSoftwareGl) {
        if (controlsRef.current) {
          controlsRef.current.target.copy(camTargetGoal.current);
          controlsRef.current.update();
        }
        dofTargetCurrent.current.copy(dofTargetGoal.current);
        invalidate();
      } else {
        focusTargetTransitioning.current = true;
      }
    }, [bundle, invalidate, isSoftwareGl, state.speciesMode]);

    // Live cultivar palette switching across tulip, roses, lilies, cherry blossoms & falling petals
    useEffect(() => {
      const cultivar = CULTIVARS[state.cultivar];
      const maxAniso = Math.min(8, gl.capabilities.getMaxAnisotropy());
      const updated = updatePetalAlbedoForCultivar(
        bundle.petalTextures.outer.albedoMap,
        bundle.petalTextures.inner.albedoMap,
        cultivar,
        maxAniso,
      );
      bundle.petalTextures.outer.albedoMap = updated.outer;
      bundle.petalTextures.inner.albedoMap = updated.inner;

      for (const p of bundle.rig.petals) {
        const isOuter = TEPAL_SPECS[p.index].isOuter;
        const mat = p.mesh.material as THREE.MeshPhysicalMaterial;
        mat.map = isOuter ? updated.outer : updated.inner;
        mat.sheenColor.set(cultivar.tipHex);
        mat.needsUpdate = true;
        p.uniforms.uSssColor.value.set(cultivar.sssColorHex);
      }

      bundle.interiorMaterials.filamentMat.color
        .set(cultivar.stamenHex)
        .lerp(new THREE.Color('#7f9250'), 0.35);
      bundle.interiorMaterials.antherMat.color.set(cultivar.stamenHex);
      bundle.interiorMaterials.antherMat.sheenColor.set(cultivar.pollenHex);
      bundle.interiorMaterials.pollenMat.color.set(cultivar.pollenHex);

      updateRomanticFloralTexturesForCultivar(bundle.floralTextures, cultivar, maxAniso);
      bundle.arrangementManager.updateCultivar(cultivar, bundle.floralTextures);
      bundle.atmosphereSystem.updateCultivar(cultivar);
      if (isSoftwareGl) invalidate();
    }, [bundle, gl, invalidate, isSoftwareGl, state.cultivar]);

    const applyPreset = (presetId: CameraPresetId) => {
      const preset = CAMERA_PRESETS.find((p) => p.id === presetId) ?? CAMERA_PRESETS[0];
      const target = getSpeciesDefaultTarget(stateRef.current.speciesMode, preset);
      camPosGoal.current.set(...preset.position);
      camTargetGoal.current.set(...target);
      dofTargetGoal.current.set(...target);
      camFovGoal.current = preset.fov;
      currentFocusLabel.current = preset.label;
      callbacksRef.current.onFocusChange({
        label: preset.label,
        distance: camPosGoal.current.distanceTo(dofTargetGoal.current),
      });

      if (isSoftwareGl) {
        camera.position.copy(camPosGoal.current);
        const persp = camera as THREE.PerspectiveCamera;
        persp.fov = camFovGoal.current;
        persp.updateProjectionMatrix();
        if (controlsRef.current) {
          controlsRef.current.target.copy(camTargetGoal.current);
          controlsRef.current.update();
        }
        dofTargetCurrent.current.copy(dofTargetGoal.current);
        camTransitioning.current = false;
        focusTargetTransitioning.current = false;
        invalidate();
      } else {
        camTransitioning.current = true;
        focusTargetTransitioning.current = true;
      }
    };

    useImperativeHandle(ref, () => ({
      triggerWatering: () => {
        bundle.wateringSystem.triggerWaterBurst(2.8);
        for (let i = 0; i < 6; i++) {
          bundle.animEngine.impulsePetal(bundle.rig, i, 0.14);
        }
        bundle.animEngine.impulseStem(0.06, 0.04);
        if (isSoftwareGl) invalidate();
      },
      resetAll: () => {
        bundle.animEngine.reset(bundle.rig);
        bundle.arrangementManager.reset();
        bundle.atmosphereSystem.reset(CULTIVARS[stateRef.current.cultivar]);
        bundle.wateringSystem.reset();
        applyPreset('portrait');
      },
      setCameraPreset: (preset) => applyPreset(preset),
    }));

    const focusAtEvent = (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      if (e.delta > 6) return;

      const hitPoint = e.point;
      const partLabel = (e.object.userData.partLabel as string) || 'Botanical Specimen';

      dofTargetGoal.current.copy(hitPoint);
      camTargetGoal.current.copy(hitPoint);
      currentFocusLabel.current = partLabel;

      if (isSoftwareGl) {
        if (controlsRef.current) {
          controlsRef.current.target.copy(camTargetGoal.current);
          controlsRef.current.update();
        }
        dofTargetCurrent.current.copy(dofTargetGoal.current);
        focusTargetTransitioning.current = false;
      } else {
        focusTargetTransitioning.current = true;
      }

      if (reticleRef.current) {
        reticleRef.current.position.copy(hitPoint);
        if (e.face) {
          _normalMatrix.getNormalMatrix(e.object.matrixWorld);
          _hitNormalWorld.copy(e.face.normal).applyMatrix3(_normalMatrix).normalize();
          reticleRef.current.position.addScaledVector(_hitNormalWorld, 0.008);
          reticleRef.current.quaternion.setFromUnitVectors(_upVec, _hitNormalWorld);
        }
        reticleAge.current = 0;
      }

      const dist = camera.position.distanceTo(hitPoint);
      callbacksRef.current.onFocusChange({ label: partLabel, distance: dist });

      const petalIdx = e.object.userData.petalIndex as number | undefined;
      if (petalIdx !== undefined) {
        bundle.animEngine.impulsePetal(bundle.rig, petalIdx, 0.24);
      }

      const arrFlower = e.object.userData.arrangementFlower as
        | { kind: 'rose' | 'lily'; flowerIndex: number; petalIndex: number }
        | undefined;
      if (arrFlower) {
        bundle.arrangementManager.impulseFlower(
          arrFlower.kind,
          arrFlower.flowerIndex,
          arrFlower.petalIndex,
          0.26,
        );
      }

      if ((petalIdx !== undefined || arrFlower !== undefined) && stateRef.current.clickMode === 'bloom') {
        const cur = bundle.animEngine.getTargetBloom();
        const next = cur < 0.32 ? 0.52 : cur < 0.78 ? 0.96 : 0.12;
        bundle.animEngine.setTargetBloom(next);
        callbacksRef.current.onBloomChange(next);
      }
      if (isSoftwareGl) invalidate();
    };

    const handleDoubleClick = (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      const petalIdx = e.object.userData.petalIndex as number | undefined;
      if (petalIdx !== undefined) {
        bundle.animEngine.impulsePetal(bundle.rig, petalIdx, 0.36);
      }
      const arrFlower = e.object.userData.arrangementFlower as
        | { kind: 'rose' | 'lily'; flowerIndex: number; petalIndex: number }
        | undefined;
      if (arrFlower) {
        bundle.arrangementManager.impulseFlower(
          arrFlower.kind,
          arrFlower.flowerIndex,
          arrFlower.petalIndex,
          0.34,
        );
      }
      const cur = bundle.animEngine.getTargetBloom();
      const next = cur < 0.32 ? 0.52 : cur < 0.78 ? 0.96 : 0.12;
      bundle.animEngine.setTargetBloom(next);
      callbacksRef.current.onBloomChange(next);
      if (isSoftwareGl) invalidate();
    };

    const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      document.body.style.cursor = 'pointer';
      const petalIdx = e.object.userData.petalIndex as number | undefined;
      if (petalIdx !== undefined) {
        bundle.animEngine.setHoveredPetal(bundle.rig, petalIdx);
        callbacksRef.current.onHoverPetalChange(petalIdx);
      }
    };

    const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      document.body.style.cursor = 'auto';
      bundle.animEngine.setHoveredPetal(bundle.rig, null);
      callbacksRef.current.onHoverPetalChange(null);
    };

    useFrame((_, delta) => {
      const dt = Math.min(delta, 0.05);
      const s = stateRef.current;

      const { bloomChanged, bloomValue } = bundle.animEngine.update(
        bundle.rig,
        dt,
        s.paused,
        s.autoBloom,
      );
      if (s.autoBloom && bloomChanged) {
        callbacksRef.current.onBloomChange(bloomValue);
      }

      bundle.arrangementManager.update(
        dt,
        s.paused,
        bundle.animEngine.getBloom(),
        s.windStrength,
      );

      bundle.atmosphereSystem.update(
        dt,
        s.paused,
        s.windStrength,
        CULTIVARS[s.cultivar],
        s.lightingMood,
      );

      _extraHeads.length = 0;
      bundle.arrangementManager.getVisibleHeadWorldPositions(_extraHeads);

      bundle.wateringSystem.update(bundle.rig, dt, s.paused, s.windStrength, {
        onWetnessAdd: (amt) => {
          bundle.animEngine.addWetness(amt);
          bundle.arrangementManager.addWetness(amt);
        },
        onTulipPetalImpact: (petalIdx, strength) => {
          bundle.animEngine.impulsePetal(bundle.rig, petalIdx, strength);
        },
        onArrangementImpact: (worldPos, strength) => {
          bundle.arrangementManager.impulseAtWorldPoint(worldPos, strength);
        },
        extraHeadPositions: _extraHeads,
      });

      const transDt = isSoftwareGl ? Math.min(delta, 0.22) : dt;
      const controls = controlsRef.current;
      if (controls) {
        if (camTransitioning.current) {
          const lambda = isSoftwareGl ? 9.0 : 4.8;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, camPosGoal.current.x, lambda, transDt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, camPosGoal.current.y, lambda, transDt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, camPosGoal.current.z, lambda, transDt);

          const persp = camera as THREE.PerspectiveCamera;
          const nextFov = THREE.MathUtils.damp(persp.fov, camFovGoal.current, lambda, transDt);
          if (Math.abs(nextFov - persp.fov) > 0.01) {
            persp.fov = nextFov;
            persp.updateProjectionMatrix();
          }

          if (camera.position.distanceToSquared(camPosGoal.current) < 0.001) {
            camera.position.copy(camPosGoal.current);
            persp.fov = camFovGoal.current;
            persp.updateProjectionMatrix();
            camTransitioning.current = false;
          }
        }

        if (focusTargetTransitioning.current) {
          const lambda = isSoftwareGl ? 10.0 : 5.6;
          controls.target.x = THREE.MathUtils.damp(controls.target.x, camTargetGoal.current.x, lambda, transDt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, camTargetGoal.current.y, lambda, transDt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, camTargetGoal.current.z, lambda, transDt);

          if (controls.target.distanceToSquared(camTargetGoal.current) < 0.0008) {
            controls.target.copy(camTargetGoal.current);
            focusTargetTransitioning.current = false;
          }
        }

        if (camTransitioning.current || focusTargetTransitioning.current) {
          controls.update();
        }
      }

      dofTargetCurrent.current.x = THREE.MathUtils.damp(
        dofTargetCurrent.current.x,
        dofTargetGoal.current.x,
        7.5,
        transDt,
      );
      dofTargetCurrent.current.y = THREE.MathUtils.damp(
        dofTargetCurrent.current.y,
        dofTargetGoal.current.y,
        7.5,
        transDt,
      );
      dofTargetCurrent.current.z = THREE.MathUtils.damp(
        dofTargetCurrent.current.z,
        dofTargetGoal.current.z,
        7.5,
        transDt,
      );

      if (dofRef.current && dofRef.current.target) {
        dofRef.current.target.copy(dofTargetCurrent.current);
      }

      if (reticleRef.current) {
        reticleAge.current += transDt;
        const life = reticleAge.current;
        if (life < 1.05) {
          const t = life / 1.05;
          const easeOut = 1 - Math.pow(1 - t, 3);
          reticleRef.current.visible = true;
          reticleRef.current.scale.setScalar(0.6 + easeOut * 0.85);
          bundle.reticleMat.opacity = Math.sin(t * Math.PI) * 0.72;
        } else {
          reticleRef.current.visible = false;
          bundle.reticleMat.opacity = 0;
        }
      }
    });

    return (
      <>
        <StudioEnvironment
          textures={bundle.foliageTextures}
          isSoftwareGl={isSoftwareGl}
          lightingMood={state.lightingMood}
          sharedLights={bundle.sharedLights}
        />

        <group
          onClick={focusAtEvent}
          onDoubleClick={handleDoubleClick}
          onPointerOver={handlePointerOver}
          onPointerOut={handlePointerOut}
        >
          <primitive object={bundle.rig.rootGroup} />
          <primitive object={bundle.arrangementManager.rootGroup} />
        </group>

        <primitive object={bundle.atmosphereSystem.petalMesh} />
        <primitive object={bundle.atmosphereSystem.pollenPoints} />
        <primitive object={bundle.wateringSystem.fallingMesh} />
        <primitive object={bundle.wateringSystem.clingingMesh} />

        <mesh
          ref={reticleRef}
          geometry={bundle.reticleGeo}
          material={bundle.reticleMat}
          visible={false}
          renderOrder={20}
        />

        <OrbitControls
          ref={controlsRef}
          makeDefault
          target={initialPreset.target}
          enableDamping={!isSoftwareGl}
          dampingFactor={0.055}
          enableRotate
          enableZoom
          enablePan
          rotateSpeed={0.78}
          zoomSpeed={0.85}
          panSpeed={0.65}
          minDistance={0.72}
          maxDistance={9.2}
          minPolarAngle={0.12}
          maxPolarAngle={Math.PI * 0.56}
          onStart={() => {
            camTransitioning.current = false;
            focusTargetTransitioning.current = false;
          }}
        />

        {!isSoftwareGl && (
          <EffectComposer multisampling={4} enableNormalPass={false}>
            <DepthOfField
              ref={dofRef}
              target={initialPreset.target}
              worldFocusRange={1.15}
              bokehScale={state.dofEnabled ? 4.2 : 0.0}
              height={480}
            />
            <Bloom
              intensity={0.24}
              luminanceThreshold={0.9}
              luminanceSmoothing={0.25}
              mipmapBlur
            />
            <Vignette offset={0.28} darkness={0.46} />
            <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          </EffectComposer>
        )}
      </>
    );
  },
);
