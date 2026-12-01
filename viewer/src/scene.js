// 场景构建：manifest → THREE.Scene
// v0.1：scene.source 单来源（procedural / asset）
// v0.2：scene.layers 多层来源，按序叠加（procedural / asset / splat）
//       splat 层经 @mkkellogg/gaussian-splats-3d DropInViewer 集成，
//       esm.sh ?external=three 保证其内部 three 与本查看器钉定版本为同一实例。
// 哈希校验在 verify.js（渲染前不依赖 URL 信任）。
import * as THREE from 'three';
import { resolveUrl } from './manifest.js';

const GS3D_URL = '@mkkellogg/gaussian-splats-3d';   // 自托管（vendor/），importmap 钉定 three 实例

// —— 确定性随机（mulberry32）——
function mulberry32(seed) {
  let t = seed >>> 0;
  return function () {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// —— 确定性值噪声（置换表来自种子随机数，可复现）——
function makeValueNoise(rand) {
  const perm = new Uint8Array(512);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const GX = [1, -1, 0, 0, 0.7071, -0.7071, 0.7071, -0.7071];
  const GY = [0, 0, 1, -1, 0.7071, 0.7071, -0.7071, -0.7071];
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const g = (ix, iy, dx, dy) => {
      const k = perm[perm[ix & 255] + (iy & 255)] & 7;
      return GX[k] * dx + GY[k] * dy;
    };
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = g(X, Y, xf, yf) * (1 - u) + g(X + 1, Y, xf - 1, yf) * u;
    const b = g(X, Y + 1, xf, yf - 1) * (1 - u) + g(X + 1, Y + 1, xf - 1, yf - 1) * u;
    return a * (1 - v) + b * v;
  };
}

function fbm(noise, x, y, octaves = 4) {
  let amp = 0.5, freq = 1, sum = 0;
  for (let i = 0; i < octaves; i++) { sum += amp * noise(x * freq, y * freq); freq *= 2; amp *= 0.5; }
  return sum;
}

// —— 生成器注册表（新增生成器：此处登记 + shared/schema.js 白名单同步）——
const GENERATOR_IMPL = { 'ink-landscape': buildInkLandscape };

function buildInkLandscape(seed, params, nodes) {
  const rand = mulberry32(seed >>> 0);
  const noise = makeValueNoise(rand);
  const group = new THREE.Group();
  group.name = 'ink-landscape';

  // 地面
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshBasicMaterial({ color: 0xe7dfcd })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.name = 'ground';
  group.add(ground);

  // 层叠山脊：i=0 最近（最高、最深色，可交互名 "mountain"）
  const ridges = Math.min(Math.max(params.ridges ?? 3, 1), 6);
  const palette = ['#6c6862', '#847f75', '#9c968a', '#b3aea0', '#c9c4b6', '#dedacf'];
  const paper = new THREE.Color('#efeadf');
  for (let i = 0; i < ridges; i++) {
    const geo = new THREE.PlaneGeometry(90, 14, 140, 30);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const baseZ = -(4.5 + i * 4.2);
    const amp = 0.9 + (ridges - 1 - i) * 1.15;
    const cLow = new THREE.Color(palette[Math.min(ridges - 1 - i, palette.length - 1)]);
    const cHigh = cLow.clone().lerp(paper, 0.55);
    const colors = new Float32Array(pos.count * 3);
    const tmp = new THREE.Color();
    for (let vi = 0; vi < pos.count; vi++) {
      const x = pos.getX(vi), z = pos.getZ(vi);
      const n = fbm(noise, x * 0.05 + i * 7.3, (z + baseZ) * 0.16 + i * 3.1, 4);
      const h = amp * (0.12 + 0.88 * Math.pow(Math.max(0, 1 - Math.abs(n) * 1.8), 1.6));
      pos.setY(vi, h);
      const t = Math.min(1, h / (amp * 1.05));
      tmp.copy(cLow).lerp(cHigh, t);
      colors[vi * 3] = tmp.r; colors[vi * 3 + 1] = tmp.g; colors[vi * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }));
    mesh.position.set(0, 0, baseZ);
    mesh.name = i === 0 ? 'mountain' : `ridge-${i}`;
    group.add(mesh);
  }

  // 雾气带：装饰，不参与碰撞
  for (let i = 0; i < ridges - 1; i++) {
    const mist = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 2.2),
      new THREE.MeshBasicMaterial({ color: 0xf4efe4, transparent: true, opacity: 0.55, depthWrite: false })
    );
    mist.rotation.x = -Math.PI / 2;
    mist.position.set(0, 0.55, -(6.6 + i * 4.2));
    mist.name = `mist-${i}`;
    mist.userData.noCollide = true;
    group.add(mist);
  }

  // 印章 + 印文（点击出字）
  const seal = new THREE.Group();
  seal.name = 'seal';
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.75, 0.32),
    new THREE.MeshBasicMaterial({ color: 0xb73a2e })
  );
  body.position.y = 0.375;
  seal.add(body);
  const sealText = makeSealSprite(params.sealText ?? '行路有光');
  sealText.name = 'seal-text';
  sealText.position.y = 1.7;
  sealText.visible = false;
  seal.add(sealText);
  seal.position.set(2.1, 0, 2.2);
  seal.rotation.y = -0.35;
  group.add(seal);

  nodes.set('ground', ground);
  nodes.set('mountain', group.children.find(o => o.name === 'mountain'));
  nodes.set('seal', seal);
  nodes.set('seal-text', sealText);
  return group;
}

// 传统印章读序：右列自上而下 → 左列自上而下
function makeSealSprite(text) {
  const chars = [...text].slice(0, 4);
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#b73a2e';
  roundRect(ctx, 10, 10, size - 20, size - 20, 20); ctx.fill();
  ctx.fillStyle = '#f4efe4';
  ctx.font = '700 84px "Songti SC", "Noto Serif SC", serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const cells = [[0.72, 0.30], [0.72, 0.70], [0.28, 0.30], [0.28, 0.70]];
  chars.forEach((ch, i) => ctx.fillText(ch, size * cells[i][0], size * cells[i][1] + 6));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false }));
  sprite.scale.set(0.95, 0.95, 0.95);
  return sprite;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function applyEnvironment(scene, env) {
  scene.background = new THREE.Color(env.background);
  scene.fog = new THREE.Fog(new THREE.Color(env.fog.color), env.fog.near, env.fog.far);
  const hemi = new THREE.HemisphereLight(0xffffff, 0xb0a894, env.lighting.intensity * 1.1);
  const dir = new THREE.DirectionalLight(0xffffff, env.lighting.intensity * 0.7);
  dir.position.set(3, 6, 4);
  scene.add(hemi, dir);
}

// 单层构建 → { object3d, animations }
async function buildLayer(src, baseDir, nodes) {
  if (src.kind === 'procedural') {
    const impl = GENERATOR_IMPL[src.generator];
    if (!impl) throw new Error(`查看器未实现生成器 "${src.generator}"（fail-closed，不降级）`);
    return { object3d: impl(src.seed, src.params ?? {}, nodes), animations: [] };
  }
  if (src.kind === 'asset') {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader().loadAsync(resolveUrl(baseDir, src.fallbackUrl));
    gltf.scene.traverse(o => { if (o.name) nodes.set(o.name, o); });
    return { object3d: gltf.scene, animations: gltf.animations ?? [] };
  }
  if (src.kind === 'splat') {
    const GS3D = await import(GS3D_URL);
    const dropIn = new GS3D.DropInViewer({ gpuAcceleratedSort: false, sharedMemoryForWorkers: false });
    dropIn.userData.noCollide = true;    // 泼溅网格不参与射线碰撞（碰撞走 layers[].collider）
    // 关键：不 await。DropInViewer 的内部管线由渲染循环驱动
    //（onBeforeRender → viewer.update），若在进渲染循环前 await 会死锁：
    // 它在等渲染，渲染在等它 → 加载屏永不消失。
    const ready = dropIn.addSplatScene(resolveUrl(baseDir, src.fallbackUrl), {
      showLoadingUI: false,
      progressiveBuild: false,
      format: GS3D.SceneFormat.Splat     // 数字枚举！字符串会绕过格式检测导致 "File format not supported"
    });
    return { object3d: dropIn, animations: [], splatReady: ready };
  }
  throw new Error(`未知场景来源 kind: ${src.kind}`);
}

export async function buildScene(manifest, baseDir) {
  const scene = new THREE.Scene();
  const nodes = new Map();
  const sources = Array.isArray(manifest.scene.layers) ? manifest.scene.layers : [manifest.scene.source];
  let root = null, animations = [];
  const splatReadies = [];

  for (const src of sources) {
    const layer = await buildLayer(src, baseDir, nodes);
    scene.add(layer.object3d);
    if (layer.splatReady) splatReadies.push(layer.splatReady);
    if (src.kind === 'asset') { root = layer.object3d; animations = layer.animations; }
    else if (!root) root = layer.object3d;
  }

  applyEnvironment(scene, manifest.scene.environment);
  return { scene, nodes, root, animations, splatReadies };
}
