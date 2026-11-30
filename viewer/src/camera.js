// 相机系统：orbit（OrbitControls）与 walk（拖拽视角 + WASD）
// 键盘移动由 interactions.js 声明的 "move" 交互启用（rig.enableKeyboardMove）
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function createCameraRig(sceneCfg, dom) {
  const cam = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200);
  const c = sceneCfg.camera;
  cam.position.set(...c.spawn.position);
  const lookAt = new THREE.Vector3(...c.spawn.lookAt);

  let controls = null;
  let walk = null;
  const keys = new Set();
  let walkSpeed = 0;            // 0 = 未启用键盘移动
  let tween = null;

  if (c.mode === 'orbit') {
    controls = new OrbitControls(cam, dom);
    controls.target.copy(lookAt);
    if (c.limits) {
      controls.minDistance = c.limits.minDistance;
      controls.maxDistance = c.limits.maxDistance;
    }
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.update();
  } else {
    const dir = new THREE.Vector3().subVectors(lookAt, cam.position);
    const len = dir.length() || 1;
    walk = {
      yaw: Math.atan2(-dir.x, -dir.z),
      pitch: THREE.MathUtils.clamp(Math.asin(dir.y / len), -1.2, 1.2),
      dragging: false, lastX: 0, lastY: 0
    };
    dom.addEventListener('pointerdown', e => { walk.dragging = true; walk.lastX = e.clientX; walk.lastY = e.clientY; });
    window.addEventListener('pointerup', () => { walk.dragging = false; });
    window.addEventListener('pointermove', e => {
      if (!walk.dragging) return;
      walk.yaw -= (e.clientX - walk.lastX) * 0.004;
      walk.pitch = THREE.MathUtils.clamp(walk.pitch - (e.clientY - walk.lastY) * 0.003, -1.2, 1.2);
      walk.lastX = e.clientX; walk.lastY = e.clientY;
    });
  }

  function enableKeyboardMove(speed) { walkSpeed = speed ?? 2.2; }

  function tweenCamera(to, duration = 1.0) {
    const from = cam.position.clone();
    const fromTarget = controls ? controls.target.clone() : null;
    const delta = new THREE.Vector3().subVectors(to, from);
    tween = { from, delta, fromTarget, t: 0, duration: Math.max(0.05, duration) };
    if (controls) controls.enabled = false;
  }

  function update(dt) {
    // 相机缓动优先
    if (tween) {
      tween.t += dt;
      const k = easeInOut(Math.min(1, tween.t / tween.duration));
      cam.position.copy(tween.from).addScaledVector(tween.delta, k);
      if (controls && tween.fromTarget) controls.target.copy(tween.fromTarget).addScaledVector(tween.delta, k);
      if (tween.t >= tween.duration) {
        if (controls) { controls.enabled = true; controls.update(); }
        tween = null;
      }
      return;
    }

    // 键盘移动（orbit 模式连 target 一起平移；walk 模式仅移相机）
    if (walkSpeed > 0 && keys.size) {
      let fz = 0, fx = 0;
      if (keys.has('w')) fz += 1;
      if (keys.has('s')) fz -= 1;
      if (keys.has('d')) fx += 1;
      if (keys.has('a')) fx -= 1;
      const forward = new THREE.Vector3(), right = new THREE.Vector3();
      if (controls) {
        cam.getWorldDirection(forward); forward.y = 0; forward.normalize();
        right.crossVectors(forward, new THREE.Vector3(0, 1, 0));
      } else {
        forward.set(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw));
        right.crossVectors(forward, new THREE.Vector3(0, 1, 0));
      }
      const delta = new THREE.Vector3()
        .addScaledVector(forward, fz * walkSpeed * dt)
        .addScaledVector(right, fx * walkSpeed * dt);
      cam.position.add(delta);
      if (controls) controls.target.add(delta);
    }

    if (controls) controls.update();
    else {
      cam.rotation.set(0, 0, 0);
      cam.rotateY(walk.yaw);
      cam.rotateX(walk.pitch);
    }
  }

  function resize(w, h) { cam.aspect = w / h; cam.updateProjectionMatrix(); }

  return { camera: cam, keys, enableKeyboardMove, tweenCamera, update, resize };
}

const easeInOut = t => t * t * (3 - 2 * t);
