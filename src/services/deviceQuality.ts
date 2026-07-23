/**
 * Rough device-capability heuristics used to cap rendering cost on phones.
 * All signals are optional in browsers (iOS Safari exposes neither
 * deviceMemory nor, on some versions, hardwareConcurrency), so we default to
 * the middle tier when in doubt.
 */

export type QualityTier = 'low' | 'mid' | 'high';

interface QualitySignals {
  deviceMemory?: number;
  hardwareConcurrency?: number;
}

export function detectQualityTier(
  signals: QualitySignals = navigator as QualitySignals,
): QualityTier {
  const memory = signals.deviceMemory;
  const cores = signals.hardwareConcurrency;

  if ((memory !== undefined && memory <= 2) || (cores !== undefined && cores <= 3)) {
    return 'low';
  }
  if ((memory !== undefined && memory >= 6) && (cores !== undefined && cores >= 6)) {
    return 'high';
  }
  if (memory === undefined && cores !== undefined && cores >= 8) {
    // Typically a modern iPhone/iPad (no deviceMemory API) or desktop.
    return 'high';
  }
  return 'mid';
}

const PIXEL_RATIO_CAPS: Record<QualityTier, number> = {
  low: 1.0,
  mid: 1.25,
  high: 1.5,
};

export function pixelRatioCap(tier: QualityTier): number {
  return PIXEL_RATIO_CAPS[tier];
}

export function shouldAntialias(tier: QualityTier): boolean {
  return tier === 'high';
}
