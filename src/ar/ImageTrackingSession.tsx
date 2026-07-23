import { useEffect, useRef } from 'react';
import type * as THREE from 'three';
import type { ExperienceConfig } from '../config/experience';
import { SessionError, describeSessionError } from './errors';
import {
  requestRearCameraStream,
  stopStream,
  stopVideoElementsIn,
  applyMobileVideoAttributes,
} from '../services/camera';
import {
  detectQualityTier,
  pixelRatioCap,
  type QualityTier,
} from '../services/deviceQuality';
import type { LoadedModel } from '../rendering/loadModel';
import { captureComposite, downloadPhoto } from '../services/capture';

export type SessionStatus = 'preparing' | 'scanning' | 'found' | 'lost';

/** Everything the session needs from heavy libraries, injectable for tests. */
export interface ARRuntime {
  THREE: typeof THREE;
  MindARThree: new (options: Record<string, unknown>) => MindARThreeLike;
  loadModel: (url: string) => Promise<LoadedModel>;
  modelUtils: typeof import('../rendering/modelUtils');
  releaseModel: (url: string) => void;
}

export interface MindARAnchorLike {
  group: THREE.Group;
  onTargetFound: (() => void) | null;
  onTargetLost: (() => void) | null;
  onTargetUpdate?: (() => void) | null;
}

export interface MindARThreeLike {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  addAnchor(targetIndex: number): MindARAnchorLike;
  start(): Promise<void>;
  stop(): void;
  pause?(keepVideo?: boolean): void;
  unpause?(): void;
}

export interface SessionOptions {
  container: HTMLElement;
  config: ExperienceConfig;
  onStatus: (status: SessionStatus) => void;
  /** Test seam — production uses the dynamic-import loader below. */
  loadRuntime?: () => Promise<ARRuntime>;
  qualityTier?: QualityTier;
}

export interface SessionHandle {
  stop(): void;
  capture(): Promise<void>;
}

/**
 * Default runtime loader. This is the ONLY place MindAR/Three.js enter the
 * app, and it runs after "Start Experience" is tapped, keeping the landing
 * page bundle free of AR libraries.
 */
async function loadProductionRuntime(): Promise<ARRuntime> {
  const [three, mindar, modelModule, modelUtils] = await Promise.all([
    import('three'),
    import('mind-ar/dist/mindar-image-three.prod.js'),
    import('../rendering/loadModel'),
    import('../rendering/modelUtils'),
  ]);
  return {
    THREE: three,
    MindARThree: mindar.MindARThree as unknown as ARRuntime['MindARThree'],
    loadModel: modelModule.loadModel,
    releaseModel: modelModule.releaseModel,
    modelUtils,
  };
}

function assertEnvironmentSupported(): void {
  const isLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(
    window.location.hostname,
  );
  if (!window.isSecureContext && !isLocalhost) {
    throw new SessionError('https-required');
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new SessionError('browser-unsupported');
  }
  const probe = document.createElement('canvas');
  const gl =
    probe.getContext('webgl2') ??
    probe.getContext('webgl') ??
    probe.getContext('experimental-webgl');
  if (!gl) {
    throw new SessionError('webgl-unavailable');
  }
}

async function assertTargetDatabaseExists(url: string): Promise<void> {
  try {
    const response = await fetch(url, { method: 'HEAD' });
    if (!response.ok) {
      throw new SessionError('target-missing', `HEAD ${url} → ${response.status}`);
    }
  } catch (error) {
    if (error instanceof SessionError) throw error;
    // Network hiccup on HEAD — let MindAR's own fetch be the arbiter.
  }
}

/**
 * Start the full image-tracking session. Resolves once the camera is running
 * and scanning has begun. The returned handle's `stop()` is idempotent and
 * releases the camera, renderer, model, and all listeners.
 */
export async function startImageTrackingSession(
  options: SessionOptions,
): Promise<SessionHandle> {
  const { container, config, onStatus } = options;
  const loadRuntime = options.loadRuntime ?? loadProductionRuntime;

  onStatus('preparing');
  assertEnvironmentSupported();
  await assertTargetDatabaseExists(config.targetDatabaseUrl);

  // Request permission with our preferred constraints (rear camera, 720p, no
  // audio). The stream is released immediately; MindAR reopens the camera
  // without a second prompt.
  let permissionStream: MediaStream;
  try {
    permissionStream = await requestRearCameraStream();
  } catch (error) {
    if (error instanceof DOMException) throw error;
    throw new SessionError('camera-unavailable', String(error));
  }
  stopStream(permissionStream);

  const runtime = await loadRuntime();
  const { THREE: three, modelUtils } = runtime;

  // Kick off the model download now so it is ready the instant the target is
  // recognized.
  const modelPromise = runtime.loadModel(config.modelUrl);

  let mindar: MindARThreeLike;
  try {
    mindar = new runtime.MindARThree({
      container,
      imageTargetSrc: config.targetDatabaseUrl,
      maxTrack: 1,
      uiLoading: 'no',
      uiScanning: 'no',
      uiError: 'no',
      filterMinCF: config.tracking.filterMinCF,
      filterBeta: config.tracking.filterBeta,
      warmupTolerance: config.tracking.warmupTolerance,
      missTolerance: config.tracking.missTolerance,
    });
  } catch (error) {
    throw new SessionError('tracking-init-failed', String(error));
  }

  const tier = options.qualityTier ?? detectQualityTier();
  const { renderer, scene } = mindar;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap(tier)));

  scene.add(modelUtils.createLighting());

  // One anchor, one content group, one model instance — created exactly once.
  const anchor = mindar.addAnchor(config.targetIndex);
  const content = new three.Group();
  content.name = 'anchor-content';
  content.visible = false;
  anchor.group.add(content);

  const loaded = await modelPromise;
  const model = modelUtils.normalizeAndAnchorModel(loaded.scene, config.model);
  const revealFlash = modelUtils.createRevealFlash(model);
  const particleCount = tier === 'low' ? 44 : tier === 'high' ? 104 : 72;
  const particleBurst = modelUtils.createLightParticleBurst(model, particleCount);
  content.add(modelUtils.createBlobShadow());
  content.add(model);
  content.add(revealFlash.group);
  scene.add(particleBurst.group);

  let mixer: THREE.AnimationMixer | null = null;
  let action: THREE.AnimationAction | null = null;
  if (loaded.animations.length > 0) {
    mixer = new three.AnimationMixer(loaded.scene);
    action = mixer.clipAction(loaded.animations[0]);
    action.play();
    action.paused = true; // resumes on first recognition
  }

  let stopped = false;
  let targetVisible = false;
  let revealElapsed = Infinity; // > revealSeconds means the reveal is done

  // MindAR filters each matrix element independently. Decomposing that pose
  // and smoothing its real position, rotation, and scale components prevents
  // residual tracking noise from becoming visible model jitter.
  const targetPosition = new three.Vector3();
  const targetRotation = new three.Quaternion();
  const targetScale = new three.Vector3();
  const rawTrackingPose = new three.Matrix4();
  const lastStablePose = new three.Matrix4();
  const smoothPosition = new three.Vector3();
  const smoothRotation = new three.Quaternion();
  const smoothScale = new three.Vector3();
  let poseInitialized = false;
  let rawTrackingPoseReady = false;
  let stablePoseReady = false;

  const smoothingAlpha = (delta: number, halfLife: number): number => {
    if (halfLife <= 0) return 1;
    return 1 - Math.pow(2, -delta / halfLife);
  };

  const stabilizeAnchorPose = (delta: number): void => {
    // A short cap avoids a single stalled frame making the model jump to its
    // new pose instead of continuing the intended soft glide.
    const frameDelta = Math.min(delta, 0.05);
    const pose = rawTrackingPoseReady ? rawTrackingPose : anchor.group.matrix;
    pose.decompose(targetPosition, targetRotation, targetScale);

    if (!poseInitialized) {
      smoothPosition.copy(targetPosition);
      smoothRotation.copy(targetRotation);
      smoothScale.copy(targetScale);
      poseInitialized = true;
    } else {
      const positionAlpha = smoothingAlpha(
        frameDelta,
        config.tracking.positionHalfLife,
      );
      const rotationAlpha = smoothingAlpha(
        frameDelta,
        config.tracking.rotationHalfLife,
      );
      smoothPosition.lerp(targetPosition, positionAlpha);
      smoothRotation.slerp(targetRotation, rotationAlpha);
      smoothScale.lerp(targetScale, positionAlpha);
    }

    anchor.group.matrix.compose(smoothPosition, smoothRotation, smoothScale);
    anchor.group.matrixWorldNeedsUpdate = true;
    lastStablePose.copy(anchor.group.matrix);
    stablePoseReady = true;
  };

  // Standard ease-out-back: grows to full size with a small overshoot.
  const easeOutBack = (t: number): number => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  };

  anchor.onTargetFound = () => {
    if (stopped) return;
    targetVisible = true;
    poseInitialized = false;
    rawTrackingPoseReady = false;
    stablePoseReady = false;
    particleBurst.stop();
    content.visible = true;
    revealElapsed = 0;
    revealFlash.setProgress(0);
    if (config.revealSeconds > 0) {
      // Start invisible and tiny; the render loop animates fade + grow.
      modelUtils.setModelOpacity(model, 0);
      content.scale.setScalar(0.001);
    } else {
      modelUtils.setModelOpacity(model, 1);
      content.scale.setScalar(1);
      revealFlash.setProgress(1);
    }
    if (action) action.paused = false;
    onStatus('found');
  };

  anchor.onTargetLost = () => {
    if (stopped) return;
    targetVisible = false;
    poseInitialized = false;
    rawTrackingPoseReady = false;
    content.visible = false;
    revealFlash.setProgress(1);
    if (stablePoseReady && config.disappearSeconds > 0) {
      particleBurst.start(lastStablePose);
    } else {
      particleBurst.stop();
    }
    if (action) action.paused = true;
    onStatus('lost');
  };

  // Preserve each new tracker result before the render loop writes the
  // smoothed presentation pose back to the anchor group. This lets the model
  // keep gliding between the tracker's (usually slower) camera-frame updates.
  anchor.onTargetUpdate = () => {
    if (!stopped && targetVisible) {
      rawTrackingPose.copy(anchor.group.matrix);
      rawTrackingPoseReady = true;
    }
  };

  const clock = new three.Clock();
  const renderLoop = () => {
    const delta = clock.getDelta();
    // Animation and reveal work only while the model is actually visible —
    // no React state is touched anywhere in this loop.
    if (targetVisible) {
      stabilizeAnchorPose(delta);
      if (revealElapsed <= config.revealSeconds) {
        revealElapsed += delta;
        const t = Math.min(
          1,
          config.revealSeconds === 0 ? 1 : revealElapsed / config.revealSeconds,
        );
        modelUtils.setModelOpacity(model, t);
        content.scale.setScalar(t >= 1 ? 1 : Math.max(0.001, easeOutBack(t)));
        revealFlash.setProgress(t);
      }
      mixer?.update(delta);
    }
    if (particleBurst.group.visible) {
      particleBurst.update(delta, config.disappearSeconds);
    }
    renderer.render(scene, mindar.camera);
  };

  const capture = async () => {
    if (stopped) throw new Error('The AR session has ended.');
    const video = container.querySelector('video');
    if (!video) throw new Error('The camera is not ready yet.');
    renderer.render(scene, mindar.camera);
    downloadPhoto(await captureComposite(video, renderer.domElement, 'element'));
  };

  // Pause tracking + rendering while the tab is hidden or the app is
  // backgrounded; resume when it returns.
  const onVisibilityChange = () => {
    if (stopped) return;
    if (document.hidden) {
      renderer.setAnimationLoop(null);
      try {
        mindar.pause?.(true);
      } catch {
        /* MindAR may throw if the video is not ready — safe to ignore. */
      }
    } else {
      try {
        mindar.unpause?.();
      } catch {
        /* ignore */
      }
      clock.getDelta(); // swallow the hidden-time delta
      renderer.setAnimationLoop(renderLoop);
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  try {
    await mindar.start();
  } catch (error) {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (error instanceof DOMException) throw error;
    throw new SessionError('tracking-init-failed', String(error));
  }

  applyMobileVideoAttributes(container);
  onStatus('scanning');
  renderer.setAnimationLoop(renderLoop);

  const stop = () => {
    if (stopped) return;
    stopped = true;
    document.removeEventListener('visibilitychange', onVisibilityChange);
    renderer.setAnimationLoop(null);
    if (mixer) {
      mixer.stopAllAction();
      mixer.uncacheRoot(loaded.scene);
    }
    try {
      mindar.stop(); // stops the tracking controller and its camera stream
    } catch {
      /* already stopped */
    }
    stopVideoElementsIn(container); // belt-and-braces: no track left running
    particleBurst.dispose();
    modelUtils.disposeObject(content);
    runtime.releaseModel(config.modelUrl);
    renderer.dispose();
    container.replaceChildren(); // remove MindAR's injected video/canvas
  };

  return { stop, capture };
}

interface ImageTrackingSessionProps {
  config: ExperienceConfig;
  onStatus: (status: SessionStatus) => void;
  onError: (message: string) => void;
  onCaptureReady?: (capture: (() => Promise<void>) | null) => void;
  loadRuntime?: () => Promise<ARRuntime>;
}

/**
 * React wrapper: mounts the full-screen AR container and owns the session
 * lifecycle. Unmounting stops the camera and disposes all resources.
 */
export function ImageTrackingSession({
  config,
  onStatus,
  onError,
  onCaptureReady,
  loadRuntime,
}: ImageTrackingSessionProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let handle: SessionHandle | null = null;

    startImageTrackingSession({ container, config, onStatus, loadRuntime })
      .then((h) => {
        if (cancelled) {
          h.stop();
        } else {
          handle = h;
          onCaptureReady?.(() => h.capture());
        }
      })
      .catch((error) => {
        if (!cancelled) onError(describeSessionError(error));
      });

    return () => {
      cancelled = true;
      onCaptureReady?.(null);
      handle?.stop();
    };
    // The session is intentionally started exactly once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div className="ar-container" ref={containerRef} data-testid="ar-container" />;
}

export default ImageTrackingSession;
