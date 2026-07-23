import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import App from '../app/App';

// Replace the heavy AR module with a controllable stub. The real session is
// covered in session.test.ts; here we verify App's flow around it.
const sessionMount = vi.fn();
const webxrSessionMount = vi.fn();
const quickLookActivate = vi.fn(() => Promise.resolve());
let iosDevice = false;
let simulate: {
  status?: (s: string) => void;
  error?: (m: string) => void;
} = {};

vi.mock('../ar/ImageTrackingSession', () => ({
  __esModule: true,
  default: function MockImageTrackingSession(props: {
    onStatus: (s: string) => void;
    onError: (m: string) => void;
    onCaptureReady?: (capture: (() => Promise<void>) | null) => void;
  }) {
    const { onCaptureReady } = props;
    useEffect(() => {
      sessionMount(props);
      onCaptureReady?.(async () => undefined);
      return () => onCaptureReady?.(null);
      // This mock intentionally records the component mount, not every render.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    simulate.status = props.onStatus;
    simulate.error = props.onError;
    return <div data-testid="ar-container" />;
  },
}));

vi.mock('../ar/WebXRSession', () => ({
  __esModule: true,
  default: function MockWebXRSession(props: {
    onStatus: (s: string) => void;
    onError: (m: string) => void;
    onCaptureReady?: (capture: (() => Promise<void>) | null) => void;
  }) {
    const { onCaptureReady } = props;
    useEffect(() => {
      webxrSessionMount(props);
      onCaptureReady?.(async () => undefined);
      return () => onCaptureReady?.(null);
      // This mock intentionally records the component mount, not every render.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return <div data-testid="webxr-container" />;
  },
}));

vi.mock('../ar/webxrSupport', () => ({
  requestWebXRSession: () => Promise.resolve({}),
}));

vi.mock('../ar/iosQuickLook', () => ({
  isIOSDevice: () => iosDevice,
  useIOSQuickLook: () => ({
    status: 'ready',
    launch: quickLookActivate,
  }),
}));

describe('App', () => {
  beforeEach(() => {
    sessionMount.mockClear();
    webxrSessionMount.mockClear();
    quickLookActivate.mockClear();
    iosDevice = false;
    simulate = {};
  });

  it('renders the landing screen with both AR experience buttons', () => {
    render(<App />);
    expect(screen.getByText('Dumaguete Belfry AR')).toBeInTheDocument();
    expect(
      screen.getByText('Unofficial Augmented Reality Experience'),
    ).toBeInTheDocument();
    expect(screen.getByText(/camera is used only on this device/i)).toBeInTheDocument();
    expect(
      screen.getByText(/AI-generated for visualization purposes/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /start experience/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /place on floor/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /DOST Demo Project meant for demonstration and visualization purposes only/i,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/independent fan project/i)).not.toBeInTheDocument();
  });

  it('does not request camera permission on page load', () => {
    const getUserMedia = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });

    render(<App />);

    expect(getUserMedia).not.toHaveBeenCalled();
    expect(sessionMount).not.toHaveBeenCalled();
  });

  it('starts the image AR session only after its button is tapped', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole('button', { name: /start experience/i }),
    );

    await waitFor(() => expect(sessionMount).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('ar-container')).toBeInTheDocument();
    expect(screen.getByText('Preparing camera…')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /take ar photo/i }),
    ).toBeEnabled();
  });

  it('starts the separate WebXR floor-placement session from its button', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /place on floor/i }));

    await waitFor(() => expect(webxrSessionMount).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('webxr-container')).toBeInTheDocument();
    expect(screen.getByText('Starting floor placement…')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /take ar photo/i }),
    ).toBeEnabled();
    expect(sessionMount).not.toHaveBeenCalled();
  });

  it('opens native Apple AR instead of WebXR on iPhone and iPad', async () => {
    iosDevice = true;
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /place on floor/i }));

    await waitFor(() => expect(quickLookActivate).toHaveBeenCalledTimes(1));
    expect(webxrSessionMount).not.toHaveBeenCalled();
    expect(screen.queryByTestId('webxr-container')).not.toBeInTheDocument();
  });

  it('shows each tracking status message', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(
      screen.getByRole('button', { name: /start experience/i }),
    );
    await waitFor(() => expect(simulate.status).toBeDefined());

    const { act } = await import('@testing-library/react');

    act(() => simulate.status!('scanning'));
    expect(screen.getByText(/point your camera at the belfry image/i)).toBeInTheDocument();

    act(() => simulate.status!('found'));
    expect(screen.getByText('Image recognized')).toBeInTheDocument();

    act(() => simulate.status!('lost'));
    expect(screen.getByText(/tracking lost/i)).toBeInTheDocument();
  });

  it('shows a friendly error and returns to the landing screen', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(
      screen.getByRole('button', { name: /start experience/i }),
    );
    await waitFor(() => expect(simulate.error).toBeDefined());

    const { act } = await import('@testing-library/react');
    act(() =>
      simulate.error!(
        'Camera permission denied. Please allow camera access in your browser settings and try again.',
      ),
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/camera permission denied/i);

    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(
      screen.getByRole('button', { name: /start experience/i }),
    ).toBeInTheDocument();
  });

  it('unmounts the session when the close button is tapped', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(
      screen.getByRole('button', { name: /start experience/i }),
    );
    await screen.findByTestId('ar-container');

    await user.click(screen.getByRole('button', { name: /close ar experience/i }));

    expect(screen.queryByTestId('ar-container')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /start experience/i }),
    ).toBeInTheDocument();
  });
});
