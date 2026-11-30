// 资产完整性校验：SHA-256 内容哈希逐字节比对（v0.1 = L1 级）
import { resolveUrl } from './manifest.js';

export async function sha256Hex(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// 校验 manifest 声明的全部资产（scene.source 与 assets[]）
export async function verifyWorldAssets(manifest, baseDir) {
  const jobs = [];
  const s = manifest.scene.source;
  if (s.kind === 'asset') jobs.push({ label: 'scene.source', url: s.fallbackUrl, expected: s.hash });
  for (const a of manifest.assets ?? []) jobs.push({ label: a.path, url: a.path, expected: a.hash });

  const results = [];
  for (const j of jobs) {
    if (!j.expected) {
      results.push({ label: j.label, url: j.url, warning: '未声明哈希（运行 npm run hash 回填）', ok: false });
      continue;
    }
    const res = await fetch(resolveUrl(baseDir, j.url));
    if (!res.ok) throw new Error(`资产下载失败 HTTP ${res.status}：${j.url}`);
    const buf = await res.arrayBuffer();
    const hex = await sha256Hex(buf);
    const ok = ('sha256:' + hex) === j.expected;
    results.push({ label: j.label, url: j.url, expected: j.expected, computed: 'sha256:' + hex, bytes: buf.byteLength, ok });
    if (!ok) throw new Error(`资产哈希不匹配，拒绝渲染：${j.label}\n期望 ${j.expected}\n实际 sha256:${hex}`);
  }
  return { level: 'L1', ok: results.every(r => r.ok), results };
}
