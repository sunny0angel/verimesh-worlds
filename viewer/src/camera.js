// 相机系统：orbit（OrbitControls）与 walk（拖拽视角 + WASD）
// 键盘移动由 interactions.js 声明的 "move" 交互启用（rig.enableKeyboardMove）
// 传入 physics 时：WASD 走碰撞解析（滑墙），orbit 每帧做拉回 + 离地钳制
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function createCameraRig(sceneCfg, dom, physics = null) {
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
    if (physics?.enabled) controls.maxPolarAngle = 1.48;  // 禁止钻到地平线以下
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

  // 由 keys 计算本帧期望的水平位移
  function keyboardDelta(dt) {
    if (walkSpeed <= 0 || !keys.size) return null;
    let fz = 0, fx = 0;
    if (keys.has('w')) fz += 1;
    if (keys.has('s')) fz -= 1;
    if (keys.has('d')) fx += 1;
    if (keys.has('a')) fx -= 1;
    if (!fz && !fx) return null;
    const forward = new THREE.Vector3(), right = new THREE.Vector3();
    if (controls) {
      cam.getWorldDirection(forward); forward.y = 0; forward.normalize();
      right.crossVectors(forward, new THREE.Vector3(0, 1, 0));
    } else {
      forward.set(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw));
      right.crossVectors(forward, new THREE.Vector3(0, 1, 0));
    }
    return new THREE.Vector3()
      .addScaledVector(forward, fz * walkSpeed * dt)
      .addScaledVector(right, fx * walkSpeed * dt);
  }

  let externalPose = null;                 // Rapier 角色控制器提供的视点位姿
  function setExternalPose(v) { externalPose = v; }

  function update(dt) {
    // 相机缓动优先（moveCamera 交互）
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

    const kv = keyboardDelta(dt);

    if (controls) {
      // orbit：WASD 同时平移相机与观察点（经碰撞解析）
      if (kv) {
        const mv = physics?.enabled ? physics.moveWithCollision(cam.position, kv) : kv;
        cam.position.add(mv);
        controls.target.add(mv);
      }
      controls.update();
      // 轨道防穿模：拉回 + 双端离地（在 controls.update 之后执行，下一帧生效）
      if (physics?.enabled) physics.clampOrbit(cam, controls.target, controls.minDistance);
    } else {
      // walk：外部位姿优先（Rapier 角色控制器，含重力/跳跃/推挤）
      if (externalPose) {
        cam.position.copy(externalPose);
      } else if (kv) {
        // 内置回退：滑墙 + 地形跟随 + 台阶限制
        if (physics?.enabled) {
          const mv = physics.moveWithCollision(cam.position, kv);
          const prevX = cam.position.x, prevZ = cam.position.z;
          cam.position.add(mv);
          const sy = physics.surfaceY(cam.position.x, cam.position.z, cam.position.y + 2);
          const rise = sy - (cam.position.y - physics.eyeHeight);
          if (rise > physics.stepHeight) {
            cam.position.x = prevX; cam.position.z = prevZ;   // 台阶过高：放弃水平移动
          } else {
            const targetY = sy + physics.eyeHeight;
            cam.position.y += (targetY - cam.position.y) * Math.min(1, dt * 12);
          }
        } else {
          cam.position.add(kv);
        }
      }
      cam.rotation.set(0, 0, 0);
      cam.rotateY(walk.yaw);
      cam.rotateX(walk.pitch);
    }
  }

  function resize(w, h) { cam.aspect = w / h; cam.updateProjectionMatrix(); }

  return {
    camera: cam, keys, enableKeyboardMove, tweenCamera, update, resize, setExternalPose,
    get yaw() { return walk ? walk.yaw : 0; }   // Rapier 移动方向 = 视线朝向
  };
}

const easeInOut = t => t * t * (3 - 2 * t);
