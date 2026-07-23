import { useCallback, useEffect, useRef, useState } from 'react';
import type { ModelViewerElement } from '@google/model-viewer';

export type IOSQuickLookStatus =
  | 'inactive'
  | 'loading'
  | 'ready'
  | 'unavailable';

interface IOSQuickLookOptions {
  enabled: boolean;
  modelUrl: string;
  modelHeightMeters: number;
}

interface IOSQuickLookController {
  status: IOSQuickLookStatus;
  launch: () => Promise<void>;
}

export function matchesIOSDevice(
  userAgent: string,
  platform: string,
  maxTouchPoints: number,
): boolean {
  return (
    /iPad|iPhone|iPod/i.test(userAgent) ||
    (platform === 'MacIntel' && maxTouchPoints > 1)
  );
}

/** Includes iPads that request the desktop version of Safari. */
export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return matchesIOSDevice(
    navigator.userAgent,
    navigator.platform,
    navigator.maxTouchPoints,
  );
}

/**
 * Prepares Apple's native AR Quick Look only on iPhone/iPad. The model-viewer
 * dependency is loaded lazily so Android keeps its existing WebXR bundle and
 * session unchanged.
 */
export function useIOSQuickLook({
  enabled,
  modelUrl,
  modelHeightMeters,
}: IOSQuickLookOptions): IOSQuickLookController {
  const viewerRef = useRef<ModelViewerElement | null>(null);
  const [status, setStatus] = useState<IOSQuickLookStatus>(
    enabled ? 'loading' : 'inactive',
  );

  useEffect(() => {
    if (!enabled) {
      setStatus('inactive');
      return;
    }

    let disposed = false;
    let viewer: ModelViewerElement | null = null;

    setStatus('loading');

    void import('@google/model-viewer')
      .then(() => {
        if (disposed) return;

        viewer = document.createElement('model-viewer');
        viewerRef.current = viewer;
        viewer.setAttribute('src', modelUrl);
        viewer.setAttribute('alt', '3D model of the Dumaguete Belfry');
        viewer.setAttribute('ar', '');
        viewer.setAttribute('ar-modes', 'quick-look');
        viewer.setAttribute('ar-placement', 'floor');
        viewer.setAttribute('ar-scale', 'fixed');
        viewer.setAttribute('loading', 'eager');
        viewer.setAttribute('reveal', 'manual');
        Object.assign(viewer.style, {
          position: 'fixed',
          width: '1px',
          height: '1px',
          left: '-2px',
          bottom: '-2px',
          opacity: '0',
          pointerEvents: 'none',
        });

        viewer.addEventListener(
          'load',
          () => {
            if (disposed || !viewer) return;

            const dimensions = viewer.getDimensions();
            if (!Number.isFinite(dimensions.y) || dimensions.y <= 0) {
              setStatus('unavailable');
              return;
            }

            const uniformScale = modelHeightMeters / dimensions.y;
            viewer.scale = `${uniformScale} ${uniformScale} ${uniformScale}`;
            setStatus(viewer.canActivateAR ? 'ready' : 'unavailable');
          },
          { once: true },
        );

        viewer.addEventListener(
          'error',
          () => {
            if (!disposed) setStatus('unavailable');
          },
          { once: true },
        );

        document.body.appendChild(viewer);
      })
      .catch(() => {
        if (!disposed) setStatus('unavailable');
      });

    return () => {
      disposed = true;
      viewerRef.current = null;
      viewer?.remove();
    };
  }, [enabled, modelHeightMeters, modelUrl]);

  const launch = useCallback(async () => {
    const viewer = viewerRef.current;
    if (!viewer || status !== 'ready' || !viewer.canActivateAR) {
      throw new Error(
        'Apple AR Quick Look is not available. Please use an AR-capable iPhone or iPad with Safari.',
      );
    }
    await viewer.activateAR();
  }, [status]);

  return { status, launch };
}
