import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestWebXRSession } from '../ar/webxrSupport';
import { SessionError } from '../ar/errors';

describe('requestWebXRSession', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'isSecureContext', {
      value: true,
      configurable: true,
    });
    Object.defineProperty(navigator, 'xr', {
      value: undefined,
      configurable: true,
    });
  });

  it('reports unsupported devices without affecting the image AR path', async () => {
    await expect(requestWebXRSession()).rejects.toMatchObject({
      code: 'webxr-unsupported',
    } satisfies Partial<SessionError>);
  });

  it('requests hit testing and floor-aware features from the user gesture', async () => {
    const session = {} as XRSession;
    const requestSession = vi.fn().mockResolvedValue(session);
    Object.defineProperty(navigator, 'xr', {
      value: { requestSession },
      configurable: true,
    });

    await expect(requestWebXRSession()).resolves.toBe(session);
    expect(requestSession).toHaveBeenCalledWith(
      'immersive-ar',
      expect.objectContaining({
        requiredFeatures: ['hit-test'],
        optionalFeatures: ['local-floor', 'dom-overlay'],
        domOverlay: { root: document.body },
      }),
    );
  });

  it('requires HTTPS before requesting an immersive session', async () => {
    Object.defineProperty(window, 'isSecureContext', {
      value: false,
      configurable: true,
    });
    const requestSession = vi.fn();
    Object.defineProperty(navigator, 'xr', {
      value: { requestSession },
      configurable: true,
    });

    await expect(requestWebXRSession()).rejects.toMatchObject({
      code: 'https-required',
    } satisfies Partial<SessionError>);
    expect(requestSession).not.toHaveBeenCalled();
  });
});
