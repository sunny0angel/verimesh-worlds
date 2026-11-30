#!/usr/bin/env node
// CLI 校验：manifest schema + 资产哈希 + GLB 结构。
// 用法: node scripts/verify.mjs <manifest.json ...>
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateWorld } from '../shared/schema.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const files = process.argv.slice(2);
if (!files.length) { console.error('用法: node scripts/verify.mjs <manifest.json ...>'); process.exit(1); }

let failed = false;
for (const f of files) {
  const p = join(root, f);
  console.log(`\n▶ ${f}`);
  let m;
  try { m = JSON.parse(readFileSync(p, 'utf8')); }
  catch (e) { console.error(`  ✗ JSON 解析失败: ${e.message}`); failed = true; continue; }

  const v = validateWorld(m);
  if (!v.ok) { v.errors.forEach(e => console.error(`  ✗ ${e}`)); failed = true; continue; }
  console.log(`  ✓ schema 通过（id=${m.id}）`);

  const dir = dirname(p);
  const jobs = [];
  if (m.scene.source && (m.scene.source.kind === 'asset' || m.scene.source.kind === 'splat')) {
    jobs.push(['scene.source', m.scene.source, join(dir, m.scene.source.fallbackUrl)]);
  }
  const layers = m.scene.layers ?? [];
  layers.forEach((lyr, i) => {
    if (lyr.kind === 'asset' || lyr.kind === 'splat') jobs.push([`layers[${i}]`, lyr, join(dir, lyr.fallbackUrl)]);
  });
  for (const a of m.assets ?? []) jobs.push([a.path, a, join(dir, a.path)]);

  for (const [label, ref, file] of jobs) {
    if (!existsSync(file)) { console.error(`  ✗ ${label}: 文件不存在 ${file}`); failed = true; continue; }
    if (!/^sha256:[0-9a-f]{64}$/.test(ref.hash ?? '')) { console.error(`  ✗ ${label}: 缺少合法哈希（先运行 npm run hash）`); failed = true; continue; }
    const hex = createHash('sha256').update(readFileSync(file)).digest('hex');
    if (`sha256:${hex}` !== ref.hash) {
      console.error(`  ✗ ${label}: 哈希不匹配！期望 ${ref.hash}\n  实际 sha256:${hex}`);
      failed = true; continue;
    }
    console.log(`  ✓ ${label} 哈希校验通过 (${ref.bytes ?? '?'} bytes)`);

    if (file.endsWith('.glb')) {
      const buf = readFileSync(file);
      if (buf.readUInt32LE(0) !== 0x46546c67) { console.error('  ✗ GLB magic 错误'); failed = true; continue; }
      const jsonLen = buf.readUInt32LE(12);
      let json;
      try { json = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8')); }
      catch (e) { console.error(`  ✗ GLB JSON chunk 解析失败: ${e.message}`); failed = true; continue; }
      if (json.asset?.version !== '2.0') { console.error('  ✗ GLB asset.version ≠ 2.0'); failed = true; continue; }
      console.log(`  ✓ GLB 结构合法（${json.nodes?.length ?? 0} 节点, ${json.meshes?.length ?? 0} 网格）`);
    } else if (file.endsWith('.splat')) {
      const size = readFileSync(file).length;
      if (size % 32 !== 0) { console.error('  ✗ .splat 尺寸非法（非 32 的倍数）'); failed = true; continue; }
      console.log(`  ✓ .splat 结构合法（${size / 32} 泼溅 × 32B）`);
    }
  }
}
console.log(failed ? '\n✗ 校验失败' : '\n✓ 全部通过');
process.exit(failed ? 1 : 0);
