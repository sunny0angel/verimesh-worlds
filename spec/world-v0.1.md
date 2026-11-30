# VeriMesh World Manifest — 规范 v0.1

> 状态：草案（Draft）· 日期：2026-12-01
>
> 本规范是 VeriMesh 协议（见 `verimesh/PROTOCOL.md`，Layer 1 内容标准）的 **3D 扩展**：
> 新增内容类型 `VeriMeshWorld`，不改动 VeriMesh 既有各层。
> 参考实现见本仓库 `viewer/`。

## 1. 目标与非目标

**目标**

- 一个世界 = 一份 manifest（JSON）+ 若干内容寻址的资产
- 任何设备用参考查看器即可**再现**同一场景（语义级一致：几何、交互、文本）
- 完整性可机器校验（SHA-256 内容哈希）；被篡改的资产拒绝渲染
- 零信任分发：不依赖中心服务器，任何静态托管皆可承载

**非目标（v0.1 明确不做）**

- 多人实时在场（v0.2，WebRTC 小房间 ≤16 人；本规范为在场心跳预留字段位）
- 发布者签名强制（`publisher` 字段已预留，v0.2 起必填并验签）
- 聚合器索引与发现（VeriMesh Layer 3/5 的既有职责，未来复用）

## 2. Manifest 结构

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `type` | string | ✅ | 恒为 `"VeriMeshWorld"` |
| `protocolVersion` | string | ✅ | 恒为 `"0.1"` |
| `id` | string | ✅ | 世界唯一标识，建议 `vmw:<slug>@<版本>` |
| `title` | string | ✅ | 展示名 |
| `description` / `locale` | string / string[] | ⬜ | 说明与语言 |
| `scene.source` | object | ✅ | 场景来源，`kind: "procedural"` 或 `"asset"` |
| `scene.environment` | object | ✅ | `background`(#RRGGBB)、`fog{color,near,far}`、`lighting{preset,intensity}` |
| `scene.camera` | object | ✅ | `mode: orbit\|walk`、`spawn{position,lookAt}`、可选 `limits{minDistance,maxDistance}` |
| `scene.physics` | object | ⬜ | `enabled`、`engine`(builtin\|rapier, v0.2)、`gravity`([x,y,z], v0.2)、`radius`(0~2)、`eyeHeight`(0.5~3)、`stepHeight`(0~1)、`groundY` |
| `player` | object | ⬜ (v0.2) | 角色参数：`eyeHeight`、`walkSpeed`、`jumpSpeed`——engine:rapier 时生效 |
| `props[]` | object | ⬜ (v0.2) | 动态刚体道具：`shape: box\|sphere`、`size`/`radius`、`position`、`mass`、`color?`、`name?`（≤32 个，仅 engine:rapier） |
| `scene.render` | object | ✅ | `style: ink\|standard`、`postprocessing[]`、`pinnedRenderer{engine,version}` |
| `interactions[]` | array | ✅ | 声明式交互（见 §5） |
| `assets[]` | array | ⬜ | 附加资产 `{path, hash, bytes}`，hash 为 `sha256:<64hex>` |
| `moderation` | object | ✅ | 见 §6 |
| `publisher` | object | ⬜（v0.2 必填） | `{siteId, name, sig}` |
| `createdAt` | string | ⬜ | ISO 8601 |

### 2.1 两种场景来源

| kind | 字段 | 证明什么 |
|---|---|---|
| `procedural` | `generator`（白名单内）、`seed`（整数）、`params`（对象） | **零资产可复现**：确定性生成器 + 种子，任何设备算出同一几何 |
| `asset` | `format:"glb"`、`hash`、`fallbackUrl`、可选 `bytes` | **资产可校验**：加载前逐字节比对 SHA-256 |
| `splat`（v0.2） | `hash`、`fallbackUrl`、可选 `collider` | **高斯泼溅资产**：.splat 格式（antimatter15，32B/泼溅），可选解析碰撞体（box/sphere/cylinder） |

### 2.1A 场景分层（v0.2）

`scene.layers[]`（1~8 个，按序叠加渲染）替代单 `scene.source`，元素即上表来源。典型组合：
程序化山水打底 + 泼溅林中层 + GLB 焦点物。`scene.source` 仍被完整支持（等价于单层 layers）。

新增生成器 = 在 `shared/schema.js` 白名单登记 + 提供确定性实现 + 升 `pinnedRenderer.version`。

### 2.2 `pinnedRenderer`

`{ "engine": "three", "version": "0.187.0" }` — 查看器必须按钉定版本加载渲染引擎，保证"同一 manifest → 同一画面"。v0.1 通过 CDN URL 钉版本；完整 SRI 校验列入 v0.2。

## 3. 完整性级别

| 级别 | 含义 | v0.1 状态 |
|---|---|---|
| L0 | 未校验 | — |
| **L1** | 资产 SHA-256 内容哈希逐字节比对 | ✅ 已实现（查看器徽章 + `npm run verify`） |
| L2 | + publisher ed25519 签名验签 | 预留字段 |
| L3 | + 聚合器见证 / 在场心跳背书 | 未来（依赖 Layer 3/5） |

## 4. 再现保证与已知限制

- 几何、布局、交互、文本：**确定性复现**
- 像素级一致**不保证**：不同 GPU/驱动的浮点与抗锯齿差异存在
- 生成器代码升级可能改变输出 → 必须同时升 `pinnedRenderer.version`
- 校验失败时查看器**拒绝渲染并显示原因，绝不降级**

## 5. 交互 DSL（v0.1）

| trigger | action | payload | 行为 |
|---|---|---|---|
| `click` | `showText` | `{text, position?, duration?}` | 浮层显示文本（position: top/center/bottom） |
| `click` | `moveCamera` | `{to:[x,y,z], duration?}` | 相机缓动到目标位 |
| `click` | `playAnimation` | `{clip?, loop?}` | 播放 GLB 动画片段 |
| `hover` | `highlight` | `{}` | 悬停高亮，移出还原 |
| `keyboard` | `move` | `{keys:"wasd", speed}` | WASD/方向键移动 |
| `proximity` | `showText` | `{text, radius}` | 靠近节点时显示文本 |

`target` 取值：`"world"`（全局，如键盘移动）或 `"node:<名称>"`（生成器/GLB 中具名节点）。
新 trigger/action = schema 加枚举 + 查看器实现 handler；**禁止在 manifest 中内联代码**。

## 6. Moderation（审核）

- `rating`: `all | 13+ | 18+`
- `aiReviewed`: bool — 生成/审核流程是否含 AI 环节（透明度声明）
- `reviewers`: 人工复核者列表（可空）
- `policy`: 审核政策文档链接

**边界声明：本规范不适用于面向儿童的内容。** 儿童场景需要集中式强制审核与年龄验证，超出联邦协议的能力边界，详见 VeriMesh 主协议合规章节。

## 7. 错误行为（查看器义务）

1. manifest JSON 解析失败 / schema 校验失败 → 拒绝渲染，显示全部错误
2. 任何资产哈希不匹配 → 拒绝渲染该世界，显示期望/实际哈希
3. 未知 `generator` / 未知交互枚举 → 拒绝渲染（fail-closed，不做静默降级）

## 8. 未决问题

- 抗女巫：`publisher` 信誉机制与聚合器见证
- 在场心跳字段设计（v0.2 多人）
- 资产单文件打包格式（world bundle）与 CDN 复制策略
- `procedural` 生成器的跨实现一致性测试向量

## 9. 变更记录

- **0.1（2026-12-01）**：初版。`procedural`/`asset` 双路径、L1 完整性、交互 DSL v0.1、moderation 字段。
- **0.1 rev.2（2026-12-01）**：新增可选 `scene.physics`（碰撞半径 / 眼高 / 台阶高 / 默认地面）。查看器实现：WASD 滑墙（射线解析 + 沿墙面滑动）、walk 地形跟随与台阶限制、orbit 相机拉回与双端离地钳制。`userData.noCollide` 网格不参与碰撞。向后兼容（纯可选字段）。
- **0.2（2026-12-01）**：游戏级物理 + 高斯泼溅。`scene.layers` 多层来源；`splat` 来源类型（antimatter15 格式）；`physics.engine: "rapier"`（WASM，角色控制器：重力/跳跃/自动跨步/贴地/推动刚体）与 `physics.gravity`；`player` 角色参数；`props` 动态刚体道具；`layers[].collider` 解析碰撞体。`builtin` 引擎与 0.1 manifest 保持完全兼容。
