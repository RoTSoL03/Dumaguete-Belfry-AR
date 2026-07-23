# Dumaguete Belfry AR (Unofficial)

A standalone mobile WebAR experience. Visitors open the page, tap **Start
Experience**, grant rear-camera access, and point their phone at the Belfry
reference image — an animated 3D model appears anchored to the image and stays
locked to it as the phone moves.

> **Unofficial.** This is an independent fan project. It is not affiliated
> with, or endorsed by, the City of Dumaguete or any institution.

## Experiences

- **Image tracking:** point the camera at the Belfry reference image.
- **WebXR floor placement:** move a compatible Android phone to scan for a
  surface, wait for the placement reticle, then tap to place the Belfry.

The WebXR mode requires Chrome on an ARCore-compatible Android device. The
original image-tracking mode remains available on Android Chrome and iPhone
Safari.

## Technology

- React + TypeScript + Vite
- Three.js (rendering) + [MindAR](https://hiukim.github.io/mind-ar-js-doc/) (image tracking)
- Vitest (tests)
- WebXR hit testing for optional floor placement on compatible Android devices
- No native app is required

All camera frames and tracking stay on-device. Nothing is uploaded, no photos
are stored, no analytics, no microphone or location access.

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:5173. Camera access works on `localhost` without HTTPS.

> **Windows note:** `mind-ar` depends on the native `node-canvas` package,
> which this project stubs out via the `overrides` entry in `package.json`
> (see `stubs/empty-canvas/`). node-canvas is only needed for MindAR's
> Node-side tooling, which this project does not use — targets are compiled
> in the browser instead. Don't remove the override unless you have a C++
> toolchain installed.

## Testing on a real phone (HTTPS)

Browsers only allow camera access over HTTPS (or localhost). To test from a
phone on the same Wi-Fi network:

```bash
npm run dev:https
```

Then open `https://<your-computer's-LAN-IP>:5173` on the phone and accept the
self-signed-certificate warning (Chrome: *Advanced → Proceed*; iOS Safari:
*Show Details → visit this website*).

Alternatives: `npx vite --host` behind a trusted tunnel (e.g. `cloudflared
tunnel`, `ngrok`), or deploy a preview build (below).

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Dev server (HTTP, localhost) |
| `npm run dev:https` | Dev server with self-signed HTTPS for phone testing |
| `npm run build` | Production build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | TypeScript type checking |
| `npm run lint` | ESLint |
| `npm test` | Vitest test suite |
| `npm run compile-target` | Open the browser-based `.mind` target compiler |
| `npm run generate:placeholder-model` | Regenerate the placeholder GLB |
| `npm run generate:placeholder-target` | Regenerate the placeholder reference image |

## Project structure

```
src/
  app/            App shell (landing + AR screens) and styles
  ar/             ImageTrackingSession (MindAR + Three.js session) and errors
  config/         experience.ts — all tunable settings in one place
  rendering/      GLB loading, model normalization, lighting, disposal
  services/       Camera access + device-quality heuristics
  tests/          Vitest suites
public/
  models/Dumaguete-Belfry.glb          The 3D model
  targets/belfry-target.mind           Compiled MindAR image database
  targets/source-images/               The source reference image
scripts/
  compile-target.mjs                   Launches the target compiler
  compiler.html / compiler-app.js      Browser-based MindAR compiler page
  generate-placeholder-*.mjs           Placeholder asset generators
```

## Configuration

Everything tunable lives in [src/config/experience.ts](src/config/experience.ts):

- `targetDatabaseUrl` / `modelUrl` — asset locations
- `model.normalizedHeight`, `model.scale`, `model.position`, `model.rotation`
  — placement relative to the tracked image (the image is 1 unit wide; the
  model's bottom is aligned to the image surface automatically)
- `tracking.filterMinCF`, `tracking.filterBeta` — MindAR's raw-pose filter
- `tracking.positionHalfLife`, `tracking.rotationHalfLife` — soft model glide
  and residual jitter smoothing (larger values move more slowly)
- `revealSeconds`, `disappearSeconds` — grow/flash and light-particle timing
  (lower `filterMinCF` = smoother but laggier; higher `filterBeta` = snappier)
- `tracking.warmupTolerance` / `missTolerance` — frames required to declare
  the target found / lost

## Replacing the reference image and recompiling the target

The shipped reference image is a **generated placeholder**. Replace it with a
real photo or printed design of the Dumaguete Belfry:

1. Choose a good target image — sharp, high contrast, detail spread across
   the whole frame, minimal repeated patterns, no large blank areas, no glare.
   Around 1000 px on the long edge is plenty.
2. Save it to `public/targets/source-images/` (e.g. `belfry-target.jpg`).
3. Run `npm run compile-target`. A browser page opens; the bundled source
   image compiles automatically, or use the file picker for your new image.
   (Compilation runs in the browser because MindAR's compiler needs
   TensorFlow.js + canvas; never compile on the visitor's phone.)
4. Save the downloaded `belfry-target.mind` to `public/targets/`, replacing
   the old file.
5. Print the image (or display it on a second screen) and test tracking.

The official MindAR web compiler at
https://hiukim.github.io/mind-ar-js-doc/tools/compile works too — upload the
image, download the `.mind`, rename it to `belfry-target.mind`.

## Replacing the GLB model

To swap in a different model:

1. Export/convert your model to `.glb` (glTF binary).
2. Optimize it (see below) to stay under **3–5 MB**.
3. Overwrite `public/models/Dumaguete-Belfry.glb` (or add a new file and
   update `modelUrl` in `src/config/experience.ts` — avoid spaces or `+` in
   the filename, they break URLs on some hosts).
4. Adjust `model.normalizedHeight` / `scale` / `rotation` in
   `src/config/experience.ts` if needed. Scaling, horizontal centring, and
   bottom alignment to the image are automatic; the first animation (if any)
   plays automatically on recognition.

### Model optimization

Target: ≤ 50 k triangles, 1024×1024 textures, few materials/draw calls, no
unused nodes/cameras/lights/animations, no heavy transparency. The easiest
tool is [gltf-transform](https://gltf-transform.dev/):

```bash
npx @gltf-transform/cli optimize input.glb public/models/Dumaguete-Belfry.glb --compress meshopt --texture-compress webp --texture-size 1024
```

Meshopt compression is supported out of the box (the loader registers the
Meshopt decoder). Draco and KTX2 are **not** wired up — prefer Meshopt+WebP.

## Deployment

`npm run build`, then host the `dist/` folder on any static host with HTTPS
(Netlify, Cloudflare Pages, GitHub Pages, Vercel…).

- The included `public/_headers` file sets
  `Permissions-Policy: camera=(self)` and cache rules on Netlify/Cloudflare
  Pages. On other hosts, add equivalent headers in the server config.
- Serve `.mind` and `.glb` with long cache lifetimes — they change rarely.
- If deploying under a sub-path (e.g. GitHub Pages project site), build with
  `npx vite build --base=/your-repo-name/`.

## Mobile testing checklist

- [ ] Android Chrome: start, allow camera, recognize printed image, model
      appears anchored and animated
- [ ] iPhone Safari: same flow (video must autoplay inline — it does via
      `playsinline`/`muted`/`autoplay`)
- [ ] Portrait and landscape, including rotating mid-session
- [ ] Camera permission **denied** → friendly message, Back returns to landing
- [ ] Reference image printed on paper
- [ ] Reference image displayed on another screen
- [ ] Bright and dim environments
- [ ] Slow connection (throttle in devtools): model loads during scanning
- [ ] Move image out of view → status "Tracking lost", model hides; bring it
      back → model returns (no duplicates)
- [ ] Close (✕) and restart the experience repeatedly → camera indicator
      turns off each time, no leaks or crashes
- [ ] Background the tab / lock the phone mid-session, return → tracking
      resumes

## Known limitations

- **Placeholder reference image.** The tracking image (and its compiled
  `.mind`) is a generated stand-in until a real Belfry reference image is
  supplied. The GLB is the real model.
- Image tracking (not world tracking): the model is only visible while the
  reference image is in view; losing the image hides the model.
- Tracking quality depends on print quality, lighting, and glare; glossy
  paper or screens at an angle can reduce stability.
- Very old devices (≈ pre-2018) may fall below 30 FPS; the app lowers pixel
  ratio on low-end devices but cannot work miracles.
- iOS Safari pauses the camera when the tab is backgrounded; the session
  resumes automatically but may need a second to re-acquire the target.
- Firefox on Android generally works but is not an officially tested target.
- The self-signed certificate from `npm run dev:https` must be accepted
  manually on each test device.
