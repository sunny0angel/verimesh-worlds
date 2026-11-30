// VeriMesh World Manifest v0.1 — schema 校验器
// 纯函数，无平台 API：浏览器 viewer 与 Node CLI 共用同一份校验逻辑。

export const GENERATORS = ['ink-landscape'];
export const POSTPROCESSING = ['ink-outline', 'paper-grain'];
export const RENDER_STYLES = ['ink', 'standard'];
export const CAMERA_MODES = ['orbit', 'walk'];
export const TRIGGERS = ['click', 'hover', 'keyboard', 'proximity'];
export const ACTIONS = ['showText', 'moveCamera', 'playAnimation', 'highlight', 'move'];
export const RATINGS = ['all', '13+', '18+'];

const SHA256_RE = /^sha256:[0-9a-f]{64}$/;
const HEXCOLOR_RE = /^#[0-9a-fA-F]{6}$/;
const VERSION_RE = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const TARGET_RE = /^node:[A-Za-z0-9_-]+$|^world$/;

function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
function isStr(v) { return typeof v === 'string'; }
function isVec3(v) { return Array.isArray(v) && v.length === 3 && v.every(isNum); }

export function validateWorld(m) {
  const errors = [];
  const need = (cond, msg) => { if (!cond) errors.push(msg); };

  need(isObj(m), 'manifest 必须是 JSON 对象');
  if (!isObj(m)) return { ok: false, errors };

  need(m.type === 'VeriMeshWorld', 'type 必须为 "VeriMeshWorld"');
  need(m.protocolVersion === '0.1', 'protocolVersion 必须为 "0.1"');
  need(isStr(m.id) && m.id.length > 0, 'id 缺失或为空');
  need(isStr(m.title) && m.title.length > 0, 'title 缺失或为空');

  // ---- scene ----
  const s = m.scene;
  need(isObj(s), 'scene 缺失');
  if (isObj(s)) {
    const src = s.source;
    need(isObj(src), 'scene.source 缺失');
    if (isObj(src)) {
      if (src.kind === 'procedural') {
        need(GENERATORS.includes(src.generator), `未知生成器 "${src.generator}"（可用: ${GENERATORS.join(', ')}）`);
        need(Number.isInteger(src.seed), 'source.seed 必须是整数');
        need(src.params === undefined || isObj(src.params), 'source.params 必须是对象');
      } else if (src.kind === 'asset') {
        need(src.format === 'glb', 'v0.1 仅支持 format: "glb"');
        need(isStr(src.hash) && SHA256_RE.test(src.hash), 'source.hash 必须形如 sha256:<64位十六进制>');
        need(isStr(src.fallbackUrl) && src.fallbackUrl.length > 0, 'source.fallbackUrl 缺失');
        need(src.bytes === undefined || Number.isInteger(src.bytes), 'source.bytes 必须是整数');
      } else {
        errors.push('source.kind 必须为 "procedural" 或 "asset"');
      }
    }
    const env = s.environment;
    need(isObj(env), 'scene.environment 缺失');
    if (isObj(env)) {
      need(isStr(env.background) && HEXCOLOR_RE.test(env.background), 'environment.background 必须是 #RRGGBB');
      const fog = env.fog;
      need(isObj(fog), 'environment.fog 缺失');
      if (isObj(fog)) {
        need(isStr(fog.color) && HEXCOLOR_RE.test(fog.color), 'fog.color 必须是 #RRGGBB');
        need(isNum(fog.near) && isNum(fog.far) && fog.far > fog.near, 'fog.near/far 必须是数字且 far > near');
      }
      const li = env.lighting;
      need(isObj(li) && isStr(li.preset) && li.preset.length > 0, 'environment.lighting.preset 缺失');
      if (isObj(li)) need(isNum(li.intensity), 'lighting.intensity 必须是数字');
    }
    const cam = s.camera;
    need(isObj(cam), 'scene.camera 缺失');
    if (isObj(cam)) {
      need(CAMERA_MODES.includes(cam.mode), `camera.mode 必须为 ${CAMERA_MODES.join(' 或 ')}`);
      need(isObj(cam.spawn) && isVec3(cam.spawn.position) && isVec3(cam.spawn.lookAt), 'camera.spawn.position/lookAt 必须是 [x,y,z]');
      if (cam.limits !== undefined) {
        need(isObj(cam.limits) && isNum(cam.limits.minDistance) && isNum(cam.limits.maxDistance) && cam.limits.maxDistance > cam.limits.minDistance, 'camera.limits.minDistance/maxDistance 非法');
      }
    }
    const r = s.render;
    need(isObj(r), 'scene.render 缺失');
    if (isObj(r)) {
      need(RENDER_STYLES.includes(r.style), `render.style 必须为 ${RENDER_STYLES.join(' 或 ')}`);
      need(Array.isArray(r.postprocessing) && r.postprocessing.every(p => POSTPROCESSING.includes(p)), `render.postprocessing 只能为 ${POSTPROCESSING.join(' / ')}`);
      const pr = r.pinnedRenderer;
      need(isObj(pr) && pr.engine === 'three' && isStr(pr.version) && VERSION_RE.test(pr.version), 'render.pinnedRenderer 必须为 { engine:"three", version:"x.y.z" }');
    }
    // ---- physics（v0.1 rev.2 新增，可选）----
    if (s.physics !== undefined) {
      const ph = s.physics;
      need(isObj(ph), 'scene.physics 必须是对象');
      if (isObj(ph)) {
        need(typeof ph.enabled === 'boolean', 'physics.enabled 必须是布尔值');
        if (ph.radius !== undefined) need(isNum(ph.radius) && ph.radius > 0 && ph.radius < 2, 'physics.radius 必须是 0~2 之间的数字');
        if (ph.eyeHeight !== undefined) need(isNum(ph.eyeHeight) && ph.eyeHeight > 0.5 && ph.eyeHeight < 3, 'physics.eyeHeight 必须是 0.5~3 之间的数字');
        if (ph.stepHeight !== undefined) need(isNum(ph.stepHeight) && ph.stepHeight >= 0 && ph.stepHeight <= 1, 'physics.stepHeight 必须是 0~1 之间的数字');
        if (ph.groundY !== undefined) need(isNum(ph.groundY), 'physics.groundY 必须是数字');
      }
    }
  }

  // ---- interactions ----
  need(Array.isArray(m.interactions), 'interactions 必须是数组');
  if (Array.isArray(m.interactions)) {
    m.interactions.forEach((it, i) => {
      need(isObj(it), `interactions[${i}] 必须是对象`);
      if (!isObj(it)) return;
      need(isStr(it.id) && it.id.length > 0, `interactions[${i}].id 缺失`);
      need(isStr(it.target) && TARGET_RE.test(it.target), `interactions[${i}].target 必须为 "world" 或 "node:<名称>"`);
      need(TRIGGERS.includes(it.trigger), `interactions[${i}].trigger 必须为 ${TRIGGERS.join(' / ')}`);
      need(ACTIONS.includes(it.action), `interactions[${i}].action 必须为 ${ACTIONS.join(' / ')}`);
      need(isObj(it.payload), `interactions[${i}].payload 必须是对象`);
    });
  }

  // ---- assets ----
  need(m.assets === undefined || Array.isArray(m.assets), 'assets 必须是数组');
  if (Array.isArray(m.assets)) {
    m.assets.forEach((a, i) => {
      need(isObj(a) && isStr(a.path) && a.path.length > 0, `assets[${i}].path 缺失`);
      if (isObj(a) && a.hash !== undefined) {
        need(isStr(a.hash) && SHA256_RE.test(a.hash), `assets[${i}].hash 必须形如 sha256:<64位十六进制>`);
      }
    });
  }

  // ---- moderation ----
  const mod = m.moderation;
  need(isObj(mod), 'moderation 缺失');
  if (isObj(mod)) {
    need(RATINGS.includes(mod.rating), `moderation.rating 必须为 ${RATINGS.join(' / ')}`);
    need(typeof mod.aiReviewed === 'boolean', 'moderation.aiReviewed 必须是布尔值');
    need(mod.reviewers === undefined || Array.isArray(mod.reviewers), 'moderation.reviewers 必须是数组');
  }

  // ---- publisher（v0.1 可选，v0.2 起必填并强制验签）----
  if (m.publisher !== undefined) {
    need(isObj(m.publisher) && isStr(m.publisher.name) && m.publisher.name.length > 0, 'publisher.name 缺失');
  }

  return { ok: errors.length === 0, errors };
}
