/**
 * Browser-side driver for the MindAR image-target compiler.
 * Served by Vite (see scripts/compile-target.mjs) so the bare `mind-ar`
 * import resolves. Exposes progress + result on `window` for automation.
 */
// The MindAR compiler yields between work units via tf.nextFrame(), which
// waits on requestAnimationFrame. Some environments (headless/embedded
// browsers, fully backgrounded tabs) never fire rAF, hanging compilation
// forever. A timer-based rAF is equivalent here — this page renders nothing
// animated — so shim it unconditionally before loading the compiler.
window.requestAnimationFrame = (cb) =>
  window.setTimeout(() => cb(performance.now()), 16);
window.cancelAnimationFrame = (id) => window.clearTimeout(id);

const { Compiler } = await import('mind-ar/dist/mindar-image.prod.js');

const logEl = document.getElementById('log');
const preview = document.getElementById('preview');

function log(message) {
  logEl.textContent += `\n${message}`;
  console.log('[compiler]', message);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load image: ${src}`));
    img.src = src;
  });
}

// Detection works on fine detail, not raw resolution; MindAR's own docs use
// ~1000px targets. Downscaling huge photos keeps compilation fast and the
// .mind file small.
const MAX_DIMENSION = 1280;
function downscaleIfNeeded(img) {
  const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
  if (scale === 1) return img;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  log(`Downscaled ${img.width}x${img.height} → ${canvas.width}x${canvas.height}`);
  return canvas;
}

async function compile(sourceImage) {
  preview.src = sourceImage.src;
  const image = downscaleIfNeeded(sourceImage);
  logEl.textContent = 'Compiling… (this can take a minute)';
  window.__mindStatus = 'compiling';
  const compiler = new Compiler();
  await compiler.compileImageTargets([image], (progress) => {
    logEl.textContent = `Compiling… ${progress.toFixed(1)}%`;
  });
  const exported = await compiler.exportData();
  const bytes = new Uint8Array(exported);
  log(`Done. ${bytes.length} bytes.`);

  // For automation (headless extraction of the result).
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  window.__mindResultBase64 = btoa(binary);
  window.__mindStatus = 'done';

  const blob = new Blob([exported], { type: 'application/octet-stream' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'belfry-target.mind';
  a.textContent = 'Download belfry-target.mind';
  a.style.display = 'inline-block';
  a.style.marginTop = '12px';
  logEl.after(a);
  if (!window.__mindNoAutoDownload) a.click();
}

async function run(source) {
  try {
    const image = await loadImage(source);
    await compile(image);
  } catch (error) {
    window.__mindStatus = `error: ${error.message}`;
    log(`ERROR: ${error.message}`);
  }
}

document.getElementById('compile-default').addEventListener('click', () => {
  run('/targets/source-images/belfry-target.png');
});

document.getElementById('file').addEventListener('change', (event) => {
  const file = event.target.files?.[0];
  if (file) run(URL.createObjectURL(file));
});

const params = new URLSearchParams(location.search);
if (params.has('auto')) {
  window.__mindNoAutoDownload = params.get('auto') === 'silent';
  run(params.get('src') || '/targets/source-images/belfry-target.png');
}
