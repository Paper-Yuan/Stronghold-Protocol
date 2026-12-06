# 团队协作规则（2026-12-06 起）

## 一句话

**不要同时做交叉改动**；跨作用域的需求**直接找该文件的 owner 反馈**（send_message 给对应队员），只有「产品/口径/冲突/需要 Lead 汇总」的事才交给 Lead 决策。

## 角色与写作用域

| 队员 | 模型 | 写作用域 | 不能碰 |
| --- | --- | --- | --- |
| **lead** | deepseek-v4.1-flash | git（add/commit/branch）、`shared/versions.js`、文档、`handoff/`、`sync-static-web` 镜像、最终验收 | 不写业务实现 |
| **frontend（M4）** | tihu/minimax-m4 | `public/js`（含 `render-guicheng`、`client-shared`、`ui/fieldHost.js`）、`public/css`（除 skins）、`public/i18n`、`public/index.html`、`public/dev`、`test/ui`（除 skins 测试）、`test/client-static.test.js` | `server/`、`shared/`、`data/`、`public/css/screens/crimson-troupe.css`、`public/js/ui/skins.js` |
| **integration** | tihu/deepseek-v4.1-flash | `server/sim`（除 playsets 在改的）、`server/match`（除 `gamedata.js`）、`shared/`（除 `versions.js`）、`test/`（除 `test/ui`、`test/client-static`） | `public/`、`data/` 手改、`server/lobby.js`、`tools/build-data.mjs`、`server/match/gamedata.js` |
| **playsets** | tihu/glm-5.4 | `server/match/gamedata.js`、`server/lobby.js`、`server/sim/content`（玩法相关）、`tools/build-data.mjs`、`data/versions/act3*`（脚本生成）、`test/content` 数据测试 | `public/`、`shared/versions.js` |
| **skin** | tihu/minimax-m4 | `public/css/screens/crimson-troupe.css`、`public/css` 中皮肤 token、`public/js/ui/skins.js`、`public/i18n` 皮肤文案、`test/ui/skins*.test.js` | 其余 `public/js`、`server/`、`shared/`、`data/` |
| **iso / glm** | tihu/glm-5.4 | **只读**：复审/审计报告写 `handoff/repo-isomerpoi/` | 不改任何源码 |

## 共享文件（一次只能一个人动）

`server/match/gamedata.js`、`server/lobby.js`、`tools/build-data.mjs`、`data/versions/act3*`、`public/js/ui/fieldHost.js`、`public/css/screens/crimson-troupe.css`、`public/js/ui/skins.js`。

规则：
1. 动手前先在共享任务板留言（或直接消息 owner）说明「我要改 X，预计到什么时候」。
2. **同一文件同一时间只允许一个 owner 改**；另一人需要时写清需求交给 owner 实现，或等 owner 报完成。
3. `shared/` 改动后由 Lead 跑 `sync-static-web`；队员不要自己改 `public/shared`、`public/sim`、`public/data`。

## 反馈链（不要什么都交给 Lead）

- **直接找 owner**：需要别人作用域里的一两处改动 → `send_message` 给对方，附文件:行、期望行为、验收方式；对方完成后回你。
- **找 Lead 的四种情况**：① 产品/口径决策（业主偏好、默认值、版本号）② 跨作用域冲突（两人都要改同一文件）③ 需要汇总（多方结论合并、发版/提交）④ 你自己拿不准且影响面大。
- 汇报格式保持：改了什么 / 为什么 / 跑了什么（# pass-# fail）/ 遗留与需要谁配合。

## Git 与验收

- **只有 Lead 跑 git 写操作**；队员禁止 `add/commit/checkout/merge`。
- Lead 按任务边界分批提交，避免把在途文件混进别的任务。
- 合并前 Lead 跑门禁：`check-imports`、`golden`、`docs`、`i18n --delta`、`ci-shards`、相关定向测试。
