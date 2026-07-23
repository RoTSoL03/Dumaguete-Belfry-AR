import { Suspense, lazy, useCallback, useState } from 'react';
import { experienceConfig } from '../config/experience';
import type { SessionStatus } from '../ar/ImageTrackingSession';
import type { WebXRStatus } from '../ar/WebXRSession';
import { requestWebXRSession } from '../ar/webxrSupport';
import { isIOSDevice, useIOSQuickLook } from '../ar/iosQuickLook';

// Lazy-loaded so MindAR/Three.js stay out of the landing-page bundle.
const ImageTrackingSession = lazy(() => import('../ar/ImageTrackingSession'));
const WebXRSession = lazy(() => import('../ar/WebXRSession'));

type Screen = 'landing' | 'image-ar' | 'webxr';

const STATUS_MESSAGES: Record<SessionStatus, string> = {
  preparing: 'Preparing camera…',
  scanning: 'Point your camera at the Belfry image',
  found: 'Image recognized',
  lost: 'Tracking lost — point back at the Belfry image',
};

const WEBXR_STATUS_MESSAGES: Record<WebXRStatus, string> = {
  starting: 'Starting floor placement…',
  scanning: 'Move your phone slowly to scan the floor',
  'surface-found': 'Floor found — tap to place the Belfry',
  placed: 'Belfry placed',
};

export function App() {
  const [screen, setScreen] = useState<Screen>('landing');
  const [status, setStatus] = useState<SessionStatus>('preparing');
  const [webxrStatus, setWebXRStatus] = useState<WebXRStatus>('starting');
  const [webxrSession, setWebXRSession] =
    useState<Promise<XRSession> | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [captureAction, setCaptureAction] =
    useState<(() => Promise<void>) | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureMessage, setCaptureMessage] = useState<string | null>(null);
  const [isQuickLookLaunching, setIsQuickLookLaunching] = useState(false);
  const iosDevice = isIOSDevice();
  const iosQuickLook = useIOSQuickLook({
    enabled: iosDevice,
    modelUrl: experienceConfig.modelUrl,
    modelHeightMeters: experienceConfig.webxr.modelHeightMeters,
  });

  const handleStart = useCallback(() => {
    setErrorMessage(null);
    setCaptureAction(null);
    setCaptureMessage(null);
    setStatus('preparing');
    setScreen('image-ar');
  }, []);

  const handleWebXRStart = useCallback(() => {
    setErrorMessage(null);
    setCaptureAction(null);
    setCaptureMessage(null);

    if (iosDevice) {
      setIsQuickLookLaunching(true);
      void iosQuickLook
        .launch()
        .catch((error: unknown) => {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'Apple AR Quick Look could not be started.',
          );
        })
        .finally(() => setIsQuickLookLaunching(false));
      return;
    }

    setWebXRStatus('starting');
    const sessionPromise = requestWebXRSession();
    // The WebXR component consumes the rejection after it mounts; attach an
    // immediate handler as well so fast unsupported-device failures are never
    // reported as unhandled by the browser.
    sessionPromise.catch(() => undefined);
    setWebXRSession(sessionPromise);
    setScreen('webxr');
  }, [iosDevice, iosQuickLook]);

  const handleClose = useCallback(() => {
    setScreen('landing');
    setErrorMessage(null);
    setWebXRSession(null);
    setCaptureAction(null);
    setCaptureMessage(null);
    setIsCapturing(false);
    setIsQuickLookLaunching(false);
  }, []);

  const handleError = useCallback((message: string) => {
    setErrorMessage(message);
  }, []);

  const handleCaptureReady = useCallback(
    (capture: (() => Promise<void>) | null) => {
      setCaptureAction(() => capture);
    },
    [],
  );

  const handleCapture = useCallback(async () => {
    if (!captureAction || isCapturing) return;
    setIsCapturing(true);
    setCaptureMessage(null);
    try {
      await captureAction();
      setCaptureMessage('Photo saved to Downloads.');
    } catch (error) {
      setCaptureMessage(
        error instanceof Error ? error.message : 'The AR photo could not be saved.',
      );
    } finally {
      setIsCapturing(false);
      window.setTimeout(() => setCaptureMessage(null), 4500);
    }
  }, [captureAction, isCapturing]);

  if (screen === 'landing') {
    return (
      <main className="landing">
        <div className="landing-card">
          <p className="landing-badge">Unofficial</p>
          <h1 className="landing-title">{experienceConfig.title}</h1>
          <p className="landing-subtitle">{experienceConfig.subtitle}</p>
          <p className="landing-privacy">
            Your camera is used only on this device for AR tracking. No photos
            or video ever leave your phone.
          </p>
          <p className="landing-disclaimer">
            The 3D model is AI-generated for visualization purposes and is
            not a one-to-one accurate representation of the actual belfry.
          </p>
          <div className="experience-actions">
            <button type="button" className="start-button" onClick={handleStart}>
              Start Experience
            </button>
            <button
              type="button"
              className="start-button webxr-button"
              onClick={handleWebXRStart}
              disabled={
                iosDevice &&
                (iosQuickLook.status !== 'ready' || isQuickLookLaunching)
              }
            >
              {isQuickLookLaunching
                ? 'Opening iPhone AR…'
                : 'Place on Floor'}
            </button>
          </div>
          <p className="webxr-note">
            {iosDevice && iosQuickLook.status === 'loading'
              ? 'Preparing Apple AR Quick Look…'
              : iosDevice && iosQuickLook.status === 'unavailable'
                ? 'Apple AR Quick Look is unavailable on this device. Try Safari on an AR-capable iPhone or iPad.'
                : 'Uses WebXR on Android and Apple AR Quick Look on iPhone or iPad.'}
          </p>
          {errorMessage && (
            <p className="landing-error" role="alert">
              {errorMessage}
            </p>
          )}
          <p className="landing-footnote">
            DOST Demo Project meant for demonstration and visualization
            purposes only.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className={screen === 'webxr' ? 'ar-screen webxr-screen' : 'ar-screen'}>
      {!errorMessage && screen === 'image-ar' && (
        <Suspense fallback={null}>
          <ImageTrackingSession
            config={experienceConfig}
            onStatus={setStatus}
            onError={handleError}
            onCaptureReady={handleCaptureReady}
          />
        </Suspense>
      )}

      {!errorMessage && screen === 'webxr' && webxrSession && (
        <Suspense fallback={null}>
          <WebXRSession
            config={experienceConfig}
            sessionPromise={webxrSession}
            onStatus={setWebXRStatus}
            onError={handleError}
            onEnded={handleClose}
            onCaptureReady={handleCaptureReady}
          />
        </Suspense>
      )}

      <div className="ar-overlay">
        <button
          type="button"
          className="close-button"
          onClick={handleClose}
          aria-label="Close AR experience"
        >
          ✕
        </button>

        {errorMessage ? (
          <div className="error-panel" role="alert">
            <p>{errorMessage}</p>
            <button type="button" className="start-button" onClick={handleClose}>
              Back
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              className="capture-button"
              onClick={handleCapture}
              disabled={!captureAction || isCapturing}
              aria-label="Take AR photo"
            >
              <span aria-hidden="true" />
            </button>
            {captureMessage && (
              <p className="capture-message" role="status">
                {captureMessage}
              </p>
            )}
            <p className="status-pill" role="status">
              {screen === 'webxr'
                ? WEBXR_STATUS_MESSAGES[webxrStatus]
                : STATUS_MESSAGES[status]}
            </p>
          </>
        )}
      </div>
    </main>
  );
}

export default App;
