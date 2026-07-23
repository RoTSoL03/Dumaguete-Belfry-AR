import { useEffect, useRef } from 'react';
import type * as THREE from 'three';
import type { ExperienceConfig, ModelPlacementConfig } from '../config/experience';
import { SessionError, describeSessionError } from './errors';
import type { LoadedModel } from '../rendering/loadModel';
import {
  requestRearCameraStream,
  stopStream,
} from '../services/camera';
import {
  captureComposite,
  downloadPhoto,
  snapshotCanvas,
} from '../services/capture';

export type WebXRStatus =
  | 'starting'
  | 'scanning'
  | 'surface-found'
  | 'placed';

export interface WebXRRuntime {
  THREE: typeof THREE;
  loadModel: (url: string) => Promise<LoadedModel>;
  releaseModel: (url: string) => void;
  modelUtils: typeof import('../rendering/modelUtils');
}

export interface WebXRSessionOptions {
  container: HTMLElement;
  config: ExperienceConfig;
  sessionPromise: Promise<XRSession>;
  onStatus: (status: WebXRStatus) => void;
  onEnded: () => void;
  loadRuntime?: () => Promise<WebXRRuntime>;
}

export interface WebXRSessionHandle {
  stop(): void;
  capture(): Promise<void>;
}

async function loadProductionRuntime(): Promise<WebXRRuntime> {
  const [three, modelModule, modelUtils] = await Promise.all([
    import('three'),
    import('../rendering/loadModel'),
    import('../rendering/modelUtils'),
  ]);
  return {
    THREE: three,
    loadModel: modelModule.loadModel,
    releaseModel: modelModule.releaseModel,
    modelUtils,
  };
}

/**
 * Start a world-tracked WebXR session. A hit-test reticle must find a surface
 * before the first select/tap can place the model.
 */
export async function startWebXRSession(
  options: WebXRSessionOptions,
): Promise<WebXRSessionHandle> {
  const {
    container,
    config,
    sessionPromise,
    onStatus,
    onEnded,
  } = options;
  const loadRuntime = options.loadRuntime ?? loadProductionRuntime;

  onStatus('starting');
  const [session, runtime] = await Promise.all([sessionPromise, loadRuntime()]);
  const { THREE: three, modelUtils } = runtime;

  const renderer = new three.WebGLRenderer({
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = three.PCFSoftShadowMap;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');
  renderer.domElement.className = 'webxr-canvas';
  container.appendChild(renderer.domElement);

  const scene = new three.Scene();
  const camera = new three.PerspectiveCamera();
  scene.add(new three.HemisphereLight(0xffffff, 0x6b5138, 1.5));

  const placementRoot = new three.Group();
  placementRoot.name = 'webxr-placement-root';
  placementRoot.matrixAutoUpdate = false;
  placementRoot.visible = false;
  scene.add(placementRoot);

  const keyLight = new three.DirectionalLight(0xfff4e0, 2.2);
  keyLight.position.set(4, 9, 3);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.025;
  keyLight.shadow.camera.left = -5;
  keyLight.shadow.camera.right = 5;
  keyLight.shadow.camera.top = 7;
  keyLight.shadow.camera.bottom = -1;
  keyLight.shadow.camera.near = 0.1;
  keyLight.shadow.camera.far = 20;
  keyLight.target.position.set(0, 0, 0);
  placementRoot.add(keyLight, keyLight.target);

  // ShadowMaterial renders only the model's shadow, leaving the live camera
  // floor visible underneath it.
  const shadowCatcher = new three.Mesh(
    new three.PlaneGeometry(12, 12).rotateX(-Math.PI / 2),
    new three.ShadowMaterial({
      color: 0x2b1a10,
      opacity: 0.34,
    }),
  );
  shadowCatcher.name = 'webxr-shadow-catcher';
  shadowCatcher.position.y = 0.002;
  shadowCatcher.receiveShadow = true;
  placementRoot.add(shadowCatcher);

  const reticle = new three.Mesh(
    new three.RingGeometry(0.11, 0.15, 40).rotateX(-Math.PI / 2),
    new three.MeshBasicMaterial({
      color: 0xd4b877,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.95,
    }),
  );
  reticle.name = 'floor-placement-reticle';
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;
  scene.add(reticle);

  const placement: ModelPlacementConfig = {
    normalizedHeight: config.webxr.modelHeightMeters,
    scale: 1,
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
  };
  const modelPromise = runtime.loadModel(config.modelUrl);

  let stopped = false;
  let placed = false;
  let model: THREE.Group | null = null;
  let mixer: THREE.AnimationMixer | null = null;
  let hitTestSource: XRHitTestSource | null = null;
  let localSpace: XRReferenceSpace | null = null;
  let lastStatus: WebXRStatus = 'starting';
  let captureInProgress = false;

  const publishStatus = (status: WebXRStatus) => {
    if (lastStatus === status) return;
    lastStatus = status;
    onStatus(status);
  };

  const controller = renderer.xr.getController(0);
  scene.add(controller);
  const handleSelect = () => {
    if (stopped || placed || !reticle.visible || !model) return;
    placed = true;
    placementRoot.matrix.copy(reticle.matrix);
    placementRoot.matrixWorldNeedsUpdate = true;
    placementRoot.visible = true;
    model.visible = true;
    reticle.visible = false;
    publishStatus('placed');
  };
  controller.addEventListener('select', handleSelect);

  const clock = new three.Clock();
  const renderFrame = (_time: number, frame?: XRFrame) => {
    if (!frame || stopped) return;

    if (!placed && hitTestSource && localSpace) {
      const hits = frame.getHitTestResults(hitTestSource);
      if (hits.length > 0) {
        const pose = hits[0].getPose(localSpace);
        if (pose) {
          reticle.matrix.fromArray(pose.transform.matrix);
          reticle.visible = true;
          publishStatus('surface-found');
        }
      } else {
        reticle.visible = false;
        publishStatus('scanning');
      }
    }

    if (placed) mixer?.update(Math.min(clock.getDelta(), 0.05));
    renderer.render(scene, camera);
  };

  function handleSessionEnd() {
    if (stopped) return;
    cleanup(false);
    onEnded();
  }

  const cleanup = (endSession: boolean) => {
    if (stopped) return;
    stopped = true;
    session.removeEventListener('end', handleSessionEnd);
    controller.removeEventListener('select', handleSelect);
    renderer.setAnimationLoop(null);
    hitTestSource?.cancel();
    hitTestSource = null;
    mixer?.stopAllAction();
    if (model) modelUtils.disposeObject(model);
    modelUtils.disposeObject(shadowCatcher);
    placementRoot.removeFromParent();
    modelUtils.disposeObject(reticle);
    runtime.releaseModel(config.modelUrl);
    renderer.xr.setSession(null).catch(() => undefined);
    renderer.dispose();
    renderer.domElement.remove();
    if (endSession) {
      session.end().catch(() => undefined);
    }
  };
  session.addEventListener('end', handleSessionEnd);

  const snapshotContainsModel = (snapshot: HTMLCanvasElement): boolean => {
    const sample = document.createElement('canvas');
    sample.width = 64;
    sample.height = 64;
    const context = sample.getContext('2d', { willReadFrequently: true });
    if (!context) return true;
    context.drawImage(snapshot, 0, 0, sample.width, sample.height);
    const pixels = context.getImageData(0, 0, sample.width, sample.height).data;
    for (let index = 3; index < pixels.length; index += 4) {
      if (pixels[index] > 20) return true;
    }
    return false;
  };

  const renderModelSnapshot = (): HTMLCanvasElement => {
    const xrCamera = renderer.xr.getCamera();
    const sourceCamera = xrCamera.cameras[0] ?? xrCamera;
    const stillCamera = new three.PerspectiveCamera();
    stillCamera.matrixAutoUpdate = false;
    stillCamera.matrixWorldAutoUpdate = false;
    stillCamera.matrix.copy(sourceCamera.matrix);
    stillCamera.matrixWorld.copy(sourceCamera.matrixWorld);
    stillCamera.matrixWorldInverse.copy(sourceCamera.matrixWorldInverse);
    stillCamera.projectionMatrix.copy(sourceCamera.projectionMatrix);
    stillCamera.projectionMatrixInverse.copy(sourceCamera.projectionMatrixInverse);
    stillCamera.layers.mask = sourceCamera.layers.mask;

    const photoRenderer = new three.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    photoRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    photoRenderer.setSize(window.innerWidth, window.innerHeight, false);
    photoRenderer.setClearColor(0x000000, 0);
    photoRenderer.shadowMap.enabled = true;
    photoRenderer.shadowMap.type = three.PCFSoftShadowMap;

    try {
      scene.updateMatrixWorld(true);
      photoRenderer.render(scene, stillCamera);
      let snapshot = snapshotCanvas(photoRenderer.domElement);

      // Some Android XR implementations expose no reusable view transform
      // outside the protected framebuffer. Guarantee a useful photo by
      // rendering the placed model from a centered perspective in that case.
      if (!snapshotContainsModel(snapshot) && model) {
        const bounds = new three.Box3().setFromObject(model);
        const center = bounds.getCenter(new three.Vector3());
        const size = bounds.getSize(new three.Vector3());
        const distance = Math.max(size.x, size.y, size.z, 1) * 1.65;
        const fallbackCamera = new three.PerspectiveCamera(
          48,
          window.innerWidth / Math.max(window.innerHeight, 1),
          0.01,
          distance * 10,
        );
        fallbackCamera.position.set(
          center.x,
          center.y + size.y * 0.12,
          center.z + distance,
        );
        fallbackCamera.lookAt(center);
        fallbackCamera.updateMatrixWorld(true);
        photoRenderer.clear();
        photoRenderer.render(scene, fallbackCamera);
        snapshot = snapshotCanvas(photoRenderer.domElement);
      }

      return snapshot;
    } finally {
      photoRenderer.dispose();
    }
  };

  const capture = async () => {
    if (stopped) throw new Error('The AR session has ended.');
    if (!placed) throw new Error('Place the Belfry before taking a photo.');
    if (captureInProgress) throw new Error('A photo is already being prepared.');
    captureInProgress = true;

    // WebXR renders into a protected XR framebuffer rather than the visible
    // HTML canvas. Re-render a still from the current XR camera pose into a
    // normal transparent canvas before Android pauses XR for getUserMedia.
    const overlaySnapshot = renderModelSnapshot();

    let stream: MediaStream;
    try {
      stream = await requestRearCameraStream();
    } catch {
      captureInProgress = false;
      throw new Error(
        'This phone reserves its camera for WebXR. Use the phone’s screenshot buttons to save this AR view.',
      );
    }

    const video = document.createElement('video');
    video.setAttribute('playsinline', '');
    video.muted = true;
    video.srcObject = stream;
    try {
      await video.play();
      downloadPhoto(await captureComposite(video, overlaySnapshot, 'cover'));
    } catch {
      stopStream(stream);
      video.srcObject = null;
      captureInProgress = false;
      throw new Error('The camera could not prepare the AR photo.');
    }

    stopStream(stream);
    video.srcObject = null;
    captureInProgress = false;
  };

  try {
    await renderer.xr.setSession(session);

    const viewerSpace = await session.requestReferenceSpace('viewer');
    localSpace = await session.requestReferenceSpace('local');
    if (!session.requestHitTestSource) {
      throw new SessionError('webxr-hit-test-unavailable');
    }
    const source = await session.requestHitTestSource({ space: viewerSpace });
    if (!source) {
      throw new SessionError('webxr-hit-test-unavailable');
    }
    hitTestSource = source;
    publishStatus('scanning');
    renderer.setAnimationLoop(renderFrame);

    // Model loading overlaps floor scanning. Placement remains disabled until
    // the model is ready, while hit-test feedback continues uninterrupted.
    const loaded = await modelPromise;
    if (stopped) {
      modelUtils.disposeObject(loaded.scene);
      return { stop() {}, capture };
    }

    model = modelUtils.normalizeAndAnchorModel(loaded.scene, placement);
    model.name = 'placed-belfry';
    model.visible = false;
    model.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });
    placementRoot.add(model);

    if (loaded.animations.length > 0) {
      mixer = new three.AnimationMixer(loaded.scene);
      mixer.clipAction(loaded.animations[0]).play();
    }

    return { stop: () => cleanup(true), capture };
  } catch (error) {
    cleanup(true);
    throw error;
  }
}

interface WebXRSessionProps {
  config: ExperienceConfig;
  sessionPromise: Promise<XRSession>;
  onStatus: (status: WebXRStatus) => void;
  onError: (message: string) => void;
  onEnded: () => void;
  onCaptureReady?: (capture: (() => Promise<void>) | null) => void;
  loadRuntime?: () => Promise<WebXRRuntime>;
}

export function WebXRSession({
  config,
  sessionPromise,
  onStatus,
  onError,
  onEnded,
  onCaptureReady,
  loadRuntime,
}: WebXRSessionProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // DOM overlays are composited above the WebXR camera passthrough. Remove
    // the landing-page background while immersive AR is active so it cannot
    // obscure the real-world camera image.
    document.documentElement.classList.add('webxr-active');

    let cancelled = false;
    let handle: WebXRSessionHandle | null = null;

    startWebXRSession({
      container,
      config,
      sessionPromise,
      onStatus,
      onEnded,
      loadRuntime,
    })
      .then((nextHandle) => {
        if (cancelled) nextHandle.stop();
        else {
          handle = nextHandle;
          onCaptureReady?.(() => nextHandle.capture());
        }
      })
      .catch((error) => {
        if (!cancelled) onError(describeSessionError(error));
      });

    return () => {
      cancelled = true;
      document.documentElement.classList.remove('webxr-active');
      onCaptureReady?.(null);
      handle?.stop();
      sessionPromise
        .then((session) => session.end().catch(() => undefined))
        .catch(() => undefined);
    };
    // The WebXR session is intentionally started exactly once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="ar-container webxr-container"
      ref={containerRef}
      data-testid="webxr-container"
    />
  );
}

export default WebXRSession;
