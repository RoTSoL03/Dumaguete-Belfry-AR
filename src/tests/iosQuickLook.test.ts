import { describe, expect, it } from 'vitest';
import { matchesIOSDevice } from '../ar/iosQuickLook';

describe('matchesIOSDevice', () => {
  it('recognizes iPhone and iPad user agents', () => {
    expect(
      matchesIOSDevice(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
        'iPhone',
        5,
      ),
    ).toBe(true);
    expect(
      matchesIOSDevice(
        'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)',
        'iPad',
        5,
      ),
    ).toBe(true);
  });

  it('recognizes iPad desktop mode without treating a Mac as iOS', () => {
    expect(
      matchesIOSDevice(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)',
        'MacIntel',
        5,
      ),
    ).toBe(true);
    expect(
      matchesIOSDevice(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)',
        'MacIntel',
        0,
      ),
    ).toBe(false);
  });

  it('does not route Android devices away from WebXR', () => {
    expect(
      matchesIOSDevice(
        'Mozilla/5.0 (Linux; Android 15; Pixel 9)',
        'Linux armv8l',
        5,
      ),
    ).toBe(false);
  });
});
