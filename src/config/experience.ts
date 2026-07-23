/**
 * Central configuration for the single-target AR experience.
 * Adjust model placement and tracking behaviour here — no code changes needed.
 */

export interface Vector3Like {
  x: number;
  y: number;
  z: number;
}

export interface ModelPlacementConfig {
  /** Final model height in target-image units (the tracked image is 1 unit wide). */
  normalizedHeight: number;
  /** Extra uniform scale applied after height normalization. */
  scale: number;
  /** Position offset relative to the centre of the tracked image. */
  position: Vector3Like;
  /** Rotation correction in radians (applied XYZ). */
  rotation: Vector3Like;
}

export interface TrackingConfig {
  /** MindAR one-euro filter minimum cutoff — lower = smoother, more latency. */
  filterMinCF: number;
  /** MindAR one-euro filter beta — higher = faster reaction to quick moves. */
  filterBeta: number;
  /** Seconds for tracked position/scale error to reduce by half. */
  positionHalfLife: number;
  /** Seconds for tracked rotation error to reduce by half. */
  rotationHalfLife: number;
  /** Frames the target must be seen before "found" fires. */
  warmupTolerance: number;
  /** Frames the target may be missed before "lost" fires. */
  missTolerance: number;
}

export interface WebXRConfig {
  /** Final model height in metres when placed in the visitor's space. */
  modelHeightMeters: number;
}

export interface ExperienceConfig {
  title: string;
  subtitle: string;
  /** Compiled MindAR image database (.mind). */
  targetDatabaseUrl: string;
  /** GLB model shown when the image is recognized. */
  modelUrl: string;
  /** Index of the target inside the .mind database. */
  targetIndex: number;
  model: ModelPlacementConfig;
  tracking: TrackingConfig;
  /** Seconds for the model's appear animation (fade + grow) on recognition. */
  revealSeconds: number;
  /** Seconds for the light-particle burst when tracking is lost. */
  disappearSeconds: number;
  /** Settings used only by the optional floor-placement WebXR experience. */
  webxr: WebXRConfig;
}

/** Resolve a public/ asset against the deployed base path. */
function publicAsset(path: string): string {
  const base = import.meta.env.BASE_URL ?? '/';
  return `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
}

export const experienceConfig: ExperienceConfig = {
  title: 'Dumaguete Belfry AR',
  subtitle: 'Unofficial Augmented Reality Experience',
  targetDatabaseUrl: publicAsset('targets/belfry-target.mind'),
  modelUrl: publicAsset('models/Dumaguete-Belfry.glb'),
  targetIndex: 0,
  model: {
    normalizedHeight: 0.85,
    scale: 1,
    position: { x: 0, y: 0, z: 0 },
    // The anchor's XY plane lies flat on the tracked image with +Z pointing
    // out of it. Models are Y-up, so tip them +90° about X to stand upright
    // on the image instead of lying across it.
    rotation: { x: Math.PI / 2, y: 0, z: 0 },
  },
  tracking: {
    // Lower minCF = steadier pose when the phone is held still (less
    // fidgeting); lower beta = smoother (slightly laggier) during movement.
    filterMinCF: 0.0005,
    filterBeta: 20,
    // A second, rigid-transform smoothing pass removes the small positional
    // and rotational twitches left by MindAR's element-by-element filter.
    // Larger half-lives make movement feel softer and more deliberate.
    positionHalfLife: 0.2,
    rotationHalfLife: 0.26,
    warmupTolerance: 5,
    missTolerance: 10,
  },
  revealSeconds: 0.65,
  disappearSeconds: 0.7,
  webxr: {
    modelHeightMeters: 6,
  },
};
