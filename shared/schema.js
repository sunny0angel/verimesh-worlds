// VeriMesh World Manifest — schema 校验器
// 支持 protocolVersion "0.1" 与 "0.2"：
//   0.1：scene.source 单来源（procedural/asset），physics 仅 builtin 射线碰撞
//   0.2：scene.layers 多层来源（procedural/asset/splat）、physics.engine="rapier"（角色控制器/
//        重力/跳跃/动态道具）、player、props、layers[].collider
// 纯函数，无平台 API：浏览器 viewer 与 Node CLI 共用同一份校验逻辑。

export const GENERATORS = ['ink-landscape'];
export const POSTPROCESSING = ['ink-outline', 'paper-grain'];
export const RENDER_STYLES = ['ink', 'standard'];
export const CAMERA_MODES = ['orbit', 'walk'];
export const TRIGGERS = ['click', 'hover', 'keyboard', 'proximity'];
export const ACTIONS = ['showText', 'moveCamera', 'playAnimation', 'highlight', 'move'];
export const RATINGS = ['all', '13+', '18+'];
export const SOURCE_KINDS = ['procedural', 'asset', 'splat'];
export const PHYSICS_ENGINES = ['builtin', 'rapier'];
export const PROP_SHAPES = ['box', 'sphere'];
export const COLLIDER_SHAPES = ['box', 'sphere', 'cylinder'];

const SHA256_RE = /^sha256:[0-9a-f]{64}$/;
const HEXCOLOR_RE = /^#[0-9a-fA-F]{6}$/;
const VERSION_RE = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const TARGET_RE = /^node:[A-Za-z0-9_-]+$|^world$/;

function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
function isStr(v) { return typeof v === 'string'; }
function isVec3(v) { return Array.isArray(v) && v.length === 3 && v.every(isNum); }

function need(errs, cond, msg) { if (!cond) errs.push(msg); }

// 场景来源（v0.1 的 source 与 v0.2 的 layers[] 元素共用此校验）
function validateSource(src, errs, prefix) {
  need(errs, isObj(src), `${prefix} 缺失`);
  if (!isObj(src)) return;
  if (src.kind === 'procedural') {
    need(errs, GENERATORS.includes(src.generator), `${prefix}.generator 未知（可用: ${GENERATORS.join(', ')}）`);
    need(errs, Number.isInteger(src.seed), `${prefix}.seed 必须是整数`);
    need(errs, src.params === undefined || isObj(src.params), `${prefix}.params 必须是对象`);
  } else if (src.kind === 'asset') {
    need(errs, src.format === 'glb', `${prefix}.format 目前仅支持 "glb"`);
    need(errs, isStr(src.hash) && SHA256_RE.test(src.hash), `${prefix}.hash 必须形如 sha256:<64位十六进制>`);
    need(errs, isStr(src.fallbackUrl) && src.fallbackUrl.length > 0, `${prefix}.fallbackUrl 缺失`);
    need(errs, src.bytes === undefined || Number.isInteger(src.bytes), `${prefix}.bytes 必须是整数`);
  } else if (src.kind === 'splat') {
    need(errs, isStr(src.hash) && SHA256_RE.test(src.hash), `${prefix}.hash 必须形如 sha256:<64位十六进制>`);
    need(errs, isStr(src.fallbackUrl) && src.fallbackUrl.length > 0, `${prefix}.fallbackUrl 缺失`);
    need(errs, src.bytes === undefined || Number.isInteger(src.bytes), `${prefix}.bytes 必须是整数`);
    if (src.collider !== undefined && src.collider !== null) {
      need(errs, isObj(src.collider), `${prefix}.collider 必须是对象或 null`);
      if (isObj(src.collider)) {
        need(errs, COLLIDER_SHAPES.includes(src.collider.shape), `${prefix}.collider.shape 必须为 ${COLLIDER_SHAPES.join(' / ')}`);
        if (src.collider.shape === 'box') need(errs, isVec3(src.collider.size) && src.collider.size.every(v => v > 0), `${prefix}.collider.size 必须是正数 [x,y,z]`);
        if (src.collider.shape === 'sphere') need(errs, isNum(src.collider.radius) && src.collider.radius > 0, `${prefix}.collider.radius 必须是正数`);
        if (src.collider.shape === 'cylinder') {
          need(errs, isNum(src.collider.radius) && src.collider.radius > 0, `${prefix}.collider.radius 必须是正数`);
          need(errs, isNum(src.collider.height) && src.collider.height > 0, `${prefix}.collider.height 必须是正数`);
        }
      }
    }
  } else {
    errs.push(`${prefix}.kind 必须为 ${SOURCE_KINDS.join(' / ')}`);
  }
}

export function validateWorld(m) {
  const errors = [];
  const E = (cond, msg) => need(errors, cond, msg);

  E(isObj(m), 'manifest 必须是 JSON 对象');
  if (!isObj(m)) return { ok: false, errors };

  const isV2 = m.protocolVersion === '0.2';
  E(m.protocolVersion === '0.1' || isV2, 'protocolVersion 必须为 "0.1" 或 "0.2"');
  E(m.type === 'VeriMeshWorld', 'type 必须为 "VeriMeshWorld"');
  E(isStr(m.id) && m.id.length > 0, 'id 缺失或为空');
  E(isStr(m.title) && m.title.length > 0, 'title 缺失或为空');

  // ---- scene ----
  const s = m.scene;
  E(isObj(s), 'scene 缺失');
  if (isObj(s)) {
    const hasSource = isObj(s.source);
    const hasLayers = Array.isArray(s.layers);
    E(hasSource || hasLayers, 'scene.source（v0.1）或 scene.layers（v0.2）至少其一');
    if (hasSource) validateSource(s.source, errors, 'scene.source');
    if (hasLayers) {
      E(isV2, 'scene.layers 需要 protocolVersion "0.2"');
      E(s.layers.length >= 1 && s.layers.length <= 8, 'scene.layers 数量必须为 1~8');
      if (hasLayers) s.layers.forEach((lyr, i) => validateSource(lyr, errors, `scene.layers[${i}]`));
    }

    const env = s.environment;
    E(isObj(env), 'scene.environment 缺失');
    if (isObj(env)) {
      E(isStr(env.background) && HEXCOLOR_RE.test(env.background), 'environment.background 必须是 #RRGGBB');
      const fog = env.fog;
      E(isObj(fog), 'environment.fog 缺失');
      if (isObj(fog)) {
        E(isStr(fog.color) && HEXCOLOR_RE.test(fog.color), 'fog.color 必须是 #RRGGBB');
        E(isNum(fog.near) && isNum(fog.far) && fog.far > fog.near, 'fog.near/far 必须是数字且 far > near');
      }
      const li = env.lighting;
      E(isObj(li) && isStr(li.preset) && li.preset.length > 0, 'environment.lighting.preset 缺失');
      if (isObj(li)) E(isNum(li.intensity), 'lighting.intensity 必须是数字');
    }

    const cam = s.camera;
    E(isObj(cam), 'scene.camera 缺失');
    if (isObj(cam)) {
      E(CAMERA_MODES.includes(cam.mode), `camera.mode 必须为 ${CAMERA_MODES.join(' 或 ')}`);
      E(isObj(cam.spawn) && isVec3(cam.spawn.position) && isVec3(cam.spawn.lookAt), 'camera.spawn.position/lookAt 必须是 [x,y,z]');
      if (cam.limits !== undefined) {
        E(isObj(cam.limits) && isNum(cam.limits.minDistance) && isNum(cam.limits.maxDistance) && cam.limits.maxDistance > cam.limits.minDistance, 'camera.limits.minDistance/maxDistance 非法');
      }
    }

    const r = s.render;
    E(isObj(r), 'scene.render 缺失');
    if (isObj(r)) {
      E(RENDER_STYLES.includes(r.style), `render.style 必须为 ${RENDER_STYLES.join(' 或 ')}`);
      E(Array.isArray(r.postprocessing) && r.postprocessing.every(p => POSTPROCESSING.includes(p)), `render.postprocessing 只能为 ${POSTPROCESSING.join(' / ')}`);
      const pr = r.pinnedRenderer;
      E(isObj(pr) && pr.engine === 'three' && isStr(pr.version) && VERSION_RE.test(pr.version), 'render.pinnedRenderer 必须为 { engine:"three", version:"x.y.z" }');
    }

    // ---- physics ----
    if (s.physics !== undefined) {
      const ph = s.physics;
      E(isObj(ph), 'scene.physics 必须是对象');
      if (isObj(ph)) {
        E(typeof ph.enabled === 'boolean', 'physics.enabled 必须是布尔值');
        if (ph.engine !== undefined) {
          E(isV2, 'physics.engine 需要 protocolVersion "0.2"');
          E(PHYSICS_ENGINES.includes(ph.engine), `physics.engine 必须为 ${PHYSICS_ENGINES.join(' / ')}`);
        }
        if (ph.gravity !== undefined) {
          E(isV2, 'physics.gravity 需要 protocolVersion "0.2"');
          E(isVec3(ph.gravity), 'physics.gravity 必须是 [x,y,z]');
        }
        if (ph.radius !== undefined) E(isNum(ph.radius) && ph.radius > 0 && ph.radius < 2, 'physics.radius 必须是 0~2 之间的数字');
        if (ph.eyeHeight !== undefined) E(isNum(ph.eyeHeight) && ph.eyeHeight > 0.5 && ph.eyeHeight < 3, 'physics.eyeHeight 必须是 0.5~3 之间的数字');
        if (ph.stepHeight !== undefined) E(isNum(ph.stepHeight) && ph.stepHeight >= 0 && ph.stepHeight <= 1, 'physics.stepHeight 必须是 0~1 之间的数字');
        if (ph.groundY !== undefined) E(isNum(ph.groundY), 'physics.groundY 必须是数字');
      }
    }
  }

  // ---- player（v0.2）----
  if (m.player !== undefined) {
    E(isV2, 'player 需要 protocolVersion "0.2"');
    E(isObj(m.player), 'player 必须是对象');
    if (isObj(m.player)) {
      if (m.player.eyeHeight !== undefined) E(isNum(m.player.eyeHeight) && m.player.eyeHeight > 0.5 && m.player.eyeHeight < 3, 'player.eyeHeight 必须是 0.5~3');
      if (m.player.walkSpeed !== undefined) E(isNum(m.player.walkSpeed) && m.player.walkSpeed > 0 && m.player.walkSpeed <= 20, 'player.walkSpeed 必须是 0~20');
      if (m.player.jumpSpeed !== undefined) E(isNum(m.player.jumpSpeed) && m.player.jumpSpeed >= 0 && m.player.jumpSpeed <= 20, 'player.jumpSpeed 必须是 0~20');
    }
  }

  // ---- props（v0.2，动态刚体）----
  if (m.props !== undefined) {
    E(isV2, 'props 需要 protocolVersion "0.2"');
    E(Array.isArray(m.props), 'props 必须是数组');
    if (Array.isArray(m.props)) {
      E(m.props.length <= 32, 'props 数量 ≤ 32');
      m.props.forEach((p, i) => {
        E(isObj(p), `props[${i}] 必须是对象`);
        if (!isObj(p)) return;
        E(PROP_SHAPES.includes(p.shape), `props[${i}].shape 必须为 ${PROP_SHAPES.join(' / ')}`);
        if (p.shape === 'box') E(isVec3(p.size) && p.size.every(v => v > 0), `props[${i}].size 必须是正数 [x,y,z]`);
        if (p.shape === 'sphere') E(isNum(p.radius) && p.radius > 0, `props[${i}].radius 必须是正数`);
        E(isVec3(p.position), `props[${i}].position 必须是 [x,y,z]`);
        E(isNum(p.mass) && p.mass > 0, `props[${i}].mass 必须是正数`);
        if (p.color !== undefined) E(isStr(p.color) && HEXCOLOR_RE.test(p.color), `props[${i}].color 必须是 #RRGGBB`);
      });
      if (isObj(s?.physics) && s.physics.engine !== undefined && s.physics.engine !== 'rapier') {
        E(false, 'props 仅支持 physics.engine: "rapier"');
      }
    }
  }

  // ---- interactions ----
  E(Array.isArray(m.interactions), 'interactions 必须是数组');
  if (Array.isArray(m.interactions)) {
    m.interactions.forEach((it, i) => {
      E(isObj(it), `interactions[${i}] 必须是对象`);
      if (!isObj(it)) return;
      E(isStr(it.id) && it.id.length > 0, `interactions[${i}].id 缺失`);
      E(isStr(it.target) && TARGET_RE.test(it.target), `interactions[${i}].target 必须为 "world" 或 "node:<名称>"`);
      E(TRIGGERS.includes(it.trigger), `interactions[${i}].trigger 必须为 ${TRIGGERS.join(' / ')}`);
      E(ACTIONS.includes(it.action), `interactions[${i}].action 必须为 ${ACTIONS.join(' / ')}`);
      E(isObj(it.payload), `interactions[${i}].payload 必须是对象`);
    });
  }

  // ---- assets ----
  E(m.assets === undefined || Array.isArray(m.assets), 'assets 必须是数组');
  if (Array.isArray(m.assets)) {
    m.assets.forEach((a, i) => {
      E(isObj(a) && isStr(a.path) && a.path.length > 0, `assets[${i}].path 缺失`);
      if (isObj(a) && a.hash !== undefined) {
        E(isStr(a.hash) && SHA256_RE.test(a.hash), `assets[${i}].hash 必须形如 sha256:<64位十六进制>`);
      }
    });
  }

  // ---- moderation ----
  const mod = m.moderation;
  E(isObj(mod), 'moderation 缺失');
  if (isObj(mod)) {
    E(RATINGS.includes(mod.rating), `moderation.rating 必须为 ${RATINGS.join(' / ')}`);
    E(typeof mod.aiReviewed === 'boolean', 'moderation.aiReviewed 必须是布尔值');
    E(mod.reviewers === undefined || Array.isArray(mod.reviewers), 'moderation.reviewers 必须是数组');
  }

  // ---- publisher（v0.2 起建议填写；v0.3 强制验签）----
  if (m.publisher !== undefined) {
    E(isObj(m.publisher) && isStr(m.publisher.name) && m.publisher.name.length > 0, 'publisher.name 缺失');
  }

  return { ok: errors.length === 0, errors };
}
