/**
 * Test doubles for the AR runtime: a fake MindARThree with controllable
 * target-found/lost callbacks and a spy-friendly renderer, plus a trivial
 * model loader. Uses the real `three` package for scene-graph math.
 */
import * as THREE from 'three';
import { vi } from 'vitest';
import type {
  ARRuntime,
  MindARAnchorLike,
  MindARThreeLike,
} from '../../ar/ImageTrackingSession';
import * as modelUtils from '../../rendering/modelUtils';
import type { LoadedModel } from '../../rendering/loadModel';

export interface FakeTrack {
  stop: ReturnType<typeof vi.fn>;
  kind: string;
}

export function createFakeStream(): MediaStream {
  const track: FakeTrack = { stop: vi.fn(), kind: 'video' };
  return {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
}

export class FakeMindARThree implements MindARThreeLike {
  options: Record<string, unknown>;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera();
  anchors: MindARAnchorLike[] = [];
  started = false;
  stopped = false;
  videoStream: MediaStream | null = null;
  renderer: THREE.WebGLRenderer;
  setAnimationLoop = vi.fn();
  stop = vi.fn(() => {
    this.stopped = true;
  });
  pause = vi.fn();
  unpause = vi.fn();

  constructor(options: Record<string, unknown>) {
    this.options = options;
    this.renderer = {
      setPixelRatio: vi.fn(),
      setAnimationLoop: this.setAnimationLoop,
      render: vi.fn(),
      dispose: vi.fn(),
      domElement: document.createElement('canvas'),
    } as unknown as THREE.WebGLRenderer;
  }

  addAnchor(targetIndex: number): MindARAnchorLike {
    const anchor: MindARAnchorLike = {
      group: new THREE.Group(),
      onTargetFound: null,
      onTargetLost: null,
    };
    void targetIndex;
    this.anchors.push(anchor);
    return anchor;
  }

  async start(): Promise<void> {
    this.started = true;
    // Emulate MindAR injecting a camera <video> into the container.
    const container = this.options.container as HTMLElement;
    const video = document.createElement('video');
    this.videoStream = createFakeStream();
    video.srcObject = this.videoStream;
    container.appendChild(video);
  }
}

export function createFakeModel(withAnimation = true): LoadedModel {
  const scene = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 2, 1),
    new THREE.MeshStandardMaterial(),
  );
  mesh.position.y = 1;
  scene.add(mesh);
  const animations = withAnimation
    ? [
        new THREE.AnimationClip('spin', 1, [
          new THREE.NumberKeyframeTrack('.position[y]', [0, 1], [0, 1]),
        ]),
      ]
    : [];
  return { scene, animations };
}

export interface FakeRuntimeHarness {
  runtime: ARRuntime;
  getMindAR: () => FakeMindARThree;
  releaseModel: ReturnType<typeof vi.fn>;
  loadModel: ReturnType<typeof vi.fn>;
}

export function createFakeRuntime(model: LoadedModel = createFakeModel()): FakeRuntimeHarness {
  let instance: FakeMindARThree | null = null;
  const loadModel = vi.fn(async () => model);
  const releaseModel = vi.fn();

  const runtime: ARRuntime = {
    THREE: THREE as unknown as ARRuntime['THREE'],
    MindARThree: class extends FakeMindARThree {
      constructor(options: Record<string, unknown>) {
        super(options);
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        instance = this;
      }
    },
    loadModel: loadModel as unknown as ARRuntime['loadModel'],
    releaseModel: releaseModel as unknown as ARRuntime['releaseModel'],
    modelUtils,
  };

  return {
    runtime,
    getMindAR: () => {
      if (!instance) throw new Error('MindARThree was never constructed');
      return instance;
    },
    releaseModel: releaseModel as unknown as ReturnType<typeof vi.fn>,
    loadModel: loadModel as unknown as ReturnType<typeof vi.fn>,
  };
}
