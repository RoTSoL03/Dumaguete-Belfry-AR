import * as THREE from 'three';
import type { ModelPlacementConfig } from '../config/experience';

/**
 * Normalize a loaded model so that:
 *  - its height equals `normalizedHeight * scale` in target-image units,
 *  - it is centred horizontally on the tracked image,
 *  - its bottom sits exactly on the image surface (y = 0 of the anchor),
 * then apply the configuration rotation/position corrections.
 *
 * Returns a wrapper group; the original object is re-parented inside it.
 */
export function normalizeAndAnchorModel(
  object: THREE.Object3D,
  placement: ModelPlacementConfig,
): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.name = 'model-wrapper';

  const box = new THREE.Box3().setFromObject(object);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const height = size.y || 1;
  const uniformScale = (placement.normalizedHeight * placement.scale) / height;
  object.scale.multiplyScalar(uniformScale);

  // Recentre: move the model so its bounding-box centre is at x/z = 0 and its
  // bottom face is at y = 0.
  object.position.x -= center.x * uniformScale;
  object.position.z -= center.z * uniformScale;
  object.position.y -= box.min.y * uniformScale;

  wrapper.add(object);
  wrapper.rotation.set(
    placement.rotation.x,
    placement.rotation.y,
    placement.rotation.z,
  );
  wrapper.position.set(
    placement.position.x,
    placement.position.y,
    placement.position.z,
  );
  return wrapper;
}

function forEachMaterial(
  object: THREE.Object3D,
  fn: (material: THREE.Material) => void,
): void {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    materials.forEach(fn);
  });
}

/**
 * Set a uniform opacity across the model (used for the fade-in).
 * When opacity reaches 1, materials that were not originally transparent are
 * restored to opaque rendering to avoid transparency cost during tracking.
 */
export function setModelOpacity(object: THREE.Object3D, opacity: number): void {
  forEachMaterial(object, (material) => {
    if (material.userData.baseTransparent === undefined) {
      material.userData.baseTransparent = material.transparent;
      material.userData.baseOpacity = material.opacity;
    }
    const baseOpacity = material.userData.baseOpacity as number;
    if (opacity >= 1) {
      material.transparent = material.userData.baseTransparent as boolean;
      material.opacity = baseOpacity;
    } else {
      material.transparent = true;
      material.opacity = baseOpacity * opacity;
    }
  });
}

/** Dispose geometries, materials, and textures below the given object. */
export function disposeObject(object: THREE.Object3D): void {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose();
    }
  });
  forEachMaterial(object, (material) => {
    Object.values(material).forEach((value) => {
      if (value instanceof THREE.Texture) {
        value.dispose();
      }
    });
    material.dispose();
  });
  object.removeFromParent();
}

/** Simple lighting rig: one ambient + one directional light, no shadows. */
export function createLighting(): THREE.Group {
  const lights = new THREE.Group();
  lights.name = 'lighting';
  const ambient = new THREE.AmbientLight(0xffffff, 1.0);
  const directional = new THREE.DirectionalLight(0xfff4e0, 1.4);
  directional.position.set(0.5, 1.5, 1);
  directional.castShadow = false;
  lights.add(ambient, directional);
  return lights;
}

/** Lightweight fake ground shadow: a soft dark radial-gradient disc. */
export function createBlobShadow(radius = 0.35): THREE.Mesh {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    // Environments without 2D canvas support just get a texture-less disc.
  }
  if (ctx) {
    const gradient = ctx.createRadialGradient(
      size / 2, size / 2, 0,
      size / 2, size / 2, size / 2,
    );
    gradient.addColorStop(0, 'rgba(0,0,0,0.45)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.name = 'blob-shadow';
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.001;
  return mesh;
}

export interface RevealFlash {
  group: THREE.Group;
  setProgress(progress: number): void;
}

/** Warm, additive light pulse that accompanies the model's grow-in. */
export function createRevealFlash(object: THREE.Object3D): RevealFlash {
  const bounds = new THREE.Box3().setFromObject(object);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const radius = Math.max(size.x, size.y, size.z, 0.1);

  const group = new THREE.Group();
  group.name = 'reveal-flash';
  group.position.copy(center);

  const light = new THREE.PointLight(0xffd27a, 0, radius * 4);
  light.name = 'reveal-flash-light';
  const glowMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe6a8,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.16, 12, 8),
    glowMaterial,
  );
  glow.name = 'reveal-flash-glow';
  glow.renderOrder = 2;
  group.add(light, glow);

  return {
    group,
    setProgress(progress: number) {
      const t = THREE.MathUtils.clamp(progress, 0, 1);
      const envelope = Math.sin(Math.PI * t);
      const shimmer = 0.55 + 0.45 * Math.pow(Math.sin(Math.PI * 3 * t), 2);
      light.intensity = 5 * envelope * shimmer;
      glowMaterial.opacity = 0.5 * envelope * shimmer;
      glow.scale.setScalar(0.55 + t * 2.2);
    },
  };
}

export interface LightParticleBurst {
  group: THREE.Group;
  start(pose: THREE.Matrix4): void;
  update(delta: number, duration: number): boolean;
  stop(): void;
  dispose(): void;
}

/**
 * Reusable points burst sampled from the model's own vertices. The group is
 * detached from the MindAR anchor so it remains visible after target loss.
 */
export function createLightParticleBurst(
  object: THREE.Object3D,
  particleCount = 72,
): LightParticleBurst {
  object.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(object);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const modelSize = Math.max(size.x, size.y, size.z, 0.1);
  const meshes: THREE.Mesh[] = [];
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    const positions = mesh.geometry?.getAttribute('position');
    if (mesh.isMesh && positions?.count) meshes.push(mesh);
  });

  const origins = new Float32Array(particleCount * 3);
  const velocities = new Float32Array(particleCount * 3);
  const working = new THREE.Vector3();
  const direction = new THREE.Vector3();
  for (let i = 0; i < particleCount; i += 1) {
    if (meshes.length > 0) {
      const mesh = meshes[Math.floor(Math.random() * meshes.length)];
      const attribute = mesh.geometry.getAttribute('position');
      working.fromBufferAttribute(
        attribute as THREE.BufferAttribute,
        Math.floor(Math.random() * attribute.count),
      );
      working.applyMatrix4(mesh.matrixWorld);
    } else {
      working.set(
        THREE.MathUtils.lerp(bounds.min.x, bounds.max.x, Math.random()),
        THREE.MathUtils.lerp(bounds.min.y, bounds.max.y, Math.random()),
        THREE.MathUtils.lerp(bounds.min.z, bounds.max.z, Math.random()),
      );
    }

    const offset = i * 3;
    origins[offset] = working.x;
    origins[offset + 1] = working.y;
    origins[offset + 2] = working.z;

    direction.copy(working).sub(center);
    direction.x += (Math.random() - 0.5) * modelSize * 0.5;
    direction.y += (Math.random() - 0.5) * modelSize * 0.5;
    direction.z += (Math.random() - 0.5) * modelSize * 0.5;
    if (direction.lengthSq() < 0.000001) direction.set(0, 1, 0);
    direction.normalize().multiplyScalar(modelSize * (0.45 + Math.random() * 0.5));
    velocities[offset] = direction.x;
    velocities[offset + 1] = direction.y;
    velocities[offset + 2] = direction.z;
  }

  const geometry = new THREE.BufferGeometry();
  const positions = origins.slice();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xffdfa0,
    size: modelSize * 0.035,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'light-particles';
  points.frustumCulled = false;

  const group = new THREE.Group();
  group.name = 'light-particle-burst';
  group.matrixAutoUpdate = false;
  group.visible = false;
  group.add(points);

  let elapsed = 0;
  const resetPositions = () => {
    positions.set(origins);
    (geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  };

  return {
    group,
    start(pose: THREE.Matrix4) {
      elapsed = 0;
      resetPositions();
      group.matrix.copy(pose);
      group.matrixWorldNeedsUpdate = true;
      group.visible = true;
      material.opacity = 1;
      material.size = modelSize * 0.035;
    },
    update(delta: number, duration: number) {
      if (!group.visible) return false;
      elapsed += Math.min(delta, 0.05);
      const safeDuration = Math.max(duration, 0.001);
      const progress = Math.min(1, elapsed / safeDuration);
      for (let i = 0; i < particleCount; i += 1) {
        const offset = i * 3;
        positions[offset] = origins[offset] + velocities[offset] * elapsed;
        positions[offset + 1] =
          origins[offset + 1] + velocities[offset + 1] * elapsed;
        positions[offset + 2] = origins[offset + 2] + velocities[offset + 2] * elapsed;
      }
      (geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      material.opacity = Math.pow(1 - progress, 1.5);
      material.size = modelSize * 0.035 * (1 + progress * 0.8);
      if (progress >= 1) this.stop();
      return progress < 1;
    },
    stop() {
      group.visible = false;
      material.opacity = 0;
    },
    dispose() {
      group.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
