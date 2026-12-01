// Rapier 游戏级物理（v0.2）：
//   静态几何 → trimesh；角色 → 运动学刚体 + CharacterController（自动跨步/贴地/推挤）
//   玩家 → 重力 + 跳跃 + WASD；props → 动态刚体（可被推动）
// WASM 经 CDN 动态加载，仅在 manifest 声明 engine:"rapier" 时加载。
import * as THREE from 'three';

const RAPIER_URL = '@dimforge/rapier3d-compat';   // 自托管（vendor/），零外部依赖

export async function createRapierPhysics({ scene, cfg, playerCfg, propsCfg, spawn, rapierModule = null }) {
  const mod = rapierModule ?? await import(RAPIER_URL);
  const RAPIER = mod.default ?? mod;
  await RAPIER.init();

  const gravity = cfg?.gravity ?? [0, -9.81, 0];
  const world = new RAPIER.World({ x: gravity[0], y: gravity[1], z: gravity[2] });

  // —— 静态碰撞体：可碰撞网格 → trimesh（世界空间顶点）——
  scene.updateMatrixWorld(true);
  const collidables = [];
  scene.traverse(o => { if (o.isMesh && !o.userData.noCollide) collidables.push(o); });
  const _v = new THREE.Vector3();
  for (const mesh of collidables) {
    const geo = mesh.geometry;
    const posAttr = geo.attributes.position;
    if (!posAttr) continue;
    const verts = new Float32Array(posAttr.count * 3);
    for (let i = 0; i < posAttr.count; i++) {
      _v.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
      verts[i * 3] = _v.x; verts[i * 3 + 1] = _v.y; verts[i * 3 + 2] = _v.z;
    }
    const indices = geo.index
      ? new Uint32Array(geo.index.array)
      : Uint32Array.from({ length: posAttr.count }, (_, i) => i);
    world.createCollider(RAPIER.ColliderDesc.trimesh(verts, indices));
  }

  // —— 角色：运动学刚体 + 胶囊 + CharacterController ——
  const radius = cfg?.radius ?? 0.35;
  const stepHeight = cfg?.stepHeight ?? 0.35;
  const eyeHeight = playerCfg?.eyeHeight ?? 1.7;
  const walkSpeed = playerCfg?.walkSpeed ?? 2.6;
  const jumpSpeed = playerCfg?.jumpSpeed ?? 4.8;
  const halfH = Math.max(0.05, eyeHeight / 2 - radius);

  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(spawn[0], spawn[1] - eyeHeight + halfH + radius, spawn[2])
  );
  const collider = world.createCollider(RAPIER.ColliderDesc.capsule(halfH, radius), body);
  const controller = world.createCharacterController(0.01);
  controller.enableAutostep(stepHeight, 0.2, true);
  controller.enableSnapToGround(0.5);
  controller.setApplyImpulsesToDynamicBodies(true);

  // —— 动态道具（可推）——
  const props = [];
  for (const p of propsCfg ?? []) {
    let mesh, cdesc;
    if (p.shape === 'box') {
      const [sx, sy, sz] = p.size;
      mesh = new THREE.Mesh(
        new THREE.BoxGeometry(sx, sy, sz),
        new THREE.MeshStandardMaterial({ color: p.color ?? '#565350', roughness: 0.9 })
      );
      cdesc = RAPIER.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2);
    } else {
      const r = p.radius ?? 0.3;
      mesh = new THREE.Mesh(
        new THREE.SphereGeometry(r, 24, 16),
        new THREE.MeshStandardMaterial({ color: p.color ?? '#8a5a1a', roughness: 0.7 })
      );
      cdesc = RAPIER.ColliderDesc.ball(r);
    }
    mesh.position.set(...p.position);
    mesh.name = p.name ?? `prop-${props.length}`;
    mesh.castShadow = false;
    scene.add(mesh);
    const rb = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(...p.position)
        .setLinearDamping(0.4)
        .setAngularDamping(0.6)
    );
    world.createCollider(
      cdesc.setDensity(p.mass ?? 1).setFriction(0.8).setRestitution(0.15),
      rb
    );
    props.push({ mesh, rb });
  }

  // —— 每帧更新：input = { keys: Set<'w'|'a'|'s'|'d'|'jump'>, yaw } ——
  // 返回 { eye: Vector3, grounded: boolean }；eye = 玩家视点
  let vy = 0;
  const eye = new THREE.Vector3();
  const desired = { x: 0, y: 0, z: 0 };

  function update(dt, input) {
    dt = Math.max(1 / 120, Math.min(dt, 1 / 30));
    world.timestep = dt;

    // 输入方向（沿视线 yaw）
    const k = input.keys;
    let mx = 0, mz = 0;
    if (k.has('w')) mz += 1;
    if (k.has('s')) mz -= 1;
    if (k.has('d')) mx += 1;
    if (k.has('a')) mx -= 1;
    const yaw = input.yaw ?? 0;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const rx = -fz, rz = fx;                    // right = forward × up
    let dx = fx * mz + rx * mx;
    let dz = fz * mz + rz * mx;
    const len = Math.hypot(dx, dz);
    if (len > 0) { dx = dx / len * walkSpeed; dz = dz / len * walkSpeed; }

    // 垂直：重力 + 跳跃（grounded 判定来自上一步）
    const grounded = controller.computedGrounded();
    if (grounded) {
      if (vy < 0) vy = 0;
      if (k.has('jump')) vy = jumpSpeed;
    } else {
      vy += gravity[1] * dt;
    }

    desired.x = dx * dt; desired.y = vy * dt; desired.z = dz * dt;
    controller.computeColliderMovement(collider, desired);
    const mv = controller.computedMovement();
    const t = body.translation();
    body.setNextKinematicTranslation({ x: t.x + mv.x, y: t.y + mv.y, z: t.z + mv.z });

    world.step();

    // 落地清零下落速度
    if (controller.computedGrounded() && vy < 0) vy = 0;

    // 同步动态道具
    for (const p of props) {
      const tr = p.rb.translation();
      const rot = p.rb.rotation();
      p.mesh.position.set(tr.x, tr.y, tr.z);
      p.mesh.quaternion.set(rot.x, rot.y, rot.z, rot.w);
    }

    // 视点 = 胶囊顶（feet + eyeHeight）
    const t2 = body.translation();
    eye.set(t2.x, t2.y + halfH + radius, t2.z);
    return { eye, grounded: controller.computedGrounded() };
  }

  return { engine: 'rapier', update, props, world };
}
