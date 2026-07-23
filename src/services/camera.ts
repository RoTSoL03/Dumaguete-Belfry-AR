/**
 * Camera access helpers. Permission is requested here — and only after the
 * user taps "Start Experience" — never on page load.
 */

export const REAR_CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: {
    facingMode: { ideal: 'environment' },
    width: { ideal: 1280 },
    height: { ideal: 720 },
  },
};

/**
 * Trigger the browser permission prompt with our preferred constraints.
 * The stream is returned so the caller can decide when to release it
 * (MindAR opens its own stream once permission has been granted).
 */
export async function requestRearCameraStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new DOMException('Camera API unavailable', 'NotSupportedError');
  }
  return navigator.mediaDevices.getUserMedia(REAR_CAMERA_CONSTRAINTS);
}

export function stopStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((track) => track.stop());
}

/** Stop the tracks of every <video> element below the given root. */
export function stopVideoElementsIn(root: ParentNode): void {
  root.querySelectorAll('video').forEach((video) => {
    const source = video.srcObject as MediaStream | null;
    // Duck-typed rather than `instanceof MediaStream` — the global does not
    // exist in every environment (e.g. jsdom).
    if (source && typeof source.getTracks === 'function') {
      stopStream(source);
    }
    video.srcObject = null;
  });
}

/** iOS Safari requires these attributes for inline autoplaying camera video. */
export function applyMobileVideoAttributes(root: ParentNode): void {
  root.querySelectorAll('video').forEach((video) => {
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    video.setAttribute('autoplay', '');
    video.muted = true;
  });
}
