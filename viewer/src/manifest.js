// manifest 加载 + 校验（与 CLI 共用 shared/schema.js）
import { validateWorld } from '../../shared/schema.js';

export async function loadManifest(url) {
  let res;
  try { res = await fetch(url); }
  catch (e) {
    throw new Error(`无法加载 manifest（${url}）：${e.message}\n提示：请通过静态服务器访问（如 python3 -m http.server），file:// 协议下 fetch 会被浏览器阻止。`);
  }
  if (!res.ok) throw new Error(`manifest 加载失败：HTTP ${res.status}（${url}）`);
  const text = await res.text();
  let m;
  try { m = JSON.parse(text); }
  catch (e) { throw new Error(`manifest 不是合法 JSON：${e.message}`); }
  const v = validateWorld(m);
  if (!v.ok) throw new Error('manifest 校验未通过：\n· ' + v.errors.join('\n· '));
  const baseDir = url.includes('/') ? url.slice(0, url.lastIndexOf('/') + 1) : './';
  return { manifest: m, baseDir };
}

export function resolveUrl(baseDir, url) {
  if (/^https?:\/\//.test(url)) return url;
  return baseDir + url.replace(/^\.\//, '');
}
