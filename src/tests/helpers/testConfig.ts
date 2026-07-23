import type { ExperienceConfig } from '../../config/experience';

export function makeTestConfig(
  overrides: Partial<ExperienceConfig> = {},
): ExperienceConfig {
  return {
    title: 'Dumaguete Belfry AR',
    subtitle: 'Unofficial Augmented Reality Experience',
    targetDatabaseUrl: '/targets/belfry-target.mind',
    modelUrl: '/models/dumaguete-belfry.glb',
    targetIndex: 0,
    model: {
      normalizedHeight: 0.85,
      scale: 1,
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    tracking: {
      filterMinCF: 0.0005,
      filterBeta: 20,
      positionHalfLife: 0.2,
      rotationHalfLife: 0.26,
      warmupTolerance: 5,
      missTolerance: 10,
    },
    revealSeconds: 0.45,
    disappearSeconds: 0.7,
    ...overrides,
    webxr: overrides.webxr ?? {
      modelHeightMeters: 1.2,
    },
  };
}

/** Install a getUserMedia spy plus WebGL + fetch stubs for session tests. */
export function installBrowserStubs(vi: typeof import('vitest')['vi']) {
  const getUserMedia = vi.fn();
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
  });

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    function (contextId: string) {
      if (typeof contextId === 'string' && contextId.includes('webgl')) {
        return {} as unknown as RenderingContext;
      }
      return null; // jsdom has no real 2D canvas in this project
    } as typeof HTMLCanvasElement.prototype.getContext,
  );

  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200 })),
  );

  return { getUserMedia };
}
