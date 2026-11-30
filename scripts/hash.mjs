#!/usr/bin/env node
// 计算资产 SHA-256 并回填 manifest。
// 用法: node scripts/hash.mjs [manifest.json ...]（缺省处理两个演示世界）
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const files = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['worlds/ink-poem/world.json', 'worlds/glb-demo/world.json', 'worlds/splat-demo/world.json'];

for (const f of files) {
  const p = join(root, f);
  const m = JSON.parse(readFileSync(p, 'utf8'));
  const dir = dirname(p);
  let changed = false;
  const jobs = [];
  if (m.scene?.source?.kind === 'asset' || m.scene?.source?.kind === 'splat') {
    jobs.push(['scene.source', m.scene.source, join(dir, m.scene.source.fallbackUrl)]);
  }
  const layers = m.scene?.layers ?? [];
  layers.forEach((lyr, i) => {
    if (lyr.kind === 'asset' || lyr.kind === 'splat') jobs.push([`layers[${i}]`, lyr, join(dir, lyr.fallbackUrl)]);
  });
  for (const a of m.assets ?? []) jobs.push([a.path, a, join(dir, a.path)]);

  for (const [label, ref, file] of jobs) {
    if (!existsSync(file)) { console.error(`✗ ${label}: 文件不存在 ${file}`); process.exitCode = 1; continue; }
    const content = readFileSync(file);
    const hex = createHash('sha256').update(content).digest('hex');
    if (ref.hash !== `sha256:${hex}`) {
      ref.hash = `sha256:${hex}`;
      ref.bytes = content.length;
      changed = true;
    }
    console.log(`✓ ${label} sha256:${hex.slice(0, 16)}… (${content.length} bytes)`);
  }
  if (changed) { writeFileSync(p, JSON.stringify(m, null, 2) + '\n'); console.log(`↻ 已回填 ${f}`); }
  else console.log(`· ${f} 哈希无变化`);
}
