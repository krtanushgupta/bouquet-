import * as THREE from 'three';
import { evaluateTepalPointAndNormal, TEPAL_SPECS } from '../geometry/petalGeometry';
import { evaluateLeafMidSurface, getStemRadiusAt, LEAF_SPECS } from '../geometry/stemAndLeavesGeometry';
import { TulipRig } from './animationEngine';

interface FallingDrop {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
}

interface ClingingDrop {
  active: boolean;
  surfaceType: 'petal' | 'leaf';
  index: number;
  u: number;
  v: number;
  isOuterFace: boolean;
  radius: number;
  slideSpeed: number;
  age: number;
  maxAge: number;
}

const MAX_FALLING = 72;
const MAX_CLINGING = 88;

const _dummyMat = new THREE.Matrix4();
const _dummyPos = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();
const _dummyScale = new THREE.Vector3();
const _localPos = new THREE.Vector3();
const _localNormal = new THREE.Vector3();
const _worldPos = new THREE.Vector3();
const _worldNormal = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _velDir = new THREE.Vector3();
const _pCheck = new THREE.Vector3();
const _leafPU = new THREE.Vector3();
const _leafPV = new THREE.Vector3();
const _tulipHeadWorld = new THREE.Vector3();

export interface WateringUpdateCallbacks {
  onWetnessAdd: (amount: number) => void;
  onTulipPetalImpact?: (petalIndex: number, strength: number) => void;
  onArrangementImpact?: (worldPos: THREE.Vector3, strength: number) => void;
  extraHeadPositions?: THREE.Vector3[];
}

export class WateringSystem {
  public readonly fallingMesh: THREE.InstancedMesh;
  public readonly clingingMesh: THREE.InstancedMesh;

  private falling: FallingDrop[] = [];
  private clinging: ClingingDrop[] = [];
  private spawnTimer = 0;
  private burstRemaining = 0;
  private dewAccum = 0;
  private arrangementSpread = 0.85;

  constructor(dropletMaterial: THREE.MeshPhysicalMaterial) {
    const fallingGeo = new THREE.SphereGeometry(1, 12, 10);
    const clingingGeo = new THREE.SphereGeometry(1, 14, 12);

    this.fallingMesh = new THREE.InstancedMesh(fallingGeo, dropletMaterial, MAX_FALLING);
    this.fallingMesh.frustumCulled = false;
    this.fallingMesh.castShadow = false;
    this.fallingMesh.receiveShadow = false;

    this.clingingMesh = new THREE.InstancedMesh(clingingGeo, dropletMaterial, MAX_CLINGING);
    this.clingingMesh.frustumCulled = false;
    this.clingingMesh.castShadow = false;
    this.clingingMesh.receiveShadow = false;

    for (let i = 0; i < MAX_FALLING; i++) {
      this.falling.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        radius: 0.015,
      });
      _dummyScale.setScalar(0);
      _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
      this.fallingMesh.setMatrixAt(i, _dummyMat);
    }

    for (let i = 0; i < MAX_CLINGING; i++) {
      this.clinging.push({
        active: false,
        surfaceType: 'petal',
        index: 0,
        u: 0,
        v: 0.5,
        isOuterFace: true,
        radius: 0.014,
        slideSpeed: 0.03,
        age: 0,
        maxAge: 14,
      });
      _dummyScale.setScalar(0);
      _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
      this.clingingMesh.setMatrixAt(i, _dummyMat);
    }

    this.fallingMesh.instanceMatrix.needsUpdate = true;
    this.clingingMesh.instanceMatrix.needsUpdate = true;
    this.seedInitialDew();
  }

  public setArrangementSpread(spread: number): void {
    this.arrangementSpread = THREE.MathUtils.clamp(spread, 0.35, 1.35);
  }

  private seedInitialDew(): void {
    const initialBeads: Array<{ type: 'petal' | 'leaf'; idx: number; u: number; v: number; r: number }> = [
      { type: 'petal', idx: 0, u: -0.22, v: 0.64, r: 0.011 },
      { type: 'petal', idx: 0, u: 0.31, v: 0.48, r: 0.008 },
      { type: 'petal', idx: 2, u: 0.14, v: 0.72, r: 0.01 },
      { type: 'petal', idx: 3, u: -0.28, v: 0.56, r: 0.009 },
      { type: 'petal', idx: 4, u: 0.08, v: 0.68, r: 0.01 },
      { type: 'leaf', idx: 0, u: 0.18, v: 0.55, r: 0.012 },
      { type: 'leaf', idx: 0, u: -0.24, v: 0.71, r: 0.009 },
      { type: 'leaf', idx: 1, u: 0.1, v: 0.46, r: 0.011 },
    ];
    for (let i = 0; i < initialBeads.length; i++) {
      const b = initialBeads[i];
      const slot = this.clinging[i];
      slot.active = true;
      slot.surfaceType = b.type;
      slot.index = b.idx;
      slot.u = b.u;
      slot.v = b.v;
      slot.isOuterFace = b.type === 'petal';
      slot.radius = b.r;
      slot.slideSpeed = 0.008 + Math.random() * 0.012;
      slot.age = Math.random() * 3;
      slot.maxAge = 24 + Math.random() * 14;
    }
  }

  public triggerWaterBurst(durationSec = 2.6): void {
    this.burstRemaining = Math.max(this.burstRemaining, durationSec);
  }

  public reset(): void {
    this.burstRemaining = 0;
    this.dewAccum = 0;
    for (const d of this.falling) d.active = false;
    for (const c of this.clinging) c.active = false;
    this.seedInitialDew();
  }

  public getActiveCount(): number {
    let count = 0;
    for (const d of this.falling) if (d.active) count++;
    for (const c of this.clinging) if (c.active) count++;
    return count;
  }

  private spawnFallingDrop(rig: TulipRig): void {
    for (let i = 0; i < MAX_FALLING; i++) {
      const d = this.falling[i];
      if (!d.active) {
        d.active = true;
        _tulipHeadWorld.copy(rig.flowerHeadGroup.position).add(rig.rootGroup.position);
        const spreadR = (0.12 + Math.random() * 0.85) * this.arrangementSpread;
        const theta = Math.random() * Math.PI * 2;
        d.pos.set(
          Math.cos(theta) * spreadR,
          _tulipHeadWorld.y + 1.55 + Math.random() * 0.7,
          Math.sin(theta) * spreadR,
        );
        d.vel.set(
          (Math.random() - 0.5) * 0.25,
          -1.85 - Math.random() * 1.15,
          (Math.random() - 0.5) * 0.25,
        );
        d.radius = 0.011 + Math.random() * 0.01;
        return;
      }
    }
  }

  private attachClingingDrop(
    surfaceType: 'petal' | 'leaf',
    index: number,
    u: number,
    v: number,
    isOuterFace: boolean,
    radius: number,
  ): void {
    let bestIdx = -1;
    let oldestAge = -1;
    for (let i = 0; i < MAX_CLINGING; i++) {
      const c = this.clinging[i];
      if (!c.active) {
        bestIdx = i;
        break;
      }
      if (c.age > oldestAge) {
        oldestAge = c.age;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) return;

    const slot = this.clinging[bestIdx];
    slot.active = true;
    slot.surfaceType = surfaceType;
    slot.index = index;
    slot.u = THREE.MathUtils.clamp(u, -0.82, 0.82);
    slot.v = THREE.MathUtils.clamp(v, 0.18, 0.9);
    slot.isOuterFace = isOuterFace;
    slot.radius = THREE.MathUtils.clamp(radius, 0.009, 0.023);
    slot.slideSpeed = 0.018 + Math.random() * 0.028;
    slot.age = 0;
    slot.maxAge = 14 + Math.random() * 12;
  }

  public update(
    rig: TulipRig,
    delta: number,
    paused: boolean,
    windStrength: number,
    callbacks: WateringUpdateCallbacks | ((amount: number) => void),
  ): void {
    const cb: WateringUpdateCallbacks =
      typeof callbacks === 'function' ? { onWetnessAdd: callbacks } : callbacks;

    const dt = Math.min(delta, 0.05);

    // Occasional natural atmospheric dew condensation even without Water button
    if (!paused) {
      this.dewAccum += dt;
      if (this.dewAccum > 3.8) {
        this.dewAccum = 0;
        const onPetal = Math.random() > 0.35;
        this.attachClingingDrop(
          onPetal ? 'petal' : 'leaf',
          onPetal ? Math.floor(Math.random() * rig.petals.length) : Math.floor(Math.random() * rig.leaves.length),
          (Math.random() - 0.5) * 0.7,
          0.35 + Math.random() * 0.45,
          onPetal,
          0.009 + Math.random() * 0.004,
        );
      }
    }

    if (!paused && this.burstRemaining > 0) {
      this.burstRemaining = Math.max(0, this.burstRemaining - dt);
      this.spawnTimer += dt;
      while (this.spawnTimer >= 0.03) {
        this.spawnTimer -= 0.03;
        this.spawnFallingDrop(rig);
      }
    }

    _tulipHeadWorld.copy(rig.flowerHeadGroup.position).add(rig.rootGroup.position);
    let fallingDirty = false;

    for (let i = 0; i < MAX_FALLING; i++) {
      const d = this.falling[i];
      if (!d.active) {
        _dummyScale.setScalar(0);
        _dummyMat.compose(_dummyPos.set(0, -10, 0), _dummyQuat, _dummyScale);
        this.fallingMesh.setMatrixAt(i, _dummyMat);
        continue;
      }

      fallingDirty = true;
      if (!paused) {
        d.vel.y -= 7.4 * dt;
        d.vel.x += windStrength * 1.4 * dt;
        d.vel.z += windStrength * 0.55 * dt;
        d.pos.addScaledVector(d.vel, dt);

        // Collision against Tulip flower head & petals
        if (rig.rootGroup.visible) {
          const dxH = d.pos.x - _tulipHeadWorld.x;
          const dyH = d.pos.y - (_tulipHeadWorld.y + 0.45);
          const dzH = d.pos.z - _tulipHeadWorld.z;
          const distHeadSq = dxH * dxH + dyH * dyH + dzH * dzH;

          if (distHeadSq < 0.65 && d.vel.y < -0.5) {
            let bestPetal = -1;
            let bestDist = 0.24;
            for (let pIdx = 0; pIdx < rig.petals.length; pIdx++) {
              const petal = rig.petals[pIdx];
              const spec = TEPAL_SPECS[pIdx];
              const uTest = (Math.random() - 0.5) * 1.1;
              const vTest = THREE.MathUtils.clamp((d.pos.y - _tulipHeadWorld.y) / spec.length, 0.22, 0.88);
              evaluateTepalPointAndNormal(
                spec,
                uTest,
                vTest,
                petal.effectiveBloom,
                true,
                _localPos,
                _localNormal,
              );
              petal.mesh.localToWorld(_localPos);
              const dist = _localPos.distanceTo(d.pos);
              if (dist < bestDist) {
                bestDist = dist;
                bestPetal = pIdx;
                _pCheck.set(uTest, vTest, 0);
              }
            }

            if (bestPetal >= 0) {
              this.attachClingingDrop(
                'petal',
                bestPetal,
                _pCheck.x,
                _pCheck.y,
                Math.random() > 0.35,
                d.radius * 1.15,
              );
              cb.onWetnessAdd(0.055);
              cb.onTulipPetalImpact?.(bestPetal, 0.14);
              d.active = false;
              continue;
            }
          }

          // Check collision against tulip leaves
          if (d.pos.y < _tulipHeadWorld.y + 0.1 && d.pos.y > 0.25) {
            for (let lIdx = 0; lIdx < rig.leaves.length; lIdx++) {
              const leaf = rig.leaves[lIdx];
              const lSpec = LEAF_SPECS[lIdx];
              const vTest = THREE.MathUtils.clamp(d.pos.y / (lSpec.length * 0.95), 0.15, 0.85);
              const uTest = (Math.random() - 0.5) * 1.1;
              evaluateLeafMidSurface(lSpec, getStemRadiusAt(lSpec.attachT), uTest, vTest, _localPos);
              leaf.mesh.localToWorld(_localPos);
              if (_localPos.distanceToSquared(d.pos) < 0.045) {
                this.attachClingingDrop('leaf', lIdx, uTest, vTest, false, d.radius * 1.25);
                cb.onWetnessAdd(0.045);
                d.active = false;
                break;
              }
            }
          }
        }

        // Collision against companion flowers (roses & lilies)
        if (d.active && cb.extraHeadPositions) {
          for (let h = 0; h < cb.extraHeadPositions.length; h++) {
            const hp = cb.extraHeadPositions[h];
            if (hp.distanceToSquared(d.pos) < 0.11) {
              cb.onWetnessAdd(0.045);
              cb.onArrangementImpact?.(d.pos, 0.18);
              d.active = false;
              break;
            }
          }
        }

        if (d.active && d.pos.y <= 0.02) {
          d.active = false;
        }
      }

      if (d.active) {
        _velDir.copy(d.vel).normalize().negate();
        _dummyQuat.setFromUnitVectors(_upVec, _velDir);
        const stretch = 1.0 + Math.min(2.2, Math.abs(d.vel.y) * 0.38);
        _dummyScale.set(d.radius * 0.78, d.radius * stretch, d.radius * 0.78);
        _dummyMat.compose(d.pos, _dummyQuat, _dummyScale);
        this.fallingMesh.setMatrixAt(i, _dummyMat);
      } else {
        _dummyScale.setScalar(0);
        _dummyMat.compose(_dummyPos.set(0, -10, 0), _dummyQuat, _dummyScale);
        this.fallingMesh.setMatrixAt(i, _dummyMat);
      }
    }

    if (fallingDirty || this.burstRemaining > 0) {
      this.fallingMesh.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < MAX_CLINGING; i++) {
      const c = this.clinging[i];
      if (!c.active || !rig.rootGroup.visible) {
        _dummyScale.setScalar(0);
        _dummyMat.compose(_dummyPos.set(0, -10, 0), _dummyQuat, _dummyScale);
        this.clingingMesh.setMatrixAt(i, _dummyMat);
        continue;
      }

      if (!paused) {
        c.age += dt;
        const slideFactor = c.radius > 0.015 ? 1.0 : 0.25;
        if (c.surfaceType === 'petal') {
          const petal = rig.petals[c.index];
          const dir = petal.effectiveBloom > 0.62 ? 1.0 : -0.65;
          c.v += dir * c.slideSpeed * slideFactor * dt;
          c.u = THREE.MathUtils.damp(c.u, 0, 0.35, dt);

          if (c.v > 0.96 || c.v < 0.1 || c.age > c.maxAge) {
            if (c.v > 0.95) this.spawnDripFrom(_worldPos, c.radius * 0.9);
            c.active = false;
            continue;
          }
        } else {
          c.v += c.slideSpeed * slideFactor * 1.15 * dt;
          c.u = THREE.MathUtils.damp(c.u, 0, 0.5, dt);
          if (c.v > 0.96 || c.age > c.maxAge) {
            if (c.v > 0.95) this.spawnDripFrom(_worldPos, c.radius * 0.9);
            c.active = false;
            continue;
          }
        }
      }

      if (c.surfaceType === 'petal') {
        const petal = rig.petals[c.index];
        const spec = TEPAL_SPECS[c.index];
        evaluateTepalPointAndNormal(
          spec,
          c.u,
          c.v,
          petal.effectiveBloom,
          c.isOuterFace,
          _localPos,
          _localNormal,
        );
        petal.mesh.updateWorldMatrix(true, false);
        _worldPos.copy(_localPos).applyMatrix4(petal.mesh.matrixWorld);
        _worldNormal.copy(_localNormal).transformDirection(petal.mesh.matrixWorld).normalize();
      } else {
        const leaf = rig.leaves[c.index];
        const spec = LEAF_SPECS[c.index];
        const sRad = getStemRadiusAt(spec.attachT);
        evaluateLeafMidSurface(spec, sRad, c.u, c.v, _localPos);
        const eps = 0.02;
        evaluateLeafMidSurface(spec, sRad, THREE.MathUtils.clamp(c.u + eps, -1, 1), c.v, _leafPU);
        evaluateLeafMidSurface(spec, sRad, c.u, THREE.MathUtils.clamp(c.v + eps, 0, 1), _leafPV);
        _localNormal.crossVectors(_leafPU.sub(_localPos), _leafPV.sub(_localPos)).normalize();
        _localPos.addScaledVector(_localNormal, 0.008);

        leaf.mesh.updateWorldMatrix(true, false);
        _worldPos.copy(_localPos).applyMatrix4(leaf.mesh.matrixWorld);
        _worldNormal.copy(_localNormal).transformDirection(leaf.mesh.matrixWorld).normalize();
      }

      _worldPos.addScaledVector(_worldNormal, c.radius * 0.38);
      _dummyQuat.setFromUnitVectors(_upVec, _worldNormal);
      const lifeFade = Math.min(1, c.age * 4.0) * Math.min(1, (c.maxAge - c.age) * 1.5);
      const r = c.radius * Math.max(0.01, lifeFade);
      _dummyScale.set(r * 1.12, r * 0.68, r * 1.12);
      _dummyMat.compose(_worldPos, _dummyQuat, _dummyScale);
      this.clingingMesh.setMatrixAt(i, _dummyMat);
    }
    this.clingingMesh.instanceMatrix.needsUpdate = true;
  }

  private spawnDripFrom(worldPos: THREE.Vector3, radius: number): void {
    for (let i = 0; i < MAX_FALLING; i++) {
      const d = this.falling[i];
      if (!d.active) {
        d.active = true;
        d.pos.copy(worldPos);
        d.vel.set(0, -0.35, 0);
        d.radius = radius;
        return;
      }
    }
  }
}
