# 局内 UI 皮肤开发与尺寸一致性规范

本文档定义本项目局内 UI 皮肤（如 `crimson-troupe` 傀影与猩红孤钻）的尺寸契约与验收方式，确保切换皮肤**只改变视觉表现，不改变任何功能组件的位置、尺寸、占用空间或交互区域**。

## 1. 分层原则

| 层级 | 职责 | 皮肤能否修改 |
| --- | --- | --- |
| 设备层 | 分辨率、宽高比、安全区、UI 缩放（`--sp-ui`） | 禁止 |
| 布局层 | 组件位置、宽高、排列（`rem` / `--p` / `clamp` / flex / grid） | 禁止 |
| 内容层 | 字号、行高、文字占用空间（`--t`） | 原则上禁止 |
| 交互层 | 点击区域、拖拽区域、层级 | 禁止 |
| 装饰层 | 背景渐变、阴影、纹理、描边颜色、伪元素装饰 | 允许 |
| 动效层 | `opacity` / `transform` / `filter` 装饰动效（受 `prefers-reduced-motion` 约束） | 允许 |

## 2. 作用域与资源纪律

- **显式作用域**：皮肤 CSS 的每一条选择器（含 `@media` 与 `@keyframes` 内层）都必须限定在皮肤根选择器内（例如 `body[data-ui-skin="crimson-troupe"]`），不得写裸 `:root` / `html` / `body`。
- **禁止美术入库**：纯 CSS 皮肤不得出现 `url()`（图片、字体、`data:` SVG），质感统一用渐变、阴影与滤镜实现。
- **不碰全局尺寸根**：不得读取或覆盖 `--sp-ui`、`--t`、`--t-step`，不得新增 `max(<rem>, <px>)` 地板或 `font-size`。

## 3. 装饰写法约定

### 3.1 边框
- **禁止**用 `border: 0` 或新增实体 `border-left/right/top/bottom-width` 改变盒模型尺寸。
- 隐藏已有边框：使用 `border-color: transparent;`（保留原有 1–2px 占位，避免引发相邻容器位移）。
- 新增描边 / 分隔线：使用 `box-shadow: inset 0 0 0 1px var(--sk-line);` 或 `inset 1px 0 0 var(--sk-line)`。

### 3.2 伪元素装饰
- 异形底板、纹理、金属包边优先画在已有定位容器的 `::before` / `::after` 上，并设置 `pointer-events: none;`。
- 若目标元素因公共布局存在负外边距（如 ISO `.funds` 的 `margin-top: calc(-10 * var(--p))`），**不要覆盖真实元素的 `height` / `margin-top`**，而是让伪元素自行对齐视觉边缘（例如 `top: calc(10 * var(--p)); height: calc(175 * var(--p));`）。

### 3.3 动效与低画质降级
- `@keyframes` 仅允许动画化 `opacity`、`transform`、`filter`，落定后不得残留位移。
- 必须提供 `@media (prefers-reduced-motion: reduce)` 关闭皮肤动画与过渡。
- 在 `body[data-ui-quality="low"]` 下仅降级纹理，不得隐藏功能状态。

## 4. 自动化验收

1. **静态检查**（默认 CI）：
   ```bash
   node --test test/ui/crimson-troupe-skin.test.js
   ```
   校验皮肤作用域、无 `url()`、无未登记几何声明、无 `--sp-ui` / `--t` / `font-size` 覆盖。

2. **浏览器几何回归**（需 Chrome，`SP_E2E=1`）：
   ```bash
   SP_E2E=1 node --test test/ui/inmatch-skin-geometry.e2e.test.js
   ```
   在固定 `dev/game-mock.html` 状态下（ISO 与经典两套壳、多档分辨率、核心阶段与弹窗态），原位切换默认皮肤与傀影皮肤，断言每个关键组件：
   - `|ΔX|, |ΔY|, |ΔW|, |ΔH| ≤ 0.5 CSS px`
   - 无新增文本横向溢出（`scrollWidth > clientWidth`）
   - 无非预期组件隐藏
   - 逐场景断言目标元素非空且 `data-ui` 标记与预期（`iso` / `null`）一致

3. **双皮肤并排验收台**：
   启动服务后打开 `/dev/skin-preview.html`，支持默认皮肤与傀影皮肤左右并排对照、一键切换 ISO / 经典界面、阶段/变体联动、组件边界框与差异检测导出。
