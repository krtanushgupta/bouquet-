import * as THREE from 'three';
import {
  createBabysBreathFloretGeometry,
  createBabysBreathPedicelGeometry,
  createCherryPetalGeometry,
  createLilyTepalGeometry,
} from '../geometry/companionFlowersGeometry';
import {
  createRoseCalyxAndSepals,
  createRoseLeafletGeometry,
  createRosePetalGeometry,
  createRosePetalSpecs,
  createWoodyStemCurve,
  RosePetalSpec,
} from '../geometry/roseGeometry';
import {
  createCherryAndBabysBreathMaterials,
  createLeafMaterial,
  createPetalMaterial,
  createStemMaterial,
  PetalShaderUniforms,
  SharedLightState,
} from '../materials/tulipMaterials';
import { FoliageTextureSet, RomanticFloralTextures } from '../textures';
import { CultivarProfile, SpeciesMode } from '../types';
import { sampleTurbulentWind } from './windField';

interface RosePetalNode {
  mesh: THREE.Mesh;
  spec: RosePetalSpec;
  nudgePos: number;
  nudgeVel: number;
  hoverTarget: number;
  hoverCurrent: number;
}

interface RoseSpecimen {
  kind: 'rose';
  isHero: boolean;
  rootGroup: THREE.Group;
  arrangePos: THREE.Vector3;
  soloPos: THREE.Vector3;
  stemMesh: THREE.Mesh;
  stemRest: Float32Array;
  stemUvs: Float32Array;
  stemCurve: THREE.CatmullRomCurve3;
  topPos: THREE.Vector3;
  topTangent: THREE.Vector3;
  headGroup: THREE.Group;
  petals: RosePetalNode[];
  bloomScale: number;
  stiffness: number;
  damping: number;
  bendX: number;
  bendZ: number;
  velX: number;
  velZ: number;
  nodX: number;
  nodZ: number;
  nodVelX: number;
  nodVelZ: number;
}

interface LilyTepalNode {
  mesh: THREE.Mesh;
  azimuth: number;
  phase: number;
  nudgePos: number;
  nudgeVel: number;
}

interface LilySpecimen {
  kind: 'lily';
  isHero: boolean;
  rootGroup: THREE.Group;
  arrangePos: THREE.Vector3;
  soloPos: THREE.Vector3;
  stemMesh: THREE.Mesh;
  stemRest: Float32Array;
  stemUvs: Float32Array;
  stemCurve: THREE.CatmullRomCurve3;
  topPos: THREE.Vector3;
  topTangent: THREE.Vector3;
  headGroup: THREE.Group;
  tepals: LilyTepalNode[];
  stamens: THREE.Group[];
  stiffness: number;
  damping: number;
  bendX: number;
  bendZ: number;
  velX: number;
  velZ: number;
  nodX: number;
  nodZ: number;
  nodVelX: number;
  nodVelZ: number;
}

interface CherryBlossomCluster {
  group: THREE.Group;
  baseQuat: THREE.Quaternion;
  petals: THREE.Mesh[];
  phase: number;
  flutterPos: number;
  flutterVel: number;
}

interface CherryBranchRig {
  rootGroup: THREE.Group;
  arrangePos: THREE.Vector3;
  soloPos: THREE.Vector3;
  stemMesh: THREE.Mesh;
  stemRest: Float32Array;
  stemUvs: Float32Array;
  topPos: THREE.Vector3;
  clusters: CherryBlossomCluster[];
  bendX: number;
  bendZ: number;
  velX: number;
  velZ: number;
}

interface BabysBreathSpray {
  rootGroup: THREE.Group;
  stemMesh: THREE.Mesh;
  stemRest: Float32Array;
  stemUvs: Float32Array;
  topGroup: THREE.Group;
  topPos: THREE.Vector3;
  floretCount: number;
  bendX: number;
  bendZ: number;
  velX: number;
  velZ: number;
  phase: number;
}

const _up = new THREE.Vector3(0, 1, 0);
const _tangent = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _wind = new THREE.Vector3();
const _petalWind = new THREE.Vector3();
const _worldTmp = new THREE.Vector3();

export class ArrangementManager {
  public readonly rootGroup = new THREE.Group();

  private roses: RoseSpecimen[] = [];
  private lilies: LilySpecimen[] = [];
  private cherryBranch!: CherryBranchRig;
  private babysBreathSprays: BabysBreathSpray[] = [];
  private roseUniforms: PetalShaderUniforms[] = [];
  private roseMaterials: THREE.MeshPhysicalMaterial[] = [];
  private lilyUniforms: PetalShaderUniforms[] = [];
  private lilyMaterials: THREE.MeshPhysicalMaterial[] = [];
  private cherryMat!: THREE.MeshPhysicalMaterial;
  private cherryBudMat!: THREE.MeshPhysicalMaterial;
  private geometriesToDispose: THREE.BufferGeometry[] = [];
  private materialsToDispose: THREE.Material[] = [];

  private elapsedTime = 0;
  private wetness = 0.14;
  private speciesMode: SpeciesMode = 'arrangement';

  constructor(
    cultivar: CultivarProfile,
    foliageTextures: FoliageTextureSet,
    floralTextures: RomanticFloralTextures,
    sharedLights: SharedLightState,
  ) {
    const stemMat = createStemMaterial(foliageTextures);
    const leafRes = createLeafMaterial(foliageTextures, 1.4, sharedLights);
    const companionMats = createCherryAndBabysBreathMaterials(
      floralTextures.cherryAlbedoMap,
      floralTextures.woodBarkMap,
    );
    this.cherryMat = companionMats.cherryPetalMat;
    this.cherryBudMat = companionMats.cherryBudMat;

    this.materialsToDispose.push(
      stemMat,
      leafRes.material,
      companionMats.cherryPetalMat,
      companionMats.cherryBudMat,
      companionMats.cherryWoodMat,
      companionMats.babysBreathMat,
      companionMats.babysBreathPedicelMat,
    );

    // 1. Garden Roses (shared 6 representative tier geometries + 2 physical SSS materials for speed & richness)
    const roseSpecs = createRosePetalSpecs(26);
    const repIndices = [0, 5, 10, 15, 20, 25];
    const roseGeos = repIndices.map((idx) => createRosePetalGeometry(roseSpecs[idx]));
    this.geometriesToDispose.push(...roseGeos);

    const roseInnerMatRes = createPetalMaterial(
      floralTextures.roseInner,
      cultivar,
      0.5,
      sharedLights,
      {
        sssColorHex: cultivar.roseSssHex,
        sheenColorHex: cultivar.roseEdgeHex,
        doubleSided: true,
        sheen: 0.72,
        clearcoat: 0.14,
        flutterAmp: 0.008,
      },
    );
    const roseOuterMatRes = createPetalMaterial(
      floralTextures.roseOuter,
      cultivar,
      1.9,
      sharedLights,
      {
        sssColorHex: cultivar.roseSssHex,
        sheenColorHex: cultivar.roseEdgeHex,
        doubleSided: true,
        sheen: 0.68,
        clearcoat: 0.16,
        flutterAmp: 0.011,
      },
    );
    this.roseUniforms.push(roseInnerMatRes.uniforms, roseOuterMatRes.uniforms);
    this.roseMaterials.push(roseInnerMatRes.material, roseOuterMatRes.material);
    this.materialsToDispose.push(roseInnerMatRes.material, roseOuterMatRes.material);

    const { calyxGeo, sepalGeo } = createRoseCalyxAndSepals();
    const roseLeafGeo = createRoseLeafletGeometry(0.28, 0.15);
    const thornGeo = new THREE.ConeGeometry(0.013, 0.048, 6);
    this.geometriesToDispose.push(calyxGeo, sepalGeo, roseLeafGeo, thornGeo);

    const roseConfigs = [
      {
        isHero: true,
        arrangePos: new THREE.Vector3(0.32, 0, 0.34),
        soloPos: new THREE.Vector3(0, 0, 0),
        headOffset: new THREE.Vector3(-0.04, 2.28, 0.08),
        tiltEuler: new THREE.Euler(0.18, -0.35, -0.06),
        bloomScale: 1.04,
        stiffness: 22.0,
        damping: 5.2,
      },
      {
        isHero: false,
        arrangePos: new THREE.Vector3(-0.56, 0, 0.24),
        soloPos: new THREE.Vector3(-0.56, 0, 0.24),
        headOffset: new THREE.Vector3(-0.08, 2.02, 0.05),
        tiltEuler: new THREE.Euler(0.22, 0.45, 0.1),
        bloomScale: 0.86,
        stiffness: 24.0,
        damping: 5.6,
      },
      {
        isHero: false,
        arrangePos: new THREE.Vector3(0.62, 0, -0.02),
        soloPos: new THREE.Vector3(0.62, 0, -0.02),
        headOffset: new THREE.Vector3(0.09, 1.92, -0.04),
        tiltEuler: new THREE.Euler(0.12, -0.7, -0.14),
        bloomScale: 0.56, // graceful tight garden rosebud
        stiffness: 27.0,
        damping: 6.0,
      },
    ];

    roseConfigs.forEach((cfg, rIdx) => {
      const rGroup = new THREE.Group();
      rGroup.position.copy(cfg.arrangePos);

      const stemData = createWoodyStemCurve(
        [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(cfg.headOffset.x * 0.25, cfg.headOffset.y * 0.35, cfg.headOffset.z * 0.25),
          new THREE.Vector3(cfg.headOffset.x * 0.68, cfg.headOffset.y * 0.72, cfg.headOffset.z * 0.68),
          cfg.headOffset.clone(),
        ],
        0.031,
        0.02,
        12,
        24,
      );
      this.geometriesToDispose.push(stemData.geometry);

      const stemMesh = new THREE.Mesh(stemData.geometry, stemMat);
      stemMesh.castShadow = true;
      stemMesh.receiveShadow = true;
      stemMesh.userData.partLabel = rIdx === 0 ? 'Garden Rose Cane' : 'Rose Cane';
      rGroup.add(stemMesh);

      // Rose thorns along cane
      const thornPt = new THREE.Vector3();
      for (let tIdx = 0; tIdx < 4; tIdx++) {
        const tt = 0.2 + tIdx * 0.18;
        stemData.curve.getPointAt(tt, thornPt);
        const thorn = new THREE.Mesh(thornGeo, stemMat);
        const ang = tIdx * 2.1 + rIdx;
        thorn.position.copy(thornPt);
        thorn.rotation.set(Math.cos(ang) * 1.1, ang, Math.sin(ang) * 1.1);
        thorn.userData.partLabel = 'Rose Thorn';
        rGroup.add(thorn);
      }

      // Compound rose foliage along stem
      for (let lIdx = 0; lIdx < 2; lIdx++) {
        const lt = 0.32 + lIdx * 0.24;
        stemData.curve.getPointAt(lt, thornPt);
        const leafCluster = new THREE.Group();
        leafCluster.position.copy(thornPt);
        leafCluster.rotation.y = lIdx * 2.7 + rIdx * 1.3;
        leafCluster.rotation.x = 0.45;
        for (let f = -1; f <= 1; f++) {
          const leaflet = new THREE.Mesh(roseLeafGeo, leafRes.material);
          leaflet.position.set(f * 0.08, 0, f === 0 ? 0.14 : 0.04);
          leaflet.rotation.y = f * 0.58;
          leaflet.scale.setScalar(f === 0 ? 1.0 : 0.78);
          leaflet.castShadow = true;
          leaflet.receiveShadow = true;
          leaflet.userData.partLabel = 'Rose Leaf';
          leafCluster.add(leaflet);
        }
        rGroup.add(leafCluster);
      }

      const headGroup = new THREE.Group();
      headGroup.position.copy(stemData.topPosition);
      rGroup.add(headGroup);

      const headTiltGroup = new THREE.Group();
      headTiltGroup.rotation.copy(cfg.tiltEuler);
      headGroup.add(headTiltGroup);

      const calyx = new THREE.Mesh(calyxGeo, stemMat);
      calyx.castShadow = true;
      calyx.userData.partLabel = 'Rose Calyx';
      headTiltGroup.add(calyx);

      for (let s = 0; s < 5; s++) {
        const sep = new THREE.Mesh(sepalGeo, leafRes.material);
        const sa = (s / 5) * Math.PI * 2;
        sep.rotation.y = sa;
        sep.position.set(Math.sin(sa) * 0.048, -0.015, Math.cos(sa) * 0.048);
        sep.rotation.x = 1.15;
        sep.castShadow = true;
        sep.userData.partLabel = 'Rose Sepal';
        headTiltGroup.add(sep);
      }

      const petals: RosePetalNode[] = [];
      for (let pIdx = 0; pIdx < roseSpecs.length; pIdx++) {
        const spec = roseSpecs[pIdx];
        const tierIdx = Math.min(repIndices.length - 1, Math.floor((pIdx / roseSpecs.length) * repIndices.length));
        const mat = spec.whorl <= 1 ? roseInnerMatRes.material : roseOuterMatRes.material;
        const pMesh = new THREE.Mesh(roseGeos[tierIdx], mat);
        pMesh.castShadow = true;
        pMesh.receiveShadow = true;
        pMesh.userData.partLabel = `Garden Rose · Whorl ${spec.whorl + 1} Petal`;
        pMesh.userData.arrangementFlower = { kind: 'rose', flowerIndex: rIdx, petalIndex: pIdx };

        const scaleVar = 0.85 + (pIdx / roseSpecs.length) * 0.34;
        pMesh.scale.set(scaleVar, scaleVar, scaleVar);

        const pivot = new THREE.Group();
        pivot.rotation.y = spec.azimuth;
        pMesh.position.set(0, spec.baseY, spec.radius);
        pivot.add(pMesh);
        headTiltGroup.add(pivot);

        petals.push({
          mesh: pMesh,
          spec,
          nudgePos: 0,
          nudgeVel: 0,
          hoverTarget: 0,
          hoverCurrent: 0,
        });
      }

      this.rootGroup.add(rGroup);
      this.roses.push({
        kind: 'rose',
        isHero: cfg.isHero,
        rootGroup: rGroup,
        arrangePos: cfg.arrangePos.clone(),
        soloPos: cfg.soloPos.clone(),
        stemMesh,
        stemRest: stemData.restPositions,
        stemUvs: stemData.uvs,
        stemCurve: stemData.curve,
        topPos: stemData.topPosition,
        topTangent: stemData.topTangent,
        headGroup,
        petals,
        bloomScale: cfg.bloomScale,
        stiffness: cfg.stiffness,
        damping: cfg.damping,
        bendX: 0,
        bendZ: 0,
        velX: 0,
        velZ: 0,
        nodX: 0,
        nodZ: 0,
        nodVelX: 0,
        nodVelZ: 0,
      });
    });

    // 2. Oriental Lilies (2 specimens framing the rose & white tulip cleanly without blocking the hero rose)
    const lilyOuterGeo = createLilyTepalGeometry(true);
    const lilyInnerGeo = createLilyTepalGeometry(false);
    const lilyFilamentGeo = new THREE.CylinderGeometry(0.0035, 0.0055, 0.32, 6);
    lilyFilamentGeo.translate(0, 0.16, 0);
    const lilyAntherGeo = new THREE.CapsuleGeometry(0.011, 0.044, 4, 8);
    const lilyPistilGeo = new THREE.CylinderGeometry(0.0055, 0.0085, 0.37, 8);
    lilyPistilGeo.translate(0, 0.185, 0);
    this.geometriesToDispose.push(
      lilyOuterGeo,
      lilyInnerGeo,
      lilyFilamentGeo,
      lilyAntherGeo,
      lilyPistilGeo,
    );

    const lilyMatRes = createPetalMaterial(
      {
        albedoMap: floralTextures.lilyAlbedoMap,
        normalMap: floralTextures.roseData.normalMap,
        roughnessMap: floralTextures.roseData.roughnessMap,
        thicknessMap: floralTextures.roseData.thicknessMap,
      },
      cultivar,
      2.4,
      sharedLights,
      {
        sssColorHex: '#ffe3c9',
        sheenColorHex: cultivar.lilyTipHex,
        doubleSided: true,
        sheen: 0.44,
        clearcoat: 0.2,
        flutterAmp: 0.014,
      },
    );
    this.lilyUniforms.push(lilyMatRes.uniforms);
    this.lilyMaterials.push(lilyMatRes.material);
    this.materialsToDispose.push(lilyMatRes.material);

    const lilyAntherMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#a85426'),
      roughness: 0.78,
    });
    const lilyPistilMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#a8c27c'),
      roughness: 0.35,
      clearcoat: 0.25,
    });
    this.materialsToDispose.push(lilyAntherMat, lilyPistilMat);

    const lilyConfigs = [
      {
        isHero: true,
        arrangePos: new THREE.Vector3(-0.62, 0, -0.26),
        soloPos: new THREE.Vector3(0, 0, 0),
        headOffset: new THREE.Vector3(-0.08, 2.34, 0.06),
        tiltEuler: new THREE.Euler(0.42, 0.48, 0.12),
        stiffness: 14.5,
        damping: 3.9,
      },
      {
        isHero: false,
        arrangePos: new THREE.Vector3(0.64, 0, -0.24),
        soloPos: new THREE.Vector3(0.64, 0, -0.24),
        headOffset: new THREE.Vector3(0.08, 2.48, -0.02),
        tiltEuler: new THREE.Euler(0.36, -0.45, -0.1),
        stiffness: 15.5,
        damping: 4.1,
      },
    ];

    lilyConfigs.forEach((cfg, lIdx) => {
      const lGroup = new THREE.Group();
      lGroup.position.copy(cfg.arrangePos);

      const stemData = createWoodyStemCurve(
        [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(cfg.headOffset.x * 0.3, cfg.headOffset.y * 0.38, cfg.headOffset.z * 0.3),
          new THREE.Vector3(cfg.headOffset.x * 0.7, cfg.headOffset.y * 0.74, cfg.headOffset.z * 0.7),
          cfg.headOffset.clone(),
        ],
        0.028,
        0.019,
        10,
        22,
      );
      this.geometriesToDispose.push(stemData.geometry);

      const stemMesh = new THREE.Mesh(stemData.geometry, stemMat);
      stemMesh.castShadow = true;
      stemMesh.receiveShadow = true;
      stemMesh.userData.partLabel = 'Oriental Lily Stem';
      lGroup.add(stemMesh);

      const headGroup = new THREE.Group();
      headGroup.position.copy(stemData.topPosition);
      lGroup.add(headGroup);

      const headTiltGroup = new THREE.Group();
      headTiltGroup.rotation.copy(cfg.tiltEuler);
      headGroup.add(headTiltGroup);

      const tepals: LilyTepalNode[] = [];
      for (let tIdx = 0; tIdx < 6; tIdx++) {
        const isOuter = tIdx % 2 === 0;
        const az = (tIdx / 6) * Math.PI * 2;
        const mesh = new THREE.Mesh(isOuter ? lilyOuterGeo : lilyInnerGeo, lilyMatRes.material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.partLabel = `Oriental Lily · Tepal ${tIdx + 1}`;
        mesh.userData.arrangementFlower = { kind: 'lily', flowerIndex: lIdx, petalIndex: tIdx };

        const pivot = new THREE.Group();
        pivot.rotation.y = az;
        mesh.position.set(0, 0, isOuter ? 0.028 : 0.022);
        pivot.add(mesh);
        headTiltGroup.add(pivot);

        tepals.push({
          mesh,
          azimuth: az,
          phase: tIdx * 1.05 + lIdx * 1.8,
          nudgePos: 0,
          nudgeVel: 0,
        });
      }

      const pistilMesh = new THREE.Mesh(lilyPistilGeo, lilyPistilMat);
      pistilMesh.rotation.x = 0.08;
      pistilMesh.userData.partLabel = 'Lily Stigma & Style';
      headTiltGroup.add(pistilMesh);

      const stamens: THREE.Group[] = [];
      for (let s = 0; s < 6; s++) {
        const sGrp = new THREE.Group();
        sGrp.rotation.y = (s / 6) * Math.PI * 2 + 0.25;
        const tilt = new THREE.Group();
        tilt.rotation.z = -0.22;
        const fil = new THREE.Mesh(lilyFilamentGeo, lilyPistilMat);
        const ant = new THREE.Mesh(lilyAntherGeo, lilyAntherMat);
        ant.position.set(0, 0.32, 0);
        ant.rotation.z = Math.PI * 0.42;
        ant.userData.partLabel = 'Lily Anther';
        tilt.add(fil, ant);
        sGrp.add(tilt);
        headTiltGroup.add(sGrp);
        stamens.push(tilt);
      }

      this.rootGroup.add(lGroup);
      this.lilies.push({
        kind: 'lily',
        isHero: cfg.isHero,
        rootGroup: lGroup,
        arrangePos: cfg.arrangePos.clone(),
        soloPos: cfg.soloPos.clone(),
        stemMesh,
        stemRest: stemData.restPositions,
        stemUvs: stemData.uvs,
        stemCurve: stemData.curve,
        topPos: stemData.topPosition,
        topTangent: stemData.topTangent,
        headGroup,
        tepals,
        stamens,
        stiffness: cfg.stiffness,
        damping: cfg.damping,
        bendX: 0,
        bendZ: 0,
        velX: 0,
        velZ: 0,
        nodX: 0,
        nodZ: 0,
        nodVelX: 0,
        nodVelZ: 0,
      });
    });

    // 3. Cherry Blossom Branch (Prunus serrulata) arching gracefully into upper-right frame
    const cherryArrangePos = new THREE.Vector3(0.28, 0, -0.36);
    const cherrySoloPos = new THREE.Vector3(-0.22, -0.22, 0);
    const cherryGroup = new THREE.Group();
    cherryGroup.position.copy(cherryArrangePos);

    const branchCurveData = createWoodyStemCurve(
      [
        new THREE.Vector3(-0.08, 0.0, 0.04),
        new THREE.Vector3(0.06, 1.25, -0.02),
        new THREE.Vector3(0.36, 2.24, -0.06),
        new THREE.Vector3(0.76, 3.04, 0.08),
      ],
      0.042,
      0.015,
      10,
      28,
    );
    this.geometriesToDispose.push(branchCurveData.geometry);
    const branchMesh = new THREE.Mesh(branchCurveData.geometry, companionMats.cherryWoodMat);
    branchMesh.castShadow = true;
    branchMesh.receiveShadow = true;
    branchMesh.userData.partLabel = 'Cherry Blossom Branch';
    cherryGroup.add(branchMesh);

    // Secondary forked twig
    const subTwigData = createWoodyStemCurve(
      [
        new THREE.Vector3(0.26, 1.98, -0.04),
        new THREE.Vector3(0.02, 2.42, 0.08),
        new THREE.Vector3(-0.16, 2.74, 0.14),
      ],
      0.022,
      0.011,
      8,
      14,
    );
    this.geometriesToDispose.push(subTwigData.geometry);
    const subTwigMesh = new THREE.Mesh(subTwigData.geometry, companionMats.cherryWoodMat);
    subTwigMesh.castShadow = true;
    subTwigMesh.userData.partLabel = 'Cherry Twig';
    cherryGroup.add(subTwigMesh);

    const cherryPetalGeo = createCherryPetalGeometry(0.135, 0.11);
    const cherryStamenGeo = new THREE.CylinderGeometry(0.002, 0.002, 0.065, 4);
    cherryStamenGeo.translate(0, 0.032, 0);
    const cherryBudGeo = new THREE.SphereGeometry(0.026, 8, 8);
    cherryBudGeo.scale(0.85, 1.35, 0.85);
    this.geometriesToDispose.push(cherryPetalGeo, cherryStamenGeo, cherryBudGeo);

    const blossomAnchors: Array<{ pos: THREE.Vector3; rot: [number, number, number]; scale: number }> = [
      { pos: new THREE.Vector3(0.28, 2.08, -0.02), rot: [0.45, 0.3, -0.35], scale: 0.95 },
      { pos: new THREE.Vector3(0.42, 2.38, 0.02), rot: [0.35, -0.4, -0.55], scale: 1.05 },
      { pos: new THREE.Vector3(0.56, 2.66, 0.04), rot: [0.5, 0.7, -0.4], scale: 0.94 },
      { pos: new THREE.Vector3(0.68, 2.88, 0.08), rot: [0.25, -0.2, -0.6], scale: 1.02 },
      { pos: new THREE.Vector3(0.76, 3.04, 0.12), rot: [0.4, 0.1, -0.4], scale: 0.9 },
      { pos: new THREE.Vector3(0.04, 2.42, 0.12), rot: [0.55, 0.8, 0.35], scale: 0.94 },
      { pos: new THREE.Vector3(-0.1, 2.66, 0.16), rot: [0.35, 1.1, 0.45], scale: 1.0 },
      { pos: new THREE.Vector3(-0.16, 2.75, 0.18), rot: [0.42, 0.4, 0.52], scale: 0.86 },
      { pos: new THREE.Vector3(0.48, 2.52, -0.08), rot: [-0.35, 2.4, -0.45], scale: 0.88 },
    ];

    const clusters: CherryBlossomCluster[] = [];
    blossomAnchors.forEach((anch, cIdx) => {
      const cGrp = new THREE.Group();
      cGrp.position.copy(anch.pos);
      cGrp.rotation.set(anch.rot[0], anch.rot[1], anch.rot[2]);
      cGrp.scale.setScalar(anch.scale);

      const petals: THREE.Mesh[] = [];
      for (let p = 0; p < 5; p++) {
        const pMesh = new THREE.Mesh(cherryPetalGeo, companionMats.cherryPetalMat);
        pMesh.castShadow = true;
        pMesh.userData.partLabel = 'Cherry Blossom (Sakura)';
        const piv = new THREE.Group();
        piv.rotation.y = (p / 5) * Math.PI * 2;
        piv.add(pMesh);
        cGrp.add(piv);
        petals.push(pMesh);
      }
      for (let st = 0; st < 8; st++) {
        const sMesh = new THREE.Mesh(cherryStamenGeo, companionMats.cherryBudMat);
        const sa = (st / 8) * Math.PI * 2;
        sMesh.rotation.set(Math.cos(sa) * 0.36, sa, Math.sin(sa) * 0.36);
        cGrp.add(sMesh);
      }
      cherryGroup.add(cGrp);
      clusters.push({
        group: cGrp,
        baseQuat: cGrp.quaternion.clone(),
        petals,
        phase: cIdx * 1.35,
        flutterPos: 0,
        flutterVel: 0,
      });
    });

    // Cherry buds
    const budPositions = [
      new THREE.Vector3(0.49, 2.58, -0.04),
      new THREE.Vector3(0.68, 2.94, 0.06),
      new THREE.Vector3(-0.14, 2.26, 0.06),
      new THREE.Vector3(0.06, 1.62, -0.06),
      new THREE.Vector3(0.32, 2.02, 0.09),
    ];
    for (const bp of budPositions) {
      const bMesh = new THREE.Mesh(cherryBudGeo, companionMats.cherryBudMat);
      bMesh.position.copy(bp);
      bMesh.rotation.z = -0.5;
      bMesh.userData.partLabel = 'Sakura Bud';
      cherryGroup.add(bMesh);
    }

    this.rootGroup.add(cherryGroup);
    this.cherryBranch = {
      rootGroup: cherryGroup,
      arrangePos: cherryArrangePos,
      soloPos: cherrySoloPos,
      stemMesh: branchMesh,
      stemRest: branchCurveData.restPositions,
      stemUvs: branchCurveData.uvs,
      topPos: branchCurveData.topPosition,
      clusters,
      bendX: 0,
      bendZ: 0,
      velX: 0,
      velZ: 0,
    };

    // 4. Baby's Breath (Gypsophila paniculata) - 3 Airy Sprays with visible branching green pedicels
    const floretGeo = createBabysBreathFloretGeometry();
    this.geometriesToDispose.push(floretGeo);

    const sprayConfigs = [
      { pos: new THREE.Vector3(-0.26, 0, -0.24), top: new THREE.Vector3(-0.14, 1.82, -0.08), count: 44, phase: 0.4 },
      { pos: new THREE.Vector3(0.44, 0, -0.18), top: new THREE.Vector3(0.12, 1.72, -0.04), count: 44, phase: 2.1 },
      { pos: new THREE.Vector3(-0.08, 0, 0.38), top: new THREE.Vector3(0.02, 1.56, 0.08), count: 44, phase: 4.0 },
    ];

    const dummy = new THREE.Object3D();
    for (const sc of sprayConfigs) {
      const sGroup = new THREE.Group();
      sGroup.position.copy(sc.pos);

      const sStemData = createWoodyStemCurve(
        [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(sc.top.x * 0.4, sc.top.y * 0.48, sc.top.z * 0.4),
          sc.top.clone(),
        ],
        0.014,
        0.007,
        6,
        14,
      );
      this.geometriesToDispose.push(sStemData.geometry);
      const sStemMesh = new THREE.Mesh(sStemData.geometry, companionMats.babysBreathPedicelMat);
      sStemMesh.userData.partLabel = "Baby's Breath Stem";
      sGroup.add(sStemMesh);

      const topGroup = new THREE.Group();
      topGroup.position.copy(sStemData.topPosition);
      sGroup.add(topGroup);

      const floretOffsets: THREE.Vector3[] = [];
      const inst = new THREE.InstancedMesh(floretGeo, companionMats.babysBreathMat, sc.count);
      inst.userData.partLabel = "Baby's Breath (Gypsophila)";
      for (let f = 0; f < sc.count; f++) {
        const ang = f * 2.39996;
        const rad = 0.09 + Math.sqrt((f + 1) / sc.count) * 0.34;
        const yOff = -0.18 + ((f * 13) % 11) * 0.042;
        const fPos = new THREE.Vector3(Math.cos(ang) * rad, yOff, Math.sin(ang) * rad);
        floretOffsets.push(fPos);
        dummy.position.copy(fPos);
        dummy.rotation.set(
          (Math.sin(f * 3.1) - 0.5) * 0.9,
          ang,
          (Math.cos(f * 2.3) - 0.5) * 0.9,
        );
        dummy.scale.setScalar(0.82 + ((f * 7) % 5) * 0.14);
        dummy.updateMatrix();
        inst.setMatrixAt(f, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      topGroup.add(inst);

      // Visible sage-green branching panicle pedicels connecting every floret down to stem apex
      const pedicelGeo = createBabysBreathPedicelGeometry(floretOffsets);
      this.geometriesToDispose.push(pedicelGeo);
      const pedicelMesh = new THREE.Mesh(pedicelGeo, companionMats.babysBreathPedicelMat);
      topGroup.add(pedicelMesh);

      this.rootGroup.add(sGroup);
      this.babysBreathSprays.push({
        rootGroup: sGroup,
        stemMesh: sStemMesh,
        stemRest: sStemData.restPositions,
        stemUvs: sStemData.uvs,
        topGroup,
        topPos: sStemData.topPosition,
        floretCount: sc.count,
        bendX: 0,
        bendZ: 0,
        velX: 0,
        velZ: 0,
        phase: sc.phase,
      });
    }

    this.setSpeciesMode('arrangement');
  }

  public setSpeciesMode(mode: SpeciesMode): void {
    this.speciesMode = mode;
    const isArr = mode === 'arrangement';

    for (const r of this.roses) {
      const show = isArr || (mode === 'rose' && r.isHero);
      r.rootGroup.visible = show;
      r.rootGroup.position.copy(mode === 'rose' ? r.soloPos : r.arrangePos);
    }

    for (const l of this.lilies) {
      const show = isArr || (mode === 'lily' && l.isHero);
      l.rootGroup.visible = show;
      l.rootGroup.position.copy(mode === 'lily' ? l.soloPos : l.arrangePos);
    }

    this.cherryBranch.rootGroup.visible = isArr || mode === 'cherry';
    this.cherryBranch.rootGroup.position.copy(
      mode === 'cherry' ? this.cherryBranch.soloPos : this.cherryBranch.arrangePos,
    );

    for (const b of this.babysBreathSprays) {
      b.rootGroup.visible = isArr;
    }
  }

  public updateCultivar(
    cultivar: CultivarProfile,
    floralTextures: RomanticFloralTextures,
  ): void {
    this.roseMaterials[0].map = floralTextures.roseInner.albedoMap;
    this.roseMaterials[0].sheenColor.set(cultivar.roseEdgeHex);
    this.roseMaterials[0].needsUpdate = true;
    this.roseUniforms[0].uSssColor.value.set(cultivar.roseSssHex);

    this.roseMaterials[1].map = floralTextures.roseOuter.albedoMap;
    this.roseMaterials[1].sheenColor.set(cultivar.roseEdgeHex);
    this.roseMaterials[1].needsUpdate = true;
    this.roseUniforms[1].uSssColor.value.set(cultivar.roseSssHex);

    this.lilyMaterials[0].map = floralTextures.lilyAlbedoMap;
    this.lilyMaterials[0].sheenColor.set(cultivar.lilyTipHex);
    this.lilyMaterials[0].needsUpdate = true;

    this.cherryMat.map = floralTextures.cherryAlbedoMap;
    this.cherryMat.needsUpdate = true;
    this.cherryBudMat.color.set(cultivar.cherryBaseHex);
  }

  public addWetness(amount: number): void {
    this.wetness = THREE.MathUtils.clamp(this.wetness + amount, 0, 1);
  }

  public impulseFlower(
    kind: 'rose' | 'lily',
    flowerIndex: number,
    petalIndex: number,
    strength = 0.28,
  ): void {
    if (kind === 'rose') {
      const r = this.roses[flowerIndex];
      if (!r) return;
      const p = r.petals[petalIndex];
      if (p) p.nudgeVel += strength * 3.4;
      const prev = r.petals[(petalIndex + r.petals.length - 1) % r.petals.length];
      const next = r.petals[(petalIndex + 1) % r.petals.length];
      if (prev) prev.nudgeVel += strength * 1.1;
      if (next) next.nudgeVel += strength * 1.1;
      r.nodVelX += strength * 0.25;
    } else {
      const l = this.lilies[flowerIndex];
      if (!l) return;
      const t = l.tepals[petalIndex];
      if (t) t.nudgeVel += strength * 3.8;
      l.nodVelX += strength * 0.28;
    }
  }

  public impulseAtWorldPoint(worldPos: THREE.Vector3, strength = 0.22): void {
    for (const r of this.roses) {
      if (!r.rootGroup.visible) continue;
      _worldTmp.copy(r.headGroup.position).add(r.rootGroup.position);
      if (_worldTmp.distanceToSquared(worldPos) < 0.72) {
        r.velX += (Math.random() - 0.5) * strength * 1.2;
        r.velZ += (Math.random() - 0.5) * strength * 1.2;
        r.nodVelX += strength * 0.45;
        for (let i = 0; i < r.petals.length; i += 3) {
          r.petals[i].nudgeVel += strength * 1.6;
        }
      }
    }
    for (const l of this.lilies) {
      if (!l.rootGroup.visible) continue;
      _worldTmp.copy(l.headGroup.position).add(l.rootGroup.position);
      if (_worldTmp.distanceToSquared(worldPos) < 0.72) {
        l.velX += (Math.random() - 0.5) * strength * 1.4;
        l.velZ += (Math.random() - 0.5) * strength * 1.4;
        for (const tp of l.tepals) tp.nudgeVel += strength * 1.8;
      }
    }
  }

  public getVisibleHeadWorldPositions(out: THREE.Vector3[]): void {
    for (const r of this.roses) {
      if (r.rootGroup.visible) {
        out.push(r.headGroup.position.clone().add(r.rootGroup.position));
      }
    }
    for (const l of this.lilies) {
      if (l.rootGroup.visible) {
        out.push(l.headGroup.position.clone().add(l.rootGroup.position));
      }
    }
  }

  public reset(): void {
    this.wetness = 0.14;
    for (const r of this.roses) {
      r.bendX = 0;
      r.bendZ = 0;
      r.velX = 0;
      r.velZ = 0;
      r.nodX = 0;
      r.nodZ = 0;
      r.nodVelX = 0;
      r.nodVelZ = 0;
      for (const p of r.petals) {
        p.nudgePos = 0;
        p.nudgeVel = 0;
      }
    }
    for (const l of this.lilies) {
      l.bendX = 0;
      l.bendZ = 0;
      l.velX = 0;
      l.velZ = 0;
      l.nodX = 0;
      l.nodZ = 0;
      l.nodVelX = 0;
      l.nodVelZ = 0;
      for (const t of l.tepals) {
        t.nudgePos = 0;
        t.nudgeVel = 0;
      }
    }
    this.cherryBranch.bendX = 0;
    this.cherryBranch.bendZ = 0;
    this.cherryBranch.velX = 0;
    this.cherryBranch.velZ = 0;
  }

  private deformStem(
    stemMesh: THREE.Mesh,
    restArr: Float32Array,
    uvArr: Float32Array,
    bendX: number,
    bendZ: number,
  ): void {
    const posAttr = stemMesh.geometry.attributes.position as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const bendSq = bendX * bendX + bendZ * bendZ;
    const count = posAttr.count;
    for (let i = 0; i < count; i++) {
      const h = uvArr[i * 2 + 1];
      const h2 = h * h;
      const i3 = i * 3;
      posArr[i3] = restArr[i3] + bendX * h2;
      posArr[i3 + 1] = restArr[i3 + 1] - 0.14 * bendSq * h2;
      posArr[i3 + 2] = restArr[i3 + 2] + bendZ * h2;
    }
    posAttr.needsUpdate = true;
  }

  public update(delta: number, paused: boolean, bloom: number, windStrength: number): void {
    const dt = Math.min(delta, 0.05);
    if (!paused) {
      this.elapsedTime += dt;
      this.wetness = Math.max(0.06, this.wetness - dt * 0.02);
    }
    const t = this.elapsedTime;

    // 1. Update Garden Roses
    for (const r of this.roses) {
      if (!r.rootGroup.visible) continue;
      const basePos = r.rootGroup.position;
      sampleTurbulentWind(basePos.x, r.topPos.y, basePos.z, t, windStrength, _wind);

      if (!paused) {
        const targetX = _wind.x * 0.11;
        const targetZ = _wind.z * 0.11;
        const ax = (targetX - r.bendX) * r.stiffness - r.velX * r.damping;
        const az = (targetZ - r.bendZ) * r.stiffness - r.velZ * r.damping;
        r.velX += ax * dt;
        r.velZ += az * dt;
        r.bendX += r.velX * dt;
        r.bendZ += r.velZ * dt;

        const nodTargetX = -az * 0.03 + _wind.z * 0.03;
        const nodTargetZ = ax * 0.03 - _wind.x * 0.03;
        const nAx = (nodTargetX - r.nodX) * 28.0 - r.nodVelX * 5.6;
        const nAz = (nodTargetZ - r.nodZ) * 28.0 - r.nodVelZ * 5.6;
        r.nodVelX += nAx * dt;
        r.nodVelZ += nAz * dt;
        r.nodX += r.nodVelX * dt;
        r.nodZ += r.nodVelZ * dt;
      }

      this.deformStem(r.stemMesh, r.stemRest, r.stemUvs, r.bendX, r.bendZ);
      const bendSq = r.bendX * r.bendX + r.bendZ * r.bendZ;
      r.headGroup.position.set(
        r.topPos.x + r.bendX,
        r.topPos.y - 0.14 * bendSq,
        r.topPos.z + r.bendZ,
      );
      _tangent.copy(r.topTangent);
      _tangent.x += r.bendX * 0.65;
      _tangent.z += r.bendZ * 0.65;
      _tangent.normalize();
      _quat.setFromUnitVectors(_up, _tangent);
      r.headGroup.quaternion.copy(_quat);
      r.headGroup.rotateX(r.nodX);
      r.headGroup.rotateZ(r.nodZ);

      const roseBloomBase = THREE.MathUtils.clamp(bloom * r.bloomScale, 0, 1);
      for (const p of r.petals) {
        if (!paused) {
          sampleTurbulentWind(
            basePos.x + Math.sin(p.spec.azimuth) * 0.2,
            r.topPos.y + 0.15,
            basePos.z + Math.cos(p.spec.azimuth) * 0.2,
            t,
            windStrength,
            _petalWind,
          );
          const windPress =
            (_petalWind.x * Math.sin(p.spec.azimuth) + _petalWind.z * Math.cos(p.spec.azimuth)) *
            (0.018 + p.spec.whorl * 0.012);
          const acc = (windPress - p.nudgePos) * 30.0 - p.nudgeVel * 5.6;
          p.nudgeVel += acc * dt;
          p.nudgePos += p.nudgeVel * dt;
        }
        const eff = THREE.MathUtils.clamp(
          roseBloomBase + p.spec.bloomLag * Math.sin(roseBloomBase * Math.PI) * 0.5 + p.nudgePos,
          0,
          1,
        );
        const inf = p.mesh.morphTargetInfluences;
        if (inf) {
          if (eff <= 0.52) {
            inf[0] = 1.0 - eff / 0.52;
            inf[1] = 0.0;
          } else {
            inf[0] = 0.0;
            inf[1] = (eff - 0.52) / 0.48;
          }
        }
        p.mesh.rotation.x = p.nudgePos * 0.14;
      }
    }

    for (const u of this.roseUniforms) {
      u.uTime.value = t;
      u.uWindStrength.value = windStrength;
      u.uWetness.value = this.wetness;
    }

    // 2. Update Oriental Lilies
    for (const l of this.lilies) {
      if (!l.rootGroup.visible) continue;
      const basePos = l.rootGroup.position;
      sampleTurbulentWind(basePos.x, l.topPos.y, basePos.z, t, windStrength, _wind);

      if (!paused) {
        const targetX = _wind.x * 0.15;
        const targetZ = _wind.z * 0.15;
        const ax = (targetX - l.bendX) * l.stiffness - l.velX * l.damping;
        const az = (targetZ - l.bendZ) * l.stiffness - l.velZ * l.damping;
        l.velX += ax * dt;
        l.velZ += az * dt;
        l.bendX += l.velX * dt;
        l.bendZ += l.velZ * dt;

        const nodTX = -az * 0.04 + _wind.z * 0.035;
        const nodTZ = ax * 0.04 - _wind.x * 0.035;
        l.nodVelX += ((nodTX - l.nodX) * 24.0 - l.nodVelX * 4.8) * dt;
        l.nodVelZ += ((nodTZ - l.nodZ) * 24.0 - l.nodVelZ * 4.8) * dt;
        l.nodX += l.nodVelX * dt;
        l.nodZ += l.nodVelZ * dt;
      }

      this.deformStem(l.stemMesh, l.stemRest, l.stemUvs, l.bendX, l.bendZ);
      const bendSq = l.bendX * l.bendX + l.bendZ * l.bendZ;
      l.headGroup.position.set(
        l.topPos.x + l.bendX,
        l.topPos.y - 0.14 * bendSq,
        l.topPos.z + l.bendZ,
      );
      _tangent.copy(l.topTangent);
      _tangent.x += l.bendX * 0.72;
      _tangent.z += l.bendZ * 0.72;
      _tangent.normalize();
      _quat.setFromUnitVectors(_up, _tangent);
      l.headGroup.quaternion.copy(_quat);
      l.headGroup.rotateX(l.nodX);
      l.headGroup.rotateZ(l.nodZ);

      for (const tp of l.tepals) {
        if (!paused) {
          sampleTurbulentWind(
            basePos.x + Math.sin(tp.azimuth) * 0.25,
            l.topPos.y,
            basePos.z + Math.cos(tp.azimuth) * 0.25,
            t + tp.phase * 0.2,
            windStrength,
            _petalWind,
          );
          const press = (_petalWind.x * Math.sin(tp.azimuth) + _petalWind.z * Math.cos(tp.azimuth)) * 0.045;
          tp.nudgeVel += ((press - tp.nudgePos) * 24.0 - tp.nudgeVel * 4.5) * dt;
          tp.nudgePos += tp.nudgeVel * dt;
        }
        const eff = THREE.MathUtils.clamp(bloom + tp.nudgePos, 0, 1);
        const inf = tp.mesh.morphTargetInfluences;
        if (inf) {
          if (eff <= 0.52) {
            inf[0] = 1.0 - eff / 0.52;
            inf[1] = 0.0;
          } else {
            inf[0] = 0.0;
            inf[1] = (eff - 0.52) / 0.48;
          }
        }
      }
    }

    for (const u of this.lilyUniforms) {
      u.uTime.value = t;
      u.uWindStrength.value = windStrength;
      u.uWetness.value = this.wetness;
    }

    // 3. Update Cherry Blossom Branch & individual blossom flutter
    if (this.cherryBranch.rootGroup.visible) {
      const cb = this.cherryBranch;
      const basePos = cb.rootGroup.position;
      sampleTurbulentWind(basePos.x + 0.3, 2.4, basePos.z, t, windStrength, _wind);
      if (!paused) {
        const ax = (_wind.x * 0.07 - cb.bendX) * 32.0 - cb.velX * 6.4;
        const az = (_wind.z * 0.07 - cb.bendZ) * 32.0 - cb.velZ * 6.4;
        cb.velX += ax * dt;
        cb.velZ += az * dt;
        cb.bendX += cb.velX * dt;
        cb.bendZ += cb.velZ * dt;
      }
      this.deformStem(cb.stemMesh, cb.stemRest, cb.stemUvs, cb.bendX, cb.bendZ);

      for (const cl of cb.clusters) {
        if (!paused) {
          const flutterTarget = Math.sin(t * 2.2 + cl.phase) * (0.015 + windStrength * 0.075);
          cl.flutterVel += ((flutterTarget - cl.flutterPos) * 36.0 - cl.flutterVel * 5.2) * dt;
          cl.flutterPos += cl.flutterVel * dt;
        }
        cl.group.quaternion.copy(cl.baseQuat);
        cl.group.rotateZ(cl.flutterPos + cb.bendX * 0.35);
        cl.group.rotateX(cl.flutterPos * 0.6 + cb.bendZ * 0.35);
        for (const pMesh of cl.petals) {
          const inf = pMesh.morphTargetInfluences;
          if (inf) {
            const cbBloom = THREE.MathUtils.clamp(bloom * 1.08, 0.08, 1);
            if (cbBloom <= 0.52) {
              inf[0] = 1.0 - cbBloom / 0.52;
              inf[1] = 0.0;
            } else {
              inf[0] = 0.0;
              inf[1] = (cbBloom - 0.52) / 0.48;
            }
          }
        }
      }
    }

    // 4. Update Baby's Breath Airy Sprays
    if (this.speciesMode === 'arrangement') {
      for (const sp of this.babysBreathSprays) {
        const basePos = sp.rootGroup.position;
        sampleTurbulentWind(basePos.x, sp.topPos.y, basePos.z, t + sp.phase, windStrength, _wind);
        if (!paused) {
          const ax = (_wind.x * 0.16 - sp.bendX) * 11.0 - sp.velX * 3.0;
          const az = (_wind.z * 0.16 - sp.bendZ) * 11.0 - sp.velZ * 3.0;
          sp.velX += ax * dt;
          sp.velZ += az * dt;
          sp.bendX += sp.velX * dt;
          sp.bendZ += sp.velZ * dt;
        }
        this.deformStem(sp.stemMesh, sp.stemRest, sp.stemUvs, sp.bendX, sp.bendZ);
        const bSq = sp.bendX * sp.bendX + sp.bendZ * sp.bendZ;
        sp.topGroup.position.set(
          sp.topPos.x + sp.bendX,
          sp.topPos.y - 0.14 * bSq,
          sp.topPos.z + sp.bendZ,
        );
        sp.topGroup.rotation.set(sp.bendZ * 0.45, 0, -sp.bendX * 0.45);
      }
    }
  }

  public dispose(): void {
    for (const g of this.geometriesToDispose) g.dispose();
    for (const m of this.materialsToDispose) m.dispose();
  }
}
