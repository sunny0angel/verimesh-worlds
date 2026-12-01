// VeriMesh Worlds 参考查看器 — 主入口
// 流程：加载 manifest → 并行预取重依赖（物理引擎 4.3MB / 泼溅库，带真实进度）
//      → 构建场景（多层/泼溅）→ 引擎初始化 → 异步资产校验（L1）
//      → 绑定声明式交互 → 渲染循环
// 任何校验失败：拒绝渲染并显示原因（fail-closed）。
import * as THREE from 'three';
import { loadManifest } from './manifest.js';
import { verifyWorldAssets } from './verify.js';
import { buildScene } from './scene.js';
import { createPhysics } from './physics.js';
import { createRapierPhysics } from './physics-rapier.js';
import { createCameraRig } from './camera.js';
import { bindInteractions } from './interactions.js';
import { createComposer } from './ink.js';
import { Hud } from './hud.js';

const hud = new Hud();

// 带下载进度的文本获取（大文件：Rapier 引擎 ~4.3MB）
async function fetchTextWithProgress(url, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}：${url}`);
  const total = Number(res.headers.get('content-length') ?? 0);
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress?.(loaded, total);
  }
  const blob = new Blob(chunks);
  return await blob.text();
}

const fmtMB = n => (n / 1048576).toFixed(1);

try {
  const params = new URLSearchParams(location.search);
  const worldUrl = params.get('world') ?? '../worlds/ink-poem/world.json';
  const { manifest, baseDir } = await loadManifest(worldUrl);
  hud.setInfo(manifest);

  const engine = manifest.scene.physics?.engine ?? 'builtin';
  const sources = Array.isArray(manifest.scene.layers) ? manifest.scene.layers : [manifest.scene.source];
  const needsSplats = sources.some(s => s.kind === 'splat');

  // —— 并行预取：最慢的依赖最先开跑（进度实时上屏）——
  let gs3dPromise = null, rapierTask = null;
  if (needsSplats) {
    hud.setLoading('加载泼溅库 …');
    gs3dPromise = import('@mkkellogg/gaussian-splats-3d');   // 预热（buildLayer 内命中同一缓存）
  }
  if (engine === 'rapier') {
    rapierTask = fetchTextWithProgress('./vendor/rapier3d-compat.js', (loaded, total) => {
      hud.setLoading(total > 0
        ? `加载物理引擎 ${(Math.min(loaded, total) / 1048576).toFixed(1)} / ${fmtMB(total)} MB …`
        : `加载物理引擎 ${fmtMB(loaded)} MB …`);
    });
  }

  hud.setLoading('构建场景 …');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  document.getElementById('app').appendChild(renderer.domElement);

  const { scene, nodes, root, animations, splatReadies = [] } = await buildScene(manifest, baseDir);

  // —— 物理引擎选择 ——
  //   builtin：射线碰撞（滑墙/地形跟随/轨道拉回），零加载成本
  //   rapier ：WASM 游戏级物理（角色控制器/重力/跳跃/动态道具），文本已在预取阶段就位
  let builtinPhysics = null;
  let rapier = null;
  if (engine === 'rapier') {
    hud.setLoading('初始化物理引擎 …');
    const rapierText = await rapierTask;
    const blobUrl = URL.createObjectURL(new Blob([rapierText], { type: 'text/javascript' }));
    const rapierModule = await import(blobUrl);
    URL.revokeObjectURL(blobUrl);
    rapier = await createRapierPhysics({
      scene,
      cfg: manifest.scene.physics,
      playerCfg: manifest.player,
      propsCfg: manifest.props,
      spawn: manifest.scene.camera.spawn.position,
      rapierModule
    });
  } else {
    builtinPhysics = createPhysics({ scene, cfg: manifest.scene.physics });
  }
  void gs3dPromise;

  const rig = createCameraRig(manifest.scene, renderer.domElement, builtinPhysics);
  const composer = createComposer(renderer, scene, rig.camera, manifest.scene.render.style);
  composer.resize(innerWidth, innerHeight);

  hud.setRendererVersion(manifest.scene.render.pinnedRenderer.version);
  const isWalkRapier = engine === 'rapier' && manifest.scene.camera.mode === 'walk';
  hud.setHint(isWalkRapier
    ? '拖拽转视角 · WASD 移动 · 空格跳 · 点击场景元素'
    : '拖拽旋转 · 滚轮缩放 · 点击场景元素 · WASD 移动');

  // 资产校验异步进行，不阻塞首帧；失败会在徽章标红
  verifyWorldAssets(manifest, baseDir)
    .then(r => hud.setVerify(r))
    .catch(e => hud.verifyFailed(e.message));

  // GLB 动画（交互 DSL playAnimation）
  let mixer = null;
  const hooks = {
    getClips: () => animations,
    playClip(clip, loop) {
      mixer ??= new THREE.AnimationMixer(root);
      const action = mixer.clipAction(clip);
      action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      action.clampWhenFinished = !loop;
      action.play();
    }
  };

  const interactions = bindInteractions({ manifest, rig, nodes, dom: renderer.domElement, hud, hooks });

  // 泼溅层后台加载：渲染循环已启动，DropInViewer 内部管线随之推进
  for (const p of splatReadies) {
    p.then(() => hud.toast('泼溅资产已加载 ✓', 'bottom', 3))
     .catch(e => hud.verifyFailed('泼溅加载失败：' + (e?.message ?? e)));
  }

  window.addEventListener('resize', () => {
    rig.resize(innerWidth, innerHeight);
    renderer.setSize(innerWidth, innerHeight);
    composer.resize(innerWidth, innerHeight);
  });

  hud.ready();
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    // 引擎先算位姿，相机同帧跟随（零滞后）
    if (rapier) {
      const pose = rapier.update(dt, { keys: rig.keys, yaw: rig.yaw });
      if (isWalkRapier) rig.setExternalPose(pose.eye);
    }
    rig.update(dt);
    interactions.update(dt);
    mixer?.update(dt);
    composer.render();
  });
} catch (e) {
  hud.fatal(e);
}
