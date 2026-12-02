# 08｜RAWGraphs 可执行数据可视化工作台

> 目标：将 06 的规范化 CSV 转换为可复算、可映射、可导出 SVG、可验收的图形资产。工作台在浏览器本地处理上传数据，不将 CSV 上传到服务端。

## 启动方式

在仓库根目录：

~~~bash
cd tools/rawgraphs-workbench
npm install
npm run dev
~~~

打开 Vite 输出的本地地址。无需账号或后端服务。

构建与验证：

~~~bash
npm run check
npm run export:cases
~~~

- npm run check：执行单元测试、案例覆盖验证和生产构建。
- npm run export:cases：用 RAWGraphs Core 在 jsdom 中渲染已登记案例，生成 SVG 到 artifacts/generated；同时运行 SVG 结构和数据验收。
- 生成的 SVG 会写入 SVG metadata，包含 CASE ID、CSV SHA-256、字段映射、图表引擎、边界数据版本、SC-IMG 档案与规则 ID。
- GitHub Actions 会在工作分支推送和 Pull Request 时自动运行测试、构建和 SVG 导出，并上传构建产物。

## 工作流程

~~~text
CSV / TSV
  ↓
解析与字段类型识别
  ↓
数据字典 / 主键 / 缺失值 / 单位检查
  ↓
五类基础逻辑判断 + 17 个表现标签
  ↓
字段映射（RAWGraphs dimensions）
  ↓
聚合、排序、比例、派生字段
  ↓
RAWGraphs Core + 官方 Charts / 自定义 RAWGraphs Chart
  ↓
SVG 渲染
  ↓
SC-IMG 风格规则适配（只改呈现，不改数据）
  ↓
SVG 结构检查 + 数据完整性检查 + 映射检查
  ↓
SVG 下载 / 版本化归档
~~~

## 本次可执行图表

| 图表 | 实现 | 适用逻辑 / 示例 |
|---|---|---|
| Bar chart | RAWGraphs 官方 Charts | 编目、字母表；CASE-0001 / 0003 / 0005 |
| Treemap | RAWGraphs 官方 Charts | 层级；CASE-0004 |
| Sankey diagram | RAWGraphs 官方 Charts | 流程关系网络；CASE-0002 关系表 |
| Ordered stages | 自定义 RAWGraphs Chart Interface | 无时间字段的顺序过程；CASE-0002 |
| State choropleth | 自定义 RAWGraphs Chart Interface + us-atlas | 地理；CASE-0006 |

自定义图表遵循 RAWGraphs Chart Interface：metadata、dimensions、mapData、visualOptions、render。它们仍由 RAWGraphs Core 管理数据映射与渲染流程，不是绕开 RAWGraphs 的静态插图。

## 案例库与五类逻辑覆盖

| CASE | 基础逻辑 | 数据 | 表现标签 | 可执行图表 |
|---|---|---|---|---|
| CASE-0001 | 地理图型 | Fortune 500 都市圈营收 15 行 | 地标型 / 混合型 | 条形比较；缺经纬度时不伪造地图 |
| CASE-0002 | 编年型 | 5 个阶段 + 5 条关系 | 流程图型 | 顺序阶段图 / Sankey |
| CASE-0003 | 编目型 | 51 个州级实体人口 | 比较型 / 单一图表型 | 区域人口汇总条形图 |
| CASE-0004 | 层级型 | Region → Division → State | 层级表现型 | Treemap |
| CASE-0005 | 字母表型 | 51 个州级实体人口 | 文字型列表 / 单一图表型 | 字母序条形索引 |
| CASE-0006 | 地理图型 | FIPS 连接州界 + 2020 人口 | 地标型 / 单一图表型 | 分级设色图 |

## 五类逻辑与 17 标签的关系

五类基础逻辑决定信息关系；17 种表现标签描述市场化呈现方式。两者不是一对一分类。工作台中的 [17 标签交叉矩阵](./五类逻辑与17标签映射矩阵.csv) 标明每种表现形式的候选逻辑、可执行状态、真实案例和缺口。未实现的照片拼贴、解剖插画、视觉简历、手绘与 3D 标签不会被伪称为 RAWGraphs 原生图表。

## 与 06 / 07 / 04 的衔接

- 06 阶段 04 输出规范化 CSV 和数据字典；08 负责导入与字段校验。
- 06 阶段 05 决定叙事字段；08 的映射配置把字段分配给图表语义。
- 04 负责统计计算和视觉通道原则；08 负责执行计算与生成 SVG。
- 07 SC-IMG 负责风格规则；08 的适配层把可执行的风格约束映射到 SVG 样式，并在 metadata 中记录规则 ID。
- 样式迁移不得改写原始数据、映射、统计结果、单位、图例语义或地图连接键。

## 数据安全与来源

RAWGraphs 官方说明数据在浏览器端处理；本工作台也采用本地文件解析，不上传 CSV。公共示例数据随仓库发布，必须查看案例中的来源、时点、字段字典和边界版本。

- https://rawgraphs.io/rawgraphs-core/docs/workflow/
- https://rawgraphs.io/rawgraphs-core/docs/chart-interface/
- https://rawgraphs.github.io/rawgraphs-core/docs/data-parsing/
- [第三方组件说明](./THIRD_PARTY_NOTICES.md)
