# TreeLife · 一颗种子的一生

基于 [TreeGen Studio / ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree)（`threejs-tree-gen`）的互动扩展：在浏览器里**领养一颗种子，观看它从萌芽到衰老的一生**——四季更替、天气氛围、伴生植物与水岸浮岛场景，亦可导入 Studio 自定义配方继续观看。

上游项目：

- 仓库：[SamG-Coder/ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree)
- 在线工作室：[TreeGen Studio](https://samg-coder.github.io/ProcThreeTree/)
- Three.js 模块：`threejs-tree-gen`

本仓库不替代 Studio，而是在其程序化树木之上，补一层「生命时间轴」体验。

## 功能

- 开局多颗种子可选（含高山 / 水岸等地形标签），图鉴领养
- 自动推进年龄与春夏秋冬氛围（光照、雾、地面、雨雪、秋色）
- 浮岛式地形与湖岸；可导入 TreeGen Studio 的植物 JSON 当作种子
- 基于 `threejs-tree-gen` 的 `growth.age` 模拟整段生命

## 离线单文件

Release 中提供打包好的 `TreeLife.html`（Vite singlefile），用浏览器直接打开即可，无需本地起服务。

校验（与对应 Release 资源一致）：

```text
SHA256  见下方「当前构建」或 Release 说明
```

### 当前构建

| 文件 | 大小 | SHA256 |
| --- | ---: | --- |
| `TreeLife.html` | ~10.6 MB | `66A212EEBF2DBFAEC04BF2D69D96E14DFB22F381150DCDAFFCD4774BAAF88AAE` |

PowerShell 核对：

```powershell
Get-FileHash .\TreeLife.html -Algorithm SHA256
```

## 本地开发

需要 Node.js 22+（或兼容当前 Vite / 依赖的版本）。

```bash
npm install
npm run dev
```

打包离线 HTML：

```bash
npm run build
```

产物在 `dist/index.html`。

## 导入自定义树

1. 打开 [TreeGen Studio](https://samg-coder.github.io/ProcThreeTree/)，调好你的树
2. **Projects → Save JSON**（单棵植物配方，不要用林分配方）
3. 回到 TreeLife，使用导入入口载入该 JSON

## 操作

- 拖拽旋转视角，滚轮缩放
- 暂停 / 继续，调节岁月流速
- 生命走完后可再看一遍或换一颗种子

## 致谢

树木生成与物种配方来自 [SamG-Coder/ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree)。若你主要做建模、导出引擎或场景编辑，请直接使用上游 Studio。
