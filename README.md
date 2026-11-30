# VeriMesh Worlds

**v0.1.0 — 可验证、可再现的浏览器 3D 世界**
World Manifest 规范 + 参考查看器（零构建、零依赖、静态托管即可）

> **一份 JSON + 内容寻址的资产 = 任何设备、任何时间，都能复现同一个 3D 交互场景。**
>
> 这是 [VeriMesh 协议](https://github.com/sunny0angel/verimesh) 的 3D 扩展：
> 在 Layer 1 新增内容类型 `VeriMeshWorld`，不改动协议既有各层。
> 规范全文见 [`spec/world-v0.1.md`](spec/world-v0.1.md)。

## 在线体验

GitHub Pages：**https://sunny0angel.github.io/verimesh-worlds/viewer/**

| 世界 | 链接参数 | 证明什么 |
|---|---|---|
| 墨境 · 行路有光 | `?world=../worlds/ink-poem/world.json`（默认） | **零资产 + 游戏物理**：程序化山水，Rapier 角色控制器（重力/跳跃/推动墨石） |
| 朱门 · 鸟居 | `?world=../worlds/glb-demo/world.json` | **GLB + 哈希校验 + builtin 碰撞**：SHA-256 内容寻址，篡改即拒绝渲染；v0.1 兼容样本 |
| 泼墨林 · Splat Grove | `?world=../worlds/splat-demo/world.json` | **高斯泼溅**：程序化 15840 颗泼溅组成水墨树林，落在分层场景中 |

左上角徽章实时显示完整性校验状态（L1 = 资产哈希逐字节比对）。

## 本地运行

```bash
git clone https://github.com/sunny0angel/verimesh-worlds.git
cd verimesh-worlds
python3 -m http.server 8000        # 或 npx serve
# 打开 http://localhost:8000/viewer/
```

> 注意：不能直接双击 index.html（file:// 下 fetch 被浏览器阻止）。

## 命令行校验

```bash
npm run verify      # schema + 资产哈希 + GLB 结构，全绿才通过
npm run hash        # 资产变动后重新计算并回填 manifest
npm run make-glb    # 重新生成演示 GLB（零依赖，手写 GLB 二进制）
```

## 仓库结构

```
verimesh-worlds/
├── spec/world-v0.1.md        # 规范：manifest 结构 / 完整性级别 / 交互 DSL / 审核字段
├── shared/schema.js          # 校验器（浏览器与 CLI 共用同一份逻辑）
├── viewer/                   # 参考查看器（原生 ES modules，无构建步骤）
│   ├── index.html
│   └── src/                  # manifest / verify / scene / camera / interactions / ink / hud
├── worlds/
│   ├── ink-poem/             # 演示世界一：程序化墨境（零资产）
│   └── glb-demo/             # 演示世界二：GLB + 哈希校验
└── scripts/                  # make-glb / hash / verify（Node CLI）
```

## 设计要点

- **fail-closed**：manifest 校验、资产哈希任何一环失败 → 拒绝渲染、显示原因，绝不降级
- **确定性**：`procedural` 世界由 seed + 参数决定，同种子永远同场景；渲染引擎版本经 `pinnedRenderer` 钉死
- **两种场景来源**：`procedural`（零资产）与 `asset`（GLB 哈希寻址）双路径都打通
- **声明式交互**：点击/悬停/键盘/接近 → 出字、移镜头、播动画、高亮，全部数据驱动，manifest 中不允许内联代码
- **审核字段内置**：`moderation{rating, aiReviewed, reviewers, policy}`；本规范不适用于面向儿童的内容（见规范 §6）

## 路线图

- **v0.2**：publisher ed25519 签名验签（L2）、渲染器 SRI 锁定、WebRTC 小房间在场（≤16 人）
- **v0.3**：聚合器索引复用（世界目录接入 VeriMesh Layer 3/5）、在场心跳字段
- **远期**：高斯泼溅资产路径（glTF KHR_gaussian_splatting）、高斯泼溅查看器、Open User Manifest 身份互通

## 变更记录

- **v0.1.0**：规范 + 参考查看器 + 两个演示世界（程序化墨境 / GLB 哈希校验）。
- **v0.1.1**：相机物理碰撞——`scene.physics` 声明式字段；WASD 滑墙、walk 地形跟随与台阶限制、orbit 相机拉回（遇山自动拉近，不再穿模）；雾气等装饰网格可标记 `noCollide`。
- **v0.2.0**：**游戏级物理 + 高斯泼溅**——`scene.layers` 多层来源；`splat` 资产类型（程序化 .splat 生成器）；`physics.engine: "rapier"`（WASM 角色控制器：重力、跳跃、自动跨步、贴地、推动刚体）；`player` / `props` 字段（可推的墨石与圆球）；`layers[].collider` 解析碰撞体。v0.1 manifest 与 builtin 引擎完全兼容。

## 许可

MIT — 见 [LICENSE](LICENSE)
