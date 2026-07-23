import { describe, it, expect } from 'vitest';
import { SessionError, describeSessionError } from '../ar/errors';

describe('describeSessionError', () => {
  it('maps every SessionError code to a friendly, non-technical message', () => {
    const codes = [
      'camera-denied',
      'camera-unavailable',
      'https-required',
      'webgl-unavailable',
      'browser-unsupported',
      'target-missing',
      'model-missing',
      'model-load-failed',
      'tracking-init-failed',
    ] as const;

    for (const code of codes) {
      const message = describeSessionError(new SessionError(code));
      expect(message.length).toBeGreaterThan(20);
      expect(message).not.toContain(code); // no raw codes leak to users
      expect(message).toMatch(/[.!]$/);
    }
  });

  it('maps camera permission DOMExceptions', () => {
    expect(
      describeSessionError(new DOMException('nope', 'NotAllowedError')),
    ).toMatch(/permission denied/i);
    expect(
      describeSessionError(new DOMException('none', 'NotFoundError')),
    ).toMatch(/no usable camera/i);
    expect(
      describeSessionError(new DOMException('busy', 'NotReadableError')),
    ).toMatch(/no usable camera/i);
    expect(
      describeSessionError(new DOMException('api', 'NotSupportedError')),
    ).toMatch(/does not support/i);
  });

  it('falls back to a generic friendly message for unknown errors', () => {
    expect(describeSessionError(new Error('boom'))).toMatch(/something went wrong/i);
    expect(describeSessionError('weird string')).toMatch(/something went wrong/i);
    expect(describeSessionError(undefined)).toMatch(/something went wrong/i);
  });
});
