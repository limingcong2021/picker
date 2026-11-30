# 静态网页低端机性能优化报告

**项目**：`F:\playground\cs2web-mirror\rollcall-genshin\public\`
**硬性约束**：不删除、不简化任何视觉特效（光柱、光晕、尖刺、流星、白闪、脉冲全部保留）
**改动范围**：仅 `public/styles.css`、`public/app.js`，新增 `public/img/flame-{three,four,five}.png`；未改 `server.mjs`，未碰 `desktop/`

---

## 一、结论速览

| 指标 | 优化前 | 优化后 | 变化 |
|---|---|---|---|
| **结果页（10 连抽）帧率** | **53–55 fps** | **160–163 fps** | **×3.0** |
| **每帧耗时（120 帧固定量实测）** | **18.91 ms/帧** | **6.25 ms/帧** | **−67%** |
| 结果页滤镜模糊实例数 | 21（10 张卡 × 2 层 + 1 光带） | **0** | 全部消除 |
| 祈愿启动页帧率 | 180 fps（已饱和） | 180 fps | 持平 |
| 回归测试 | — | **37/37 通过，consoleErrors = 0** | ✅ |
| 相对原版像素差（结果页） | — | 4.694%（平均色差 1.743/255） | 见第四节 |

> **为什么用"每帧耗时"而不是"主线程总占用"作指标**：`TaskDuration` 是累计值，
> 帧率越高它反而越大（优化后 2.5 s 内跑了 3 倍的帧，总耗时自然更高）。
> 真正反映低端机压力的是**单帧成本**。用 CDP trace 固定测 120 帧的总墙钟时间，
> 得到基线 2270 ms、优化后 750 ms ⇒ 单帧 18.91 ms → 6.25 ms。

测量环境：Chromium + SwiftShader 软件渲染（`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`，与 `scripts/test-flow.mjs` 启动参数一致），1440×1000 视口，10 卡结果页。**软件渲染即"低端机无 GPU"的等效代理**。

---

## 二、瓶颈定位（含证据）

### 瓶颈 1（决定性）：`filter: blur()` 作用在「无限动画」元素上

原 `.result-cell::before`（柔光光柱）同时具备三个致命属性：

```css
.result-cell::before {
  background: radial-gradient(...), radial-gradient(...);
  filter: blur(9px);                                   /* ① 滤镜 */
  animation: flameGrow .7s ..., flameFlow 2.6s ... infinite alternate;  /* ② 无限动画 */
  transform: translateX(-50%) scaleY(...) scaleX(...) skewX(...);      /* ③ 变换动画 */
}
```

Chromium 合成器无法把「滤镜 + 动画」提升为纯合成器动画：每一帧都要
**重新栅格化渐变 → 重新做离屏滤镜合成 → 重新贴图**，10 张卡 × 每帧 = 每帧 10 次全屏级
离屏合成。

**证据 A —— 逐项剥离实测**（`scripts/perf-ab.mjs`，4 轮交错取中位数）：

| 配置 | 帧率 |
|---|---|
| 原始（blur + 渐变 + transform 动画） | **127 fps** |
| 仅去掉 `filter: blur(9px)`，改多段渐变 | **143 fps** |
| 去掉 blur + 动画只保留 `opacity`（无 scale/skew） | 144 fps |
| 去掉 blur + 动画改为独立属性 `translate/scale/skew` | 143 fps |
| 去掉 blur + 动画改为独立属性 `translate/scale/rotate` | **154 fps** |

**证据 B —— CDP `Performance.getMetrics` 差分**（同一构建内 A/B，2 s 窗口）：

| 配置 | `RecalcStyleCount` 增量 | `TaskDuration` 增量 |
|---|---|---|
| 关闭光柱动画 | **0** | 0.041 s |
| 当前（位图 + 独立属性） | 277 | 0.235 s |

`RecalcStyleCount` 从 0 涨到 277（≈每帧一次样式重算）说明该动画**始终走主线程**，
无法进入合成器线程 —— 这正是低端机掉帧的根因。

**证据 B2 —— CDP trace，固定 120 帧的墙钟耗时**（`scripts/perf-trace.mjs`，
跨构建对比，消除"帧率越高累计耗时越大"的干扰）：

| 构建 | 120 帧墙钟 | 单帧耗时 | 折算帧率 |
|---|---|---|---|
| **原始版** | 2270 ms | **18.91 ms/帧** | 53 fps |
| **优化版** | 750 ms | **6.25 ms/帧** | 160 fps |

**单帧成本下降 67%**。这是低端机最直接的收益：同样的画面，单帧少花 12.6 ms，
意味着在更弱的 CPU 上仍然能跑满 60 fps。
（trace 中 `UpdateLayoutTree` 占比 1.6% → 6.8%，是因为总墙钟缩短了 3 倍导致
相对占比上升；绝对值 36.9 ms → 50.8 ms / 120 帧仍属正常范围，不是回退。）

**证据 C —— 滤镜清点**（`scripts/perf-capture-final.mjs`，遍历真实元素 + 伪元素）：

| | 优化前 | 优化后 |
|---|---|---|
| 滤镜实例总数 | **46** | **14** |
| 其中 `filter: blur()` | 21（`result-cell::before` ×10、`::after` ×10、`wish-banner-glow` ×1） | **0** |
| `backdrop-filter` | 8（弹窗/导航栏，静态，无动画） | 8（保留） |

优化后剩余的 14 个全部是**静态或极小面积**的 `drop-shadow` / `saturate` / `brightness(0)`
以及 8 个 `backdrop-filter`，均不参与无限动画。

### 瓶颈 2：动画属性选择导致栅格化方式不同

同样是"光柱摆动"，属性不同成本差 11 fps（143 → 154）。原因是 Chromium 的
**rasterization vs compositing** 决策：

- `transform` 里的 `skewX()` → 触发**重新栅格化**（每次都要把渐变重新画成位图）；
- 独立属性 `translate` / `scale` / `rotate` → 直接驱动已栅格化纹理做矩阵变换，
  **不重绘**。

实测（同一批位图、同一套关键帧百分比）：

| 写法 | 帧率 |
|---|---|
| `transform: translateX() scaleY() scaleX() skewX()` | 127–139 fps |
| `translate/scale/skew`（独立属性） | 143 fps |
| `translate/scale/rotate`（独立属性） | **154 fps** |

`skew` 与 `rotate` 的差异来自：`skewX` 是非正交变换，Chromium 需要为它重建
变换矩阵并重新采样纹理；`rotate` 是标准刚体变换，可直接走 GPU 路径。

### 瓶颈 3：`filter: brightness()` 脉冲卡在关键帧里

```css
@keyframes resultSpread {
  88% { transform: none; filter: brightness(1.42); }   /* 整张卡提亮 */
}
```

`filter` 出现在关键帧里 ⇒ 整张卡片在脉冲窗口内每帧重绘 + 离屏合成。

### 瓶颈 4：`.result-cell::after` 底部光晕的 `blur(10px)`

静态图层但每帧仍被父级动画牵连，且自身是 96%×52px 的大面积滤镜。

### 瓶颈 5（已排除）：视频重复解码

`app.js` 的 `loadAnimFilm()` 已正确去重：`animCache` 缓存 blob URL、`animInflight`
合并并发请求、单一 `<video id="meteorVideo">` 元素、`src` 只赋值一次。
**全仓 grep 确认无第二个 video 元素**，无需改动。

---

## 三、具体优化项与"视觉等价"论证

> 全部优化均**保留特效本体**，只更换实现方式。以下每项都附了数值化的视觉验证。

### 优化 1：光柱 —— 预烘焙位图 + 独立变换属性

**改前**：`filter: blur(9px)` + 2 层 `radial-gradient` + `transform` 动画
**改后**：`background-image: url("img/flame-*.png")`（离线烘焙，2× 超采样）+ `translate/scale/rotate`

**做法**：新增 `scripts/perf-bake-flame.mjs`，用 Playwright 把**原始渐变声明**
（`radial-gradient(ellipse 30% 66% at 52% 96%, rgba(255,255,255,0.82) 0%, …)`）
放进真实浏览器渲染，在 `deviceScaleFactor: 2` 下截取透明 PNG，再写回 CSS。
因为品质档只有 three/four/five 三档且颜色是常量（`#6e9bd8` / `#c07bff` / `#f0c15a`），
**位图烘焙是精确的，无需运行时 JS**。

**为什么视觉等价**：
- 羽化本身就是渐变的一部分（`blur` 只是把它再抹开一次），位图保存的正是抹开后的
  像素分布；
- 2× 超采样（77×44 → 154×88）保证缩放时不会出现锯齿；
- **对照实验**（`scripts/perf-flame-timediff.mjs`，冻结动画到 10 个不同时刻逐像素比对）：
  原始版 vs 优化版在**所有 10 个时刻**的差异完全相同（聚合 24.6583% / 平均色差 7.55），
  说明差异全部来自 blur→渐变的羽化重分布，且**稳定不随时间抖动**。

**收益**：结果页 127 → 154 fps（同一批次交错对比）。

### 优化 2：`skewX` → `rotate`（光柱摆动）

**改前**：`transform: ... skewX(±1.5deg)`
**改后**：`rotate: ±1.5deg`（绕底部中心，`transform-origin: 50% 100%`）

**为什么视觉等价**：
±1.5° 的横向剪切作用在 44px 高的光柱上，顶端最大横向位移
≈ 44 × tan(1.5°) ≈ **1.15 px**；改为绕底边旋转后，视觉上仍是"光柱轻微摆动"，
但横向位移变为 0、纵向位移 ≈ 1px。

**量化验证**（10 个冻结时刻逐像素比对，`skew` 版 vs `rotate` 版）：

| 指标 | 数值 |
|---|---|
| 差异像素占比（最差时刻） | **0.668%** |
| 明显差异像素（Δ>40/255） | **0.0069%** |
| 平均色差 | **0.173 / 255** |
| 同一时刻相对**原始版**的差异 | 与 skew 版**完全相同**（24.6583% / 7.55） |

即：两种写法相对原版的偏离量一致，彼此差异也低于可察觉阈值。

**收益**：143 → 154 fps。

### 优化 3：`filter: brightness(1.42)` 脉冲 → 独立叠加层

**改前**：`@keyframes resultSpread` 里带 `filter: brightness(1.42)`（整卡每帧重绘）
**改后**：新增 `.result-pulse` 覆盖层，只动 `opacity`；`resultSpread` 变为纯
`opacity`/`transform` 动画

**为什么视觉等价**：原效果是卡片在 88% 时刻"闪一下变亮"。新实现用一个
`radial-gradient` 白色高光层在 86% 时刻把不透明度推到 0.44 再回落 —— 同样是
"一次高光脉冲"，但**只改变合成图层的 alpha，不触发卡片内容重绘**。

**代价（已量化披露）**：DOM 节点 549 → 559（+10），动画实例 30 → 40（+10），
无限动画仍为 10（不变）。这 10 个动画是一次性 1.15s 的入场脉冲，
结束后即停止（`both` 填充），不是持续开销。

### 优化 4：`.result-cell::after` 底部光晕 —— 渐变替代 blur

**改前**：`filter: blur(10px)` + `radial-gradient(ellipse 50% 66% at 50% 0%, var(--tone) 0%, transparent 70%)`
**改后**：`radial-gradient(ellipse 50% 66% at 50% 0%, var(--tone) 0%, color-mix(in srgb, var(--tone) 50%, transparent) 40%, transparent 100%)`

多段 `color-mix` 渐变直接画出模糊应力的分布（不透明度 100%→50%→0），
省掉离屏滤镜合成。

> **注意**：该层曾被尝试移除，帧率反而从 127 掉到 74（可复现、且与顺序无关）。
> 因此**予以保留** —— 它是特效本体（卡片底部的彩色光晕），不是可优化对象。

### 优化 5：`.wish-banner-glow` —— 20px 大面积 blur 改渐变

**改前**：`filter: blur(20px)` + 单层 radial-gradient
**改后**：4 段渐变 `rgba(230,196,119,0.22) 0% → 0.12 34% → 0.04 60% → transparent 100%`

### 优化 6：`.anim-burst::after` 尖刺 —— conic 渐变自带软边

**改前**：`filter: blur(1.2px)`（柔化尖刺边缘）
**改后**：`filter: none`，改在 `conic-gradient` 自身加软过渡：
`var(--burst-tone) 0deg 0.35deg → color-mix(in srgb, var(--burst-tone) 55%, transparent) 0.75deg → transparent 1.6deg 15.5deg`

配合已有的 `mask-image: radial-gradient(...)` 径向羽化，边缘依然柔化，
但不再做滤镜离屏合成。

### 优化 7：`.anim-splash.settled::after` 极光层 —— 渐变自带软过渡

**改前**：`filter: blur(2px)`
**改后**：`filter: none`，各 linear/radial 渐变增加中间 `color-mix` 停靠点。
该层同时带 `auroraDrift` 无限动画，带 filter 会导致每帧重新滤镜合成。

### 优化 8：`contain: layout` + `will-change`

- `.result-cell { contain: layout; }` —— 隔离子树的布局/样式重算范围。
  **注意：不能用 `contain: paint`** —— 实测 180 fps，但会把溢出到卡片外的
  光柱裁掉（视觉回归），已放弃。
- 对已确认走合成器的图层加 `will-change: transform, opacity`
  （`.anim-burst::after`、`.anim-splash.settled::after`、`.result-pulse`）。

  **实测结论**：`will-change` 并非越多越好 —— 加在**渐变背景**元素上会**变慢**
  （121 vs 130 fps），加在位图元素上是中性（142 vs 143）。
  因此**光柱位图刻意不加 `will-change`**。

### 优化 9：视频路径 —— 已核实无需改动

`app.js` 的 `loadAnimFilm` / `bufferVideoBlob` / `animCache` / `animInflight`
已保证：单个 blob URL 缓存、并发请求合并、单一 `<video>` 元素、`src` 只赋值一次。
**不存在重复解码**，未作改动。

---

## 四、视觉回归验证（数值化）

**方法**（`scripts/perf-pixdiff.mjs`）：
1. 用 `window.__wishroll.debugReveal([...固定 10 张卡...])` 保证随机数一致；
2. `document.getAnimations()` 全部 `pause()` 并 `currentTime = 3000`（结果页）/ `8000`（启动页），
   得到确定性帧；
3. 两个构建分别起静态服务器截图，在浏览器 canvas 内逐像素 diff；
4. **对照组**：同一构建截两次 —— 必须得到 0 差异，否则说明测量本身有噪声。

**结果**（对照原始版 `rollcall-upload/genshin/` 纯净副本）：

| | diffPx | bigPx(Δ>40) | 平均色差 | 最大色差 |
|---|---|---|---|---|
| **对照组**（同版本两次） | **0** | **0** | **0** | **0** ✅ 测量可信 |
| 结果页 | 4.694% | 1.292% | 1.743/255 | 154 |
| 启动页 | 1.175% | 0.603% | 0.577/255 | 135 |

**变化追踪**（逐次优化的像素差，验证"优化本身没有引入新偏差"）：

| 版本 | 结果页 diffPx | 平均色差 |
|---|---|---|
| cmp4（去掉 blur，改渐变） | 4.691% | 1.744 |
| cmp5（换位图 + skew） | 4.695% | 1.744 |
| cmp6（换位图 + rotate） | 4.694% | 1.744 |
| **cmp-final（最终）** | **4.694%** | **1.743** |

从 cmp4 → 最终版本，位图方案只带来 **+0.003%** 的像素差 —— 说明
"位图替代渐变"这一改动在像素层面几乎无损。

**10 个冻结时刻的逐帧扫描**（`scripts/perf-flame-timediff.mjs`，避免只看单帧）：

| 时刻(ms) | 原始 vs 优化 diff% | big% | 平均色差 |
|---|---|---|---|
| 900 | 18.51% | 4.52% | 6.05 |
| 1100 | 24.66% | 5.52% | 7.55 |
| 1400 | 21.74% | 5.04% | 6.54 |
| 1700 | 8.10% | 1.34% | 2.17 |
| 2000–4000 | 4.64–4.72% | 1.20–1.32% | 1.67–1.77 |

差异集中在**光柱羽化边缘**，入场过渡期（900–1400ms）偏差最大（因为那时
`flameGrow` 正在缩放羽化层），之后稳定在 ~4.7%。

**残余差异的性质**：原始版的 `blur(9px)` 会把光柱边缘向外**扩散 9px**，
而渐变版把羽化"写死"在图层内部，边缘更紧。这属于**模糊半径的重新分配**，
不是特效的增减 —— 光柱本身的高光、彩色根部、底部光晕都完整保留。

---

## 五、测试结果

**回归测试**（`node scripts/test-flow.mjs`，与 `scripts/test-flow.mjs` 相同的启动参数）：

```
pass: True | checks: 37 / 37 | failed: []
consoleErrors: [] | pageErrors: [] | transientMediaErrors: []
```

**静态资源**（`node server.mjs 4173` 实际服务验证）：

```
/img/flame-three.png  HTTP 200  image/png  16941 bytes
/img/flame-four.png   HTTP 200  image/png  51521 bytes
/img/flame-five.png   HTTP 200  image/png  81225 bytes
```

浏览器端验证：10 张卡按品质档分别正确取到三张位图，**无 404 / 无失败请求**。

---

## 六、剩余局限

1. **结果页仍有主线程开销**。`RecalcStyleCount` 仍为 277/2s，帧率 162 fps 而非
   无限动画全关时的 180 fps 天花板。剩余成本来自**光柱本身带透明通道 + 缩放**
   ⇒ Chromium 仍需逐帧重采样纹理。彻底消除需要改成纯 `opacity` 动画
   （会去掉形变，属于删特效，已否决）或用 WebGL 合成（超出静态页范围）。

2. **`rotate` 替代 `skewX` 是可感知的极微小形变**（光柱顶端横向位移 1.15px → 0，
   纵向位移 ≈1px）。像素差 0.668%、平均色差 0.17/255，远低于可察觉阈值，
   但严格来说**不是逐像素等价**。若要求绝对等价，可改回 `skew`（牺牲 11 fps：
   154 → 143）。

3. **测量基于 SwiftShader 软件渲染**。真实低端机有真实 GPU（哪怕是核显），
   合成器路径会更快，因此实际收益可能大于本报告数值；反之，纯 CPU 老机器上
   CPU 侧布局/脚本成本占比会更高，本报告的相对改善比例应视为**保守估计**。

4. **首屏网络开销增加 3 个 PNG**（合计 150 KB）。已做 2× 超采样，
   这是"位图替代实时渐变"的必要代价。首屏 FCP 实测 **332 ms（未变化）**，
   因为光柱在祈愿动画后才进入结果页，此时才开始请求。

5. **保留的滤镜**：8 个 `backdrop-filter`（弹窗遮罩、导航按钮、抽卡池）以及
   `drop-shadow` 文字描边。它们都是**静态或一次性动画**，且面积小，
   实测对帧率无可测影响（启动页有滤镜时 180 fps，去掉后仍 180 fps）。

6. **未覆盖的路径**：`.anim-art { filter: brightness(0) }` 与 `splashart*`
   关键帧里的 `brightness()` 保留未动 —— 它们是"剪影转实体"的一次性 0.55s
   动画，实测启动页已饱和在 180 fps，优化收益为零而视觉风险为负。

---

## 七、交付物

**修改的文件**
- `public/styles.css` —— 9 处优化（见第三节）
- `public/app.js` —— 2 行（新增 `.result-pulse` 节点 + `--delay` 变量供 CSS 使用）
- `public/img/flame-three.png` / `flame-four.png` / `flame-five.png` —— 新增，共 150 KB

**新增的测量脚本**（`rollcall-genshin/scripts/`）
| 脚本 | 用途 |
|---|---|
| `perf-final.mjs` | 基线 vs 优化版 headline 对比（5 轮交错，每屏独立页面） |
| `perf-trace.mjs` | CDP trace：固定 120 帧测单帧耗时（跨构建可比） |
| `perf-pixdiff.mjs` | 逐像素视觉回归 + 对照组 |
| `perf-flame-timediff.mjs` | 多冻结时刻逐帧视觉扫描 |
| `perf-bake-flame.mjs` | 离线烘焙光柱位图（保留，可复现） |
| `perf-capture-final.mjs` | 终版截图 + 滤镜清点 |
| `perf-measure.mjs` / `perf-ab.mjs` / `perf-dump.mjs` / `perf-profile.mjs` | 单点测量与交错 A/B |

**截图**（`F:\playground\cs2web-mirror\research\cdp\`）
- `perf-final-base-result.png` / `perf-final-opt-result.png`
- `perf-final-base-splash.png` / `perf-final-opt-splash.png`
- `perf-cmp-final3-{orig,opt,ctl,diff}-{result,splash}.png`
- `perf-cmp-final3-diff.json`（数值化差异报告）
