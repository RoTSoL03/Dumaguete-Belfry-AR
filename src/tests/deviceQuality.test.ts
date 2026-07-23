import { describe, it, expect } from 'vitest';
import {
  detectQualityTier,
  pixelRatioCap,
  shouldAntialias,
} from '../services/deviceQuality';

describe('detectQualityTier', () => {
  it('classifies low-end devices', () => {
    expect(detectQualityTier({ deviceMemory: 2, hardwareConcurrency: 4 })).toBe('low');
    expect(detectQualityTier({ deviceMemory: 4, hardwareConcurrency: 2 })).toBe('low');
  });

  it('classifies high-end devices', () => {
    expect(detectQualityTier({ deviceMemory: 8, hardwareConcurrency: 8 })).toBe('high');
    // iOS Safari: no deviceMemory API, plenty of cores.
    expect(detectQualityTier({ hardwareConcurrency: 8 })).toBe('high');
  });

  it('defaults to mid when signals are missing or middling', () => {
    expect(detectQualityTier({})).toBe('mid');
    expect(detectQualityTier({ deviceMemory: 4, hardwareConcurrency: 6 })).toBe('mid');
  });
});

describe('render quality caps', () => {
  it('caps pixel ratio per tier', () => {
    expect(pixelRatioCap('low')).toBe(1.0);
    expect(pixelRatioCap('mid')).toBe(1.25);
    expect(pixelRatioCap('high')).toBe(1.5);
  });

  it('only enables antialiasing on high-end devices', () => {
    expect(shouldAntialias('low')).toBe(false);
    expect(shouldAntialias('mid')).toBe(false);
    expect(shouldAntialias('high')).toBe(true);
  });
});
