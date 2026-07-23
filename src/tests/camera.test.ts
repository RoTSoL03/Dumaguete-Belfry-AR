import { describe, it, expect, vi } from 'vitest';
import {
  REAR_CAMERA_CONSTRAINTS,
  requestRearCameraStream,
  stopVideoElementsIn,
  applyMobileVideoAttributes,
} from '../services/camera';
import { createFakeStream, type FakeTrack } from './helpers/fakeRuntime';

describe('requestRearCameraStream', () => {
  it('asks for the rear camera at 720p and never for audio', async () => {
    const getUserMedia = vi.fn().mockResolvedValue(createFakeStream());
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });

    await requestRearCameraStream();

    expect(getUserMedia).toHaveBeenCalledWith({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    });
    expect(REAR_CAMERA_CONSTRAINTS.audio).toBe(false);
  });

  it('throws NotSupportedError when the camera API is missing', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: undefined,
      configurable: true,
    });
    await expect(requestRearCameraStream()).rejects.toMatchObject({
      name: 'NotSupportedError',
    });
  });
});

describe('stopVideoElementsIn', () => {
  it('stops every track and clears srcObject', () => {
    const root = document.createElement('div');
    const video = document.createElement('video');
    const stream = createFakeStream();
    video.srcObject = stream;
    root.appendChild(video);

    stopVideoElementsIn(root);

    const track = stream.getTracks()[0] as unknown as FakeTrack;
    expect(track.stop).toHaveBeenCalled();
    expect(video.srcObject).toBeNull();
  });
});

describe('applyMobileVideoAttributes', () => {
  it('sets playsinline, muted, and autoplay for iOS Safari', () => {
    const root = document.createElement('div');
    const video = document.createElement('video');
    root.appendChild(video);

    applyMobileVideoAttributes(root);

    expect(video.hasAttribute('playsinline')).toBe(true);
    expect(video.hasAttribute('autoplay')).toBe(true);
    expect(video.muted).toBe(true);
  });
});
