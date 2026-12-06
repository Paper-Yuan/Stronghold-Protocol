# `public/client-shared/` — iso 原样搬运，勿手改

> 由 task-9 阶段 1 于 2026-12-06 建立。来源：**isomerpoi/Stronghold-Protocol-Server**（`tmp/iso-server` 快照）。

## 这是什么

`public/js/render-guicheng/**`（规程渲染器）用**绝对路径** `/client-shared/<module>.js` import 这几个模块。
iso 的构建把它的 `shared/` 发布成 `client-shared/`，所以这里只放**渲染器闭包实际用到的那 8 个模块**：

| 模块 | 被谁 import |
| --- | --- |
| `constants.js` | 渲染器多处 |
| `diy.js` | 渲染器 |
| `guichengBench.js` | 渲染器（规程整备区尺寸） |
| `i18n.js` | 渲染器 |
| `protocol.js` | 渲染器 |
| `regions.js` | 渲染器（复合关卡；本仓 19×21 关卡无 `regions` 字段 → `regionsOf()` 恒 `null`） |
| `standIn.js` | 渲染器 |
| `workshop-map.js` | 渲染器 |

## 硬规则

1. **与本仓 `shared/` 无关。** 本仓自己的代码（`server/`、`shared/`、`public/shared/`、`public/js/**` 中除
   `render-guicheng/` 外的部分）**一律不 import 本目录** —— 只读 `public/shared/`。两套并存是有意的：
   规程渲染器跑 iso 的这份，盟约四期跑本仓那份。
2. **勿手改、勿与 `shared/` 互相镜像。** 本目录**不是** `tools/sync-static-web.mjs` 的产物，
   `npm run sync` 不会碰它，也**不要**把它当作 `shared/` 的镜像去同步。
3. **升级时整目录替换。** 要更新就按 iso 的新快照整目录换掉，不要逐文件打补丁 —— 逐文件改会与上游漂移，
   下次替换时丢失。
4. **裁剪只删未跟踪路径。** 任何删除前先 `git ls-files --error-unmatch <path>`：命中即本仓已跟踪文件，
   **一律不删**（2026-12-06 的事故根因就是漏了这一步）。

## 已知差异

- `regions.js` 描述 iso 的 36×55 复合关卡；本仓保持 19×21，`data/stages.json` 的 13 个关卡都没有 `regions`
  字段，因此 `regionsOf()` 恒 `null`、`isCompositeStage()` 恒 `false`。**不要**为此造桩或改数据。
- `constants.js` 的 `TREASURE_ART` 等是 iso 独有导出，本仓 `shared/constants.js` 没有。
