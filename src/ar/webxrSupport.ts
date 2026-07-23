import { SessionError } from './errors';

/**
 * Request the immersive session directly from the home-screen click handler.
 * WebXR requires a live user gesture, so this deliberately happens before the
 * React experience screen is mounted.
 */
export async function requestWebXRSession(): Promise<XRSession> {
  if (!window.isSecureContext) {
    throw new SessionError('https-required');
  }
  if (!navigator.xr) {
    throw new SessionError('webxr-unsupported');
  }

  try {
    return await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test'],
      optionalFeatures: ['local-floor', 'dom-overlay'],
      domOverlay: { root: document.body },
    });
  } catch (error) {
    if (
      error instanceof DOMException &&
      (error.name === 'NotSupportedError' || error.name === 'NotFoundError')
    ) {
      throw new SessionError('webxr-unsupported', error.message);
    }
    throw error;
  }
}
