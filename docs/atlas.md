# 旅迹的地图与演示坐标

## 数据与渲染

[world-atlas 2.0.2](https://github.com/topojson/world-atlas) 提供的两份 TopoJSON 都来自 [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/)。Vite 将 countries-110m.json 打包进应用，另将 countries-50m.json 发布为带内容哈希的同源资源。构建时一并发布[地图依赖许可](../public/atlas-licenses.txt)。

[地球组件](../src/Atlas.tsx) 用 topojson-client 提取陆地和国界，再由 [D3 投影](https://d3js.org/d3-geo/projection) 计算坐标并绘制到 Canvas。拖动和旋转期间使用 1∶1.1 亿的简图，静止后切换到 1∶5000 万的细图。细图读取失败仍可继续使用简图。地图组件不向第三方服务发送坐标。

选中旅行会将正射投影展开为以目的地群中心为原点的等距圆柱投影。系统开启减少动态效果时直接显示结果。目的地顺序决定虚线的连接顺序，线段只表示访问次序。地点缺少坐标时仍保留在地点列表。所有地点均未录入坐标时，地图显示世界概览。

## 演示数据

课程包中的首次运行脚本 `scripts/seed.mjs` 使用虚构的旅行记录与概略坐标，仅供课程演示。布莱埃斯湖和格伦科峡谷的位置分别参考 [DEIMS 湖区位置](https://deims.org/c54a2c21-2079-400d-b169-5e2de8dfdf06) 和 [JNCC 格伦科峡谷资料](https://sac.jncc.gov.uk/site/UK0012959)。京都与河口湖的位置参考[日本气象厅观测点表](https://www.data.jma.go.jp/stats/data/mdrr/normal/2020/doc/kaisetsu.pdf#page=23)，五渔村参考[沿岸采样点资料](https://municipium-images-production.s3-eu-west-1.amazonaws.com/s3/3618/allegati/informazioni-ambientali/altre-informazioni/campionamento-analisi-acque-di-balneazione-anno-2022.pdf#page=45)。坐标与简化边界不适用于导航。

## 浏览器检查

在首页拖动球体，或用 Tab 聚焦后按方向键旋转。Home 键可复位朝向。点击缩放与重置控件后，再选择一趟有坐标的旅行，检查俯冲动画、平面图与目的地列表。窄屏设备可以从旅行列表直接进入工作台。
