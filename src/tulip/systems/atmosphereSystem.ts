import * as THREE from 'three';
import { createFallingPetalGeometry } from '../geometry/companionFlowersGeometry';
import { CultivarProfile, LightingMood } from '../types';
import { sampleTurbulentWind } from './windField';

interface FallingPetal {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  scale: number;
  flutterPhase: number;
  age: number;
  maxAge: number;
  resting: boolean;
  color: THREE.Color;
}

const PETAL_COUNT = 24;
const POLLEN_COUNT = 96;

const _mat = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _wind = new THREE.Vector3();

/**
 * Romantic Atmospheric Particle System
 * 1. Falling rose, cherry blossom & tulip petals obeying gravity, aerodynamic drag,
 *    turbulent wind eddies, flutter lift, and resting collision with the basalt plinth & floor.
 * 2. Floating golden-hour / moonlit pollen & dust motes rendered via additive custom shader.
 * Strictly zero-GC in the render loop and pauses cleanly when `paused` is active.
 */
export class AtmosphereParticleSystem {
  public readonly petalMesh: THREE.InstancedMesh;
  public readonly pollenPoints: THREE.Points;

  private readonly petalGeo: THREE.BufferGeometry;
  private readonly petalMat: THREE.MeshPhysicalMaterial;
  private readonly pollenGeo: THREE.BufferGeometry;
  private readonly pollenMat: THREE.ShaderMaterial;

  private petals: FallingPetal[] = [];
  private pollenBase: Float32Array;
  private pollenPos: Float32Array;
  private pollenSeeds: Float32Array;
  private elapsedTime = 0;

  constructor(cultivar: CultivarProfile) {
    this.petalGeo = createFallingPetalGeometry();
    this.petalMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffffff'),
      roughness: 0.42,
      metalness: 0.0,
      sheen: 0.55,
      sheenColor: new THREE.Color('#fff2ec'),
      side: THREE.DoubleSide,
      envMapIntensity: 0.9,
    });

    this.petalMesh = new THREE.InstancedMesh(this.petalGeo, this.petalMat, PETAL_COUNT);
    this.petalMesh.frustumCulled = false;
    this.petalMesh.castShadow = false;
    this.petalMesh.receiveShadow = true;

    for (let i = 0; i < PETAL_COUNT; i++) {
      const p: FallingPetal = {
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        angVel: new THREE.Vector3(),
        scale: 0.85 + Math.random() * 0.55,
        flutterPhase: Math.random() * Math.PI * 2,
        age: Math.random() * 11,
        maxAge: 11 + Math.random() * 6,
        resting: false,
        color: new THREE.Color(),
      };
      this.respawnPetal(p, cultivar, true);
      this.petals.push(p);
    }
    this.petalMesh.instanceMatrix.needsUpdate = true;
    if (this.petalMesh.instanceColor) this.petalMesh.instanceColor.needsUpdate = true;

    // Floating Pollen & Soft Bokeh Dust Motes
    this.pollenGeo = new THREE.BufferGeometry();
    this.pollenBase = new Float32Array(POLLEN_COUNT * 3);
    this.pollenPos = new Float32Array(POLLEN_COUNT * 3);
    this.pollenSeeds = new Float32Array(POLLEN_COUNT);
    const sizes = new Float32Array(POLLEN_COUNT);

    for (let i = 0; i < POLLEN_COUNT; i++) {
      const r = 0.25 + Math.random() * 2.15;
      const theta = Math.random() * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const y = 0.45 + Math.random() * 3.15;
      const z = Math.sin(theta) * r;

      this.pollenBase[i * 3] = x;
      this.pollenBase[i * 3 + 1] = y;
      this.pollenBase[i * 3 + 2] = z;

      this.pollenPos[i * 3] = x;
      this.pollenPos[i * 3 + 1] = y;
      this.pollenPos[i * 3 + 2] = z;

      this.pollenSeeds[i] = Math.random() * Math.PI * 2;
      sizes[i] = 10.0 + Math.random() * 16.0;
    }

    this.pollenGeo.setAttribute('position', new THREE.BufferAttribute(this.pollenPos, 3));
    this.pollenGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    this.pollenGeo.setAttribute('aSeed', new THREE.BufferAttribute(this.pollenSeeds, 1));

    this.pollenMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color('#ffdfb0') },
        uTime: { value: 0 },
        uOpacity: { value: 0.42 },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aSeed;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (1.0 / max(0.5, -mvPosition.z));
          float pulse = 0.55 + 0.45 * sin(uTime * 1.4 + aSeed * 3.1);
          vAlpha = pulse;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          float soft = smoothstep(0.5, 0.05, d);
          gl_FragColor = vec4(uColor, soft * soft * vAlpha * uOpacity);
        }
      `,
    });

    this.pollenPoints = new THREE.Points(this.pollenGeo, this.pollenMat);
    this.pollenPoints.frustumCulled = false;
  }

  private pickPetalColor(cultivar: CultivarProfile, out: THREE.Color): void {
    const r = Math.random();
    if (r < 0.45) {
      out.set(cultivar.roseEdgeHex).lerp(new THREE.Color(cultivar.roseOuterHex), Math.random() * 0.6);
    } else if (r < 0.8) {
      out.set(cultivar.cherryTipHex).lerp(new THREE.Color(cultivar.cherryBaseHex), Math.random() * 0.55);
    } else {
      out.set(cultivar.tipHex);
    }
  }

  private respawnPetal(p: FallingPetal, cultivar: CultivarProfile, initialSeed = false): void {
    const r = 0.25 + Math.random() * 1.15;
    const a = Math.random() * Math.PI * 2;
    p.pos.set(
      Math.cos(a) * r,
      initialSeed ? 0.35 + Math.random() * 3.2 : 2.55 + Math.random() * 1.1,
      Math.sin(a) * r,
    );
    p.vel.set((Math.random() - 0.5) * 0.14, -0.14 - Math.random() * 0.12, (Math.random() - 0.5) * 0.14);
    p.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    p.angVel.set((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 1.6);
    p.age = initialSeed ? Math.random() * 8.0 : 0;
    p.maxAge = 11 + Math.random() * 6;
    p.resting = false;
    this.pickPetalColor(cultivar, p.color);
  }

  public updateCultivar(cultivar: CultivarProfile): void {
    for (let i = 0; i < PETAL_COUNT; i++) {
      this.pickPetalColor(cultivar, this.petals[i].color);
      this.petalMesh.setColorAt(i, this.petals[i].color);
    }
    if (this.petalMesh.instanceColor) this.petalMesh.instanceColor.needsUpdate = true;
  }

  public update(
    delta: number,
    paused: boolean,
    windStrength: number,
    cultivar: CultivarProfile,
    lightingMood: LightingMood,
  ): void {
    const dt = Math.min(delta, 0.05);

    // Sync pollen glow color to lighting mood smoothly
    const targetPollenHex = lightingMood === 'moonlit' ? '#c8dcff' : '#ffe2b3';
    this.pollenMat.uniforms.uColor.value.lerp(new THREE.Color(targetPollenHex), Math.min(1, dt * 3.5));

    if (!paused) {
      this.elapsedTime += dt;
      this.pollenMat.uniforms.uTime.value = this.elapsedTime;

      // 1. Update Falling Petals (gravity, drag, turbulent wind, plinth/floor collision)
      for (let i = 0; i < PETAL_COUNT; i++) {
        const p = this.petals[i];
        p.age += dt;
        if (p.age >= p.maxAge || p.pos.y < -0.25) {
          this.respawnPetal(p, cultivar, false);
        }

        if (!p.resting) {
          sampleTurbulentWind(p.pos.x, p.pos.y, p.pos.z, this.elapsedTime, windStrength, _wind);

          // Gravity + aerodynamic flutter lift
          const flutterLift = Math.sin(this.elapsedTime * 3.2 + p.flutterPhase) * 0.24;
          p.vel.y += (-0.52 + flutterLift) * dt;
          p.vel.x += (_wind.x * 0.88 - p.vel.x * 1.45) * dt;
          p.vel.z += (_wind.z * 0.88 - p.vel.z * 1.45) * dt;
          p.vel.y *= Math.max(0, 1 - 1.35 * dt); // vertical air drag

          p.pos.addScaledVector(p.vel, dt);
          p.rot.x += (p.angVel.x + _wind.z * 1.2) * dt;
          p.rot.y += (p.angVel.y + 0.45) * dt;
          p.rot.z += (p.angVel.z - _wind.x * 1.2) * dt;

          // Collision against basalt specimen plinth (r <= 1.05, y = 0.012) or studio floor (y = -0.13)
          const radialSq = p.pos.x * p.pos.x + p.pos.z * p.pos.z;
          const surfaceY = radialSq < 1.05 * 1.05 ? 0.014 : -0.128;
          if (p.pos.y <= surfaceY) {
            p.pos.y = surfaceY;
            p.vel.set(0, 0, 0);
            p.rot.x = Math.sin(p.flutterPhase) * 0.06;
            p.rot.z = Math.cos(p.flutterPhase) * 0.06;
            p.resting = true;
          }
        }
      }

      // 2. Update Floating Pollen Motes
      for (let i = 0; i < POLLEN_COUNT; i++) {
        const i3 = i * 3;
        const seed = this.pollenSeeds[i];
        const bx = this.pollenBase[i3];
        const by = this.pollenBase[i3 + 1];
        const bz = this.pollenBase[i3 + 2];

        sampleTurbulentWind(bx, by, bz, this.elapsedTime * 0.65 + seed, windStrength, _wind);
        this.pollenPos[i3] = bx + _wind.x * 0.45 + Math.sin(this.elapsedTime * 0.45 + seed) * 0.14;
        this.pollenPos[i3 + 1] = by + Math.cos(this.elapsedTime * 0.55 + seed * 1.3) * 0.12;
        this.pollenPos[i3 + 2] = bz + _wind.z * 0.45 + Math.sin(this.elapsedTime * 0.38 + seed * 0.7) * 0.14;
      }
      (this.pollenGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // Write petal instance matrices (even when paused on initial seed)
    for (let i = 0; i < PETAL_COUNT; i++) {
      const p = this.petals[i];
      const lifeFade =
        Math.min(1, p.age * 1.2) * Math.min(1, (p.maxAge - p.age) * 0.85);
      _quat.setFromEuler(p.rot);
      _scale.setScalar(p.scale * Math.max(0.001, lifeFade));
      _mat.compose(p.pos, _quat, _scale);
      this.petalMesh.setMatrixAt(i, _mat);
      this.petalMesh.setColorAt(i, p.color);
    }
    this.petalMesh.instanceMatrix.needsUpdate = true;
    if (this.petalMesh.instanceColor) this.petalMesh.instanceColor.needsUpdate = true;
  }

  public reset(cultivar: CultivarProfile): void {
    for (let i = 0; i < PETAL_COUNT; i++) {
      this.respawnPetal(this.petals[i], cultivar, true);
    }
    this.petalMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.petalGeo.dispose();
    this.petalMat.dispose();
    this.pollenGeo.dispose();
    this.pollenMat.dispose();
  }
}
