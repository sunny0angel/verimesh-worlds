// 声明式交互绑定：manifest.interactions → 行为
// fail-closed：未知 action 抛错（schema 已挡在前面，这里是双保险）
import * as THREE from 'three';

export function bindInteractions({ manifest, rig, nodes, dom, hud, hooks }) {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const inter = manifest.interactions ?? [];
  const meshes = [];

  nodes.forEach((obj, name) => {
    obj.traverse(o => {
      if (o.isMesh) { o.userData.nodeId = o.userData.nodeId ?? name; meshes.push(o); }
    });
  });

  const ofTrigger = t => inter.filter(i => i.trigger === t);
  const targetName = it => it.target.startsWith('node:') ? it.target.slice(5) : null;

  function pick(e) {
    pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointer, rig.camera);
    const hit = raycaster.intersectObjects(meshes, false)[0];
    return hit ? hit.object.userData.nodeId : null;
  }

  // —— click ——
  let downX = 0, downY = 0;
  dom.addEventListener('pointerdown', e => { downX = e.clientX; downY = e.clientY; });
  dom.addEventListener('pointerup', e => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return; // 拖拽不算点击
    const name = pick(e);
    if (!name) return;
    for (const it of ofTrigger('click')) {
      if (targetName(it) === name) run(it);
    }
  });

  // —— hover（highlight）——
  const hoverRules = inter.filter(i => i.trigger === 'hover' && i.action === 'highlight');
  let hovered = null;
  if (hoverRules.length) {
    dom.addEventListener('pointermove', e => {
      const name = pick(e);
      if (name === hovered) return;
      if (hovered) restoreHighlight(hovered);
      hovered = null;
      if (name && hoverRules.some(r => targetName(r) === name)) {
        applyHighlight(name);
        hovered = name;
      }
    });
  }

  // —— keyboard（move）——
  // 键位始终收集：builtin 移动 / Rapier 角色 / 跳跃共用同一按键状态
  const keyMap = {
    KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd',
    ArrowUp: 'w', ArrowLeft: 'a', ArrowDown: 's', ArrowRight: 'd',
    Space: 'jump'
  };
  window.addEventListener('keydown', e => {
    if (e.code === 'Space') e.preventDefault();
    const k = keyMap[e.code]; if (k) rig.keys.add(k);
  });
  window.addEventListener('keyup', e => { const k = keyMap[e.code]; if (k) rig.keys.delete(k); });
  // builtin 引擎的移动速度由 "move" 交互声明；rapier 引擎使用 player.walkSpeed
  for (const it of ofTrigger('keyboard')) {
    if (it.action !== 'move') continue;
    rig.enableKeyboardMove(it.payload.speed ?? 2.2);
    break;
  }

  // —— proximity（showText）——
  const proxRules = inter.filter(i => i.trigger === 'proximity' && i.action === 'showText')
    .map(r => ({ rule: r, node: nodes.get(targetName(r)), inside: false }));

  function run(it) {
    const p = it.payload ?? {};
    switch (it.action) {
      case 'showText':
        hud.toast(p.text ?? '', p.position ?? 'center', p.duration ?? 4);
        break;
      case 'moveCamera':
        rig.tweenCamera(new THREE.Vector3(...p.to), p.duration ?? 1.0);
        break;
      case 'playAnimation': {
        const clips = hooks.getClips();
        if (!clips.length) { hud.toast('该世界未包含动画', 'center', 3); break; }
        const clip = p.clip ? THREE.AnimationClip.findByName(clips, p.clip) : clips[0];
        if (!clip) { hud.toast(`未找到动画片段 "${p.clip}"`, 'center', 3); break; }
        hooks.playClip(clip, p.loop ?? true);
        break;
      }
      default:
        throw new Error(`未实现的交互 action: ${it.action}`);
    }
  }

  function applyHighlight(name) {
    const obj = nodes.get(name);
    obj?.traverse(o => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mat of mats) {
        if (mat.emissive) {
          mat.userData._baseEmissive = mat.emissive.getHex();
          mat.emissive.setHex(0x3a2a1a);
        } else if (mat.color) {
          mat.userData._baseColor = mat.color.getHex();
          mat.color.offsetHSL(0, 0, 0.09);
        }
      }
    });
  }

  function restoreHighlight(name) {
    const obj = nodes.get(name);
    obj?.traverse(o => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mat of mats) {
        if (mat.userData._baseEmissive !== undefined) { mat.emissive.setHex(mat.userData._baseEmissive); delete mat.userData._baseEmissive; }
        else if (mat.userData._baseColor !== undefined) { mat.color.setHex(mat.userData._baseColor); delete mat.userData._baseColor; }
      }
    });
  }

  return {
    update(dt) {
      const camPos = rig.camera.position;
      for (const pr of proxRules) {
        if (!pr.node) continue;
        const d = camPos.distanceTo(pr.node.getWorldPosition(new THREE.Vector3()));
        if (d < (pr.rule.payload.radius ?? 3) && !pr.inside) {
          pr.inside = true;
          hud.toast(pr.rule.payload.text ?? '', 'center', 5);
        } else if (d >= (pr.rule.payload.radius ?? 3) + 1 && pr.inside) {
          pr.inside = false; // 离开后重新武装
        }
      }
    }
  };
}
