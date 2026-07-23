/**
 * Typed session errors plus mapping to short, friendly user-facing messages.
 */

export type SessionErrorCode =
  | 'camera-denied'
  | 'camera-unavailable'
  | 'https-required'
  | 'webgl-unavailable'
  | 'browser-unsupported'
  | 'webxr-unsupported'
  | 'webxr-hit-test-unavailable'
  | 'target-missing'
  | 'model-missing'
  | 'model-load-failed'
  | 'tracking-init-failed';

export class SessionError extends Error {
  readonly code: SessionErrorCode;

  constructor(code: SessionErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'SessionError';
    this.code = code;
  }
}

const FRIENDLY_MESSAGES: Record<SessionErrorCode, string> = {
  'camera-denied':
    'Camera permission denied. Please allow camera access in your browser settings and try again.',
  'camera-unavailable':
    'No usable camera was found. Please check that another app is not using the camera and try again.',
  'https-required':
    'This experience needs a secure connection. Please open the page over HTTPS.',
  'webgl-unavailable':
    'Your browser cannot display 3D graphics (WebGL is unavailable). Try updating your browser.',
  'browser-unsupported':
    'This browser does not support camera-based AR. Please use Chrome on Android or Safari on iPhone.',
  'webxr-unsupported':
    'Floor placement is not available on this device. Try Chrome on a compatible Android phone.',
  'webxr-hit-test-unavailable':
    'Your device started AR but could not scan for surfaces. Please update Chrome or Google Play Services for AR.',
  'target-missing':
    'The tracking data for this experience could not be loaded. Please try again later.',
  'model-missing':
    'The 3D model for this experience could not be found. Please try again later.',
  'model-load-failed':
    'The 3D model failed to load. Please check your connection and try again.',
  'tracking-init-failed':
    'The AR tracker could not start. Please close other camera apps and try again.',
};

/** Convert any thrown value into a message safe to show to visitors. */
export function describeSessionError(error: unknown): string {
  if (error instanceof SessionError) {
    return FRIENDLY_MESSAGES[error.code];
  }
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return FRIENDLY_MESSAGES['camera-denied'];
    }
    if (
      error.name === 'NotFoundError' ||
      error.name === 'NotReadableError' ||
      error.name === 'OverconstrainedError' ||
      error.name === 'AbortError'
    ) {
      return FRIENDLY_MESSAGES['camera-unavailable'];
    }
    if (error.name === 'NotSupportedError') {
      return FRIENDLY_MESSAGES['browser-unsupported'];
    }
  }
  return 'Something went wrong while starting the AR experience. Please try again.';
}
