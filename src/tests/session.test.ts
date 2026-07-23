import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  startImageTrackingSession,
  type SessionStatus,
} from '../ar/ImageTrackingSession';
import { SessionError, describeSessionError } from '../ar/errors';
import { REAR_CAMERA_CONSTRAINTS } from '../services/camera';
import {
  createFakeRuntime,
  createFakeStream,
  type FakeTrack,
} from './helpers/fakeRuntime';
import { makeTestConfig, installBrowserStubs } from './helpers/testConfig';

describe('startImageTrackingSession', () => {
  let container: HTMLDivElement;
  let statuses: SessionStatus[];
  let getUserMedia: ReturnType<typeof vi.fn>;

  const onStatus = (status: SessionStatus) => statuses.push(status);

  beforeEach(() => {
    vi.unstubAllGlobals();
    container = document.createElement('div');
    document.body.appendChild(container);
    statuses = [];
    ({ getUserMedia } = installBrowserStubs(vi));
    getUserMedia.mockResolvedValue(createFakeStream());
  });

  async function startWithFakes(configOverrides = {}) {
    const harness = createFakeRuntime();
    const config = makeTestConfig(configOverrides);
    const handle = await startImageTrackingSession({
      container,
      config,
      onStatus,
      loadRuntime: async () => harness.runtime,
      qualityTier: 'mid',
    });
    return { harness, config, handle };
  }

  it('initializes tracking with the configured settings after start', async () => {
    const { harness } = await startWithFakes();
    const mindar = harness.getMindAR();

    expect(mindar.started).toBe(true);
    expect(mindar.options).toMatchObject({
      maxTrack: 1,
      uiLoading: 'no',
      uiScanning: 'no',
      uiError: 'no',
      filterMinCF: 0.0005,
      filterBeta: 20,
      warmupTolerance: 5,
      missTolerance: 10,
    });
    expect(statuses).toEqual(['preparing', 'scanning']);
  });

  it('requests the rear camera without audio, then releases the permission stream', async () => {
    const stream = createFakeStream();
    getUserMedia.mockResolvedValue(stream);
    await startWithFakes();

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(getUserMedia).toHaveBeenCalledWith(REAR_CAMERA_CONSTRAINTS);
    expect(REAR_CAMERA_CONSTRAINTS.audio).toBe(false);
    const track = stream.getTracks()[0] as unknown as FakeTrack;
    expect(track.stop).toHaveBeenCalled();
  });

  it('keeps the model hidden before the target is recognized', async () => {
    const { harness } = await startWithFakes();
    const anchor = harness.getMindAR().anchors[0];
    const content = anchor.group.children[0];

    expect(content).toBeDefined();
    expect(content.visible).toBe(false);
  });

  it('shows the model when the target is found and hides it when lost', async () => {
    const { harness } = await startWithFakes();
    const anchor = harness.getMindAR().anchors[0];
    const content = anchor.group.children[0];

    anchor.onTargetFound?.();
    expect(content.visible).toBe(true);
    expect(statuses).toContain('found');

    anchor.onTargetLost?.();
    expect(content.visible).toBe(false);
    expect(statuses).toContain('lost');
  });

  it('restores the model on reacquisition without duplicating it', async () => {
    const { harness } = await startWithFakes();
    const mindar = harness.getMindAR();
    const anchor = mindar.anchors[0];
    const childCount = anchor.group.children.length;

    anchor.onTargetFound?.();
    anchor.onTargetLost?.();
    anchor.onTargetFound?.();
    anchor.onTargetFound?.(); // double-fire must be harmless

    const content = anchor.group.children[0];
    expect(content.visible).toBe(true);
    expect(anchor.group.children.length).toBe(childCount);
    expect(mindar.anchors.length).toBe(1);
    expect(harness.loadModel).toHaveBeenCalledTimes(1);
  });

  it('stops camera tracks, cancels the animation loop, and releases resources on stop', async () => {
    const { harness, handle, config } = await startWithFakes();
    const mindar = harness.getMindAR();
    const videoTrack = mindar.videoStream?.getTracks()[0] as unknown as FakeTrack;

    handle.stop();

    expect(mindar.stop).toHaveBeenCalled();
    expect(videoTrack.stop).toHaveBeenCalled();
    expect(mindar.setAnimationLoop).toHaveBeenLastCalledWith(null);
    expect(mindar.renderer.dispose).toHaveBeenCalled();
    expect(harness.releaseModel).toHaveBeenCalledWith(config.modelUrl);
    expect(container.childElementCount).toBe(0);

    // Idempotent + no further status updates after stop.
    handle.stop();
    const statusCount = statuses.length;
    mindar.anchors[0].onTargetFound?.();
    expect(statuses.length).toBe(statusCount);
  });

  it('runs the render loop and renders frames', async () => {
    const { harness } = await startWithFakes();
    const mindar = harness.getMindAR();
    const loop = mindar.setAnimationLoop.mock.calls.at(-1)?.[0] as () => void;

    expect(typeof loop).toBe('function');
    mindar.anchors[0].onTargetFound?.();
    loop();
    expect(mindar.renderer.render).toHaveBeenCalled();
  });

  it('smoothly glides toward tracking pose updates instead of jumping', async () => {
    const { harness } = await startWithFakes();
    const mindar = harness.getMindAR();
    const anchor = mindar.anchors[0];
    const loop = mindar.setAnimationLoop.mock.calls.at(-1)?.[0] as () => void;

    anchor.group.matrix.makeTranslation(0, 0, 0);
    anchor.onTargetFound?.();
    anchor.onTargetUpdate?.();
    loop(); // Seed the stabilizer from the first recognized pose.

    anchor.group.matrix.makeTranslation(1, 0, 0);
    anchor.onTargetUpdate?.();
    await new Promise((resolve) => setTimeout(resolve, 20));
    loop();

    const glidingX = anchor.group.matrix.elements[12];
    expect(glidingX).toBeGreaterThan(0);
    expect(glidingX).toBeLessThan(1);

    // No new tracker frame: the saved raw pose should still pull the model
    // forward instead of the render loop treating its own output as input.
    await new Promise((resolve) => setTimeout(resolve, 20));
    loop();
    expect(anchor.group.matrix.elements[12]).toBeGreaterThan(glidingX);
  });

  it('plays a grow-in reveal when the target is found', async () => {
    const { harness } = await startWithFakes();
    const mindar = harness.getMindAR();
    const anchor = mindar.anchors[0];
    const content = anchor.group.children[0];
    const loop = mindar.setAnimationLoop.mock.calls.at(-1)?.[0] as () => void;

    anchor.onTargetFound?.();
    // Reveal starts tiny, then the loop grows it back to full size.
    expect(content.scale.x).toBeLessThan(0.01);
    // Drive the loop for comfortably longer than revealSeconds (0.45s);
    // real clock deltas accumulate until the reveal completes and settles.
    const deadline = Date.now() + 800;
    while (Date.now() < deadline) {
      loop();
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(content.scale.x).toBe(1);
  });

  it('flashes on appearance and bursts into light particles on loss', async () => {
    const { harness } = await startWithFakes({
      revealSeconds: 0.12,
      disappearSeconds: 0.08,
    });
    const mindar = harness.getMindAR();
    const anchor = mindar.anchors[0];
    const content = anchor.group.children[0];
    const loop = mindar.setAnimationLoop.mock.calls.at(-1)?.[0] as () => void;
    const flash = content.getObjectByName('reveal-flash-light') as import('three').PointLight;
    const burst = mindar.scene.getObjectByName('light-particle-burst');

    anchor.onTargetFound?.();
    anchor.onTargetUpdate?.();
    loop(); // Start the session clock.
    await new Promise((resolve) => setTimeout(resolve, 30));
    loop();
    expect(flash.intensity).toBeGreaterThan(0);
    expect(burst?.visible).toBe(false);

    anchor.onTargetLost?.();
    expect(content.visible).toBe(false);
    expect(burst?.visible).toBe(true);

    const deadline = Date.now() + 140;
    while (Date.now() < deadline) {
      loop();
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(burst?.visible).toBe(false);
  });

  it('rejects with a friendly message when camera permission is denied', async () => {
    getUserMedia.mockRejectedValue(
      new DOMException('Permission denied', 'NotAllowedError'),
    );
    const harness = createFakeRuntime();

    const promise = startImageTrackingSession({
      container,
      config: makeTestConfig(),
      onStatus,
      loadRuntime: async () => harness.runtime,
    });

    await expect(promise).rejects.toThrow();
    const message = await promise.catch(describeSessionError);
    expect(message).toMatch(/camera permission denied/i);
  });

  it('fails with a friendly message when the .mind database is missing', async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 404,
    });

    const promise = startImageTrackingSession({
      container,
      config: makeTestConfig(),
      onStatus,
      loadRuntime: async () => createFakeRuntime().runtime,
    });

    await expect(promise).rejects.toMatchObject({ code: 'target-missing' });
    const message = await promise.catch(describeSessionError);
    expect(message).toMatch(/could not be loaded/i);
  });

  it('fails with a friendly message when WebGL is unavailable', async () => {
    (
      HTMLCanvasElement.prototype.getContext as unknown as ReturnType<typeof vi.fn>
    ).mockReturnValue(null);

    const promise = startImageTrackingSession({
      container,
      config: makeTestConfig(),
      onStatus,
      loadRuntime: async () => createFakeRuntime().runtime,
    });

    await expect(promise).rejects.toBeInstanceOf(SessionError);
    const message = await promise.catch(describeSessionError);
    expect(message).toMatch(/webgl/i);
  });
});
