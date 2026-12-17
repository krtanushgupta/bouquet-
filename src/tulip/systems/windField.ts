import * as THREE from 'three';

/**
 * Spatial Coherent Turbulent Wind Field
 * Evaluates traveling gusts and smooth vortex eddies in 3D space without allocations.
 * Ensures adjacent flowers, stems, and individual petals respond naturally with phase
 * differences rather than moving in robotic lockstep.
 */
export function sampleTurbulentWind(
  worldX: number,
  worldY: number,
  worldZ: number,
  time: number,
  strength: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const s = THREE.MathUtils.clamp(strength, 0, 1);
  // Traveling diagonal gust front across the studio stage
  const gustWave1 = Math.sin(time * 0.72 - worldX * 0.85 - worldZ * 0.65 + worldY * 0.18);
  const gustWave2 = Math.cos(time * 1.38 - worldX * 1.45 + worldZ * 0.92 + 0.7);
  const eddyX = Math.sin(time * 2.15 + worldZ * 2.3 + worldY * 0.95) * 0.32;
  const eddyZ = Math.cos(time * 1.87 - worldX * 2.1 + worldY * 0.82) * 0.32;

  const heightScale = 0.45 + 0.55 * THREE.MathUtils.clamp(worldY / 2.8, 0, 1.15);
  const amp = (0.04 + s * 0.96) * heightScale;

  // Prevailing gentle studio breeze angled (+X, +0.35 Z) modulated by gusts
  const wx = (0.36 * s + gustWave1 * 0.48 + gustWave2 * 0.28 + eddyX) * amp;
  const wy = (Math.sin(time * 1.5 + worldX * 1.4 + worldZ * 1.2) * 0.16) * amp;
  const wz = (0.14 * s + gustWave2 * 0.42 + gustWave1 * 0.22 + eddyZ) * amp * 0.78;

  return out.set(wx, wy, wz);
}
