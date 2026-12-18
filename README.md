# TreeLife · 一颗种子的一生

[![在线预览](https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E9%A2%84%E8%A7%88-nianxi.github.io-2F6F4E?style=for-the-badge)](https://nianxi.github.io/treeGenLife/)
[![下载 TreeLife.html](https://img.shields.io/badge/%E4%B8%8B%E8%BD%BD-TreeLife.html-1F6FEB?style=for-the-badge)](https://github.com/nianxi/treeGenLife/releases/latest/download/TreeLife.html)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](LICENSE)

## 效果预览

<p align="center">
  <img src="docs/demo.gif" alt="TreeLife 效果预览" height="400" />
</p>

基于上游仓库 [SamG-Coder/ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree) 的互动扩展：在浏览器里**领养一颗种子，观看它从萌芽到衰老的一生**——四季更替、天气氛围、伴生植物与水岸浮岛场景，亦可导入自定义植物配方继续观看。

## 功能

- 开局多颗种子可选（含高山 / 水岸等地形标签），图鉴领养
- 自动推进年龄与春夏秋冬氛围（光照、雾、地面、雨雪、秋色）
- 浮岛式地形与湖岸；可导入上游项目导出的植物 JSON 当作种子
- 程序化树木生长贯穿整段生命时间轴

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

1. 在上游项目中调好植物并导出单棵配方 JSON
2. 回到 TreeLife，使用导入入口载入

## 操作

- 拖拽旋转视角，滚轮缩放
- 暂停 / 继续，调节岁月流速
- 生命走完后可再看一遍或换一颗种子

## 致谢

树木生成能力来自 [SamG-Coder/ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree)。

## License

[MIT](LICENSE)
