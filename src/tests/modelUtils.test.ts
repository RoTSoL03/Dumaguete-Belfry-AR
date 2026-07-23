import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  normalizeAndAnchorModel,
  setModelOpacity,
  disposeObject,
  createRevealFlash,
  createLightParticleBurst,
} from '../rendering/modelUtils';

function makeOffsetModel(): THREE.Group {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(2, 4, 2),
    new THREE.MeshStandardMaterial(),
  );
  // Deliberately off-centre and floating above the origin.
  mesh.position.set(3, 7, -2);
  group.add(mesh);
  return group;
}

const placement = {
  normalizedHeight: 0.85,
  scale: 1,
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
};

describe('normalizeAndAnchorModel', () => {
  it('scales to the configured height, centres horizontally, and rests the bottom on the image', () => {
    const wrapper = normalizeAndAnchorModel(makeOffsetModel(), placement);
    const box = new THREE.Box3().setFromObject(wrapper);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    expect(size.y).toBeCloseTo(0.85, 5);
    expect(center.x).toBeCloseTo(0, 5);
    expect(center.z).toBeCloseTo(0, 5);
    expect(box.min.y).toBeCloseTo(0, 5); // bottom aligned with image surface
  });

  it('applies configuration position and rotation corrections', () => {
    const wrapper = normalizeAndAnchorModel(makeOffsetModel(), {
      ...placement,
      position: { x: 0.1, y: 0.2, z: -0.3 },
      rotation: { x: 0, y: Math.PI / 2, z: 0 },
    });
    expect(wrapper.position.x).toBeCloseTo(0.1);
    expect(wrapper.position.y).toBeCloseTo(0.2);
    expect(wrapper.position.z).toBeCloseTo(-0.3);
    expect(wrapper.rotation.y).toBeCloseTo(Math.PI / 2);
  });

  it('honours the extra uniform scale factor', () => {
    const wrapper = normalizeAndAnchorModel(makeOffsetModel(), {
      ...placement,
      scale: 2,
    });
    const size = new THREE.Vector3();
    new THREE.Box3().setFromObject(wrapper).getSize(size);
    expect(size.y).toBeCloseTo(1.7, 5);
  });
});

describe('setModelOpacity', () => {
  it('fades materials and restores opaque rendering at full opacity', () => {
    const model = makeOffsetModel();
    const material = (model.children[0] as THREE.Mesh)
      .material as THREE.MeshStandardMaterial;

    setModelOpacity(model, 0.5);
    expect(material.transparent).toBe(true);
    expect(material.opacity).toBeCloseTo(0.5);

    setModelOpacity(model, 1);
    expect(material.transparent).toBe(false);
    expect(material.opacity).toBeCloseTo(1);
  });
});

describe('disposeObject', () => {
  it('disposes geometries and materials and detaches from the parent', () => {
    const parent = new THREE.Group();
    const model = makeOffsetModel();
    parent.add(model);
    const mesh = model.children[0] as THREE.Mesh;
    let geometryDisposed = false;
    let materialDisposed = false;
    mesh.geometry.addEventListener('dispose', () => (geometryDisposed = true));
    (mesh.material as THREE.Material).addEventListener(
      'dispose',
      () => (materialDisposed = true),
    );

    disposeObject(model);

    expect(geometryDisposed).toBe(true);
    expect(materialDisposed).toBe(true);
    expect(parent.children).toHaveLength(0);
  });
});

describe('model light effects', () => {
  it('pulses a reveal light and settles fully off', () => {
    const effect = createRevealFlash(makeOffsetModel());
    const light = effect.group.getObjectByName(
      'reveal-flash-light',
    ) as THREE.PointLight;

    effect.setProgress(0.5);
    expect(light.intensity).toBeGreaterThan(0);

    effect.setProgress(1);
    expect(light.intensity).toBeCloseTo(0);
  });

  it('reuses and disposes a moving particle burst', () => {
    const burst = createLightParticleBurst(makeOffsetModel(), 12);
    const points = burst.group.getObjectByName('light-particles') as THREE.Points;
    const attribute = points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const startingX = attribute.getX(0);
    let geometryDisposed = false;
    points.geometry.addEventListener('dispose', () => (geometryDisposed = true));

    burst.start(new THREE.Matrix4().makeTranslation(1, 2, 3));
    expect(burst.group.visible).toBe(true);
    expect(burst.group.matrix.elements[12]).toBe(1);

    burst.update(0.05, 0.2);
    expect(attribute.getX(0)).not.toBeCloseTo(startingX, 6);

    burst.stop();
    expect(burst.group.visible).toBe(false);
    burst.dispose();
    expect(geometryDisposed).toBe(true);
  });
});
