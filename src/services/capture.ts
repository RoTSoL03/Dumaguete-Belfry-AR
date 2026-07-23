export type CameraLayout = 'element' | 'cover';

function waitForVideoFrame(video: HTMLVideoElement): Promise<void> {
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('The camera did not provide a frame in time.'));
    }, 5000);
    const handleReady = () => {
      cleanup();
      resolve();
    };
    const handleError = () => {
      cleanup();
      reject(new Error('The camera frame could not be read.'));
    };
    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener('loadeddata', handleReady);
      video.removeEventListener('error', handleError);
    };
    video.addEventListener('loadeddata', handleReady, { once: true });
    video.addEventListener('error', handleError, { once: true });
  });
}

function drawCamera(
  context: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  layout: CameraLayout,
  pixelRatio: number,
): void {
  if (layout === 'element') {
    const rect = video.getBoundingClientRect();
    context.drawImage(
      video,
      rect.left * pixelRatio,
      rect.top * pixelRatio,
      rect.width * pixelRatio,
      rect.height * pixelRatio,
    );
    return;
  }

  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  const sourceAspect = sourceWidth / sourceHeight;
  const outputAspect = canvas.width / canvas.height;
  let cropWidth = sourceWidth;
  let cropHeight = sourceHeight;
  let cropX = 0;
  let cropY = 0;

  if (sourceAspect > outputAspect) {
    cropWidth = sourceHeight * outputAspect;
    cropX = (sourceWidth - cropWidth) / 2;
  } else {
    cropHeight = sourceWidth / outputAspect;
    cropY = (sourceHeight - cropHeight) / 2;
  }

  context.drawImage(
    video,
    cropX,
    cropY,
    cropWidth,
    cropHeight,
    0,
    0,
    canvas.width,
    canvas.height,
  );
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('The AR photo could not be created.'));
      },
      'image/jpeg',
      0.92,
    );
  });
}

export async function captureComposite(
  video: HTMLVideoElement,
  overlay: CanvasImageSource,
  layout: CameraLayout,
): Promise<Blob> {
  await waitForVideoFrame(video);

  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const output = document.createElement('canvas');
  output.width = Math.max(1, Math.round(window.innerWidth * pixelRatio));
  output.height = Math.max(1, Math.round(window.innerHeight * pixelRatio));
  const context = output.getContext('2d');
  if (!context) throw new Error('Photo capture is unavailable in this browser.');

  context.fillStyle = '#000';
  context.fillRect(0, 0, output.width, output.height);
  drawCamera(context, video, output, layout, pixelRatio);

  if (layout === 'element') {
    if (!(overlay instanceof HTMLCanvasElement)) {
      throw new Error('The AR overlay could not be captured.');
    }
    const rect = overlay.getBoundingClientRect();
    context.drawImage(
      overlay,
      rect.left * pixelRatio,
      rect.top * pixelRatio,
      rect.width * pixelRatio,
      rect.height * pixelRatio,
    );
  } else {
    context.drawImage(overlay, 0, 0, output.width, output.height);
  }

  return canvasBlob(output);
}

/** Copy the current WebGL buffer immediately, before another camera can pause XR. */
export function snapshotCanvas(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const snapshot = document.createElement('canvas');
  snapshot.width = canvas.width;
  snapshot.height = canvas.height;
  const context = snapshot.getContext('2d');
  if (!context) throw new Error('The model layer could not be captured.');
  context.drawImage(canvas, 0, 0);
  return snapshot;
}

export function downloadPhoto(blob: Blob): void {
  const anchor = document.createElement('a');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const url = URL.createObjectURL(blob);
  anchor.href = url;
  anchor.download = `dumaguete-belfry-ar-${timestamp}.jpg`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
