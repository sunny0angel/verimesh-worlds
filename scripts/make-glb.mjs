#!/usr/bin/env node
// 生成演示 GLB（朱红鸟居）：零依赖，手写 GLB 二进制（JSON chunk + BIN chunk）。
// 用法: node scripts/make-glb.mjs
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'worlds', 'glb-demo');
mkdirSync(outDir, { recursive: true });

// 盒子几何：右手系、外向 CCW 缠绕（六个面均已手工验证）
function box(w, h, d, cx, cy, cz) {
  const x = w / 2, y = h / 2, z = d / 2;
  const P = [];
  // +X: (h,-h,-z)(h,h,-z)(h,h,z)(h,-h,z)
  P.push(cx + x, cy - y, cz - z, cx + x, cy + y, cz - z, cx + x, cy + y, cz + z, cx + x, cy - y, cz + z);
  // -X: (-h,-h,z)(-h,h,z)(-h,h,-z)(-h,-h,-z)
  P.push(cx - x, cy - y, cz + z, cx - x, cy + y, cz + z, cx - x, cy + y, cz - z, cx - x, cy - y, cz - z);
  // +Y: (-h,h,-z)(-h,h,z)(h,h,z)(h,h,-z)
  P.push(cx - x, cy + y, cz - z, cx - x, cy + y, cz + z, cx + x, cy + y, cz + z, cx + x, cy + y, cz - z);
  // -Y: (-h,-h,z)(-h,-h,-z)(h,-h,-z)(h,-h,z)
  P.push(cx - x, cy - y, cz + z, cx - x, cy - y, cz - z, cx + x, cy - y, cz - z, cx + x, cy - y, cz + z);
  // +Z: (-h,-h,z)(h,-h,z)(h,h,z)(-h,h,z)
  P.push(cx - x, cy - y, cz + z, cx + x, cy - y, cz + z, cx + x, cy + y, cz + z, cx - x, cy + y, cz + z);
  // -Z: (h,-h,-z)(-h,-h,-z)(-h,h,-z)(h,h,-z)
  P.push(cx + x, cy - y, cz - z, cx - x, cy - y, cz - z, cx - x, cy + y, cz - z, cx + x, cy + y, cz - z);
  const N = [];
  for (const n of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]])
    for (let i = 0; i < 4; i++) N.push(...n);
  const I = [];
  for (let f = 0; f < 6; f++) { const o = f * 4; I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  return { positions: P, normals: N, indices: I };
}

const M_VERMILION = 0, M_DARK = 1, M_STONE = 2;
const parts = [
  ['pillar-left',  box(0.28, 3.20, 0.28, -1.10, 1.60, 0), M_VERMILION],
  ['pillar-right', box(0.28, 3.20, 0.28,  1.10, 1.60, 0), M_VERMILION],
  ['kasagi',       box(3.40, 0.28, 0.44,  0.00, 3.34, 0), M_DARK],
  ['nuki',         box(2.50, 0.20, 0.24,  0.00, 2.35, 0), M_VERMILION],
  ['gakuzuka',     box(0.18, 0.80, 0.18,  0.00, 2.80, 0), M_DARK],
  ['base-left',    box(0.50, 0.25, 0.50, -1.10, 0.125, 0), M_STONE],
  ['base-right',   box(0.50, 0.25, 0.50,  1.10, 0.125, 0), M_STONE],
];

// —— 组装 BIN chunk（每个盒子：POSITION / NORMAL / indices 三个 bufferView）——
const binChunks = [];
const accessors = [], bufferViews = [], meshes = [], nodes = [];
let byteOffset = 0;
const pad4 = n => Math.ceil(n / 4) * 4;

function pushView(arr, target) {
  const src = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  const len = src.byteLength;
  const padded = pad4(len);
  binChunks.push(Buffer.from(src));
  if (padded > len) binChunks.push(Buffer.alloc(padded - len));
  bufferViews.push({ buffer: 0, byteOffset, byteLength: len, target });
  byteOffset += padded;
  return bufferViews.length - 1;
}

const minMax = arr => {
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < arr.length; i += 3)
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], arr[i + k]);
      max[k] = Math.max(max[k], arr[i + k]);
    }
  return { min, max };
};

for (const [name, geo, mat] of parts) {
  const pos = new Float32Array(geo.positions);
  const nor = new Float32Array(geo.normals);
  const idx = new Uint16Array(geo.indices);
  const { min, max } = minMax(geo.positions);
  const posAcc = accessors.push({ bufferView: pushView(pos, 34962), componentType: 5126, count: pos.length / 3, type: 'VEC3', min, max }) - 1;
  const norAcc = accessors.push({ bufferView: pushView(nor, 34962), componentType: 5126, count: nor.length / 3, type: 'VEC3' }) - 1;
  const idxAcc = accessors.push({ bufferView: pushView(idx, 34963), componentType: 5123, count: idx.length, type: 'SCALAR' }) - 1;
  const meshIdx = meshes.push({
    name,
    primitives: [{ attributes: { POSITION: posAcc, NORMAL: norAcc }, indices: idxAcc, material: mat }]
  }) - 1;
  nodes.push({ name, mesh: meshIdx });
}

const bin = Buffer.concat(binChunks);

const gltf = {
  asset: { version: '2.0', generator: 'verimesh-worlds make-glb v0.1' },
  scene: 0,
  scenes: [{ name: 'Torii', nodes: nodes.map((_, i) => i) }],
  nodes,
  meshes,
  materials: [
    { name: 'vermilion', pbrMetallicRoughness: { baseColorFactor: [0.722, 0.231, 0.176, 1], metallicFactor: 0, roughnessFactor: 0.85 } },
    { name: 'dark-wood', pbrMetallicRoughness: { baseColorFactor: [0.157, 0.149, 0.141, 1], metallicFactor: 0, roughnessFactor: 0.9 } },
    { name: 'stone', pbrMetallicRoughness: { baseColorFactor: [0.549, 0.545, 0.522, 1], metallicFactor: 0, roughnessFactor: 0.95 } }
  ],
  accessors,
  bufferViews,
  buffers: [{ byteLength: bin.length }]
};

let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
if (jsonBuf.length % 4 !== 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(4 - (jsonBuf.length % 4), 0x20)]);

const total = 12 + 8 + jsonBuf.length + 8 + bin.length;
const out = Buffer.alloc(total);
out.writeUInt32LE(0x46546c67, 0);          // 'glTF'
out.writeUInt32LE(2, 4);                    // version
out.writeUInt32LE(total, 8);
out.writeUInt32LE(jsonBuf.length, 12);
out.writeUInt32LE(0x4e4f534a, 16);          // 'JSON'
jsonBuf.copy(out, 20);
const binHeaderAt = 20 + jsonBuf.length;
out.writeUInt32LE(bin.length, binHeaderAt);
out.writeUInt32LE(0x004e4942, binHeaderAt + 4); // 'BIN\0'
bin.copy(out, binHeaderAt + 8);

const outFile = join(outDir, 'scene.glb');
writeFileSync(outFile, out);

// —— 自校验：读回并解析 ——
const back = readFileSync(outFile);
if (back.readUInt32LE(0) !== 0x46546c67) throw new Error('GLB magic 校验失败');
const jsonLen = back.readUInt32LE(12);
const json = JSON.parse(back.slice(20, 20 + jsonLen).toString('utf8'));
if (json.asset.version !== '2.0') throw new Error('asset.version ≠ 2.0');
if (json.nodes.length !== parts.length) throw new Error('节点数不符');

console.log(`✓ scene.glb 已生成：${out.length} bytes，${json.nodes.length} 节点（${parts.map(p => p[0]).join(', ')}）`);
