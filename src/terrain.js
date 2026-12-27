// Shared layout of the ghat. Gameplay, terrain meshes and scatter code all
// read the same formulas so feet, pebbles and grass rest on the same surface.

import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './utils.js';

export const PLAZA_Y = 1.5;
export const STEP_TOP_Z = 6.6;
export const STEP_RUN = 0.85;
export const STEP_RISE = 0.17;
export const STEP_COUNT = 9;
export const STEP_WIDTHS = [4.4, 4.8, 5.2, 5.6, 6.0, 6.4, 6.8, 7.2, 7.6];
export const ARGHYA_SPOT = new THREE.Vector3(0, 0, -2.55);

export const STAIR_BOTTOM_Z = STEP_TOP_Z - STEP_RUN * STEP_COUNT; // -1.05

export function stepTopY(i) {
  return PLAZA_Y - STEP_RISE * (i + 1);
}

export function stepFrontZ(i) {
  return STEP_TOP_Z - STEP_RUN * (i + 1);
}

export function stepCenterZ(i) {
  return STEP_TOP_Z - STEP_RUN * (i + 0.5);
}

export function stepIndexAtZ(z) {
  return clamp(Math.floor((STEP_TOP_Z - z) / STEP_RUN), 0, STEP_COUNT - 1);
}

export function stairHalfWidth(z) {
  if (z >= STEP_TOP_Z) return STEP_WIDTHS[0] / 2;
  if (z >= STAIR_BOTTOM_Z) return STEP_WIDTHS[stepIndexAtZ(z)] / 2;
  return STEP_WIDTHS[STEP_COUNT - 1] / 2;
}

// Height of the walkable surface under the player's feet.
export function groundY(z) {
  if (z >= STEP_TOP_Z) return PLAZA_Y;
  if (z >= STAIR_BOTTOM_Z) return stepTopY(stepIndexAtZ(z));
  // Riverbed shelves gently down to waist depth beside the last step.
  return Math.max(-0.6, -0.15 - (STAIR_BOTTOM_Z - z) * 0.35);
}

// Natural riverbank that hugs the widening staircase on both sides.
export function bankEdge(z) {
  return stairHalfWidth(clamp(z, STAIR_BOTTOM_Z, STEP_TOP_Z)) + 0.66;
}

export function bankBase(z) {
  const t = smoothstep(-3.6, 6.63, z);
  return lerp(-0.46, 1.42, Math.pow(t, 0.9));
}

export function bankNoise(x, z) {
  return (
    Math.sin(x * 0.9 + z * 1.3) * 0.07 +
    Math.sin(x * 2.1 - z * 1.7 + 1.3) * 0.05 +
    Math.sin(z * 3.3 + x) * 0.03
  );
}

export function bankYAt(x, z) {
  const edge = bankEdge(z);
  const t = clamp((Math.abs(x) - edge) / 2.2, 0, 1);
  return bankBase(z) + bankNoise(x, z) * (0.4 + t * 0.9) - t * 0.07;
}
