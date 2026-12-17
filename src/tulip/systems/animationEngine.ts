import * as THREE from 'three';
import { TEPAL_SPECS } from '../geometry/petalGeometry';
import { LEAF_SPECS, StemCurveData } from '../geometry/stemAndLeavesGeometry';
import { LeafShaderUniforms, PetalShaderUniforms } from '../materials/tulipMaterials';
import { sampleTurbulentWind } from './windField';

export interface PetalRigNode {
  index: number;
  mesh: THREE.Mesh;
  uniforms: PetalShaderUniforms;
  baseAzimuth: number;
  baseRadius: number;
  baseY: number;
  nudgePos: number;
  nudgeVel: number;
  hoverTarget: number;
  hoverCurrent: number;
  effectiveBloom: number;
}

export interface LeafRigNode {
  index: number;
  group: THREE.Group;
  mesh: THREE.Mesh;
  uniforms: LeafShaderUniforms;
  attachT: number;
  basePos: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  swayOffset: number;
  swayVel: number;
}

export interface StamenRigNode {
  group: THREE.Group;
  baseRotZ: number;
  isOuter: boolean;
  phase: number;
}

export interface TulipRig {
  rootGroup: THREE.Group;
  stemMesh: THREE.Mesh;
  stemRestPositions: Float32Array;
  stemUvs: Float32Array;
  stemCurve: StemCurveData;
  flowerHeadGroup: THREE.Group;
  petals: PetalRigNode[];
  leaves: LeafRigNode[];
  stamens: StamenRigNode[];
  pistilGroup: THREE.Group;
}

// Pre-allocated scratch math objects (zero GC in render loop)
const _up = new THREE.Vector3(0, 1, 0);
const _tangent = new THREE.Vector3();
const _bendQuat = new THREE.Quaternion();
const _leafAttachPt = new THREE.Vector3();
const _leafBendQuat = new THREE.Quaternion();
const _leafTiltAxis = new THREE.Vector3();
const _tempEuler = new THREE.Euler();
const _windSample = new THREE.Vector3();
const _petalWind = new THREE.Vector3();

export class BotanicalAnimationEngine {
  private elapsedTime = 0;
  private currentBloom = 0.52;
  private targetBloom = 0.52;
  private autoBloomDirection = 1;
  private currentWind = 0.32;
  private targetWind = 0.32;
  private wetness = 0.14;

  // Primary stem flexural spring-damper state
  private windBendX = 0;
  private windBendZ = 0;
  private windVelX = 0;
  private windVelZ = 0;

  // Secondary flower-head nod spring-damper (follows stem acceleration with inertia)
  private headNodX = 0;
  private headNodZ = 0;
  private headNodVelX = 0;
  private headNodVelZ = 0;

  public getBloom(): number {
    return this.currentBloom;
  }

  public getTargetBloom(): number {
    return this.targetBloom;
  }

  public setTargetBloom(val: number): void {
    this.targetBloom = THREE.MathUtils.clamp(val, 0, 1);
  }

  public setWindStrength(val: number): void {
    this.targetWind = THREE.MathUtils.clamp(val, 0, 1);
  }

  public addWetness(amount: number): void {
    this.wetness = THREE.MathUtils.clamp(this.wetness + amount, 0, 1);
  }

  public getWetness(): number {
    return this.wetness;
  }

  public getWindBend(): { x: number; z: number } {
    return { x: this.windBendX, z: this.windBendZ };
  }

  public impulseStem(vx: number, vz: number): void {
    this.windVelX += vx;
    this.windVelZ += vz;
  }

  public impulsePetal(rig: TulipRig, petalIndex: number, strength = 0.28): void {
    const p = rig.petals[petalIndex];
    if (!p) return;
    p.nudgeVel += strength * 3.8;
    const prev = rig.petals[(petalIndex + 5) % 6];
    const next = rig.petals[(petalIndex + 1) % 6];
    if (prev) prev.nudgeVel += strength * 1.1;
    if (next) next.nudgeVel += strength * 1.1;
    this.headNodVelX += strength * 0.24;
  }

  public setHoveredPetal(rig: TulipRig, petalIndex: number | null): void {
    for (let i = 0; i < rig.petals.length; i++) {
      rig.petals[i].hoverTarget = i === petalIndex ? 0.045 : 0.0;
    }
  }

  public reset(rig: TulipRig): void {
    this.targetBloom = 0.52;
    this.currentBloom = 0.52;
    this.targetWind = 0.32;
    this.wetness = 0.14;
    this.windBendX = 0;
    this.windBendZ = 0;
    this.windVelX = 0;
    this.windVelZ = 0;
    this.headNodX = 0;
    this.headNodZ = 0;
    this.headNodVelX = 0;
    this.headNodVelZ = 0;
    for (const p of rig.petals) {
      p.nudgePos = 0;
      p.nudgeVel = 0;
      p.hoverTarget = 0;
      p.hoverCurrent = 0;
    }
    for (const l of rig.leaves) {
      l.swayOffset = 0;
      l.swayVel = 0;
    }
  }

  public update(
    rig: TulipRig,
    delta: number,
    paused: boolean,
    autoBloom: boolean,
  ): { bloomChanged: boolean; bloomValue: number } {
    const dt = Math.min(delta, 0.05);
    const prevBloom = this.currentBloom;

    this.currentWind = THREE.MathUtils.damp(this.currentWind, this.targetWind, 4.5, dt);

    if (!paused) {
      this.elapsedTime += dt;
      this.wetness = Math.max(0.06, this.wetness - dt * 0.022);

      if (autoBloom) {
        if (this.targetBloom >= 0.96 && this.autoBloomDirection > 0) {
          this.autoBloomDirection = -1;
        } else if (this.targetBloom <= 0.06 && this.autoBloomDirection < 0) {
          this.autoBloomDirection = 1;
        }
        this.targetBloom = THREE.MathUtils.clamp(
          this.targetBloom + dt * 0.11 * this.autoBloomDirection,
          0.04,
          0.98,
        );
      }
    }

    // Smooth manual bloom response even if paused
    this.currentBloom = THREE.MathUtils.damp(this.currentBloom, this.targetBloom, 4.2, dt);

    const t = this.elapsedTime;
    const basePos = rig.rootGroup.position;
    sampleTurbulentWind(basePos.x, 2.35, basePos.z, t, this.currentWind, _windSample);
    const targetBendX = _windSample.x * 0.145;
    const targetBendZ = _windSample.z * 0.145;

    if (!paused) {
      const stiffness = 13.5;
      const damping = 3.8;
      const ax = (targetBendX - this.windBendX) * stiffness - this.windVelX * damping;
      const az = (targetBendZ - this.windBendZ) * stiffness - this.windVelZ * damping;
      this.windVelX += ax * dt;
      this.windVelZ += az * dt;
      this.windBendX += this.windVelX * dt;
      this.windBendZ += this.windVelZ * dt;

      // Secondary head-nod inertia reacting to stem acceleration
      const nodTargetX = -az * 0.042 + _windSample.z * 0.04;
      const nodTargetZ = ax * 0.042 - _windSample.x * 0.04;
      const nodAx = (nodTargetX - this.headNodX) * 24.0 - this.headNodVelX * 4.8;
      const nodAz = (nodTargetZ - this.headNodZ) * 24.0 - this.headNodVelZ * 4.8;
      this.headNodVelX += nodAx * dt;
      this.headNodVelZ += nodAz * dt;
      this.headNodX += this.headNodVelX * dt;
      this.headNodZ += this.headNodVelZ * dt;
    }

    // 1. Deform stem mesh smoothly along quadratic cantilever profile (t^2)
    const posAttr = rig.stemMesh.geometry.attributes.position as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const restArr = rig.stemRestPositions;
    const uvArr = rig.stemUvs;
    const bendSq = this.windBendX * this.windBendX + this.windBendZ * this.windBendZ;
    const vertCount = posAttr.count;

    for (let i = 0; i < vertCount; i++) {
      const h = uvArr[i * 2 + 1];
      const h2 = h * h;
      const i3 = i * 3;
      posArr[i3] = restArr[i3] + this.windBendX * h2;
      posArr[i3 + 1] = restArr[i3 + 1] - 0.16 * bendSq * h2;
      posArr[i3 + 2] = restArr[i3 + 2] + this.windBendZ * h2;
    }
    posAttr.needsUpdate = true;

    // 2. Position & orient flower head at exact bent stem apex + secondary nod inertia
    const topPos = rig.stemCurve.topPosition;
    rig.flowerHeadGroup.position.set(
      topPos.x + this.windBendX,
      topPos.y - 0.16 * bendSq,
      topPos.z + this.windBendZ,
    );

    _tangent.copy(rig.stemCurve.topTangent);
    _tangent.x += this.windBendX * 0.72;
    _tangent.z += this.windBendZ * 0.72;
    _tangent.normalize();
    _bendQuat.setFromUnitVectors(_up, _tangent);
    rig.flowerHeadGroup.quaternion.copy(_bendQuat);
    rig.flowerHeadGroup.rotateX(this.headNodX);
    rig.flowerHeadGroup.rotateZ(this.headNodZ);

    // 3. Independent spring-damped leaf motion anchored on bent stem
    for (let i = 0; i < rig.leaves.length; i++) {
      const leaf = rig.leaves[i];
      const spec = LEAF_SPECS[i];
      rig.stemCurve.curve.getPointAt(spec.attachT, _leafAttachPt);
      const t2 = spec.attachT * spec.attachT;
      leaf.group.position.set(
        _leafAttachPt.x + this.windBendX * t2,
        _leafAttachPt.y - 0.16 * bendSq * t2,
        _leafAttachPt.z + this.windBendZ * t2,
      );

      if (!paused) {
        sampleTurbulentWind(
          basePos.x + Math.cos(spec.azimuth) * 0.3,
          _leafAttachPt.y + 0.3,
          basePos.z + Math.sin(spec.azimuth) * 0.3,
          t + i * 0.55,
          this.currentWind,
          _windSample,
        );
        const targetSway = (_windSample.x * Math.cos(spec.azimuth) + _windSample.z * Math.sin(spec.azimuth)) * 0.12;
        const lAcc = (targetSway - leaf.swayOffset) * 18.0 - leaf.swayVel * 4.4;
        leaf.swayVel += lAcc * dt;
        leaf.swayOffset += leaf.swayVel * dt;
      }

      const twistSway = Math.sin(t * 0.95 + i * 1.9) * (0.008 + this.currentWind * 0.036);
      leaf.group.quaternion.copy(leaf.baseQuat);
      _leafTiltAxis.set(1, 0, 0);
      _leafBendQuat.setFromAxisAngle(_leafTiltAxis, leaf.swayOffset + this.windBendZ * 0.18);
      leaf.group.quaternion.multiply(_leafBendQuat);
      _tempEuler.set(0, twistSway, this.windBendX * 0.15);
      _leafBendQuat.setFromEuler(_tempEuler);
      leaf.group.quaternion.multiply(_leafBendQuat);

      leaf.uniforms.uTime.value = this.elapsedTime;
      leaf.uniforms.uWindStrength.value = this.currentWind;
      leaf.uniforms.uWetness.value = this.wetness;
    }

    // 4. Individualized 6-petal wind pressure + spring-damper nudges + morphing
    for (let i = 0; i < rig.petals.length; i++) {
      const p = rig.petals[i];
      const spec = TEPAL_SPECS[i];

      if (!paused) {
        const px = basePos.x + Math.sin(spec.azimuth) * 0.25;
        const pz = basePos.z + Math.cos(spec.azimuth) * 0.25;
        sampleTurbulentWind(px, topPos.y + 0.35, pz, t, this.currentWind, _petalWind);
        const normalX = Math.sin(spec.azimuth);
        const normalZ = Math.cos(spec.azimuth);
        // Wind pushes windward petals inward slightly and leeward petals outward
        const windPressure = (_petalWind.x * normalX + _petalWind.z * normalZ) * 0.042;
        const springAcc = (windPressure - p.nudgePos) * 26.0 - 5.0 * p.nudgeVel;
        p.nudgeVel += springAcc * dt;
        p.nudgePos += p.nudgeVel * dt;
      }
      p.hoverCurrent = THREE.MathUtils.damp(p.hoverCurrent, p.hoverTarget, 10.0, dt);

      const midArc = Math.sin(this.currentBloom * Math.PI);
      const staggered = this.currentBloom + spec.bloomLag * midArc * 1.4;
      const breath = Math.sin(t * 0.95 + spec.wavePhase) * 0.011 * (0.3 + 0.7 * this.currentWind);
      const effBloom = THREE.MathUtils.clamp(staggered + p.nudgePos + p.hoverCurrent + breath, 0, 1);
      p.effectiveBloom = effBloom;

      const influences = p.mesh.morphTargetInfluences;
      if (influences) {
        if (effBloom <= 0.45) {
          influences[0] = 1.0 - effBloom / 0.45;
          influences[1] = 0.0;
        } else {
          influences[0] = 0.0;
          influences[1] = (effBloom - 0.45) / 0.55;
        }
      }

      p.mesh.rotation.x = (p.nudgePos + p.hoverCurrent) * 0.16;

      p.uniforms.uTime.value = this.elapsedTime;
      p.uniforms.uWindStrength.value = this.currentWind;
      p.uniforms.uWetness.value = this.wetness;
    }

    // 5. Subtle stamen splay
    for (const s of rig.stamens) {
      const splay = THREE.MathUtils.smoothstep(this.currentBloom, 0.35, 1.0) * (s.isOuter ? 0.16 : 0.09);
      const microQuiver = Math.sin(t * 2.4 + s.phase) * 0.014 * this.currentWind;
      s.group.rotation.z = s.baseRotZ - splay + microQuiver;
    }

    return {
      bloomChanged: Math.abs(this.currentBloom - prevBloom) > 0.0005,
      bloomValue: this.currentBloom,
    };
  }
}
