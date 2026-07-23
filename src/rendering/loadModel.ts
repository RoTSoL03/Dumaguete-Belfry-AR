import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { SessionError } from '../ar/errors';

export interface LoadedModel {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

// In-memory cache so re-opening the experience never re-downloads or
// re-parses the model, and repeated detections reuse the same instance.
const cache = new Map<string, Promise<LoadedModel>>();

/**
 * Load (and cache) the GLB model. Supports Meshopt-compressed geometry.
 * Call this early — during scanner initialization — so the model is ready
 * the moment the target image is recognized.
 */
export function loadModel(url: string): Promise<LoadedModel> {
  const existing = cache.get(url);
  if (existing) return existing;

  const promise = (async (): Promise<LoadedModel> => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    try {
      const gltf = await loader.loadAsync(url);
      return { scene: gltf.scene, animations: gltf.animations ?? [] };
    } catch (error) {
      // Distinguish "file not there" from "file corrupt / parse failure".
      const message = error instanceof Error ? error.message : String(error);
      if (/404|not found/i.test(message)) {
        throw new SessionError('model-missing', message);
      }
      throw new SessionError('model-load-failed', message);
    }
  })();

  // Do not cache failures — allow retry on the next session.
  promise.catch(() => cache.delete(url));
  cache.set(url, promise);
  return promise;
}

/**
 * Drop a cached entry. Call after disposing the model's GPU resources during
 * session cleanup; the next session re-parses from the browser HTTP cache.
 */
export function releaseModel(url: string): void {
  cache.delete(url);
}

/** Test hook / hot-reload helper. */
export function clearModelCache(): void {
  cache.clear();
}
