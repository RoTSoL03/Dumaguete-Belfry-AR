/**
 * Launches the browser-based MindAR target compiler.
 *
 * MindAR's compiler needs a browser environment (TensorFlow.js + canvas), so
 * this script starts a local Vite server and opens the compiler page. In the
 * page: pick your reference image (or use the bundled one), wait for
 * compilation, and save the downloaded file to:
 *
 *   public/targets/belfry-target.mind
 *
 * Usage: npm run compile-target   (Ctrl+C to stop when done)
 */
import { createServer } from 'vite';

const server = await createServer({
  server: {
    port: 5180,
    open: '/scripts/compiler.html?auto',
  },
});

await server.listen();
server.printUrls();
console.log(
  '\nCompiler page: http://localhost:5180/scripts/compiler.html' +
    '\nThe bundled source image compiles automatically; use the file picker for a custom image.' +
    '\nSave the downloaded belfry-target.mind to public/targets/ and press Ctrl+C here when done.\n',
);
