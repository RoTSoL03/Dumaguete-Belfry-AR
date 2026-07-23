import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../app/App';

// Replace the heavy AR module with a controllable stub. The real session is
// covered in session.test.ts; here we verify App's flow around it.
const sessionMount = vi.fn();
let simulate: {
  status?: (s: string) => void;
  error?: (m: string) => void;
} = {};

vi.mock('../ar/ImageTrackingSession', () => ({
  __esModule: true,
  default: (props: {
    onStatus: (s: string) => void;
    onError: (m: string) => void;
  }) => {
    sessionMount(props);
    simulate.status = props.onStatus;
    simulate.error = props.onError;
    return <div data-testid="ar-container" />;
  },
}));

describe('App', () => {
  beforeEach(() => {
    sessionMount.mockClear();
    simulate = {};
  });

  it('renders the landing screen with title, subtitle, privacy note, and start button', () => {
    render(<App />);
    expect(screen.getByText('Dumaguete Belfry AR')).toBeInTheDocument();
    expect(
      screen.getByText('Unofficial Augmented Reality Experience'),
    ).toBeInTheDocument();
    expect(screen.getByText(/camera is used only on this device/i)).toBeInTheDocument();
    expect(
      screen.getByText(/AI-generated for visualization purposes/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /start experience/i })).toBeInTheDocument();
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

  it('starts the AR session only after Start Experience is tapped', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /start experience/i }));

    await waitFor(() => expect(sessionMount).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('ar-container')).toBeInTheDocument();
    expect(screen.getByText('Preparing camera…')).toBeInTheDocument();
  });

  it('shows each tracking status message', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /start experience/i }));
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
    await user.click(screen.getByRole('button', { name: /start experience/i }));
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
    await user.click(screen.getByRole('button', { name: /start experience/i }));
    await screen.findByTestId('ar-container');

    await user.click(screen.getByRole('button', { name: /close ar experience/i }));

    expect(screen.queryByTestId('ar-container')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /start experience/i }),
    ).toBeInTheDocument();
  });
});
