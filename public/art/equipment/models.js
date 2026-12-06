// [PORT-SHIM] /art/equipment/models.js — 空实现，来源缺失。
//
// 来源：isomerpoi/Stronghold-Protocol-Server（tmp/iso-server 快照）。**iso 自己的 tarball 里也没有这个文件**
// （`art/` 是它的本地客户端素材提取产物，不随仓库发布），所以这里不是「漏搬」，而是上游本身缺失。
//
// 为什么需要它：`public/js/render-guicheng/equipment.js:2` 静态 import 本模块，
//   import { equipmentArt, equipmentModels } from '/art/equipment/models.js';
// 缺文件 → 浏览器 404 → 该模块图整体加载失败 → 规程渲染器起不来。
//
// 语义（照调用方 equipment.js 的用法）：
//   equipmentArt     装备 Spine 资源的 URL 前缀；`equipmentArt + trapId + '/' + stem` 拼出 .skel/.atlas/.png。
//   equipmentModels  trapId → 资源 stem 的表；查不到就 `if (!stem || !this.store) return;`（equipment.js:22）
//                    直接返回，**不画任何东西、不抛错**。
// 因此空表 = 「没有装备模型」，装备只不画 3D 模型，其余表现不受影响 —— 无美术时的正确回退。
//
// 不要在这里补真实数据：装备模型属于 C 阶段素材（需 `tools/local-extract` + 官方客户端包），
// 与 render-guicheng 的其余无美术回退同一口径。

/** 装备 Spine 资源的 URL 前缀（空串：无素材时不会被用到，因为下表为空）。 */
export const equipmentArt = '';

/** trapId → 资源 stem。空表：查不到任何装备模型，调用方在 equipment.js:22 提前返回。 */
export const equipmentModels = Object.freeze({});
