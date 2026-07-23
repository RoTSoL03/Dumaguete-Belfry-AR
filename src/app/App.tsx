import { Suspense, lazy, useCallback, useState } from 'react';
import { experienceConfig } from '../config/experience';
import type { SessionStatus } from '../ar/ImageTrackingSession';

// Lazy-loaded so MindAR/Three.js stay out of the landing-page bundle.
const ImageTrackingSession = lazy(() => import('../ar/ImageTrackingSession'));

type Screen = 'landing' | 'ar';

const STATUS_MESSAGES: Record<SessionStatus, string> = {
  preparing: 'Preparing camera…',
  scanning: 'Point your camera at the Belfry image',
  found: 'Image recognized',
  lost: 'Tracking lost — point back at the Belfry image',
};

export function App() {
  const [screen, setScreen] = useState<Screen>('landing');
  const [status, setStatus] = useState<SessionStatus>('preparing');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleStart = useCallback(() => {
    setErrorMessage(null);
    setStatus('preparing');
    setScreen('ar');
  }, []);

  const handleClose = useCallback(() => {
    setScreen('landing');
    setErrorMessage(null);
  }, []);

  const handleError = useCallback((message: string) => {
    setErrorMessage(message);
  }, []);

  if (screen === 'landing') {
    return (
      <main className="landing">
        <div className="landing-card">
          <p className="landing-badge">Unofficial</p>
          <h1 className="landing-title">{experienceConfig.title}</h1>
          <p className="landing-subtitle">{experienceConfig.subtitle}</p>
          <p className="landing-privacy">
            Your camera is used only on this device to find the Belfry
            reference image. No photos or video ever leave your phone.
          </p>
          <p className="landing-disclaimer">
            The 3D model is AI-generated for visualization purposes and is
            not a one-to-one accurate representation of the actual belfry.
          </p>
          <button type="button" className="start-button" onClick={handleStart}>
            Start Experience
          </button>
          <p className="landing-footnote">
            This is an independent fan project. It is not affiliated with or
            endorsed by the City of Dumaguete or any institution.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="ar-screen">
      {!errorMessage && (
        <Suspense fallback={null}>
          <ImageTrackingSession
            config={experienceConfig}
            onStatus={setStatus}
            onError={handleError}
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
          <p className="status-pill" role="status">
            {STATUS_MESSAGES[status]}
          </p>
        )}
      </div>
    </main>
  );
}

export default App;
