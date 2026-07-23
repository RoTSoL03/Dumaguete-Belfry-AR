/**
 * Generates public/models/dumaguete-belfry.glb — a small hand-built
 * placeholder model of a bell tower (a few hundred triangles, two materials,
 * one looping "bell swing" animation). Replace it with a real optimized scan
 * or model of the Dumaguete Belfry when one is available (see README).
 *
 * Usage: node scripts/generate-placeholder-model.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const outPath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'public',
  'models',
  'dumaguete-belfry.glb',
);

// ---------------------------------------------------------------------------
// Geometry builder: axis-aligned boxes + a pyramid, flat-shaded.
// ---------------------------------------------------------------------------

function box(cx, cy, cz, sx, sy, sz) {
  const x0 = cx - sx / 2, x1 = cx + sx / 2;
  const y0 = cy - sy / 2, y1 = cy + sy / 2;
  const z0 = cz - sz / 2, z1 = cz + sz / 2;
  // Each face gets its own 4 vertices so normals stay flat.
  const faces = [
    { n: [0, 0, 1], v: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] },
    { n: [0, 0, -1], v: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]] },
    { n: [1, 0, 0], v: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]] },
    { n: [-1, 0, 0], v: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]] },
    { n: [0, 1, 0], v: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]] },
    { n: [0, -1, 0], v: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]] },
  ];
  return faces;
}

function pyramid(cx, baseY, cz, sx, sz, height) {
  const x0 = cx - sx / 2, x1 = cx + sx / 2;
  const z0 = cz - sz / 2, z1 = cz + sz / 2;
  const apex = [cx, baseY + height, cz];
  const tris = [
    [[x0, baseY, z1], [x1, baseY, z1], apex],
    [[x1, baseY, z1], [x1, baseY, z0], apex],
    [[x1, baseY, z0], [x0, baseY, z0], apex],
    [[x0, baseY, z0], [x0, baseY, z1], apex],
    // base
    [[x0, baseY, z0], [x1, baseY, z0], [x1, baseY, z1]],
    [[x0, baseY, z0], [x1, baseY, z1], [x0, baseY, z1]],
  ];
  return tris;
}

function normalOf(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
  const len = Math.hypot(...n) || 1;
  return n.map((x) => x / len);
}

class MeshBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.indices = [];
  }

  addQuadFaces(faces) {
    for (const face of faces) {
      const base = this.positions.length / 3;
      for (const vert of face.v) {
        this.positions.push(...vert);
        this.normals.push(...face.n);
      }
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  addTriangles(tris) {
    for (const tri of tris) {
      const base = this.positions.length / 3;
      const n = normalOf(...tri);
      for (const vert of tri) {
        this.positions.push(...vert);
        this.normals.push(...n);
      }
      this.indices.push(base, base + 1, base + 2);
    }
  }
}

// --- Tower (sandstone material) -------------------------------------------
const tower = new MeshBuilder();
tower.addQuadFaces(box(0, 0.05, 0, 1.1, 0.1, 1.1));   // plinth
tower.addQuadFaces(box(0, 0.5, 0, 0.9, 0.8, 0.9));    // base tier
tower.addQuadFaces(box(0, 1.35, 0, 0.72, 0.9, 0.72)); // second tier
tower.addQuadFaces(box(0, 2.15, 0, 0.58, 0.7, 0.58)); // third tier
// belfry openings tier: four corner pillars + floor + top slab
tower.addQuadFaces(box(0, 2.55, 0, 0.6, 0.1, 0.6));   // belfry floor
const p = 0.22;
for (const [px, pz] of [[-p, -p], [p, -p], [-p, p], [p, p]]) {
  tower.addQuadFaces(box(px, 2.95, pz, 0.12, 0.7, 0.12));
}
tower.addQuadFaces(box(0, 3.35, 0, 0.62, 0.1, 0.62)); // top slab

// --- Roof + bell (accent material) ----------------------------------------
const roof = new MeshBuilder();
roof.addTriangles(pyramid(0, 3.4, 0, 0.66, 0.66, 0.5));
roof.addQuadFaces(box(0, 3.95, 0, 0.05, 0.2, 0.05)); // finial

// --- Bell (own node so it can swing) --------------------------------------
// Modelled around the pivot at origin; the node is positioned under the roof.
const bell = new MeshBuilder();
bell.addQuadFaces(box(0, -0.08, 0, 0.06, 0.16, 0.06)); // yoke
bell.addQuadFaces(box(0, -0.24, 0, 0.2, 0.16, 0.2));   // bell body
bell.addQuadFaces(box(0, -0.34, 0, 0.26, 0.06, 0.26)); // bell rim

// ---------------------------------------------------------------------------
// Animation: bell swings +/- 0.35 rad around Z, 2-second loop.
// ---------------------------------------------------------------------------
const times = [];
const rotations = [];
const STEPS = 24;
const DURATION = 2;
for (let i = 0; i <= STEPS; i++) {
  const t = (i / STEPS) * DURATION;
  const angle = 0.35 * Math.sin((t / DURATION) * Math.PI * 2);
  times.push(t);
  // quaternion for rotation about Z
  rotations.push(0, 0, Math.sin(angle / 2), Math.cos(angle / 2));
}

// ---------------------------------------------------------------------------
// GLB assembly
// ---------------------------------------------------------------------------

const buffers = [];
let byteOffset = 0;
function pushBuffer(typedArray) {
  const aligned = (byteOffset + 3) & ~3;
  const pad = aligned - byteOffset;
  if (pad) buffers.push(Buffer.alloc(pad));
  byteOffset = aligned;
  const buf = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
  buffers.push(buf);
  const view = { byteOffset, byteLength: buf.length };
  byteOffset += buf.length;
  return view;
}

const bufferViews = [];
const accessors = [];

function addAccessor(typedArray, componentType, type, extras = {}) {
  const view = pushBuffer(typedArray);
  bufferViews.push({ buffer: 0, ...view });
  const count =
    type === 'VEC3' ? typedArray.length / 3 :
    type === 'VEC4' ? typedArray.length / 4 :
    typedArray.length;
  const accessor = { bufferView: bufferViews.length - 1, componentType, count, type, ...extras };
  accessors.push(accessor);
  return accessors.length - 1;
}

function minMax(arr, stride) {
  const min = Array(stride).fill(Infinity);
  const max = Array(stride).fill(-Infinity);
  for (let i = 0; i < arr.length; i += stride) {
    for (let j = 0; j < stride; j++) {
      min[j] = Math.min(min[j], arr[i + j]);
      max[j] = Math.max(max[j], arr[i + j]);
    }
  }
  return { min, max };
}

function addMesh(builder, materialIndex, name) {
  const pos = new Float32Array(builder.positions);
  const nor = new Float32Array(builder.normals);
  const idx = new Uint16Array(builder.indices);
  const { min, max } = minMax(builder.positions, 3);
  const posAcc = addAccessor(pos, 5126, 'VEC3', { min, max });
  const norAcc = addAccessor(nor, 5126, 'VEC3');
  const idxAcc = addAccessor(idx, 5123, 'SCALAR');
  return {
    name,
    primitives: [
      {
        attributes: { POSITION: posAcc, NORMAL: norAcc },
        indices: idxAcc,
        material: materialIndex,
      },
    ],
  };
}

const meshes = [
  addMesh(tower, 0, 'tower'),
  addMesh(roof, 1, 'roof'),
  addMesh(bell, 1, 'bell'),
];

const timeAcc = addAccessor(new Float32Array(times), 5126, 'SCALAR', {
  min: [0],
  max: [DURATION],
});
const rotAcc = addAccessor(new Float32Array(rotations), 5126, 'VEC4');

const gltf = {
  asset: { version: '2.0', generator: 'dumaguete-belfry-placeholder' },
  scene: 0,
  scenes: [{ nodes: [0, 1, 2] }],
  nodes: [
    { name: 'tower', mesh: 0 },
    { name: 'roof', mesh: 1 },
    { name: 'bell', mesh: 2, translation: [0, 3.3, 0] },
  ],
  meshes,
  materials: [
    {
      name: 'sandstone',
      pbrMetallicRoughness: {
        baseColorFactor: [0.82, 0.72, 0.55, 1],
        metallicFactor: 0,
        roughnessFactor: 0.95,
      },
    },
    {
      name: 'aged-bronze',
      pbrMetallicRoughness: {
        baseColorFactor: [0.45, 0.34, 0.18, 1],
        metallicFactor: 0.4,
        roughnessFactor: 0.6,
      },
    },
  ],
  animations: [
    {
      name: 'bell-swing',
      samplers: [
        { input: timeAcc, output: rotAcc, interpolation: 'LINEAR' },
      ],
      channels: [
        { sampler: 0, target: { node: 2, path: 'rotation' } },
      ],
    },
  ],
  bufferViews,
  accessors,
  buffers: [{ byteLength: 0 }],
};

const binChunk = Buffer.concat(buffers);
const binPadded = Buffer.concat([
  binChunk,
  Buffer.alloc((4 - (binChunk.length % 4)) % 4),
]);
gltf.buffers[0].byteLength = binPadded.length;

let jsonText = JSON.stringify(gltf);
while (Buffer.byteLength(jsonText) % 4 !== 0) jsonText += ' ';
const jsonChunk = Buffer.from(jsonText);

const header = Buffer.alloc(12);
header.write('glTF', 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binPadded.length, 8);

const jsonHeader = Buffer.alloc(8);
jsonHeader.writeUInt32LE(jsonChunk.length, 0);
jsonHeader.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(binPadded.length, 0);
binHeader.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

const glb = Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binPadded]);
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, glb);
console.log(`Wrote ${outPath} (${glb.length} bytes)`);
