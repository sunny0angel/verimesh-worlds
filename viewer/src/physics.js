// 相机物理：防穿模三件套
//   1. surfaceY          —— 地形跟随（射线取样地表高度）
//   2. moveWithCollision —— 水平移动 + 滑墙（撞墙不卡死，沿切线滑走）
//   3. clampOrbit        —— 轨道拉回（第三人称相机遇障自动拉近）
// 实现：THREE.Raycaster 对 collideable 网格做射线检测。
// 演示规模（<3 万三角形）无 BVH 也够用；大规模场景建议换 three-mesh-bvh。
// userData.noCollide = true 的网格（如雾气带）不参与碰撞。
import * as THREE from 'three';

export function createPhysics({ scene, cfg }) {
  const enabled = !!(cfg && cfg.enabled);
  const radius = cfg?.radius ?? 0.4;        // 相机碰撞半径（米）
  const eyeHeight = cfg?.eyeHeight ?? 1.7;  // walk 模式：眼离地高度
  const stepHeight = cfg?.stepHeight ?? 0.35; // 可直接迈上的最大台阶高
  const groundY = cfg?.groundY ?? 0;        // 无命中时的默认地面（如 GLB 世界无地板）

  const ray = new THREE.Raycaster();
  const collidables = [];
  if (enabled) {
    scene.traverse(o => { if (o.isMesh && !o.userData.noCollide) collidables.push(o); });
  }

  const DOWN = new THREE.Vector3(0, -1, 0);
  const origin = new THREE.Vector3();

  // 某点正下方的地表高度；射线从高处打下，取最高命中，无命中返回 groundY
  function surfaceY(x, z, fromY) {
    ray.set(origin.set(x, fromY, z), DOWN);
    ray.far = fromY + 10;
    let y = groundY;
    for (const h of ray.intersectObjects(collidables, false)) {
      if (h.point.y > y) y = h.point.y;
    }
    return y;
  }

  // 水平移动解析：返回允许的位移（被墙截短 + 沿墙面滑动）
  function moveWithCollision(pos, delta) {
    if (!enabled || collidables.length === 0) return delta.clone();
    const move = new THREE.Vector3(delta.x, 0, delta.z);
    origin.set(pos.x, pos.y + radius * 1.2, pos.z);   // 从"膝盖高度"打射线
    for (let iter = 0; iter < 2; iter++) {
      const dist = move.length();
      if (dist < 1e-6) break;
      const dir = move.clone().normalize();
      ray.set(origin, dir);
      ray.far = radius + dist;
      const hit = ray.intersectObjects(collidables, false)[0];
      if (!hit) break;                                 // 前方无阻挡
      const allowed = Math.max(0, hit.distance - radius);
      if (dist <= allowed) break;                      // 余量足够，直接走
      const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      n.y = 0;
      if (n.lengthSq() < 1e-6) { move.set(0, 0, 0); break; }
      n.normalize();
      const m = dir.multiplyScalar(allowed);
      const into = m.dot(n);
      if (into < 0) m.sub(n.clone().multiplyScalar(into)); // 去掉朝墙分量 → 滑动
      move.copy(m);
    }
    return move;
  }

  // 轨道模式防穿模：
  //   a) 观察点贴合地表（防止 target 钻到山里）
  //   b) 目标→相机射线遇障 → 相机沿视线拉回（第三人称标准做法）
  //   c) 相机离地钳制
  function clampOrbit(cam, target, minDistance) {
    if (!enabled || collidables.length === 0) return;

    // a) target 贴地：从相机上方往下打射线（相机通常在地表之上，射线更可靠）
    const tgtFloor = surfaceY(target.x, target.z, Math.max(cam.position.y, target.y) + 3) + 0.1;
    if (target.y < tgtFloor) target.y = tgtFloor;

    // b) 拉回
    const toCam = new THREE.Vector3().subVectors(cam.position, target);
    const dist = toCam.length();
    if (dist > 1e-4) {
      const dir = toCam.clone().divideScalar(dist);
      ray.set(target, dir);
      ray.far = dist;
      const hit = ray.intersectObjects(collidables, false)[0];
      if (hit && hit.distance < dist - radius * 0.5) {
        const d = Math.max(minDistance, hit.distance - radius * 0.6);
        cam.position.copy(target).addScaledVector(dir, d);
      }
    }

    // c) 相机离地
    const camFloor = surfaceY(cam.position.x, cam.position.z, cam.position.y + 3) + 0.3;
    if (cam.position.y < camFloor) cam.position.y = camFloor;
  }

  return { enabled, radius, eyeHeight, stepHeight, surfaceY, moveWithCollision, clampOrbit };
}
