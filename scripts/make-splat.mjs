#!/usr/bin/env node
// 生成演示 .splat（泼墨林）：零依赖，手写 antimatter15 .splat 二进制。
//
// .splat 格式：无文件头，每泼溅固定 32 字节——
//   [0..12)   position  float32 ×3
//   [12..24)  scale     float32 ×3（线性尺度）
//   [24..28)  color     rgba    uint8 ×4
//   [28..32)  rotation  四元数   uint8 ×4，编码 c → uint8 = round(c*128+128)，
//             分量序 (r0,r1,r2,r3) ↔ (w,x,y,z)，与 INRIA 3DGS PLY 约定一致
//
// 内容：确定性种子生成的"泼墨林"——12 棵水墨树（树干圆柱散点 + 树冠高斯椭球云），
//       坐标与 aifwd 墨境世界同一坐标系（米），避开印章位。
// 用法: node scripts/make-splat.mjs
import { writeFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'worlds', 'splat-demo');
mkdirSync(outDir, { recursive: true });

// —— 确定性随机（与 viewer 生成器同款 mulberry32）——
function mulberry32(seed) {
  let t = seed >>> 0;
  return function () {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(2026);
const C = v => Math.max(0, Math.min(255, Math.round(v)));
const encRot = c => C(c * 128 + 128);

const buf = [];
function splat(x, y, z, sx, sy, sz, r, g, b, a, q /* [w,x,y,z] */) {
  const rec = Buffer.alloc(32);
  rec.writeFloatLE(x, 0); rec.writeFloatLE(y, 4); rec.writeFloatLE(z, 8);
  rec.writeFloatLE(sx, 12); rec.writeFloatLE(sy, 16); rec.writeFloatLE(sz, 20);
  rec[24] = C(r); rec[25] = C(g); rec[26] = C(b); rec[27] = C(a);
  rec[28] = encRot(q[0]); rec[29] = encRot(q[1]); rec[30] = encRot(q[2]); rec[31] = encRot(q[3]);
  buf.push(rec);
}

// —— 布局 ——
const TREES = 12;
const TRUNK_PER = 420;
const CANOPY_PER = 900;
const trunkPalette = [[59, 52, 44], [52, 46, 40], [43, 39, 34]];
const canopyPalette = [[89, 97, 79], [107, 115, 96], [73, 82, 63], [125, 130, 114]];

// 树位：前区平地（z ∈ [-1.5, 7]），避开印章 (2.1, 2.2) 半径 1.9，树间距 ≥1.6
const treePos = [];
while (treePos.length < TREES) {
  const x = -7 + rand() * 14;
  const z = -1.5 + rand() * 8.5;
  if (Math.hypot(x - 2.1, z - 2.2) < 1.9) continue;
  if (treePos.some(p => Math.hypot(p[0] - x, p[1] - z) < 1.6)) continue;
  treePos.push([x, z]);
}

for (const [tx, tz] of treePos) {
  const h = 1.9 + rand() * 0.9;                    // 树干高
  const canopyR = 0.9 + rand() * 0.4;
  const cy = h + canopyR * 0.55;

  // 树干：细长泼溅沿圆柱面
  for (let i = 0; i < TRUNK_PER; i++) {
    const a = rand() * Math.PI * 2;
    const rr = 0.07 + rand() * 0.09;
    const y = rand() * h;
    const c = trunkPalette[Math.floor(rand() * trunkPalette.length)];
    const yaw = rand() * Math.PI;
    splat(
      tx + Math.cos(a) * rr, y, tz + Math.sin(a) * rr,
      0.05 + rand() * 0.04, 0.10 + rand() * 0.08, 0.05 + rand() * 0.04,
      c[0], c[1], c[2], 225 + Math.floor(rand() * 30),
      [Math.cos(yaw / 2), 0, Math.sin(yaw / 2), 0]
    );
  }

  // 树冠：高斯椭球云，颜色墨绿抖动
  for (let i = 0; i < CANOPY_PER; i++) {
    const u = rand() * 2 - 1, th = rand() * Math.PI * 2;
    const rr = Math.sqrt(1 - u * u);
    const rad = canopyR * (0.55 + rand() * 0.45);
    const px = tx + Math.cos(th) * rr * rad * 1.15;
    const py = cy + u * rad * 0.8;
    const pz = tz + Math.sin(th) * rr * rad * 1.15;
    const c = canopyPalette[Math.floor(rand() * canopyPalette.length)];
    const j = 12, yaw = rand() * Math.PI;
    splat(
      px, py, pz,
      0.06 + rand() * 0.09, 0.05 + rand() * 0.07, 0.06 + rand() * 0.09,
      c[0] + rand() * j - j / 2, c[1] + rand() * j - j / 2, c[2] + rand() * j - j / 2,
      190 + Math.floor(rand() * 45),
      [Math.cos(yaw / 2), 0, Math.sin(yaw / 2), 0]
    );
  }
}

const data = Buffer.concat(buf);
const outFile = join(outDir, 'grove.splat');
writeFileSync(outFile, data);

// —— 自校验 ——
const size = statSync(outFile).size;
if (size % 32 !== 0) throw new Error('splat 尺寸非法（非 32 的倍数）');
const count = size / 32;
if (count !== TREES * (TRUNK_PER + CANOPY_PER)) throw new Error('泼溅数量不符');
console.log(`✓ grove.splat 已生成：${size} bytes，${count} 泼溅 × 32B（${TREES} 棵水墨树）`);
