---
version: alpha
name: 复盘啦
description: A 股趋势研究工作台，面向高密度行情、筛选、回测、训练、权限管理和数据治理工作流，采用明亮蓝色信号、中性明暗表面和可验证的专业后台界面。
typography:
  button-md:
    fontWeight: 500
---

# 复盘啦 设计系统

本文维护跨页面的视觉、交互、布局和配置规则。按任务查[开发导航](AGENTS.md#前端开发与维护导航)，选组件查[复用组件目录](agent-works/configurable-layout-system/component-catalog.md)，实施看[页面模板](agent-works/configurable-layout-system/page-template.md)，验证看[门禁覆盖](agent-works/testing/guide.md#设计规范变更与门禁覆盖)。指标语义、操作目的地及业务文案归所属领域。

| 要决定什么 | 规则 | 实现依据 |
|---|---|---|
| 颜色、字号、间距与对齐 | [色彩](#2-色彩体系与语义角色)、[排版](#3-字体与排版规范)、[同行布局](#同行布局基础规范) | [全局样式](frontend/src/styles/global.css)、[基础表面](frontend/src/layout/themeSurfaces.ts)、[预设](frontend/src/layout/presets.ts) |
| 控件、状态与边界 | [按钮与输入](#按钮与输入)、[表格](#表格与列表)、[四态](#四态反馈总则)、[浮层](#弹窗与抽屉)、[边界](#全组件边界所有权与状态适配) | [设计契约](frontend/scripts/design-contracts.json)登记持有者、受保护样式、状态与精确例外 |
| 页面结构与空间 | [原型](#52-原型清单与决策流程)、[响应式](#8-响应式行为)、[页面索引](#9-页面登记索引) | [原型定义](frontend/src/layout/archetypes.ts)、[页面注册](frontend/src/layout/pageRegistry.ts) |
| 配置归属与保存 | [设置抽屉](#设置抽屉)、[字段治理](#73-组件特性配置治理) | [布局实现](agent-works/configurable-layout-system/frontend-layout.md)串联定义、校验、消费及持久化 |

文件头只保留自动化读取的兼容字段。运行时以共享实现为准。

## 1. 视觉主题与氛围

复盘啦是专业金融研究空间，不是传统后台、营销页或内容站。界面优先支持反复扫描、比较、筛选、回测和配置，以高辨识蓝色信号、中性黑白表面和清晰层级保持明亮、现代的金融科技气质。

核心特征：

- 信息密度偏高，但通过表格内滚、抽屉分段、字段收纳和提示悬浮保持可扫读。
- 默认气质为明亮、清晰的金融科技研究终端；主交互蓝保持鲜明，不通过低饱和暖灰、金棕或泛黄底色营造所谓护眼感。**亮色模式信号文字与实色按钮的常态直接消费预设原色，不额外向黑或白混色；浅底、边框及悬浮/按下反馈按按钮状态矩阵消费共享配方。**金融数据场景允许红绿涨跌色，但不以过度紧凑和控件堆叠表达专业。
- 明暗模式缩略图、外观预览和装饰性状态图形也必须使用冷白、亮蓝、深蓝与中性灰；不得用金黄、棕灰或泛黄色模拟“白天”，避免预览层与真实页面色彩语言脱节。
- 页面首屏直接呈现业务工具，不做大 hero、不做营销式空白、不做卡片堆叠式装饰。
- 所有业务页面通过布局系统组织，页面结构由 schema 和测试约束，不依赖临时 CSS 猜高度。
- 视觉预设只改变白天/夜间语义色、边框、阴影和共享圆角，不改变页面密度、组件行为、slot、原型或业务结构，也不接受任意 CSS。

## 2. 色彩体系与语义角色

颜色以 Element Plus 变量、`global.css` 的 `--chrome-*` / `--page-settings-*` 变量和 `LAYOUT_PRESETS` 为事实源。**金融涨跌色（`--market-up-color` / `--market-down-color`）与状态/评分文本色（`--app-warning-text` / `--app-danger-text` / `--score-high-*` / `--score-mid-*`）唯一事实源是 `LAYOUT_PRESETS` 的 `marketUp` / `marketDown` / `success` / `warning` / `danger` token，由 `useLayoutPreset.applyPreset()` 统一写入，禁止在 `global.css`、页面或组件内平行硬编码第二套色值（含 Element/AntD 默认蓝绿橙红）。**内置视觉只保留 `balanced` 一个稳定 key，对外名称为“澄空蓝”；历史内置项统一迁移到该默认项。“视觉预设”页仍可新增自定义预设，启用项会自动进入外观抽屉并真实驱动语义色、边框、阴影和共享圆角。

精确颜色以 [presets.ts](frontend/src/layout/presets.ts)、[themeSurfaces.ts](frontend/src/layout/themeSurfaces.ts) 和 [global.css](frontend/src/styles/global.css) 为准；角色选择如下：

| 角色 | 使用规则 |
|---|---|
| 主交互色 | 主按钮、当前菜单、可点击强调、选中边框 |
| 页面背景 | 对齐参考原型主区；工作区与登录页统一画布，只受明暗模式控制 |
| 导航背景 | 侧栏、顶栏、工作标签栏及登录品牌区；固定中性表面，不随预设强调色变化 |
| 表面色 | 卡片、表格、输入框、抽屉内容面；与同模式页面背景连续，避免主体区域出现无业务意义的色块断层，不随预设变化 |
| 悬停表面 | 菜单、表格行、轻量按钮 hover |
| 主文字 | 标题、表头、关键字段 |
| 正文文字 | 表格正文、表单值、说明正文 |
| 次要文字 | 提示、辅助说明、弱化信息 |
| 控件边框 | 输入、选择及其它可编辑控件；保留清晰操作边界 |
| 表面轻边框 / 分隔线 | 由 `themeBorderVariables(tokens, mode)` 从控件边框与内容面派生；面板外沿使用 `--app-border-subtle`，表格内部线和分组横线使用 `--app-border-divider`；不与输入边框同值 |
| 强边框 | 选中、强调分区、高对比控件 |
| 成功 | 健康状态、成功提示、评分高档 |
| 警告 | 异常但未失败、样本不足、风险提示、评分中档 |
| 危险 | 失败、删除、风险 |
| 金融上涨 | 涨/正收益；感知亮度恒高于危险红一档，区分金融与主体语义 |
| 金融下跌 | 跌/负收益；感知亮度恒高于成功绿一档 |

金融涨跌色遵循当前项目口径：上涨/正收益多用红色，下跌/负收益多用绿色；不要套用海外红跌绿涨习惯。**金融色（`marketUp`/`marketDown`）与同名主体信号色（`danger`/`success`）是两个独立 token：金融色更鲜亮，用于涨跌数据、K线、净值等金融语境；主体信号色用于状态、提示、评分档。二者不得互相替代或合并。**

语义 token 规则：

- 权限树颜色使用 `--perm-group-color`、`--perm-feature-color`；权限树内的菜单类型点使用 Element Plus 成功色，应用导航当前位置圆点按外壳规则使用 `--shell-accent`，不在页面内写死色值。
- 金融涨跌使用 `--market-up-color` / `--market-down-color`，不要在页面里直接写红绿 hex。
- 带零基准的金融数值轴通过 `components/chartAxisLabel.ts::marketAxisLabelColor()` 统一判色：正值使用金融上涨色，负值使用金融下跌色，两位小数显示为零时保持中性色；价格轴按对应零涨幅基准换算后与百分比轴同色，缺少有效基准时保持中性。十字光标数值标签通过同文件 `marketAxisPointerLabel()` 复用该判色，价格、百分比和指标各自保留格式，中性背景及边框消费图表主题；日期、成交量、评分等无方向语义的标签不套用此规则，序列身份色与风险回撤曲线颜色保持各自语义。
- ECharts 精确版本以 [package.json](frontend/package.json) 及锁文件为准，富文本光标标签修复由 [依赖补丁](frontend/patches/) 承接；升级必须同步匹配补丁并复核真实标签几何，不得只修改本机 `node_modules`。
- ECharts 只通过 [initVectorEChart](frontend/src/components/echartsRenderer.ts) 创建 SVG，并在共享入口把缩放后的指针坐标还原到布局坐标。股票图表用 `useStockChartTheme`，其他图表用 [useEChartsTheme](frontend/src/components/chartTheme.ts)。两者共用 `useResponsiveEChartsTheme()`，明暗、预设切换和同 key 覆盖均重绘。禁止私有坐标补偿、色板或只监听明暗。普通提示行使用 `chartTooltipRowHtml()`，领域提供字段或专用表格。
- 股票、训练和回测共用 [chartUtils](frontend/src/components/stock-chart/chartUtils.ts) 的 `stockChartTheme()` 和 `trainingChartSeriesPalette()`。MA、VMA、MACD 折线颜色识别序列，不表达涨跌。序列、正常和空数据标题统一读 `KLINE_MA_DEFINITIONS`、`VOLUME_MA_DEFINITIONS`。信号与行情色见[股票图表工作区](#股票图表工作区)。
- 股票和板块相对走势共用 [buildMarketCompareLineOption](frontend/src/components/marketCompareChart.ts)。序列和右轴用共同百分比尺度，左轴按主观察对象（无则首条）基准反算价格或点位，禁止混画绝对值。计算保留必要精度，轴、光标及提示百分比用 `formatMarketPercent()` 显示两位小数。
- 分项评分徽章使用 `--score-high-*` / `--score-mid-*`，低分使用弱底色和占位文字色；训练评级、买卖标记等**内联 style 颜色的组件统一经 `components/chartTheme.ts::useStatusColorPalette()` 消费当前生效 token**（买卖=主色蓝/警示橙；评级 S/A/B/C/D=警示/成功/主色/中性/危险），不得在该组件内维护私有绿橙红色阶或 Element 默认色。
- 页面提示、弱文本、占位文本优先使用 `--app-warning-text`、`--app-muted-text`、`--app-placeholder-text`；确属 Element Plus 标准状态时可直接用 `var(--el-color-*)`。
- **颜色单一事实源**：任何状态/金融/评分/评级/买卖颜色只允许来自 `LAYOUT_PRESETS` token（经 `--el-color-*`、`--market-*`、`--app-*-text`、`--score-*` 或 `useStatusColorPalette()` 消费）；页面、组件、Canvas fallback 一律与 `balanced` 预设同值，禁止出现 `global.css` 或组件内平行硬编码的第二套色板。图表 fallback（`chartTheme.ts`/`chartUtils.ts`）也必须与预设当前值保持一致并随色板演进同步更新。
- 普通操作文字与禁用操作文字分别使用 `text`、`textMuted`；二者按 WCAG 线性相对亮度计算的差值必须 `≥ 0.06`。这是文字层级阈值的唯一数值事实源，内置 token 校验和运行时合并均须守卫；管理员预设不开放正文颜色。
- 预设运行时必须同步覆盖 Element Plus 语义色的基础色、RGB 通道、`light-3/5/7/8/9` 与 `dark-2` 派生色；`error` 与项目危险色同源。按钮、链接、提示、分段控件、焦点和禁用态不得回退到组件库默认蓝绿橙红色阶。**金融涨跌色与状态/评分文本色不走 el 的 light-*/dark-2 派生，而是直接消费预设 `marketUp`/`marketDown`/`success`/`warning`/`danger` 主色（亮色模式该主色即为提彩后的鲜亮值），避免派生工艺造成哑光。**

**品牌与登录**

- 登录右区与工作台共用 `pageBg`，登录卡片与内容面共用 `surfaceBg`。两色在同一明暗模式下相同，层级靠边界、间距及状态。`--app-section-bg` 只区分标签格、KPI 或摘要组。品牌装饰不得改变底色。按钮、焦点、品牌、轨迹、光晕和渐变从当前 `primary` 派生。
- 登录与外壳直接用同一 `BrandMark`，不得按场景变形或覆盖 `--brand-*`。仅容器不足 184×52px 时允许等比缩小。桌面全屏左侧约 55% 展示品牌、趋势与主文案，右侧约 45% 放登录或注册卡片，卡片随栏收缩，双栏和单栏上限分别为 480px、430px。
- 输入框只用一个浮动标签，占位属性仅为空格。空值时标签居中，聚焦不提前上移。输入或自动填充后移至框内顶部，清空复位。空值标签、输入值、标题说明与切换用 14px 正文，浮起标签和底部说明至少 12px。趋势名称与数值不得用装饰字号。
- 登录或注册成功前暂存可见明暗模式，鉴权后优先同步该偏好。仅无待同步模式时允许远端覆盖。

**外观选择**

- 默认 `balanced`（澄空蓝）前后端固定启用。外观抽屉始终展示启用项及选中态，登录页无管理入口。自定义项只在列表行启停，停用或删除当前项立即清除选择并回退，重新启用不自动切回。
- 仅当前项已保存的语义色、边框、阴影、共享圆角覆盖内置值。中性表面、文字和悬停随明暗，组件形态不变。页面和用户布局不得覆盖视觉 token。登录页与工作台共用[公开配置与装配](agent-works/configurable-layout-system/frontend-layout.md#视觉预设明暗模式与比例装配)，名称与 token、自动比例指数分开缓存，禁止夹带布局、组件或响应式字段。
- [界面比例](agent-works/configurable-layout-system/display-scale-policy.md)独立于预设。100% 为设计原值，自动模式随有效逻辑面积连续调整，自定义可微调。切换继承当前值，提供恢复 100%，滑块气泡不得遮挡选项。
- 行情身份摘要（`MarketDetailHero`）、行情主次栏头（`AppWorkspacePane`）、板块静态指标和交易纪律快捷卡保持中性底色，不恢复主色浅背景或渐变强调；真实选中、悬停及状态反馈继续沿用既有语义。
- 侧栏、顶栏与工作标签栏共用中性导航底色；白天使用等 RGB 通道的近白色，仅比纯白内容区稍暗，登录品牌区沿用同一基础色。底色数值统一维护在 `themeSurfaces.ts`，首屏 CSS 兜底必须同步。
- 页面设置抽屉保留 `32%` 黑色遮光层，用于明确浮层焦点和点击外部关闭边界；遮光层属于临时交互状态，不参与主题底色定义，抽屉内容面与页面常驻容器仍必须使用中性明暗表面。
- `surfaceHover` 用于 hover、选中或明确可操作控件状态；禁用控件复用该基础色值的约定见 §4「按钮与输入」。常驻信息分区与抽屉设置组按 §6 的职责分别使用分区面和内容面；`--app-section-bg` 当前与 `surfaceHover` 同源，但职责独立，页面不得直接借用悬停 token 代替分区变量或自行调深。

## 3. 字体与排版规范

字体栈统一消费 [global.css](frontend/src/styles/global.css) 的 `--app-font-family-base`，按操作系统回退；不得引入需要联网加载的字体。

排版事实源：

- token 落地在 `frontend/src/styles/global.css`，包括 `--app-font-family-base`、`--app-font-size-*`、`--app-line-height-*`、`--app-font-weight-*`。
- 页面私有样式不得新增游离字体族；正文、导航、表单、图表均使用 `--app-font-family-base`。代码/配置值可消费 `--app-font-family-mono`；品牌和登录主视觉的局部例外见 §3.5。
- 新增文字样式必须先判断是否能消费 `.app-page-title`、`.app-section-title`、`.app-drawer-title`、`.app-drawer-subtitle`、`.app-body-text`、`.app-caption-text`、`.app-micro-text`、`.app-data-text`、`.app-data-emphasis` 或对应 token。
- 常规行高使用表内 token；图标/徽标贴边用 `--app-line-height-solid`，紧凑说明用 `--app-line-height-compact` / `--app-line-height-comfy`，长说明用 `--app-line-height-reading` / `--app-line-height-longform`，极小角标用 `--app-line-height-ornament` / `--app-line-height-tiny`。

具体字号、字重、行高及低像素密度分支由共享样式定义；本表保留选型和 token 登记，不维护数值副本。

| 层级 | 字号 token | 使用场景 |
|---|---|---|
| 页面标题 | `--app-font-size-page-title`；紧凑页可用 `--app-font-size-page-title-sm` | 页面主标题、工作台名称、配置中心一级标题 |
| 工作区对象标题 | `--app-font-size-title-md` | 分析区对象名、头像首字；不得替代页面主标题 |
| 分区标题 | `--app-font-size-section-title` | 卡片标题、标准抽屉配置组标题、局部工具抽屉标题；紧凑抽屉内的一级分组使用正文尺寸 |
| 标准抽屉标题 | `--app-font-size-drawer-title` | 页面详情、页面设置、全局功能抽屉标题 |
| 正文 | `--app-font-size-body` | 表单、普通说明、主体内容 |
| 表格正文 | `--app-font-size-table` | 数据表格、列表、密集参数行；低像素密度适配由全局 token 承接 |
| 辅助标签 | `--app-font-size-caption` | 单位、提示、来源、次级说明、tag 内文 |
| 微型标签 | `--app-font-size-micro` | 顶栏弱标签、状态小字、空间极窄的 badge；禁止用于正文 |
| 数字强调 | `--app-font-size-data`；大 KPI 用 `--app-font-size-kpi-lg`，单组唯一主值用 `--app-font-size-kpi-xl` | KPI、收益、评分、排名及可比较数字；紧凑统计主值可用 `--app-font-size-page-title-sm` 并使用 `--app-font-weight-strong`，常驻行情摘要由共享组件承载主值和补充值的角色差异 |

排版规则：

- 标题只标识页面或分区。可导航页面的 `h2.app-page-title` 用 `useMenuPageTitle()` 读取菜单名，菜单未就绪才回退 `meta.title`。下方 `p.page-subtitle` 一行说明用途。阶段标题用 `suffix`，详情对象同用标题类。禁止局部覆盖字号、边距和颜色。帮助嵌入标题并垂直居中，独立于收展操作。
- 页面、分区、组件组、弹层标题及表头名称和元信息不用中英文圆括号。短说明用 `HelpHint`，多段用 `HelpTip`。动态括注由 `utils/headingText.ts` 拆分，`resolveTableHeader()` 归入元信息，`StockChartPanelHeader` 归入帮助，保留复权及 MACD 参数。
- 页面主体新增 `font-size`、`line-height`、`font-weight` 时必须引用上述 token 或语义类；原始数字仅允许出现在共享 token 定义、§3.5 登记的品牌选择器或图表数字适配器中；第三方适配、角标和图标同样消费已有 token，不是整文件豁免。禁止页面内联添加另一套字体规则。
- 10px 以下只允许使用 `--app-font-size-ornament` 或 `--app-icon-size-xs`，用于图标内部标记、红点角标或不可读正文之外的装饰性标尺；不得用于业务说明、表格、表单、按钮、筛选项。
- 11px 只用于弱标签或极窄 chrome 信息；业务内容、表格单元格、表单 label、按钮文案不得小于 12px。
- 抽屉标题统一消费 `PageDrawer` 的标题档位或 `.app-drawer-title`，副标题用 `.app-drawer-subtitle`；仅嵌入局部工作区且空间受限的工具抽屉可声明 `compact`。标准与紧凑标题、一级分组的角色映射由 [PageDrawerSurface](frontend/src/components/PageDrawerSurface.vue) 和 [SettingsGroup](frontend/src/components/SettingsGroup.vue) 承接；事项名与辅助说明由 [PageSettingItem](frontend/src/components/PageSettingItem.vue) 承接，精确字阶见 [global.css](frontend/src/styles/global.css)。标题—分组—选项保持层级，分段选项按下方[分段选择](#分段选择)执行；二级及更深节点不随 DOM 深度继续缩字，也不以全大写、字距或虚下划线代替层级。页面密度只改间距，业务抽屉不得私自覆盖字体或回退到库及原生标题默认值。
- 微字号（`--app-font-size-micro`/`tiny`/`ornament`）不得通过无 `>` 限定的宽泛后代选择器（如 `.xx span`、`.xx strong`）声明——此类规则会把它误传给嵌套的数值、标题等本不该用小字号的元素。微字号只允许作用于语义类、`:global` 或 `>` 限定的直接子级；容器用常规字号，内部小字通过独立子级规则声明。该约束由 `typography-spacing-system.spec.ts` 强制，禁止用 `>` 缺失的选择器绕过。
- 表格内长文本默认省略、tooltip 或详情承接，不默认自动换行撑高行高。
- 表格和列表中可点击的字段值（代码、名称、日期、对象和状态明细入口）统一使用 `.app-table-field-link`：字重固定消费 `--app-font-weight-regular`，字体、字号和行高继承字段所在的正文或标签容器。原生 `a` / `RouterLink`、`el-link` 和触发分析区/抽屉的 `el-button link` 必须使用同一角色，不能因底层控件不同而自动套用命令按钮的分区字重；静态文本变为可点击、无权限退为普通文字及悬停/焦点/按下时均不改变字号和字重。可点击性通过既有主色、下划线和焦点反馈表达，状态入口保留业务语义色；禁止在消费页、名称组件或其文字子节点覆盖字段链接的字体属性。表头、KPI/金融数值强调、选择标签与“编辑/删除/添加”等命令继续遵守各自角色，不对表格全部按钮统一降字重。样式唯一入口为 `styles/global.css`，接入与局部覆盖由 `layout/__tests__/interaction-color-consumers.spec.ts` 校验。
- [说明与提示](#提示截断与可访问名称)、校验和状态文案按容器换行、缩写或转入浮层，不能溢出或挤压主操作。金融数字同列对齐，同行信息块遵守[同行布局](#同行布局基础规范)，行情摘要见[股票图表工作区](#股票图表工作区)。
- 股票代码、配置 key、日志字段、接口路径等技术标识可使用 `--app-font-family-mono`，但仅限值本身，不把整段说明改成等宽体。
- 不使用英文 eyebrow、kicker 或类似小标题作为纯装饰；页面层级使用清晰的中文标题、副标题和业务状态。股票代码、MACD、HTTP 方法等真实业务或技术标识不属于装饰英文。

### 3.1 间距与节奏规范

间距与密度数值以 [global.css](frontend/src/styles/global.css) 为准；基础刻度使用 `--app-space-*`，控件内部图文间距使用 `--app-space-control-gap`。

| 场景 | 共享入口与边界 |
|---|---|
| 页面 slot / 固定操作区 | `--layout-page-gap` / `.lh-action`，不在页面重复手写间距 |
| 横向控件组 | `.app-cluster-*`；按钮图文间距由共享控件持有 |
| 表单/设置项纵向 | `.app-stack-sm` / `.app-stack-md`，label、控件、说明成组 |
| 内容面板与大区块 | 面板内距用 `--layout-card-padding`，独立区块按基础刻度分隔；密集面板不得牺牲可读性 |
| 空态/异常态 | 使用标准四态入口，不自定义另一套图标、字号、间距 |

页面密度独立于视觉预设，只调整空间，不改变字号、字重、颜色、控件内部图文间距或显式 `small` / `large` 的业务层级。三档配方统一由共享 `.lh-density-*` 样式维护，`LayoutHost` 的有效 `density` 决定 `--app-density-*`，基础 `--app-space-*` 刻度保持固定。

页面主体、页面设置抽屉与页面触发的 Drawer/Dialog/Popover 共享密度；全局导航、消息通知和用户中心保持标准密度。视觉环境抽屉固定使用共享 `lh-density-comfortable`，其锚点浮层继承最近的显式密度宿主。页面不得编写私有 `.lh-density-*` 或表格密度规则。

视觉环境 → 基础密度提供三档选择与“统一应用”，以“基础密度”直接作为分组标题，不再嵌套“布局”和重复事项标签。选择本身不改变页面，点击后一次性更新当前账号全部已登记页面的用户层 `density`，保留其它布局和组件值；不建立全局覆盖层、不锁定后续逐页调整。页面布局、视觉预设、系统组件三个管理页也接收密度同步，但仍不提供个人设置抽屉和用户组件配置。已打开及缓存页面立即更新，未打开页面从 PG 读取；已打开的页面 Teleport 浮层跟随其触发页更新。应用采用单事务补丁，失败整批回滚，保留选择并提供重试；字号、显式尺寸及应用外壳密度沿用原契约。

#### 同行布局基础规范

所有页面、弹窗、抽屉、表格单元格和共享组件遵守同一原则。**容器控制间距和对齐，同行子项不单独补位。** 先按操作关系确定分组，再选择布局。

| 使用场景 | 容器与对齐 |
|---|---|
| 操作、输入、筛选 | 使用 `AppControlRow`。关联标签和控件通过 `AppControlItem` 整体换行，间距和高度跟随密度。 |
| 标题、状态、图标、标签、说明和轻量操作 | 使用 `.app-inline-info`，紧密组合用默认 6px，独立信息或操作与反馈使用 `.app-inline-info--md` 组合档 8px。占满可用宽度叠加 `.app-inline-info--fill`。已有横向分组可复用 `.app-cluster-*`。 |
| 多行信息、独立反馈 | 整组与上下内容的间距交给外层 `.app-stack-*` 或既有布局容器。独立成行的提示可按角色保留段间距。无可见内容时不额外占位。 |
| 特定业务布局 | 需要显式列轨道、主次分栏或局部响应式排列时，可使用 Flex 或 Grid 配合共享间距变量。控件行改用 Grid 时显式声明列轨道，单列铺满用 `minmax(0, 1fr)`。数值和单位可按文字基线对齐，多行正文按阅读起点对齐。 |

- 同行的按钮、状态点、标签和说明默认垂直居中。多行标题或说明需要操作贴首行时可按起点对齐。横向和换行间距由容器的 `gap` 控制。子项不得使用正负外距、相对定位、平移或单项 `align-self` 修补错位，使用间距变量也不能代替正确的结构。允许清零库默认外距，允许用 `auto` 分隔左右操作组。层级缩进、独立行段距、定位角标和共享交互动效按所属角色处理。
- 空间不足时，相关内容成组换行，长说明可断行。表格单行场景按 §3.2 的截断与提示规则处理。按钮、状态或说明因权限、加载、异常切换而增减时，其余内容保持对齐，不用空元素或固定高度占位。
- [同行布局检查](frontend/scripts/check-inline-alignment.mjs) 由 `check-control-rows.mjs` 接入 `npm run check:design`。检测可静态识别的共享行、横向 Flex、表单项及行内组合的子项偏移，检查操作或标签与说明混排时的容器、对齐与间距。修改规则时同步 [正反例](frontend/src/layout/__tests__/control-row-consumers.spec.ts)。任意运行时绑定、跨组件插槽、复杂选择器、Grid 排布和实际换行仍需浏览器核对，重点检查同排中心、窄宽长文案和内容增减。

#### 页面与分区间距

- 摘要区紧接独立筛选栏或操作栏时，展开和收起均保留一档 `--app-space-2` 间距。优先由父容器的 gap 承接，已有间距不叠加。工具栏已管理与下方表格的间距时，可由摘要区单独提供底部间距。标题行的收展命令遵循[按钮与输入](#按钮与输入)的尺寸继承规则。
- 同排等高统计面板中，标题保持自然高度，重复指标行在各自内容高度基础上均分纵向余量，行内内容垂直居中。换行、内容增多或窄屏改为上下排列时，保留自然高度和最小行间距，不按固定行数设高。空态、加载提示不参与指标均分，进度条长度始终按业务比例绘制。参见[数据全景](frontend/src/views/data/OverviewView.vue)的 `.domain-panel`，验收时切换不同指标数量并核对多行内容和单栏布局。
- 页面新增 `gap`、`padding`、`margin` 时优先使用 spacing token 或语义类；不得随手新增 5px、7px、9px、11px、13px、15px 这类游离节奏。
- 6px 用于控件内部图文、紧密行内信息、顶栏轻量状态组、极小图标与文字之间；10px、14px、18px 只作为已有组件历史兼容或特定密度调优，不作为新增页面默认节奏。
- 控件组合按[同行布局基础规范](#同行布局基础规范)对齐。常规控件外框动态消费行提供的共同高度，行保持自然高度并允许换行，不按最高控件测量回写。
- 同一表单项内可同时显示的并列输入控件由 `AppControlRow` 或 `.app-cluster-*` / `.app-stack-*` 共享间距容器承接，不使用控件私有水平 `margin` 补间距；`0` 重置和 `auto` 对齐可保留。日期起止等复合字段可保留显式列轨道并消费 token `gap` 的 Grid；`template` 不提供布局，条件互斥的控件和分组内部选项不按并列字段计数。该结构与间距约束由 `check-control-rows.mjs` 检查。
- 所有 `var(--xxx)` 引用须有源码、运行时或锁定组件库中的定义，或提供显式 fallback；嵌套 fallback 和变量别名同样受控，不按变量前缀整包豁免。检查入口为 [check-css-variables.mjs](frontend/scripts/check-css-variables.mjs)，纳入 `check:design`；解析细则见源码。静态检查只证明名称有效性，不证明运行时继承、任意动态表达式或属性值语法正确；字体 fallback 继续服从字体专用的更严格规则。
- 同一页面内不得同时出现多套标题上/下边距节奏；分区标题下接正文用 4-8px，下接表格或复杂控件用 8-12px。
- 精细特例可以保留，但必须局部、少量、可解释，且不改变页面主体网格和信息层级。

### 3.2 行内信息单元规范

- 同一自然语言句子使用中文标点，不拆成标签，也不靠空格制造停顿。
- 同一对象的复合身份或同级短字段使用带两侧空格的中点 ` · `，例如 `600519 · 贵州茅台`、`选股规则 · 买入规则 · 操作时间`；中文界面不得使用英文句点 `.` 充当同行信息分隔符。
- 主文本后附状态、分类、来源、板块或其他独立标签时，必须使用 `.app-inline-info` 包裹；默认间距为 `--app-space-control-gap`（6px），主信息与次级元信息需要更明显分组时叠加 `.app-inline-info--md` 使用 8px。
- 时间、对象名称等主信息与紧随标签在表格中需要保持一行时叠加 `.app-inline-info--nowrap`；主文本必须允许省略，标签 `flex: none` 保持完整。普通内容区允许容器自然换行，换行后仍保留统一 gap。
- 图标与文字、标签与标签、正文与状态标签均通过容器 `gap` 分隔；禁止依赖模板换行、普通空格、`&nbsp;`、相邻节点间的源码空白或页面私有固定值 `margin-left/right` 修补。用于两端对齐的 `margin-left: auto` 不属于间距修补，可在明确布局容器内保留。
- 推荐层级为“主信息正文 > 次级弱文本 > 状态标签”。
- Element Plus Select、Popover、Tooltip 等 Teleport 浮层中的复合选项必须声明唯一 `popper-class`，通过该全局边界设置行内布局与 gap；通用选项行复用 `.app-option-popper`，名称与次级信息消费 `.app-option-label` / `.app-option-meta`，内部信息组继续复用 `.app-inline-info`；不得使用无法命中 `body` 下浮层的 scoped 后代选择器。
- 标准表单下拉和日期面板默认位于触发器下方，只在下方左右对齐间回退；共享控件与页面特殊选择器统一消费 `floatingPlacement.ts` 的位置契约。只有经明确交互证明的场景才允许覆盖到其他方位。

### 3.3 标签、徽标与胶囊标签规范

依附主体的非阻断辅助状态（如历史结果沿用、待处理提醒）优先使用 `AppStatusDot` 的黄色状态点，避免另加文字标签挤占主体；说明通过 `AppHoverInfo` 悬浮或键盘聚焦显示，并保留可访问名称。圆形头像/图标入口使用 `placement="top-right"` 依附右上角，宿主提供定位容器；`AppIconButton` 使用 `badge` 插槽，不把角标放进图形的横向排列。文本旁的提示保持默认 `inline`。已有整体说明时复用该浮层，不叠加第二个提示。独立主要业务状态仍按下表使用标签。

标签体系采用“Element Plus 基础几何 + 语义规则 + 领域复用单元”。规范定义目标一致性；实现与本节冲突时应修正实现，不将已有差异视为新的设计分支。

| 密度层级 | 几何 | 使用边界 |
|---|---|---|
| 紧凑 | `el-tag size="small"`，20px | 高密表格中的辅助状态、筛选结果和次级属性；不承载多项复合数据 |
| 标准 | Element Plus 默认尺寸，24px | 普通内容区的分类、对象关系和主要状态，以及表格中需要完整识别的主要业务标签 |
| 强调 | `el-tag size="large"`，32px | 仅用于低密度、需要显著识别的状态组；不进入普通表格、筛选栏或密集摘要 |
| 依附 badge | `--app-font-size-micro`，不单独承担主体信息 | “最相关”等依附于主体标签的次级标记 |
| chip | 领域组件定义的自适应胶囊 | 评分拆分、对比队列、已选对象等复合或可操作单元；不伪装成普通状态标签 |

- 标签只承载需要快速扫描、筛选或判断的离散属性；普通说明、时间和连续句子使用正文或弱文本。
- 尺寸由所处区域的信息密度和标签层级决定，不由页面偏好决定；同一语义在同等密度下使用同一尺寸。表格中的主要业务标签或需要内部省略的复合标签使用 `.app-table-tag-shell` 统一为 24px 基线；辅助状态使用 20px 紧凑档，不要将所有表格标签一律放大。
- 多标签容器使用 `display:flex + flex-wrap` 和 `--app-space-control-gap`；标签保持内容宽度及 `max-width:100%`，禁止使用 `1fr`、`width:100%` 或固定宽度把标签拉成卡片。
- 标签正文使用 `--app-font-size-caption`；11px 只用于依附 badge，业务主体不得低于12px。名称过长时在标签内部省略，并由 `AppOverflowTooltipHost` 承接原文；超长提示按统一高度截断。
- `plain` 用于中性分类和对象关系，`light` 用于当前选中或需要增强识别的状态，`dark` 仅用于少量高优先级状态；不为装饰改变 effect。
- 金融涨跌使用 `--market-up-color` / `--market-down-color`；系统状态使用 Element Plus `type`；字典色和股票分组色分别通过 `dictTagStyle()` 与 `stockGroupTagStyle()` 收口，页面不复制颜色、透明度或边框算法。
- 外观相似的标签先按行为分类：静态属性使用中性文字和边框，不响应 hover；进入详情的名称使用主题主色及共享链接悬浮／按下／焦点反馈，无导航权限时文字与边框一起退回中性；切换筛选或当前观察的 chip 使用 `aria-pressed`（多选可用 `aria-checked`）及对应选择态，不增加链接下划线。明确承载警告等业务状态的筛选标签保留语义色，以选中外观和 ARIA 表达选择，不强制变蓝。字典和自选分组等已登记身份色保留其专用 helper，分组导航复用链接下划线而不覆盖身份色。标签内部涨跌幅继续使用金融色，不能把整个标签染成涨跌色。
- 已生效搜索条件摘要是可编辑／清除的条件单元，不按静态元信息标签中性化；统一消费 `AppAdvancedSearch`，视觉与交互规则见[列表高级搜索](#列表高级搜索)。
- 稳定业务语义出现在第二个消费点时，必须根据变化原因收口为领域组件、helper 或 schema；不创建只转发 `el-tag` 属性的万能 `AppTag`，也不强行合并语义或生命周期不同的标签。已有领域组件见[复用组件目录](agent-works/configurable-layout-system/component-catalog.md)。

### 3.4 应用导航字阶与尺寸

适用于应用侧栏、双层顶栏、顶栏下拉、工作标签、辅助分组提示与面包屑。字体、字重和尺寸统一消费 [global.css](frontend/src/styles/global.css) 的 `--app-nav-*`；字体继承 `--app-font-family-base`，允许操作系统字形差异。应用比例统一缩放导航及浮层，禁止逐菜单补偿字号。

- 主入口、下级入口与面包屑使用 `--app-nav-font-size` / `--app-nav-line-height`；分区标题及辅助提示用 `--app-nav-meta-font-size` / `--app-nav-meta-line-height`；工作标签使用独立 `--app-nav-tab-font-size`，行高沿用 meta，不随辅助标题字号联动。
- 字重按 `--app-nav-weight-primary`、`--app-nav-weight-regular`、`--app-nav-weight-active` 分配。主入口与分区标题保持分区强调；下级、下拉叶子和工作标签在当前态提升字重，面包屑区分普通与当前位置，辅助分组提示保持常规字重。悬停、按下不改变字号或字重，当前态由路由或受控值决定。
- 下级导航通过缩进、分组、当前字重和定位标记表达层级，不随菜单深度缩小字号；辅助导航字阶不得用于压缩主菜单或面包屑。长名称通过省略和溢出说明承接。
- 行容器高度决定点击区域，文字行高决定排版，图标尺寸单独承载；三者不得混用，也不缩小文字迁就图标。几何统一由共享导航样式持有，页面不得复制像素配方。
- 二级顶栏和工作标签共用 `.app-nav-context-entry`，分别保留各自水平内距；一级菜单保留图标框和底部下划线。外壳宽高、导航定位及颜色见“应用外壳”，悬停/选中见“动效与状态过渡”。

### 3.5 全站字体角色、例外与校验

本节与本章角色表维护字体选型及约束，精确值由 `global.css` 维护；页面模板和组件清单只引用。适用范围包括全部业务页、系统页、登录表单、导航、抽屉、弹窗、表格、可操作卡片和图表文字；统一指同一角色共用规则，不要求标题、正文、说明和数据使用同一字号。

字重使用范围：`--app-font-weight-regular` 用于正文和辅助内容；`--app-font-weight-medium` 用于命令按钮、设置事项名、三级弱分组名、配置选项名及帮助/审计对象的轻强调；`--app-font-weight-section` 用于分区、主导航及其当前项和普通数字强调；参数分段、按钮式单/复选、紧凑筛选项的普通文字使用 regular、选中使用 medium，不能借用标题字重；`--app-font-weight-strong` 用于页面/对象标题、较大统计主值和行内语义强调。原生 `b/strong/h1…h6` 由全局样式固定为 strong，再由具体角色覆盖，禁止依赖浏览器 `bolder` 累积到 900。普通数据及对象强调必须完整消费 data 字号、section 字重和 data 行高，不能只换字号。

角色补充与底层 token 登记：

| 类别 | 共享 token / 入口 | 边界 |
|---|---|---|
| 字体 | `--app-font-family-base`、`--app-font-family-mono` | 基础界面和图表同栈；等宽仅用于代码、配置值、证券代码及技术数值 |
| 标题行高 | `--app-line-height-page-title`、`--app-line-height-title-md`、`--app-line-height-drawer-title`、`--app-line-height-section-title` | 按本章标题角色使用，不跟随 DOM 深度缩小 |
| 数据行高 | `--app-line-height-data`、`--app-line-height-kpi-lg`、`--app-line-height-kpi-xl` | 数值与对应字号成组使用 |
| 正文及说明行高 | `--app-line-height-body`、`--app-line-height-table`、`--app-line-height-caption`、`--app-line-height-micro` | 表格低像素密度分支仍由全局 token 管理 |
| 比例行高 | `--app-line-height-solid`、`--app-line-height-tight`、`--app-line-height-compact`、`--app-line-height-comfy`、`--app-line-height-reading`、`--app-line-height-longform` | 依次用于贴边标记、紧凑图形、短说明、普通多行说明、阅读和长说明 |
| 图标字号 | `--app-icon-size-xs`、`--app-icon-size-sm` | 图形内部标记与常规提示/工具图标，不借用数据字阶或附带文字字重 |
| 极小文字 | `--app-font-size-tiny`、`--app-font-size-ornament`，配合 `--app-line-height-tiny`、`--app-line-height-ornament` | 仅图表刻度、图形内部标记及非正文装饰；不得扩散到业务标签 |
| 图表 | `chartTheme.ts` 的 `chartTypography()`、`echartsRenderer.ts` | SVG 文字继承基础字体；axis/compact/body 分别读取 tiny/micro/caption，标注行高读取 ornament；字重读取全局字重 token。仅适配器提供 CSS 未就绪时的数字回退，消费页不得写数字字体对象 |
| 行情浮层 | `stockQuoteSummaryHtml()` | HTML 字号和行高直接引用 CSS token；主值 data/strong、底行测算值 caption/strong、辅助行 micro/regular，按已有浮层缩放机制换算。DOM 常驻摘要由 `StockQuoteSummary` 管理紧凑角色，页面不能复制配方 |

品牌例外只允许以下范围，例外值由源码守卫按选择器、属性和值精确登记：`BrandMark .brand-mark__word-main` 的字标字号和字重；登录 `.mr-value` 的流式主数值字号；`.login-brand-copy h1` 的流式字号、宋体栈和品牌行高；`.login-card-title h2` 的宋体栈和桌面字号。登录表单、切换标签和主按钮不在例外内，字重不得另设 650。斜体仅用于品牌字标、辅助副标或文本语义，普通标题和菜单不引入私有斜体。

CSS token 和语义类统一在 `frontend/src/styles/global.css`；抽屉层级仅允许 `PageDrawerSurface` 映射已有标题字号，不新造尺度。新增或变更根字体 token 必须同步本章角色登记。

## 4. 组件样式规范

组件样式基于 Element Plus 和项目 token，不另建并行组件库。新增组件先判断能否复用 Element Plus、项目已有基础组件和 `frontend/src/layout/components.ts` 中的组件能力目录。

### 组件化复用约束

通用界面、交互、状态、数据展示或参数处理第二次出现时优先抽取组件、composable 或 helper。后续同类实现必须复用。若领域语义、生命周期不同或抽象增加调用复杂度，说明理由。

- 重复布局和状态用共享类或 token，普通数字强调用 `.app-data-emphasis`。大 KPI、唯一主值、紧凑统计及行情摘要按[排版角色](#35-全站字体角色例外与校验)选型。
- 用户偏好同步只能消费既有偏好骨架：全局 singleton 偏好使用 `useGlobalPreferenceSync`，由它统一 token/身份守卫、PG `user_preference` 读写、debounce、加载失败回调和本地 fallback，调用方只保留值归一化、DOM 副作用和本地 key 差异；页面/feature 级实例偏好使用 `useUserPreference`，由它统一默认值合并、scope/pageKey/prefKey、PG 与本地回退、hydrate 前 dirty 保护和重置入口，页面只声明业务字段。禁止在页面或业务 composable 内复制这些同步流程。

### 交互角色与一致性职责

同一交互角色共用契约；业务名称、所在页面和视觉预设不产生新的角色。页面声明意图、内容、权限与业务状态，共享组件落实外观和交互，主题与布局提供颜色、字阶、密度和容量。组合业务组件必须把这些语义传递给全部消费者，不能在手动、定时或详情入口各维护一套呈现。

| 角色 | 共享入口与职责 | 可观察的不变量 |
|---|---|---|
| 命令 | `el-button` / `AppIconButton`；主次与后果按下方按钮角色矩阵选择 | 强调程度与动作职责一致；禁用、加载、失败及可重试状态不混用 |
| 输入与条件选择 | `AppSelect`、`AppFilterSelect`、`AppSearchInput`、`AppDatePicker` / `TradeDatePicker`、`PageSegmented` | 同排常规控件共同跟随密度，边界与文字对齐；宽度按内容容量选择；切换布局保留输入与选择 |
| 导航与视图选择 | 应用导航、`PageSegmented` 的页面模式与 tabs | 当前位置来自真实路由或受控值；悬停和焦点不冒充选中，具体形态按导航与分段专章 |
| 反馈与说明 | `AppStateBlock` / `AppAsyncRegion`、状态标签、`AppFormHelp`、`HelpHint` / `HelpTip` | 空、加载、错误与内容按作用域表达；说明、业务状态和校验错误职责分明，颜色不承担唯一含义 |

尺寸、颜色、强调程度、字体、宽度容量和状态是独立维度，不通过组件名称或单个 `size` 参数推导其它维度。常规档继承所在页面密度；显式尺寸只表达同名同值的层级，工具栏不得借用显式小号补偿某个组件的默认高度。内嵌标签、文字链接、关闭入口和应用导航保留各自专章的命中区与形态，不套用输入控件高度。

现有角色内的差异通过已声明的属性、插槽和变量表达；新增变体必须说明任务依据、适用范围、继承的状态及消费者，集中维护，不以页面名或动作名创建视觉例外。发现偏差时沿“角色契约 → 共享实现 → 全部消费者 → 验证”定位共同根因。源码检查覆盖接入与禁止覆盖，组件测试覆盖状态，浏览器检查实际几何与交互；任一层通过不替代其它层证据。

### 组件资产分层

| 对象 | 何时登记 | 事实源 |
|---|---|---|
| 真实组件 | 业务域复用、两个及以上页面共用或承载全局交互 | [复用组件目录](agent-works/configurable-layout-system/component-catalog.md)链接源码和使用边界。核对真实消费者与测试。 |
| 系统组件种类 | 平台需要识别布局、预览或配置能力 | [COMPONENT_CATALOG](frontend/src/layout/components.ts)允许预登记尚无页面的 kind。名称、说明、最低尺寸、滚动、成长和重排能力由系统组件页直接读取。`configCapabilities` 是英文能力摘要，不能据此开放配置。 |
| 页面实例 | 有独立布局、成长、滚动或配置语义 | [pageRegistry](frontend/src/layout/pageRegistry.ts)显式登记 slot 并真实渲染，不从 Vue 标签推断。内部片段无需占位。 |

按[登记决策](agent-works/configurable-layout-system/page-template.md#11-页面使用或新增组件的登记决策)选型。kind 语义变化同步检查名称、说明、能力、`schema.ts`、`componentPreview.ts` 及[可配置字段](#73-组件特性配置治理)。系统组件页按字段和消费 slot 展示自动继承、策略关闭或不适用及其原因。预览只示范形态、状态、文案与稳定占位，ready 可用代表性原型，其他三态直接用 `AppStateBlock`。页面验收以实际消费为准。

### 股票图表工作区

**共享画布**

- 股票、板块、训练和回测统一用 `StockChartWorkspace`，遵守[主题](#2-色彩体系与语义角色)与[尺寸档案](#54-共享工作区与尺寸档案)。日 K 和[分时](agent-works/architecture/stock-intraday.md#前端组件契约)共用 `app-stock-chart-frame`、随控件行尺寸设置最低高度的 [StockChartPanelHeader](frontend/src/components/stock-chart/StockChartPanelHeader.vue)、`StockChartLegend`、独立 8px 双边框 `StockChartPanelDivider` 和 `buildStockVolumeBarSeries()`。不用图内标题、图形或网格仿制。图例用短线或小柱，标签中性，读数用序列色。标题限宽，仅放切换、日期与操作，不重复选项。固定指标行计入最低高度。
- 各图左右留 64px，隐藏纵轴边框。价格与量能水平实线，仅昨收 0% 基准用虚线。数值轴在左，K 线右轴相对查询区间[首根前收](agent-works/architecture/stocks-and-groups.md#k线量能与-macd-三图工作区)，光标两侧各保留轴语义。单根收盘与日涨幅按自身前收判色，平盘中性，日量柱按开收方向。分类柱宽乘元素实际显示比例，K 线、量能、MACD 依次变窄。
- MACD 正柱和金叉用上涨色，负柱和死叉用下跌色。金叉、死叉在当日 DIFF 点用中性底和高对比文字标注，方向色仅勾边和短三角，不加长线、圆点或金色。悬停显示类型与完整交易日。其他柱线只联动光标和标题数值，日期气泡、标题日期与行情浮层仅在 K 线显示。
- 按[行情及周期口径](agent-works/architecture/stocks-and-groups.md#k线量能与-macd-三图工作区)对齐交易日和截止日。行情用 `adjustLabel`，MACD 优先 `macdAdjustLabel`。后端计算带周期的原子指标，前端共用周期与热身数据，历史不足显示「—」，MACD 失败局部处理。换对象、模式或周期清理失效的光标、选点、缩放与旧值。周期和测算只在适用实例开放，会话操作不改默认值。
- 左键连续平移，完整范围不可平移。滚轮与滑动条同步各面板，底部按实高留日期轴，放不下只隐藏滑动条。重绘保留窗口，拖动中更新极值和测算不重建控制器。可视窗口变化后按实际 high / low 重算极值，标签中性并朝内。「截止」取最后可见 K 线，图内外一致。KeepAlive 恢复须尺寸有效、实例绑定当前 DOM，延后挂载也要重建。
- 低频操作收进默认关闭的 `StockChartOperationsDrawer`，限制在工作区或更小的可见裁切宿主，正文内滚。用 `ChartOperationGroup` 和 `PageSettingItem` 纵向等宽分组，不逐项加卡片。遮罩、关闭钮和 Escape 均关闭并归还焦点。

**行情摘要**

- `StockQuoteSummary` 与 `stockQuoteSummaryHtml()` 共用表格模型和内距。时间、日期贴齐左右边界。无标签最新价跨行居中，下方可带涨跌额和涨幅，主题边框分栏。指标从开盘起按列读，名称左、数值右，同一行基线一致。日期说明中性。禁止使用等宽指标网格或独立 flex 列。
- K 线浮层与个股详情共用 `buildKlineQuoteSummary()` 字段、顺序、精度、换算单位与空值。详情只追加量比、市值、估值和股本，总市值、流通市值、总股本、流通股连续同列，股本保留原名并用 `HelpHint` 说明日期和来源。行业关系放所属板块。
- [列宽模型](frontend/src/components/stock-chart/stockQuoteSummary.ts)随字体及比例计算，个股与板块详情均用宽松列距 `relaxed`，外层分析区等其他场景用默认值。K 线浮层和个股详情以最新 K 线为基线，按列统计可视窗口格式化值、测算和附加字段，排除热身数据。切股、换周期、刷新或窗口变更可收窄，光标移动或单位换算保持宽度。分时按分钟窗口统计，其余未指定容量的场景自适应。空间不足摘要内横滚。
- 个股和板块详情、K 线浮层每列四行，分时浮层两行。外层分析按字段预留容量，摘要容器 <520px、520 至不足 640px、≥640px 分别四、三、两行。光标与测算不得改变行数或头高。常驻头部保持光标、标题、缩放和下钻，关闭重复内容浮层。用 `activeBarChange` 联动，离开时 null 恢复最新，不设 `aria-live`。测算独立分区，分隔两边共用 `--stock-quote-section-gap`，图内仅提示下一步。无常驻区时测算在浮层表格下单行展示。
- K 线浮层和画布共用 `STOCK_CHART_GRID_TOP`、`STOCK_CHART_GRID_SIDE`。非 100% 时 HTML 浮层挂未缩放 body，尺寸换回布局坐标。仅光标进入浮层水平范围且浮层与当前蜡烛实时高低价像素矩形二维重叠时瞬时切右，无法判断或其余情况靠左。分时下钻期间仅锁定所点蜡烛的日期线、数值线、右轴百分比和底部日期，不强制弹出内容，关闭时解锁。

**走势对比**

- `SectorCompareChart` 与股票共用 `marketCompare` 的 N+1、日历、停牌补齐、基期及折线骨架。资金流和成员涨跌柱图留在领域，缺失的资金流、当日涨跌和成员涨跌不得填零。`sectors`、`stocks`、`board` 偏好隔离。
- 板块、个股及榜单用 `CompareQueueRail`，传 `{ key, label, active, error }`、上限文案及 activate/remove。由 [compareQueue](frontend/src/utils/compareQueue.ts) 保持进入顺序，切换仅移动高亮。队列项用 `role=button` 支持点击及自身 Enter / Space，名称 span 继承状态色，`AppCloseButton size="inline"` 移除时不得连带激活。

### 净值与成长图

- `EquityChart` / `GrowthChart` 复用 §2 的图表主题。对比指数由父页按业务区间归一成资金净值后通过 `extraBenchmark` 注入，组件不自行取数；仅需要等高列的详情场景启用 `fill`。
- `showBenchmark` 默认为 true；未注入外部基准时可使用 points 的 `benchmark_equity` 实线，外部指数使用虚线。显式 false 时彻底移除基准及其 tooltip/图例内容，不能残留旧序列。
- 组合使用 focus 蓝、基准使用 `t.label` 灰、回撤使用 danger 红及浅色面积；图例、线色与悬浮圆点一致。tooltip 显示组合/基准相对首日涨跌幅，基准可见时展示两者之差为超额；回撤子图保持原百分比。

### 应用外壳

- 侧栏宽度固定为 `208px`，顶栏高度 `67px`，主工作区 padding 为 `20px 24px`。
- 应用提供 `sidebar-tabs` 与 `dual-topbar` 两种导航布局：两种模式均在内容区上方显示同一套可关闭工作页签，切换布局不重建页签与工作页面实例；双层顶栏模式依次展示品牌与一级菜单、独立二级菜单栏、工作页签，三级菜单入口由二级菜单下拉承接。一级菜单保持完整内容宽度，空间不足由导航栏自身横向滚动承接，不允许压缩后文字重叠。
- 侧栏模式左栏贯穿应用全高：顶部复用 `BrandMark` 并展示用户指定的英文标语 `Fraudulent Market`，菜单区域独立滚动，底部研究说明固定；右侧顶栏显示由授权菜单树及当前路由标题生成的层级面包屑，详情继承最长匹配菜单归属，当前页强调、长标题省略。双层顶栏模式继续在顶栏显示品牌；切换模式不重建工作页面。
- 侧栏品牌区到菜单的底部留白为16px。一级分组常驻为不可点击、不可折叠的标题；连续的一级直达页面按原顺序合为无标题区段，各区段之间用中性细线和12px间距区分。初次加载、页面路径切换和授权菜单就绪时，收起不属于当前路径的下级分组，展开当前页面所属分组链，并按需在菜单区最小滚动露出当前叶子；同页允许手动浏览多个分组，查询参数变化不重置收展或滚动。加载、空授权菜单、失败重试分别呈现，不回退静态菜单。
- 应用导航字体、字号、字重、文字行高及入口尺寸统一按§3.4“应用导航字阶与尺寸”执行，侧栏、双顶栏、下拉、面包屑和工作标签必须消费共享`--app-nav-*`。字阶不随页面内容密度或颜色预设变化，普通主菜单文字使用`--chrome-text`、当前项使用`--chrome-text-strong`；侧栏/下拉当前叶子保留主色文字。
- 导航定位圆点4px、强调线2px；横向二级当前项使用30%强调色混合中性边框、中性选中背景及底线；工作标签复用同一高度与圆角，连续中性底托承接页签，当前项使用中性选中面、强边框、2px主色上沿与轻投影，不叠加定位圆点或底线；顶栏一级保留主色图标框与整栏底部下划线，不套用二级选中框。侧栏和下拉叶子共用12%主色背景，侧栏叶子悬停16%。下拉的指针焦点不代表选中，移出后恢复普通颜色；键盘焦点使用共享中性背景和焦点框，只有路由命中的叶子保留主色。禁止在消费组件另写同角色的高度、圆角或选中颜色配方。
- 面包屑用于说明当前位置在授权菜单中的层级，例如“系统管理 / 配置管理 / 技术指标”。本项目仅在侧栏模式顶栏显示这条只读路径，当前末项加粗并带`aria-current=page`，不提供节点点击跳转；一级分区等无页面节点也可作为路径文本。内容来自授权菜单树的最长匹配归属，菜单主页尊重运行时标题，详情再追加路由标题，不显示重复末项；权限未就绪或失败时只显示对应状态，不露出旧路径。最近打开页面由工作标签承接，页面返回使用已有返回入口。
- 工作标签按路由路径保留页面组件实例、表单筛选与独立滚动位置，最多缓存 12 个；同一页面类型的不同详情路由必须拥有独立缓存身份，关闭标签或超过上限时同步销毁对应实例与滚动记录。栏首提供“清除其他页签”，展开和折叠时均可使用；保留当前页签、查询态及页面实例，只确认并关闭非当前页签，只有当前页时禁用。所有目标页签的未保存离开确认通过后才统一关闭，任一取消保留全部页签；确认期间禁止重复清除与单页关闭，路由或页签现场变化时取消整批操作。允许关闭最后一个标签：整条工作区栏自动消失，正文显示空工作区；再次选择同一菜单也必须恢复页面，禁止只依赖路由地址变化。**菜单记忆只记菜单主页自身的访问（含查询态），不记详情子路由**——再次点击某菜单永远回该菜单主页，详情现场只由工作标签恢复；避免从榜单/板块等来源进详情后，菜单记忆被劫持到详情路由。
- **详情页返回键的来源必须可信**：个股/板块详情的返回键必须显示具体目标（如“返回每日榜单”），统一消费返回目标文案映射。以来源集合上下文（`stockSet.returnPath`）为目标时，仅当当前对象仍属于该集合才有效；从菜单、标签或直接链接进入（对象不在集合中）时禁用残留来源、归位默认列表。任何从列表/榜单/板块/筛选页跳进个股详情的入口都必须 `setSet` 写入本次来源路径与集合，不得依赖上一次进入的残留值。
- 股票和板块走势对比统一通过 `CompareChartOperations` 打开所属分析栏内的 `StockChartOperationsDrawer`。折线可选对比指数，累计涨跌可调整数据范围，单日柱图保留范围入口。无适用项时隐藏入口。指标、队列与模式仍直接操作，默认值由页面设置维护。主区与设置抽屉共用 `analysisOptions.ts` 的「走势对比」「K线」模式和包含「全部」的周期选项。板块通过 `sectorCompare.ts` 追加「单日」，会话与默认值使用同一领域选项源。
- K 线范围统一放入所属图表的 `StockChartOperationsDrawer`，由 `rangeDays` 和 `update:rangeDays` 委托调用方请求或裁切；标题行只保留当前范围提示。股票与板块分析/详情、训练及结算回看共用此入口，固定业务区间图不额外开放范围。无行情导致画布尚未挂载时，原栏级操作区保留范围选择作为恢复入口，加载完成后收回图表抽屉。其余只影响单个内容面板的常用操作在该面板标题行与上下文就近编组，不放到远离图表的页头。
- 导航布局、界面比例模式和手动比例都是独立用户偏好，不与明暗模式或颜色预设绑定；自动模式的计算指数由系统外观配置提供；外观抽屉中的主题缩略图只表达色彩和材质，不暗示固定导航结构或显示比例。
- 双层顶栏的二级导航与两种布局的工作标签栏统一消费 `--chrome-context-bar-bg = var(--chrome-bg)`，只随明暗模式切换中性底色，不混入预设强调色或渐变。二级导航保留选中边框和底部强调线。工作标签栏默认收起为28px摘要行，展开后恢复45px页签栏；箭头按钮可键盘操作，折叠不销毁页签或页面。展开/收起通过账号级 `workspace-tabs` 用户偏好自动记忆，按租户/用户隔离本地回退与待同步意图，快速刷新和旧响应不得覆盖手动选择。栏首固定显示折叠入口、“工作区”、已打开数量徽标和清除其他页签图标按钮（复用 `AppIconButton`），展开时显示“｜”，标题与徽标不参与标签滚动；标签轨道使用中性连续底托，每项展示所属授权菜单图标，缺失时回退统一文档图标，详情沿用最长匹配菜单归属。当前项通过中性选中面、强边框、主色图标和2px上沿强化；普通项不画重复分隔线。页签间距4px、水平内距12px、最大宽度180px；关闭入口始终预留空间，普通态弱显、当前项和悬停时清晰显示，避免切换时宽度跳动；窄宽继续由标签轨道内滚承接。
- 双层顶栏必须在显示比例和视口几何变化期间保持导航 DOM 稳定，禁止通过重挂载制造按钮短暂失效；应用缩放必须使用参与布局和原生命中测试的统一坐标系，浏览器视口变化，或跨屏导致可用区域、屏幕位置、DPR 任一变化时触发布局复测，禁止通过视觉偏移补偿命中区域。
- `.main` 必须保持 `overflow: clip` 和 flex 填充，禁止浏览器把隐藏外层变成可滚动容器；页面滚动由布局系统内部区域承载。
- 菜单激活态按“菜单与交互卡片”的角色规则表达，不统一叠加边线，不使用大面积高饱和底色。
- 侧栏品牌英文副标保留自然大小写，使用12px辅助字号、400字重、轻斜体与默认字距，左边界对齐品牌图标及一级菜单图标；品牌与副标间距8px。侧栏分区标题与其直接菜单的文字左边界一致，图标独立占18px对齐位；主入口行高44px、图标18px，三级起行高36px、图标16px且每层缩进12px，无图标节点也保留占位。标题沿用18px图标且不出现收展箭头。当前分区标题及其所在父菜单随最长匹配路由同步使用中性高对比文字高亮，当前分区标题右侧4px圆点使用 `--shell-accent`，标题图标使用 `--chrome-menu-icon-active-color`，不显示下划线；标题文字和父菜单仍保持中性高亮，选中叶子保留蓝色。手动展开其他分组不改变当前位置，详情页继承所属菜单。当前叶子使用12%主色背景（悬停16%），不叠加常驻左边线，图标不另加彩色底框；箭头固定在行尾，长名称省略并由全局溢出提示保留完整值。

### 按钮与输入

- 横向参数与操作组使用 `AppControlRow`，标签和控件通过 `AppControlItem` 整体换行；选择器及其浏览/搜索附属动作属于同一复合控件，支持的桌面宽度内保持同行，空间不足时整体换行。默认自然宽度，确需均分或填满时才声明 `fill` / `grow`。
- `AppFilterSelect` 的非空候选全部选中时优先显示全选摘要，默认“全部选中”，通过 `allSelectedLabel` 自定义或传空关闭；未全选时按标签/数量模式展示。需要创建候选时显式启用 `allowCreate`，未提供可访问名称时继承占位文案。
- 语义为“默认最新、允许回看”的交易日查询使用 `TradeDatePicker defaultLatest`；训练、回测和数据任务的显式区间不得擅自默认日期。

- **样式归属**：全局 token 维护基础值；基础控件的共享适配入口维护字号、尺寸档位与状态；业务组件维护内部结构和行为，页面维护排列与外部间距。`scoped` 不构成优先级或覆盖授权；使用合法 token 也不得越过角色的属性归属。主题与页面密度仅修改既有授权变量，不在消费方增加控件覆盖选择器。
- 基础控件的角色、受保护属性和持有者以 [design-contracts.json](frontend/scripts/design-contracts.json) 的 `styleRoles` 为准。`owners` 必须精确到文件、选择器、属性及语义依据，禁止整文件放行；属性转发按 `bindings` 精确登记，消费方不能靠复制表达式取得授权。专用导航、复合选择卡片和品牌保留各自语义；差异先使用 `size` 或共享变体，无扩展点时维护共享入口及归属，禁止页面临时覆盖。各种样式来源均受 `check:contracts` 约束，解析细则见 [check-design-contracts.mjs](frontend/scripts/check-design-contracts.mjs)；过期的选择器、属性和绑定登记必须清理，最终层叠仍须浏览器实测。
- **重置与运行时写入**：禁止用任何 `all` 值批量重置共享呈现。运行时样式写入统一按 `runtimeStyleOwners` 登记文件、目标、操作和属性，动态属性名须登记完整表达式；主题、缩放、浮层密度和临时测量也不例外。间接写入、渲染函数和无法确认的整包属性不能成为旁路，不得整文件或整函数放行；属性转发只授权必要项，失效或多余登记必须清理。具体写入形式与识别算法见 [check-design-contracts.mjs](frontend/scripts/check-design-contracts.mjs)；计算样式读取与普通业务配置对象不属于样式写入。
- **新增控件接入**：所有 Element Plus 控件/反馈服务、`App* / Page*` 共享控件，以及可静态识别的单根基础控件包装器，必须登记 `styleRoles.tags` 或 `styleDelegates` 的具名专项持有者与依据；未消费的 Vue/TS 共享控件文件同样检查。专项登记用于结构、图形、反馈或领域组合的归属说明，不是样式豁免；单根包装器继续继承底层受保护角色，不能借更名或多层包装让消费页私设属性。多根片段中的局部弹窗不作为整个工作区的根角色。新增未知控件、重复/失效登记或不存在的持有者均阻断门禁，需同步合法和违规样例。

- 行操作、更多触发器和更多菜单命令共同使用 `small` 字阶；菜单可以通过共享点击区内距和最小高度承接多行内容，不得独立改成正文字号。普通命令菜单使用默认命令字阶。方案版本徽标命令统一使用 `.app-button-badge`；其尺寸与字号由全局适配维护，消费页不再复制配方。
- 需要单行摘要的筛选器通过 `AppSelect.singleLine` 复用选择器尺寸映射，`AppFilterSelect` 不再维护第二套 small/default/large 高度。多行候选与等宽长说明面板由共享选择器样式维护，业务消费方只安排候选内容；表单标签和设置面板中的选择值继续使用相同角色的字阶，不通过局部加粗或缩字区分页面。

| 共享变体 | 接入语义 | 权威入口 |
|---|---|---|
| `.app-choice-multiline` / `.app-choice-card` / `.app-choice-inline` | 长选项自然换行、卡片候选、依附条目的选择控件 | `global.css` 的单复选适配；业务组件保留内容排列和权限行为 |
| `.app-choice-button-card` | 按钮式单选中的标题加说明候选 | `global.css` 的选择卡片几何；不在页面修改选择控件尺寸变量 |
| `.app-textarea-fill` / `.app-code-input` | 填充所属编辑区、技术文本等宽排版 | `global.css` 的输入适配；行数、草稿与提交由所属组件提供 |
| `.app-card-compact` / `.app-card-body-fill` | 紧凑卡片内距、正文承接剩余空间 | `global.css` 的卡片适配；外部布局继续决定区块高度与排列 |

表格文字层跟随共享表格字阶；`.cell` 的检查限于真实表格及其上下文，不把图例等同名类误判为表格。`AppDataTable` / `AppTableCard` 维护表体和分页布局，`VAdaptiveGrow` / `VMixedGrow` 维护成长与受控收缩；消费页不重复设置同一最小高度。系统组件详情的 `BorderStatePreview` 同时提供真实选择、编辑、表格、弹窗和抽屉样板，所有样板只更新本地状态，不保存业务数据。

**按直接动作选入口**

| 意图 | 使用规则 |
|---|---|
| 执行命令 | 统一 `el-button`，按[角色矩阵](#按钮角色与完整状态矩阵)选强调层级。重试、撤单、清除、填量、编辑、展开设置用命令，不用链接。即使成功后跳转也不加方向箭头。 |
| 导航 | 轻量用 `el-button link data-button-kind="navigation"`，独立工具栏和空状态保留有框层级。按直接去向同步切换 `data-navigation` 和图标，保留名称、权限和键盘。跨页和独立详情（含卡片独立 RouterLink）用 `page`，末尾加一个 `el-icon--right` 内的 `ArrowRight`，标 `aria-hidden="true"`。页内定位、页签、认证视图、弹窗或抽屉用 `local`，不加箭头。返回用 `back` 前置 `ArrowLeft`。 |
| 例外 | `.app-table-field-link`、`AppRowActions` 及更多菜单即使跨页也不用方向标或方向属性。顺序控制保留原图标，向前推进的右箭头标 `data-step="next"`。分页、菜单和面板按组件规则。 |
| 确认 | `ElMessageBox.confirm` 的 type 只决定提示图标。显式传 `confirmButtonType`，取消代表另一命令时声明 `cancelButtonType`，禁止用 `confirmButtonClass` 拼类型类。处理取消和关闭的拒绝分支，普通取消中性，不写入、清理或报错。 |
| 纯图标 | `AppIconButton` 按常规、紧凑、微型附属选 md、sm、xs。必须提供具体 label。尺寸由共享 token 和组件持有。 |
| 关闭 | 自有图标关闭、退出临时预览或移除对比项用 `AppCloseButton`。库内关闭与清空由 global.css 适配，保留原焦点、键盘和事件，清空不另加 Tab 入口。文字取消或关闭用普通命令，删除真实数据按危险动作。 |

- 关闭档位 default 用于弹窗、确认框、抽屉头部，compact 用于局部预览、消息和通知，inline 仅用于页签、队列、标签及字段内嵌。消费 `--app-close-size-*` 和 `--app-icon-close-glyph-*`。保留深色标签和告警对比度，Alert 文字关闭不套图标尺寸。不用危险红、缩放、浮起或阴影。
- 关闭图标不重复显示名称气泡，拦截点击与 Enter/Space 冒泡，Escape 交给浮层。容器处理未保存、权限与忙态。`PageDrawer` 的关闭钮、遮罩与 Escape 同走库关闭链，遵守 `before-close`，`show-close=false` 隐藏自定义入口。弹窗委托 `AppDialog` 或组件库归还焦点。
- 粗指针或无悬停时工作标签始终显示关闭，最后一个也可关。确认中防重，取消不改焦点和选择。移除焦点所在页签后聚焦当前页签或空工作区。

**操作行尺寸**

- [全局样式](frontend/src/styles/global.css)持有密度、内距、字阶和形态。命令、行操作、命令菜单及登录提交始终用 `--app-button-font-weight`，字段链接用常规正文，导航和页签按当前态。输入、选择与按钮共用 `--layout-control-radius`，主题不得改变形态。
- `AppControlRow`、`AppTabToolbar`、`AppAdvancedSearch` 共用 [controlRowSizing](frontend/src/components/controlRowSizing.ts)。常规输入、数字、搜索、选择、日期、分段、水平按钮选择和文字或图标命令的外框读 `--app-control-row-height`。省略 size 时依次继承最近操作行、表单项、表单和全局尺寸。无上下文或显式 default 用页面 `--app-density-control-height`。small / large 用 `--app-control-height-sm/lg`，由组或表单声明，常规行内外均不逐项指定。交易纪律快捷卡片附属组可整体 small。
- 行只设控件共同高度和行最小高度。间距按[同行布局](#同行布局基础规范)，相邻命令归零库外距，复合按钮组管理内部间距。关联阈值和操作用内层 `wrap=false` 整体换行。错误和说明自然增高，不固定行高、拉伸后代或测量最高项回写。
- 普通包装和插槽透传尺寸，`AppForm`、独立弹窗和抽屉（含 `PageDrawerSurface`）、`AppDataTable` 和 `AppRowActions` 隔离 Vue 及 CSS 继承。浮层不继承旧表单，新表单可正常继承。帮助、关闭、清空、状态标签、普通复选和开关、链接、多行字段、卡片及表格行操作保留自身尺寸。日期候选与数字加减图形不拉伸，右侧上下按钮按实高分半。
- 水平 `el-radio-button`、`el-checkbox-button`、`el-segmented` 用全局适配覆盖库内固定内距和最小高度，枚举用表格正文。多行选项卡片自然高，`.app-choice-button-card` 的 `--app-choice-*` 仅由共享入口维护。按钮式选择由 `borders.css` 画实体边线，选中与禁用改变实线颜色，outline 仅用于焦点。前项画接缝，禁止负间距或补线，分散卡片各保留完整外框。

**容量与候选**

用 `--app-control-width-*` 或 `.app-control-width-*` 中能容纳常态内容的最小档。短数值或状态选 compact，短枚举 short，普通日期或选择 medium，搜索或长选择 long，复杂多选或长输入 wide，剩余空间 fill。窄容器限制 `max-width: 100%`。禁止匿名固定宽度或动态覆盖。复合算法须说明理由，用具名类和公共容量 token。精确数值由全局样式及[宽度测试](frontend/src/layout/__tests__/control-width-contract.spec.ts)维护。

| 情形 | 入口与边界 |
|---|---|
| 单选、表单下拉 | `AppSelect` 用 width 选档。已有领域选择器复用其选项和业务规则，内部共用 AppSelect，禁止直接用 el-select、ElSelect 或原生 select。候选可用 el-option 或 el-option-group。 |
| 列表筛选、紧凑多选 | `AppFilterSelect` 标签模式按 visibleTagCount 1、2、3 对应 medium、long、wide，预留 +N。count 用 short 显示「已选 N」。全选摘要沿用当前档，不叠加宽度。 |
| 远程或批量多选 | [AppMultiSelect](frontend/src/components/AppMultiSelect.vue)负责本地与远程候选、拆分、规范化、稳定去重、批量校验、加载和拒绝反馈。默认逗号或换行分隔，保留名称内部空格。变更上下文或选择、禁用及卸载后丢弃迟到结果，清空搜索保留粘贴拒绝提示。领域提供来源、校验和文案。 |
| 日期 | `KlineRangeSelect` 自管容量。`AppDatePicker` 单日用 long，范围用 wide，日期时间范围由共享适配器按两个普通选择容量加分隔和图标留白计算，表单可 fill。 |
| 搜索 | 单选和筛选默认可搜索，仅少量固定枚举可关闭。本地只匹配 label，远程交领域。搜索不提交业务值，默认只接受既有候选。 |
| 展开面板 | 默认 `fitInputWidth=false`，至少与触发器等宽，按内容扩展至 `--app-select-panel-max-width` 与画布安全宽度的较小值，触发器更宽时仍作下限。超长候选换行。`floatingPlacement.ts` 统一定位，复合选项声明唯一 popper-class。只有明确理由才用 fit-input-width 并在组件说明，如采集方案需在触发器宽度内呈现两行名称和说明。不得私设面板宽度。 |

**强调和聚焦**

- 每个独立操作上下文原则上最多一个实色 primary。弹窗和抽屉单独计算。同级独立任务可并列 `primary + plain`，仍须区分主次。独立次要命令用同尺寸中性描边，行内操作或文字导航才用 text 或 link。行操作见[行操作组](#行操作组)，颜色见[角色矩阵](#按钮角色与完整状态矩阵)。
- 按钮、帮助、收展用 `--app-focus-ring` 的 2px 实色主色框，独立按钮用外框，列表、卡片及裁切容器用内框。导航伪元素与输入原生焦点不重复绘制。

<a id="compact-object-lists"></a>

<!-- design-contracts:start -->
状态与组件入口的机器事实源为 `frontend/scripts/design-contracts.json`；本段由 `npm run check:contracts:docs` 核对，禁止在段外重复定义这些列表状态。
基础列表使用 `.app-interaction-list-item`，需要明确条目边界时显式叠加 `.app-interaction-list-item--outlined`；样式唯一入口为 `styles/global.css`。
共享变量 `--app-interaction-selected-background` = `color-mix(in srgb, var(--el-color-primary) 6%, var(--el-bg-color))`。
共享变量 `--app-interaction-selected-marker` = `inset 3px 0 var(--el-color-primary)`。

| 状态 | 共享声明 |
|---|---|
| 基础列表普通 | `border: 1px solid transparent`；`border-radius: var(--app-radius-item)` |
| 基础列表选中 | `background: var(--app-interaction-selected-background)`；不得覆盖 `box-shadow`、`border-left` |
| 描边列表普通 | `border: 1px solid var(--el-border-color-light)` |
| 描边列表选中 | `border-color: var(--el-color-primary)`；`box-shadow: var(--app-interaction-selected-marker)` |
| 列表按下 | `border-color: var(--el-color-primary)`；不得覆盖 `background`、`background-color` |
| 基础列表悬停 | `background: var(--chrome-bg-soft-hover)` |
| 描边列表悬停 | `border-color: var(--chrome-border-strong)` |

基础与描边列表的边框占位和圆角由共享入口维护，共同消费选中浅底、键盘焦点、禁用/加载守卫及减少动画偏好，不浮起。描边列表变体仅显式接入时启用，当前由方案选择器承接筛选、评分、买卖方案；角色与字典候选保留基础列表形态。图标候选使用紧凑选择角色 `.app-interaction-choice--outlined`，由共享选择状态承接边界、主色选中和焦点。消费方通过共享扩展点表达差异，不得私写状态配方。
<!-- design-contracts:end -->

- 导航型语义标签使用 `.app-interaction-link`，悬停/焦点增加下划线并保留原有状态色；选择型标签按自身选中语义表达，不套用链接下划线。禁止用 `filter: brightness()` 同时改变文字、边框和底色；无悬停设备不新增 hover 反馈。
- 说明触发器 `HelpTip`、`HelpHint`、`DataMetricDetails` 复用 `.app-interaction-help` 的颜色：默认中性字和中性填充，精细指针悬浮或键盘聚焦时主色底和白字，聚焦独立显示共享焦点环；领域组件只维护内容和几何，不用于执行命令。
- 分组标题统一接入 `.app-section-header`：配置面板一级标题与权限树分组使用同一不透明浅底；设置抽屉标题及配置面板二级标题显式使用 `--plain` 透明形态。背景、圆角与轻量标题装饰线色由 `borders.css` 维护，外沿由宿主 `.app-surface` 拥有，标题不叠加实体外框。高度、排版与业务操作归组件，消费方不重配材质。可折叠标题直接接入 `.app-interaction-disclosure`；包含复选框等独立操作时，由原生 `.app-section-header__trigger` 将悬停、按下和内焦点环委托给标题行，不把复选框焦点或点击当成折叠操作。静态标题不响应状态。
- 自定义入口与原生控件的按键、ARIA 状态、子控件事件和禁用行为统一遵循[键盘能力与适用边界](#键盘能力与适用边界)。
- 工作区命令按钮保持平面、清晰边界和轻状态反馈，不使用渐变、高光内阴影、厚重投影或装饰性位移；用按钮承载的导航入口、可选卡片遵循下文“菜单与交互卡片”角色规则。状态呈现见下方矩阵；loading 使用 Element Plus `:loading`。
- 图标统一使用 Element Plus 图标或项目既有 SVG，同一区域保持相同描边气质；禁止用 `⚙`、`✕`、emoji 等 Unicode 字符充当界面图标。
- 纯图标异步操作必须使用 `AppIconButton` 的 `loading`，不得在页面内为图标按钮新增私有旋转动画或把 loading 混同为 disabled 灰态。图标按钮默认提示、文案覆盖和显式豁免统一遵循本节提示契约；不得在页面另建自动提示链路。
- Unicode 禁令针对交互图标、操作按钮和纯图标控件；业务公式、状态文案里的箭头/对勾/叉号可作为局部文案保留，但不得用于按钮图标。选择态勾选标记也使用 Element Plus 图标或项目 SVG，不使用 Unicode 字形。
- 自定义原生 `<button>` 仅保留给导航、登录主视觉切换、规则摘要 disclosure 等具有独立语义和结构的专用控件，并在实现中保持专用 class、键盘语义和必要的 ARIA 状态；普通命令和纯图标操作不得借此绕过统一组件。
- 确需保留的输入与复合选择控件在禁用或只读状态下保留外形，边框消费 `border`，文字消费 `textMuted`；是否保留先按[编辑态与阅读态](#编辑态与阅读态)判断，本条不要求阅读态保留全部编辑控件。Element Plus 的边框与文字适配统一由 `borders.css` 承接。禁用控件底色通过 `--el-disabled-bg-color` 读取，当前由 `useLayoutPreset.ts` 映射为 `surfaceHover`；允许与悬停基础色同色，但不表示控件可交互，禁用状态仍通过文字、边框和光标表达，禁用项不响应 hover。按钮和分段选择的禁用呈现见下方矩阵。
- 夜间模式的复选框、单选框、输入边界和表格行悬浮必须使用强边框或主色反馈；空框、选中、禁用三态均需肉眼可辨。
- 多行对象选择卡片的普通项必须保留共享卡片的中性边框；选中项通过主色边框和定位标记强调，不能只给选中项画边界。宿主透明边框只用于共享交互表面占位，不得把可见表面的边框 token 置为透明。
- 工具栏按钮应贴近其影响区域，避免页面右上角堆积所有操作。
- 操作位置按真实影响范围判断，不按“新建 / 保存 / 刷新”等动词机械归类：作用于整页或页面唯一主任务的主操作统一放页头 `.page-head-actions`，位于 `PageSettingsTrigger` 左侧并使用默认 32px 尺寸；只作用于当前页签、局部表单、选中对象或局部区块的命令必须留在对应区域工具区，不进总页头。
- 确定操作归属后，再按实际内容和相邻结构选择横向位置，不将“局部工具区”等同于“统一靠左”：含筛选输入、工作对象或范围选择时，从左侧按任务阅读顺序排列；只有保存、还原、刷新等命令且左侧没有关联输入时，优先在所属内容区域内右对齐，避免紧贴左侧页签导航形成第二排竞争焦点。需要与具体对象或输入就近操作时保持关联，不将所有按钮机械推到最右侧。`AppTabToolbar` 以 `actionsAlign` 承接差异，页面不写私有对齐样式；纯命令组的错误或校验反馈独立放下方左对齐。空间不足时命令保持 DOM 顺序自然换行，核心操作不裁切或隐藏，输入和草稿不因重排重建。
- 顶栏状态和工具按 `32px` 控件基线对齐、间距 `6px`。交易日等状态项使用“图标 + 弱标签 + 强值 + 5px 状态点”的轻量结构；无详情权限时使用只读 `role=status`，不得伪装成禁用按钮，也不得使用永久渐变、内阴影或大胶囊底板。

#### 编辑态与阅读态

- 阅读态逐项核对控件用途。分组标题、标签或正文已表达的信息移除重复控件，唯一业务信息用静态文本、字段—值或状态呈现。
- 临时禁用（保存、加载或前提未满足）保留编辑上下文。权限受限时区分可读信息与需说明原因的禁用操作。切换验收覆盖完整值、单位、条件关系和阅读操作，隐藏控件须退出焦点路径，切回编辑后保留值和分组状态。

#### 分段选择

选项共用 `PageSegmented`，组内等分并受父容器约束。抽屉由 `PageDrawerSurface` 提供 fill 上下文，覆盖插槽和嵌套组件。外部默认随内容，需铺满显式 fill。多组并列提供可访问名称。消费方仅管理外部排列和间距。

主色分段（`tone="primary"`）和所有页签分段（`variant="tabs"`，含中性页签）都须在 [segmentedRoles](frontend/scripts/design-contracts.json) 登记文件、可访问名称、外观和任务依据。

| 使用场景 | 外观与反馈 |
|---|---|
| 表单参数、局部工具和设置枚举 | 默认 neutral + contained，连续底板、独立边框、平面选中项。`themeSelectionVariables()` 派生轨道和选中面。中性悬浮只用 `--page-settings-seg-hover-bg`，首帧与运行时一致，明暗下普通、悬浮、按下可辨。库 el-segmented 共用中性材质。 |
| 页面和主工作区模式、主查询范围 | 可用 primary。未选悬浮用主色浅面，选中用主色实面。悬浮和按下不得盖住选中标识。 |
| 轻量视图切换，如图表周期 | tabs 用表格正文、透明背景、选中下划线。tone 只改变底线语义，悬浮和按下仅增强未选文字，沿用同一组选项和测试锚点。 |

- 普通字重 400、选中 500，无选中投影。按钮式单复选保留实色选中，紧凑选择保留主色选中和独立焦点，均同用上述字重，辅助数量保持 400，组标题 600。
- 遵循[操作行尺寸](#按钮与输入)。视觉环境抽屉用宽松密度，比例和明暗模式独占整行并显式 large。页面设置普通枚举随页面密度。只读时保留的编辑选项禁用，阅读切换仍可操作。禁用不响应悬浮或按下。另见[状态矩阵](#按钮角色与完整状态矩阵)、[键盘](#键盘能力与适用边界)与[动效](#动效与状态过渡)。

#### 行操作组

按钮操作菜单（`AppRowActions` 的“更多”、`AppSortControl` 与 `AssetVisibilityActions`）统一消费 `.app-command-menu-popper`：宽度按最长菜单项的完整内容（文字、图标及必要内边距）自然撑开，不设固定宽度或组件库默认最小宽度；上限为 `global.css` 的 `--app-command-menu-max-width=160px`，并受应用画布安全宽度约束。超过上限的文字换行，菜单项高度随内容增长，禁用与加载态仍完整承载。选择器候选、应用导航和包含表单/详情的浮层遵循各自容量契约。

表格 `label="操作"`、自绘表格行、列表项和编辑器条件行的行内按钮组优先复用；动作默认为 `kind="command"`，进入详情、页面或对象上下文时显式声明 `kind="navigation"`，分别由共享入口渲染 text/link；更多触发器与菜单项使用命令角色。首个未显式指定语义色的行内高频动作使用主色，普通次要动作使用常规正文色，禁用态使用弱文本色并满足语义 token 规则定义的文字层级阈值，停用/禁用/终止/删除等破坏性动作使用危险色；动作始终清晰可见，不对整组做透明度弱显；低频或危险动作可设置 `placement: 'more'`，更多入口必须由 Element Plus 点击浮层承接定位、层级、点击外部关闭与 Esc 关闭，菜单命令继续使用 Element Plus 按钮并呈现真实 loading，不得在页面内手写多行按钮、原生命令按钮或自建全局浮层监听。**宽度折叠契约**：单动作或仅需“更多”的列声明 `role="action-compact"`，两个及以上候选动作声明 `role="action"`。列下限和行内容预算由 [AppRowActions](frontend/src/components/AppRowActions.vue)、[AppTableColumn](frontend/src/components/AppTableColumn.vue) 及 [rowActionColumnWidth.ts](frontend/src/components/table/rowActionColumnWidth.ts) 的 `ROW_ACTION_COLUMN_WIDTH_CONTEXT` 共同承接；页面不复制测量、上报和预算公式。非表格动作组按所属容器宽度折叠。两类操作列统一居中表头与单元格，不允许调用方手写覆盖。单动作最低完整显示；多动作最低保留两个操作入口，可由两个直接动作或“首个直接动作 + 更多”构成，“更多”本身计作一个入口；除调用方明确把全部动作设置为 `placement: 'more'` 外，禁止退化为仅“更多”。操作列不参与表格富余空间分配，余量留给名称、描述等内容列；超过最低组合后仍按实际可用宽度尽量展示更多直接动作，装不下的动作自动收进“更多”菜单，不硬截断；`inline-limit` 是行内数量硬性上限；显式 `placement: 'more'` 的动作恒入更多；预算与兜底算法统一见 [rowActions.ts::computeRowLayout](frontend/src/components/rowActions.ts)，状态颜色见下方矩阵。

隐藏测量副本须保留固有尺寸供宽度计算，同时隔离其布局与滚动溢出；不得撑大页面或表格的滚动范围，也不得用 `display: none` 使测量失效。

#### 按钮角色与完整状态矩阵

`type` 表示动作语义，`plain / text / link` 表示强调程度，`size` 只改尺寸。标准命令与图标配方见 [buttonStates.css](frontend/src/styles/buttonStates.css)，导航、说明及紧凑选择见 [global.css](frontend/src/styles/global.css)。下表继承共同状态，最后一列列出例外。

- 禁用或加载优先于按下、悬浮和默认。行为由属性阻止。禁用用中性弱文字、背景及边框，无底角色保持透明。加载保留角色色和旋转标识，禁用灰与白色蒙层均不适用。键盘焦点环独立叠加。选中、展开取业务状态，不能从焦点、悬浮或 `is-active` 推断。
- 仅精细指针支持悬浮时启用 hover，触摸保留按下。共享颜色过渡 180ms，减少动态效果时只保留必要加载标识。按文字、背景、边框分开处理，禁止整体 brightness 或整组透明度。

| 角色 | 默认 | 悬浮与按下 | 独立状态或例外 |
|---|---|---|---|
| 默认 / info 有框（含 plain、dashed） | 正文、基础面和普通边框 | 默认用主色文字、边框和分级浅面。info 用强正文、强边框和中性面 | 无选中态 |
| primary、success、warning、danger | 实色白字、原色底边。plain / dashed 用原色字、浅面与语义边框 | 实色背景和边框悬浮变浅、按下变深。plain / dashed 的浅底逐级增强，边框改用语义原色，见[按钮状态样式](frontend/src/styles/buttonStates.css) | 不用主色覆盖显式语义 |
| text | 正文或语义字，无底、边框、下划线 | 中性和 info 悬浮用纯主色，显式语义及按下沿各自色相增强。浅色向黑、暗色向白，悬浮与按下分别保留原色 88%、80% | 显式展开保留轻量中性底 |
| text + bg / 更多菜单行 | 前者中性悬浮底，后者用 text | 保留对应悬浮和按下面 | 菜单容器管理展开 |
| link | 中性或语义字，透明 | 中性和 info 转主色，显式语义保留，下划线按下加粗 | 聚焦带下划线，禁用取消下划线 |
| `AppIconButton` | ghost 透明，soft 中性底，无框 | 默认图标转主色，其他保留语义。悬浮混入 55% 中性悬浮面，按下用完整悬浮面 | `aria-expanded` 或 `aria-pressed`，已选主色字与浅底，悬浮不覆盖。禁用优先，加载替换图标 |
| 关闭与清空 | 次要文字，透明 | 强文字、中性悬浮和按下面 | 保持关闭语义 |
| `app-interaction-help` | 中性文字、填充与边框 | 悬浮和聚焦主色底白字，不模拟执行 | 无说明不渲染，无禁用、加载或选中 |
| `PageSegmented` | 见[分段选择](#分段选择) | 未选项按中性或主色反馈，tabs 仅增强文字 | 内焦点环，禁用保留当前选择并弱化未选项，父容器负责加载 |
| `.app-interaction-choice` | 中性文字、基础面与边框 | 未选中性悬浮，按下强调边框 | 内焦点环，`aria-pressed` 选中保留 6% 主色浅底与主色边框，遵守宿主禁用，无加载 |
| 摘要折叠 / 顶栏状态 | 透明、上下文文字 | 中性反馈，摘要轻量 | 展开保留箭头和 `aria-expanded`。静态或只读无点击，无加载 |
| 导航、卡片、指标分段 | 见[菜单与交互卡片](#菜单与交互卡片) | 忙态或禁用不悬浮、不位移 | 保留选择边线或底线 |
| login-primary | 品牌渐变 | 悬浮位移和投影，按下归位 | 品牌色 2px 焦点环，禁用 70% 透明度，加载在按钮内防重，仅登录注册 |

**按动作后果选色**

| 动作角色 | 接入方式 | 边界 |
|---|---|---|
| 页头唯一主命令 | 实色 primary | 如数据质量的“立即质检”；并行同级命令才按上下文使用 plain，不用颜色表达是否已成功 |
| 刷新、查看、标记正常、数量快捷填充等次要命令 | 默认或 info；按位置用 plain/text | 可用文字用正文色，不能伪装成禁用弱文字 |
| 恢复、覆盖、结算等需要用户留意后果的命令 | warning | 不按功能名称随意增加警告色 |
| 确认启用或明确正向状态变更 | success | 普通诊断／查询本身不表示成功 |
| 删除、停用、终止等破坏性命令 | danger | 买入／卖出使用命令主色，交易方向由文字及邻近金融色标识表达 |

- info 基色、RGB 与派生色取当前正文色。语义文字、实色底及主色分段直接使用主题原色，可读性在主题评审处理，不另算常态色。RouterLink 主色导航复用 `.app-interaction-link.app-interaction-link--primary`。
- 消费者只管几何，不得覆盖共享交互色或回退到库通用填充。静态名称颜色只匹配非链接分支，独立金融值和状态保留相应 token。已办和只读用状态标签或中性面。
- 静态 link 声明导航意图，动态 text/link 仅 `AppRowActions` 按 kind 切换。专用原生角色按文件精确登记，登录仅品牌提交和保留当前底线的 `login-tab`。认证导航用 link、验证码用 text、预设用标准按钮、主题切换用图标按钮。复合选择、输入、分页、树遵循自身模型。新增角色同步本表、共享实现与代表性消费验证。

#### 列表高级搜索

- 列表筛选区统一判断 ≥3 个可收纳条件的门槛；0～2 个全部展示。搜索项与默认常显组合登记到 `searchGroups.ts`，页面按字段插槽提供原有控件和生效摘要、清除回调、适用性及错误状态。新增列表或增加搜索项时同步检查接入，不能仅按路由数量判断；静态表、编辑器和运行参数区不套用。
- 常显两个字段，其余放筛选条下方的高级区；每个分区内部保持条件选择在前、文本输入在后。工作对象、研究日期、统计窗口等整页上下文固定展示；范围输入保持整体。高级搜索入口与重置、排序位于常显命令区，排序仍为该命令区最后一项，命令区占满剩余宽度，保留排序控件右对齐。
- 收展和常显成员替换仅影响展示，不发查询、不归页、不清空、不重建字段控件。普通进入默认收起，查询条件仍为会话态。展开区域在分隔线下独立显示弱化标题“高级条件”，下方排列筛选控件，不增加图标、背景或按钮；收起时保留“高级条件：”摘要。标题、摘要与上方操作行使用相同横向内边距、保持左对齐。高级区限制摘要包含默认生效条件，计数按逻辑字段而非多选值数量；全选或无约束状态不计数。摘要删除只清除对应字段限制，重置筛选则按页面既有默认一次恢复全部筛选。
- 已生效条件摘要统一使用 `el-tag type="primary" effect="light"`：主题浅底与主题色边框表达条件正在生效，内部定位／展开命令使用默认中性 `el-button text` 保持正文可读性，悬浮／按下通过文字色反馈并保留键盘焦点；清除入口复用库关闭行为及共享关闭配方。摘要不是静态属性或可切换选项，不使用 info 灰底、深色主按钮背景或伪选中属性表达状态；页面不覆盖其颜色。主题变化消费现有变量，不新增颜色算法。
- 页面设置的「组件设置 → 对应列表 → 常显搜索条件」用复选框勾选两个常显条件；未选满时保留草稿并提示，选满自动保存，配置走 PG 布局 page/user 层及既有归属隔离。动态权限、业务模式可收窄候选；旧字段失效时保留有效成员并补默认。保存失败保留待保存值并明确提供重试，不额外提供常显条件恢复按钮；统一通过抽屉底部恢复默认清除全部布局用户覆盖，同时丢弃未完成选择。关闭抽屉也丢弃未选满的草稿。
- 输入框、下拉已有占位提示以及自带标签的复选框/开关不重复添加标题；无可见提示的控件通过 `selfLabelled: false` 显示左侧标签。筛选控件统一垂直居中、同一行尺寸一致；百分比宽度依赖包裹层时须改为明确宽度与 `max-width` 上限，避免下拉收缩成箭头。
- 长条件区受控滚动，保证列表仍可操作；窄屏单列。条件错误显示在字段旁并阻止无效查询和收起；摘要定位展开后聚焦原控件，收起时焦点回到入口。

#### 查询、重置与刷新

- 普通列表的筛选/查询类控件（关键字、下拉、日期、分段、勾选、分页、排序）改选或输入后必须自动查询；除分页换页只查询当前页外，条件变化同时回到第 1 页。关键字统一防抖，普通列表筛选条不设置“查询”按钮；确需完整条件显式提交或高成本查询时，使用“查询”并标记为显式查询主命令。一次性执行、运行、评估、保存等动作型提交不属于筛选查询，继续使用显式命令。
- 列表筛选条按“范围/日期/下拉/勾选等条件 → 文本搜索框 → 重置筛选等命令 → 排序”排列；存在多个文本搜索框时连续放在全部条件选择之后。排序统一复用 `AppSortControl` 并固定为所属操作栏的最后一个控件；空间不足时保持该 DOM 阅读顺序自然换行，不把搜索框插入条件选择之间，也不把排序拆散到其它位置。
- “重置筛选”只用于恢复用户主动改变的查询条件。存在两个及以上独立筛选项、复合条件、持久化或不易识别的非默认条件，或者筛选无结果后需要一键恢复时，应提供“重置筛选”；只有一个可清空输入或一个带“全部”的简单选择时，优先使用控件自身清空能力，不机械增加按钮。控件数量只是辅助判据，若页面的工作对象、运行参数或必选业务上下文没有合理默认值，不得为了凑重置按钮而清空。
- 回测、试算等多参数执行表单使用“重置参数”，恢复当前模式的初始日期、数值和开关，并清除资产选择、临时加载项、历史记录投影、执行结果及错误；不得连带清空历史记录列表或修改页面设置中的长期默认值。默认参数且没有载入记录/结果时按钮禁用；重置后的必选资产允许为空，由现有必填校验阻止无效执行。
- 筛选条中的按钮统一命名为“重置筛选”，当前声明的筛选状态与页面默认值一致时禁用；筛选无结果空态可在确有生效条件时补充同名按钮。点击后只恢复该区域声明的筛选默认值、回到第 1 页并合并触发一次查询；不得顺带改变排序、当前业务对象、表格选择、页面布局或用户偏好，除非这些状态在该页面被明确声明为筛选条件。
- “刷新”只用于按当前上下文重新同步服务端数据。当数据在页面之外由后台任务、定时采集、其他协作者或外部数据源变化，且立即获知变化属于当前页面的正常任务时，应保留手动刷新；当前页面操作成功后已自动重载、数据只随本页操作变化、或自动刷新已足够及时且手动同步没有额外价值时，不增加刷新按钮。不能仅以“接口可以再次请求”为理由添加刷新。
- 刷新必须保留筛选、排序、分页、当前对象、选择状态和已输入但未提交的草稿，只重新请求对应数据；异步刷新使用 `loading` 防重复提交。整页刷新放页头，局部表格或页签刷新贴近受影响区域；加载失败由对应异常态提供“重试”，不因已有重试入口机械增加常驻刷新。
- 重置与刷新分别按“是否需要恢复用户查询状态”和“是否需要同步独立变化的服务端数据”判断，不默认成对出现。存在自动刷新时，只有用户仍需要立即同步才同时保留手动刷新，并明确自动刷新状态。
- 编辑草稿回到已加载版本使用“还原修改”或同等明确文案；已保存配置回到系统基线使用“恢复默认”，并按未保存内容或持久化影响决定是否确认；密码重置等业务命令必须写明对象或在弹层标题中建立明确上下文。以上命令不属于“重置筛选”，不得共用其状态或行为。

查询区域的内容状态与操作状态分开建模：内容继续使用 `ready / loading / empty / error`，操作只使用下表状态。页面可以用现有 `ref / computed` 表达，不要求为了状态名创建同名变量，但行为必须一致。

| 操作状态 | 进入条件 | 查询控件 | 重置筛选 | 刷新 | 结果与退出 |
| --- | --- | --- | --- | --- | --- |
| `idle-clean` | 无前台请求，查询条件等于声明默认值 | 可用 | 禁用 | 满足刷新准入时可用 | 修改条件进入 `idle-dirty` 或 `querying` |
| `idle-dirty` | 无前台请求，至少一个查询条件偏离默认值 | 可用 | 可用 | 满足刷新准入时可用 | 重置先同步写回默认值，再合并发起一次查询 |
| `querying` | 条件、防抖、分页或排序触发前台查询 | 保持可用，不锁死连续输入 | 仍按条件是否偏离默认值判断 | 同一数据区域正在同步时锁定 | 最新有效请求成功后进入 clean/dirty；失败进入 `error` |
| `resetting` | 用户点击“重置筛选”到默认值写回完成 | 默认值必须同步写回 | 立即禁用，防止双击 | 同一数据区域锁定 | 不单独停留；合并为一次 `querying`，不得触发多次 watcher 请求 |
| `refreshing` | 用户主动按当前上下文同步服务端数据 | 保持当前值，不清空、不改写 | 保持原有 clean/dirty 判定 | 使用 `loading` 并阻止重复点击 | 成功回到原 clean/dirty；失败进入 `error` |
| `error` | 用户主动查询、重置后的查询或刷新失败 | 保留用户当前值，可继续修正 | 仍按 clean/dirty 判定 | 解除锁定，可再次刷新 | 对应区域由错误态接管；新请求进入 querying/refreshing |

- 查询控件在 `querying` 中保持可操作，连续输入产生的请求必须取消旧请求、合并串行，或用请求序号保证只有最后一次有效响应可以提交到页面状态；禁止较慢旧响应覆盖较新条件。输入防抖只减少请求，不替代过期响应保护。使用请求序号时统一复用 `frontend/src/utils/latestRequestGuard.ts`，不得在新页面继续复制私有计数器；已有取消请求或领域级竞态编排可以保留，但必须覆盖同一不变量。
- 同一数据区域的刷新按钮以该区域前台同步状态绑定 `:loading`；Element Plus loading 作为可见反馈并阻止重复点击，不得只用 `:disabled` 冒充进行中。业务前置条件不满足时可以额外 `:disabled`，但 loading 与 disabled 必须分别表达“正在执行”和“当前不可执行”。请求无论成功、失败、取消或过期都必须在 `finally` 或等价收口中释放锁定态。
- “重置筛选”是同步恢复查询状态后触发查询，不把列表查询耗时伪装成持久化重置，因此通常不显示独立 loading；按钮必须通过 `:disabled="!hasFilters"` 或等价计算在 clean 状态立即锁定。仅在有生效筛选的空态中出现时，可以通过条件渲染代替 disabled。若动作会写服务端、清除覆盖或恢复持久化配置，它不属于筛选重置，必须使用对应明确命名、独立 loading，并按影响决定确认。
- 同一数据区域同一时刻只允许一个会提交结果的前台请求；不同独立区域可以并行。自动轮询属于后台保鲜，不占用手动按钮 loading，但必须与前台请求共享过期响应保护，不能覆盖更新的数据。
- loading 期间保留按钮稳定语义名称，由组件旋转图标表达进行中，不把“刷新”临时改成“刷新中”导致宽度跳动。纯图标刷新同样必须把同一同步状态传给 `AppIconButton.loading`。
- 后续页面固定使用：筛选恢复为“重置筛选”，同上下文同步为“刷新”，失败请求重放为“重试”，只读取任务状态为“刷新状态”，重新运行业务任务为“重新执行”或“重新计算”，草稿回退为“还原修改”，持久化基线恢复为“恢复默认”，覆盖删除为“清除用户覆盖”，领域重置必须带对象名。

#### 键盘能力与适用边界

键盘支持按控件语义统一，不为所有可点击对象强加同一组按键。焦点只表示键盘操作目标，选中、展开和业务执行分别由 `aria-selected`、`aria-pressed`、`aria-expanded` 与实际状态表达。鼠标和键盘必须进入同一个业务处理函数，遵守同一权限、禁用、加载与确认流程。

| 能力 / 场景 | 支持按键与结果 | 实现入口与边界 |
|---|---|---|
| 顺序聚焦 | Tab / Shift+Tab 前后移动 | 原生 DOM 顺序；禁止正数 tabindex；禁用命令不进入正常焦点顺序，说明性只读入口可聚焦阅读 |
| 普通按钮、图标按钮、折叠按钮 | Enter / 空格执行；折叠保留展开状态语义 | 原生 button / Element Plus / AppIconButton 自带行为，不再合成第二次 click |
| 链接 | Enter 跳转；组合键、打开新标签等遵循浏览器 | 原生 a / RouterLink；空格仍用于滚动，不按命令按钮处理 |
| 自定义卡片、标签、列表命令 | Tab 到达，Enter / 空格复用 click | `directives/keyboardActivate.ts` 的 `v-keyboard-activate`；显式提供 role、tabindex、名称及动态状态；只接受焦点目标自身事件，不激活子按钮的父操作 |
| 工作标签 | ← / → 循环移动，Home / End 到首尾；Enter / 空格激活 | `WorkspaceTabs` 使用单一游走 tabindex；方向键仅移动焦点并滚动至可见，不提前切页；关闭按钮保持独立入口，沿用未保存确认和关闭后焦点恢复 |
| 分段选择、独立选择列表 | Tab 到各按钮，Enter / 空格选择 | `PageSegmented` 和规则列表使用 group + button / aria-pressed；tabs 外观不等同于 ARIA tablist，不虚报 listbox/option 的方向键能力 |
| 列表与树的条目排序 | 聚焦把手后空格 / Enter 拿起，再按 ↑ / ↓、Home / End 预览位置，空格 / Enter 确认；Esc、Tab 或失焦取消 | `AppDragHandle` → `useReorderInteraction` → `reorderKey`；未拿起时方向键不触发排序；树键盘排序限当前兄弟组，跨层通过拖动或已有上级选择与保存流程完成；命令拒绝重复和输入法/组合键，方向移动允许长按；仅接管把手自身事件，不覆盖树节点导航和浏览器快捷键 |
| 单行输入确认 | Enter 搜索、登录提交或提交周期参数 | `utils/keyboard.ts` 的 `submitOnEnter`，在 keydown 处理；输入法确认、长按及组合键不触发；多行输入保留换行；无自动提交语义的输入不添加 Enter 命令 |
| 左右分栏 / 图表上下分区 | 对应方向键按步长调整，Home / End 到允许边界；允许长按 | `keyboardRangeValue` 由 `AppSplitWorkspace`、`StockChartWorkspace` 共同消费；遵守当前最小尺寸，图表只调整相邻两区，沿用拖拽的草稿与提交链路 |
| 选择器、日期、菜单、树等复合控件 | 按组件库提供的方向键、确认、退出行为 | 优先复用 Element Plus；不得以全局事件覆盖其输入或导航，不承诺业务表格支持电子表格式方向键编辑 |
| 弹窗、抽屉与提示 | 弹层内焦点与 Escape 按共享组件配置；关闭后恢复有效触发目标 | AppDialog / PageDrawer / AppDetailDrawer 与组件库负责焦点约束；AppHoverInfo 负责聚焦说明和 Escape 收起；有未保存或提交约束时沿用业务关闭守卫，禁止新增全局 Escape 关闭全部弹层 |
| 可点击表格行 | Tab 到行内命令，Enter / 空格执行 | 整行点击只是快捷入口，必须保留行内按钮作为等价键盘入口；不把 tr 改为按钮，不接管表格方向键；可隐藏的业务列不能成为唯一入口 |
| 页面业务快捷键 | 当前仅盘感训练：→ 下一日 / 末日结算，B 买入当前量，S 卖出当前量 | `usePageShortcuts`；运行态、具备 training:trade 且对应动作可用时生效；鼠标与键盘共享异步互斥和错误反馈，按钮标注快捷键并提供适用说明 |

- 公共判断位于 `utils/keyboard.ts`：自定义命令不接管已消费事件、输入法组合期（含 keyCode 229）、Ctrl / Meta / Alt / Shift 组合键；命令不接受自动重复，方向导航与尺寸调整允许自动重复。浏览器复制、粘贴、查找、刷新、撤销等快捷键保持原行为。
- 页面快捷键还必须让位于 input、textarea、select、contenteditable、链接、按钮和所有 tabindex 控件；有可见 dialog、alertdialog、menu、listbox 或日期面板、页面隐藏或 KeepAlive 失活时暂停。监听在恢复时幂等注册，失活和卸载时清理；异步动作结束前不重复执行，失败需向用户反馈。
- 权限判断必须在快捷键的共享业务入口执行，不能仅依赖模板 `v-permission`。加载、无权限或数据状态不允许时，不消费按键、不发请求；快捷键不替代服务端鉴权。
- 未声明的全局保存、删除、返回、撤销、图表十字线键盘移动等不属于当前能力；需要时先明确作用域、冲突、替代入口和反馈，再接入共享机制。不得以“统一键盘”为由接管系统快捷键。

### 提示、截断与可访问名称

Tooltip、popover 和说明提示不得溢出到左侧菜单；说明性文字使用 §3 的统一说明入口，不在页面堆放长文或复制私有提示结构。

以下是全站提示准入的唯一规则；表格、按钮和响应式清单引用本节，不另建默认行为。

| 对象 | 默认行为与接入方式 |
|---|---|
| 可访问名称 | 图标命令必须提供具体、非空的 `label`；`AppIconButton` 用它同时提供可访问名称和默认用途提示，不能仅传 `aria-label` 绕过统一入口。其他控件的可访问名称不自动生成气泡。 |
| 关闭、清空、移除临时界面，完整可见的名称、数值和普通文字命令 | 不显示重复说明。关闭入口复用 `AppCloseButton`，内部统一豁免默认提示；字段清空沿用库内置行为。自有图标清空等确有重复信息的入口可显式 `:tooltip="false"`；普通文字命令不因存在名称自动弹提示。 |
| 纯业务图标入口 | `AppIconButton` 默认以 `label` 显示用途提示，内部复用 `AppHoverInfo`；省略 `tooltip` 或传空字符串均回退 `label`，字符串覆盖文案，只有布尔 `false` 显式关闭。页面设置、任务中心、编辑／新增、自选星标、走势对比等均消费此默认机制，切换动作的名称与提示随当前动作及对象名称更新。额外操作说明可覆盖默认文案；外层已有同一用途的提示时优先收口到按钮 `tooltip`，确需保留外层时必须显式关闭按钮提示，避免双重气泡。 |
| 必要的错误、状态和命令说明 | 使用 `AppHoverInfo`；命令或禁用原因使用 `AppActionHint`，行操作通过 `AppRowAction.tooltip` 接入；只读标签仅在拥有归属、日期或只读等补充信息时提示。 |
| 字段帮助与多段说明 | 单块解释使用可见 `HelpHint`，结构化说明使用 `HelpTip`；不得把整块指标或卡片变成无标记的隐形说明区。 |
| 真实截断的菜单、标签、选项和表格原文 | 由 `AppOverflowTooltipHost` 自动检测；原生省略判定须确认横向裁切生效，覆盖缩放下整数宽度相等但文字已发生亚像素截断的情况，同时容忍盒边界与文字坐标的取整误差，不能仅凭 `text-overflow` 声明或 `scrollWidth/clientWidth` 判定；内容完整时不显示。原文默认来自真实内容/输入值，原文不在 DOM 时显式提供 `data-overflow-tooltip-content`，该属性只提供内容，不强制触发。 |
| 图表行情读数、点击菜单与操作面板 | 保留所属共享图表或点击交互机制，不转换成普通悬停说明。 |

**说明图标与内容格式**：先判断读者要了解的是“规则”还是“当前对象的补充事实”，再选择入口；共用悬浮机制不意味着统一图标或强制统一正文结构。

| 场景 | 入口与组件 | 正文格式与边界 |
|---|---|---|
| 单一口径、单位、公式、适用范围或字段含义 | `?`，`HelpHint` tooltip | 直接说明一个概念，必要时附公式或范围；不把已显示的当前值再包装成明细表。 |
| 多个独立规则、使用步骤、例子或注意事项 | `?`，`HelpTip` popover | 沿用 `HelpTipItem` 的具体问题或 warning 标题与 `ul/li` 内容结构；不因内容较长就改为统计明细。 |
| 当前对象的额外日期、分母、覆盖分项、来源或状态事实 | `i`，`AppHoverInfo` popover 与所属领域的明细组件 | 对象标题、字段—值、可选简短口径备注；数字带单位，日期明确是业务日、归档日、采集时间还是质检时间。至少提供一项常驻区域未显示的有效事实；允许完整分项中保留必要的主值上下文。 |
| 当前事实同时需要简短规则解释 | 一个 `i` 明细入口 | 分项用字段—值，规则放底部备注；不在同一对象旁并列重复的 `?` 与 `i`。纯规则内容仍使用帮助入口。 |

- 结构化帮助的 `HelpTip` 默认插槽只放 `HelpTipItem`。每项必须且只能传 `question="具体问题文本"` 或 `warning`：标题分别为具体问题加冒号、固定“注意：”；警告消费 `--app-warning-text`。标题下全部正文无论长短都使用语义化 `ul/li`，点号标记由组件统一呈现；调用方不得手拼标签、冒号、列表符号、颜色或项间距。两种帮助不以字符数作为硬边界，长说明须换行并遵守共享浮层宽度上限。
- 图标表达用途，正文结构由内容决定：`?` 可承载短提示或结构化帮助；`i` 的统计详情采用键值结构，并不要求所有普通信息文字都表格化。无额外说明或明细为空时不生成入口。新增或修改的多入口区域应提供带对象名的可访问名称，按“对象名＋用途”命名，避免多个入口都只叫“说明”。
- `0`、`—`、未采集与未检查须保持各自业务语义；核心异常、必要状态和操作必须常驻。浮层只读，导航与执行使用外部具名操作，不能靠悬浮才能发现或执行。

- 原生 HTML `title` 不再用作提示文案或触发信号；`nativeTitle` 接口已移除。组件的 `title` 标题属性、标题插槽、路由/业务标题及 iframe 可访问名称保留，不按字符串批量删除。
- `AppHoverInfo` 与截断宿主复用 `tooltipTiming.ts` 的停留门槛；鼠标停止后才显示，持续移动重置等待，离开/点击/Escape 关闭，键盘聚焦立即显示，鼠标点击及其引起的焦点归还不锁定提示；输入来源由 `useTooltipInputModality` 在显式说明和截断宿主间共享，不接管控件焦点。富内容 popover 允许移入阅读；点击菜单及图表读数不等待这个门槛。窗口失焦、页面转入后台或窗口尺寸变化时统一清除已显示提示、待显示计时及触发区域瞬态状态；界面比例与切屏适配复用 `useDisplayScale` 已有的 resize 通知，显式提示和截断提示共用一份监听。尺寸变化后按最后一次鼠标位置重新核对真实命中：仍命中且页面可见时重新计算停留门槛，保留切屏分阶段通知期间已经建立的静止鼠标意图；移走、遮挡、移除或已不再截断的目标不恢复。原位置再次移动或重新 Tab 聚焦也可恢复，无需离开再进入、点击或刷新；窗口恢复焦点不能视为新的键盘阅读意图，不自动重弹，后续鼠标停留或 Tab 聚焦仍按原规则显示。页面不得新增私有计时器或第二套监听。
- `AppHoverInfo` 的 `reference` 只用于稳定的虚拟锚点；图标按钮保留真实 button 根节点及原有权限、点击和加载语义。Tooltip 只管理 `aria-describedby`，不得覆盖按钮自身的 `aria-controls` / `aria-expanded` / `aria-haspopup`；Element Plus 锁版本补丁在更新与清理锚点时共同守卫，由 `AppHoverInfo.spec.ts` 的真实库回归覆盖。监听随锚点更换与销毁清理，缓存页面停用时清理瞬态显示。提示文案为空或不适用时不生成空触发层。
- 禁用原因通过 `AppActionHint` 的外壳悬停或键盘阅读；禁用按钮仍不执行，外壳不代理点击。`AppIconButton` 在禁用或加载时暂停自身提示；需要说明原因时由外壳承接，并显式关闭按钮提示。无权命令连同说明入口一起隐藏，权限过滤先于提示；加载状态不改成可执行状态。相同信息只出现一个提示，有用途说明的图标目标不再叠加截断气泡。
- 提示复用 `app-wrapping-popper` 的主题、排版和空间边界；共享 AppHoverInfo 允许在原方向空间不足时四向回退，并以双轴边界约束保持正文在视口内；简短说明与结构化帮助保留各自组件角色，不在消费页面私设颜色、字号或动效。

### 滚动条显隐

- 自建滚动区域统一使用 `AppScrollArea`；普通表格、宽表以及 Select、Dropdown、Cascader 等内部 `ElScrollbar` 统一由 `installScrollbarPolicy` 接管。导航与工作页签遵循同一规则，不保留始终隐藏的例外。禁止页面直接使用 `ElScrollbar`、原生 `overflow: auto/scroll`、私有滚动条样式或显隐参数。
- 横纵方向分别判断真实溢出；无溢出时不显示滑块或空轨道。悬停、所属区域内的键盘焦点、用户实际滚动和滑块拖动任一成立时显示；鼠标点击获得的普通焦点不锁定显示。滚轮、触摸移动、滚动按键或轨道操作提供滚动意图，实际滚动后才进入保持期；菜单切换、缓存激活、程序定位与尺寸收敛引起的位置变化不主动点亮滚动条。触摸不产生粘滞悬停，实际滚动后同样短暂显示。停止滚动后的保持时长和溢出容差唯一维护在 `components/scroll/scrollbarPolicy.ts`。
- 指针离开区域时，仍在拖动的滑块保持显示；释放、取消、窗口失焦或页面隐藏时清理瞬态状态。嵌套滚动按实际 viewport 分别记账，不把子区域滚动算到父区域；缓存页恢复后重新测量，不恢复旧的悬停或拖动状态。
- `LayoutHost` 操作区在正常空间保持自然高度；极低窗口中若操作区将挤掉主区，操作区通过 `AppScrollArea` 自身收缩内滚，给主区至少保留两行密度控件的可达窗口。主组件的 `minH` 不变，不足时继续走既有主内容区滚动兜底。
- 显隐仅控制滑块和轨道的透明度、可见性与命中，禁止改变内容宽高、列宽或滚动位置。应用内与受控浮层的轨道在公共策略接管前默认隐藏，避免初始化或缓存切换闪现。隐藏轨道不拦截点击；可见滑块和轨道继续复用组件库的拖动、点击与界面比例坐标换算。没有可聚焦子控件且发生溢出的 viewport 由公共层补齐键盘滚动入口，表单和导航不增加额外 Tab 停靠点。
- 视觉 token 唯一维护在 `styles/scrollbar.css`，颜色沿用现有主题中性色；减少动画偏好取消过渡，强制颜色模式在有溢出时保持显示。文本域等原生编辑控件保留浏览器滚动；图表画布内平移/缩放、浏览器自身界面不属于内容滚动条。
- `AppScrollArea` 的外壳只承担尺寸、表面和布局项职责；内容层通过 `--app-scroll-*` 布局变量或 `contentStyle` 承接 flex/grid、间距和内边距，禁止使用后代宽泛选择器影响嵌套实例。`as` 保留原生语义或既有四态/表单组件；不增加业务状态分支。位置恢复与测量通过组件暴露的 `viewport`、`scrollTo`、`setScrollTop`、`setScrollLeft` 和 `update` 操作真实滚动元素，不再读写外壳的 `scrollTop`。

### 数值展示与输入

下表统一列表、详情、图表、轴标签和悬浮提示的字段精度，仅用于展示，不改变底层业务值或数据交换精度。

| 业务类型 | 显示规则 | 示例 |
| --- | --- | --- |
| 普通小数 | 固定两位 | `12.30` |
| 行情价格、均价、均线 | 固定两位；领域契约明确支持四位价格时使用四位 | `12.30`、`12.3456` |
| 金额、费用、盈亏、市值 | 固定两位，整数部分千分位 | `1,234.50` |
| 涨跌幅、收益率、胜率、换手率、振幅 | 固定两位百分数 | `+3.20%`、`65.00%` |
| 百分比之间的差值 | 固定两位，单位为百分点 | `+2.30 个百分点` |
| 综合评分、分项得分 | 固定一位 | `85.0` |
| 市盈率、量比、盈亏比、夏普等倍数或比值 | 固定两位 | `18.50`、`1.25` |
| 相关系数 | 固定四位，不转百分数 | `0.8560` |
| 股票数、记录数、排名、交易天数 | 整数，规模型数量千分位 | `1,234` |
| 股数、手数 | 整数显示整数；允许小数时最多四位，去尾零 | `1,200 股`、`12.5 手` |
| 耗时 | 秒固定一位；毫秒整数 | `1.2 秒`、`350 毫秒` |
| 配置参数、指标阈值 | 按字段定义精度；无独立显示精度时保留原始十进制精度 | `0.0003`、`0.125` |

- 固定精度必须补零。最终展示使用十进制四舍五入，恰好一半按绝对值进位：`1.005 → 1.01`、`-1.005 → -1.01`。禁止拿格式化结果参与计算或提前对中间值舍入。
- 舍入为零统一正零，无 `+`、无涨跌色；非零极小值正常舍入，需要判断方向或阈值时通过详情或悬浮提示提供原始精度。缺失值为 `—`，禁止用零代替或泄漏 `null`、`undefined`、`NaN`、`Infinity`；加载、失败、不适用继续通过对应业务状态表达。
- 领域契约明确规定的无界结果等特殊值按业务语义展示，不套用缺失值规则；例如回测盈亏比的 `null` 哨兵与旧结果缺失字段的区分，见[回测架构](agent-works/architecture/backtest.md)。
- 涨跌额、涨跌幅、收益率、盈亏、净流入等方向字段正数带 `+`、负数带 `-`；价格、胜率、换手率、振幅、评分不带正号。比例必须显式声明 `ratio`（`0.1234 → 12.34%`）或 `percent`（`12.34 → 12.34%`），不得重复乘以 100。
- 完成性指标实际未完成时不得因舍入显示 `100.00%`，临界值显示 `>99.99%`；进度条的数值与文字分别消费共享入口，不能由组件默认整数舍入宣告完成。
- 金额必须使用千分位，规模型整数也分组；证券代码、年份、日期、标识符不分组。大数允许万、亿缩放，缩放后固定两位并保留业务单位；同一表格列固定单位并在表头标注，独立摘要允许自动换算。自动缩放舍入进位同步升级单位，不显示 `10,000.00 万`。金额、股数、手数和百分比不混用格式规则。
- `utils/numberFormat.ts` 是普通小数、价格、评分、比值、系数、数量、耗时及参数的共享展示底座，统一舍入、补零、负零、分组与空值。金额继续使用 `utils/money.ts`；行情百分比及比例、百分点统一使用 `utils/marketValue.ts`。原子指标输出类型由 `components/stock-chart/indicatorFields.ts` 维护；页面只声明业务类型、输入口径和必要单位，不得私写展示 `toFixed()`、百分比乘法、`toLocaleString()` 或分组正则。图表坐标换算、输入字段约束等非展示计算不受展示精度影响。
- 字段精度例外由领域契约和共享入口统一登记，不散落在页面。交易纪律价格四位契约见 [交易纪律架构](agent-works/architecture/trade-discipline.md)，由 `utils/tradeNumeric.ts` 提供展示入口；指标参数按指标定义展示，不能统一截成两位。
- 展示精度与输入精度分别定义。编辑时保留 `1.`、`1.20`，不强制补零或舍入；提交按字段契约校验，超精度明确提示，不静默截断。金额输入继续复用 `formatMoneyInput` / `parseMoneyInput`，精确定点输入使用 `FixedDecimalInput`，聚焦保留无分隔原始字符串，非编辑态可分组。粘贴千分位须正常解析。
- 精确十进制字符串不得先转 JavaScript `number`。普通展示和业务报表按本节格式；计算或数据交换导出保留原始数值，并在字段名/元数据标明原始单位和比例口径，不混入千分位、`%`、万或亿。
- `check:numbers` 纳入 `check:design` 门禁，检查私有格式化、可识别数量字段/集合长度的直接展示、数量列默认原值回显，以及金融读数的固定涨跌类或按未舍入值判色；数量条件、编辑绑定、日期/代码/版本标识和买卖身份色不按数量文本处理。定向测试覆盖补零、正负舍入、极小值、负零、缺失值、大额字符串、比例换算、输入精度、单位进位与消费方判色；静态检查不能替代页面实测。

### 日期时间展示

- 后端可以使用 ISO 8601 传输日期时间，但用户可见文本不得直接暴露 `T`、毫秒或时区后缀。秒级和分钟级展示统一消费 `frontend/src/utils/dateTime.ts` 的 `formatDateTimeSeconds` / `formatDateTimeMinutes`；仅日期、年份和时钟展示分别消费该文件的 `formatDateOnly` / `formatDateYear` / `formatClockTime` / `formatClockMinutes`。这些入口只规范展示形式，不转换时区；页面不得通过 `slice`、`replace` 或私有 formatter 重复实现。业务日期比较、计算和提交载荷不因此改写。
- 默认完整格式分别为 `YYYY-MM-DD HH:mm:ss` 和 `YYYY-MM-DD HH:mm`。仅时间模式消费上述时钟入口；空值文案由调用方按场景传入，不得把无值伪装成当前时间。

### 表格与列表

多选跨分页/搜索累积。

- 主数据表应作为 `growMain` 占据剩余空间，使用 `height="100%"` 让表体内部滚动；当一个标签页工作区承载多个互斥主表时，由 `tabs` 作为唯一 `growMain`，当前面板内的表体承接滚动。
- `list` 原型必须且只能有一个顶层 `growMain`；主列表不得使用 `embedded`。
- 长文档中非末尾的同级局部表格统一使用 `embedded`，由 `AppDataTable` 默认消费 `components/table/tableSizing.ts` 的 `LONG_DOCUMENT_TABLE_MAX_HEIGHT`，页面不重复传默认上限。显式 `height` 不叠加默认上限；显式 `max-height` 优先，确需完整展开时传 `:max-height="null"` 并说明原因。纵向混合工作台中，前置主业务表使用 `LEADING_WORKBENCH_TABLE_MAX_HEIGHT`，并通过 slot 的 `minH + idealH` 声明受控收缩范围；末尾表格可由 `section` 作为成长容器，在 `pageRegistry` 声明为唯一 `growMain`，内部表格继续作为嵌套 slot 登记。`VMixedGrow` 只让声明 `idealH` 的前置块收缩，未声明的固定块继续保持自然高度；页面不得复制 `clamp`、视口减法、私有行数换算或用 CSS 模拟成长关系。
- 表格内部列线与结果区外框分开：布局配置保留 `border` key，对外名称为“显示列分隔线”，默认关闭，仅控制列线，不控制卡片或工作区外围边界。`AppDataTable` 保留组件库固定列布局并移除其额外围框（包括伪元素、外围补线节点及末行底线），外框与圆角由所属容器消费主题 token。无现成边界的局部表格须接入 `AppTableCard`，不得以无边框表单充当边界宿主。
- 页面数据表格统一使用 `AppDataTable + AppTableColumn`。页面不得直接使用原生 `<table>`、`el-table`、`el-table-column`，也不得向列传 `width/min-width`。
- 行背景即时切换，由 `AppDataTable` 统一关闭组件库逐单元格的背景渐变，保持普通列与固定列同步；单元格内按钮等控件继续使用自身状态反馈。
- 列宽采用语义自适应契约：选择、展开、序号等结构列保持稳定窄宽；开关列显式使用 `switch`，固定 80px 以容纳标准开关、单元格留白及操作空间，不占富余宽度；普通名称使用 `name`，含前置选择/收藏等控件并展示主副信息的对象识别列使用 `entity`；其余列取“语义内容基础宽度”和“表头标签 + 同行元信息 + 排序/筛选控件 + 主内容前置控件”的较大值，并按 8px 网格取整。表格内编辑控件或控件组通过 `control-width="compact|short|medium|long|wide"` 声明容量，列宽额外计入单元格留白并按网格向上取整；评分指标、评分参数、权重分别使用 long、wide、medium。表格内多选下拉必须按 `filterSelectVisibleTagCount` 或 `filterSelectDisplayMode=count` 计入控件容量和单元格留白，禁止先压窄控件再裁掉标签、`+N` 或“已选 N”。中英文混排使用稳定字符权重估算，不做运行时 DOM/数据采样，避免数据变化触发列宽跳动；异常长表头受角色上限保护，真实截断时由全局省略提示展示原文（超长内容按统一上限截断）。容器有余量时由 Element Plus `fit` 按最小宽度权重分配并铺满，空间不足时保持最小可读宽度并由表体横向滚动。
- 横向滚动与单元格溢出是两套独立机制：前者只由所有列的语义最小宽度总和是否超过表格可视宽度决定；后者由 `AppDataTable` 递归比较单元格内文字、标签和嵌套结构的真实矩形是否越过该单元格边界。不得使用包含透明 padding / margin 的 `scrollWidth` 制造虚假省略号。省略号只有一种视觉规则：必须由实际承载文字的内容容器通过原生 `text-overflow: ellipsis` 绘制在自身末尾；表格只负责检测真实遮挡和触发统一悬浮，不得使用渐隐遮罩、伪元素或独立字符在单元格外层补画省略号。表格内标签、评分胶囊及其它有边界的复合内容必须在自身内部收缩，禁止切断背景、边框、文字或数字。全站省略原文统一由 `AppOverflowTooltipHost` 自动承接，只在真实截断时显示，并遵守统一的宽度与高度上限；页面不得传列级 `show-overflow-tooltip` 或自行维护截断 tooltip。操作列及动作组属于命令交互边界，不接入普通文本省略悬浮，也不得把隐藏测量副本纳入提示内容；结构列与操作列继续使用各自专用契约。
- 列表中的长文本摘要通过 `AppTableColumn` 的 `single-line` 显式限制为单行，由单元格原生绘制省略号；原文沿用统一悬浮提示，超出提示上限的长文由已有日志或详情入口继续承载，不让单条数据无限拉高行高。
- 名称、短标签和列表摘要优先单行省略，完整原文通过[截断提示](#提示截断与可访问名称)、展开或详情恢复。不得在数据层按字符数裁掉原文。报告、错误详情、处置说明和多行输入自然换行。关键状态和核心数值放不下时必须提供完整值入口。操作区换行，表内编辑区按控件容量保留最小宽度并区内横滚，禁止裁切按钮和编辑控件。
- 截断提示、显式操作说明与可访问名称的准入及交互统一遵循本节“提示、截断与可访问名称”；响应式收起的指标数值通过可见的 `HelpHint` 独立入口恢复，不把整块指标按钮变成隐形提示区。
- 列语义角色同时决定宽度和对齐：`structural/switch/rank/status/action/comparison-number` 的表头与单元格居中，`number` 右对齐，`code/name/entity/date/datetime/key/text/description` 左对齐；`number/comparison-number/rank` 使用等宽数字，表头默认与主值保持同一基准线。页面和业务组件不得传 `align/header-align` 或通过私有表格 CSS 覆盖；横向比较矩阵声明 `comparison-number`，其它差异新增稳定语义角色。空值、排序箭头、标签和加载状态不得改变该列基准线。
- 自适应列宽的角色、字符权重、控件预留、上限、对齐和数字排版唯一维护在 `components/table/adaptiveColumnWidth.ts`；页面只在动态标签无法推导时声明语义 `role`，不得复制数值或对齐 CSS。所有表头名称、辅助元信息及自定义表头均禁止中英文圆括号；所有标准表头保持单行且不换行；日期、单位或短口径摘要使用 `header-meta` 在标签后同行弱化展示；主内容前存在紧凑控件时使用 `leading-controls` 让组件统一缩进表头并预留列宽。说明性长文本继续放 `HelpTip` / `HelpHint`，不得通过私有 header slot 拼接第二套样式。静态模板由 `check:table-headers` 构建门禁守卫，动态列名经 `table/tableHeader.ts` 将括注转为无括号辅助元信息，保留业务内容。
- 表头保持稳定，分页、批量操作和关键筛选不被表体滚动带走。
- 不使用隔行变色作为默认识别手段；当前全局样式会取消 stripe 背景。
- 禁止所有列平均等宽；列宽按信息类型分配：编号、状态、日期、操作列稳定窄列；名称、标题、描述、备注更宽；数字列保持易比较。
- `data-table` / `wide-table` 的稳定字段只要支持排序，就必须同时支持列头直接排序和设置抽屉默认排序；分页表默认服务端分页与排序。只有具备明确规模上限、一次性返回完整结果的小集合才允许客户端分页与排序，且必须先对完整集合排序、再截取当前页，禁止只重排当前页。
- 多级排序统一按“全量一级、页内二级”解释：默认或用户选择的一级字段必须由接口对完整结果集排序；只在当前已加载页提供的其它候选字段属于二级排序，只能在一级值相同的分组内稳定排序，并在二级值相同时保留接口顺序。纯本地完整结果可在本地完成全部层级；禁止把打乱接口一级顺序的当前页排序展示成全量排序。存在业务分层的视图以分层键作为不可破坏的一级边界，例如连板天梯固定按连板高度分层，卡片自定义排序只作用于各层内部。
- `pageRegistry.componentMeta[slot].sortFields` 是可交互排序字段和默认排序候选的单一事实源；登记后该 slot 自动继承 `defaultSort`，页面表格必须把对应列接入 `sortable` / `@sort-change`。**反向契约**：页面列头可排序的字段必须登记进 `sortFields`，二者双向一致，由 `pageRegistry.spec.ts` 契约测试强制拦截漂移。
- 操作列、展开列、按钮列、开关列、多值标签组合列、长说明/详情文本列默认不排序；若业务需要排序，必须明确映射到稳定字段并登记到 `sortFields`。
- 操作列和列表项操作区优先单行可见；表格中 `label="操作"` 必须按动作密度显式声明 `action-compact`（单动作或仅“更多”入口，默认下限 96px）或 `action`（两个及以上候选动作，默认下限 144px），不得只靠标签推导；两档默认统一居中表头与单元格，宽度均可由当前已渲染行的最低可用组合向上扩展，但不参与表格富余空间分配。单动作最低完整显示该动作；多动作最低保留两个操作入口，可由两个直接动作或“首个直接动作 + 更多”构成，“更多”计作一个入口；除调用方明确把全部动作收进更多外，禁止退化为仅“更多”。行内按钮组优先使用 `AppRowActions`，普通操作使用常规正文色，禁用操作降为弱文本色并满足语义 token 规则定义的文字层级阈值；hover / focus-visible 只做轻量文字色反馈，不对整组做透明度显隐；操作过多时用轻量“更多”菜单、分组、详情入口或抽屉，不用多行按钮堆叠；超过最低组合后按操作列实际宽度尽量展示更多直接动作，放不下的按钮自动收进“更多”菜单，不硬截断；“更多”菜单不得引入重动画、布局跳动或遮挡表格内容，菜单命令仍消费 Element Plus 按钮的 disabled/loading 状态。业务事实字段不得使用含糊的“操作”标签冒充动作列，应改为“操作笔数”等准确名称并声明真实语义角色。
- 宽表通过表体横向滚动承载，不让整页横向滚动。

#### 自定义顺序

- 用户调整条目先后次序统一使用 `AppReorderList` 的拖动把手与落点反馈，移除逐行上移/下移按钮；键盘通过空格拿起、方向键/Home/End 选择位置、空格或 Enter 确认，Esc 取消。表头按字段排序继续使用表格与 `AppSortControl`。
- 列表以稳定对象 key 标识新增、复制和已保存条目，禁止用列表下标承担身份；仅在所属完整集合或业务允许的组内重排，不能跨组改变业务类型。只读、归档、保存中禁止排序，单项不显示把手。
- 拖动预览不改写表单；松手提交当前列表的顺序，移出列表、指针取消、Esc、卸载或数据/权限变化均取消；长列表拖动接近滚动边缘时自动滚动。保存仍由所属业务流程负责，失败保留草稿，不暗示已保存。层级菜单使用 `AppReorderTree`，与列表共用 `AppDragHandle` 和 `useReorderInteraction`；只有允许的分组能接收子节点，禁止移入自己或后代。菜单保存互斥覆盖提交、重载和导航刷新；已就绪的鉴权快照用后台方式刷新导航，保留工作区，失败仍 fail-closed；排序失败读取服务端顺序；存在未保存属性或功能点编辑时锁定排序。只有受影响兄弟组重新赋顺序，其他菜单配置保持原值。

### 业务内容与技术详情

适用于标题、摘要、业务表格、状态、表单反馈与错误提示；审计、配置编辑/导入导出、指标开发和原始任务日志按下述技术查看边界承接。

- 业务内容必须先展示中文名称、当前结论和必要单位；对象、数组、条件树按领域转换为摘要、字段—值或列表，不直接输出 JSON、字典或隐式字符串。规则历史版本须保留参数、启停和条件关系等有效内容，不能靠删除内容实现简化。
- 已知枚举消费所属领域的名称映射；未知值显示“未识别类型/状态”等明确提示，不回显内部 key 充当业务名称，也不隐藏对应记录。展示转换不修改筛选键、定位标识或提交参数。空值、0、未记录、未采集、未检查分别表达，不显示 undefined、None、NaN 或对象占位。
- 失败反馈区分业务摘要、恢复动作与技术原因；接口软失败、任务失败和 HTTP 错误均适用。普通提示不承载 SQL、异常栈、原始对象和运行时英文错误；原始诊断保留在服务日志或具名技术详情，不得通过清空失败记录、伪装成功或统一成无数据来简化。
- 技术查看入口必须有明确用途，例如“原始配置”“原始诊断”或“任务日志”；普通业务区先提供可读摘要，必要原文再由展开/抽屉承接。审计上下文、配置路径、公式及证券专业标识可按任务保留；仅值本身使用代码字体。允许技术查看不等于允许整个页面默认展示代码结构。
- 同一次失败只由一个入口主动弹出消息；页面或组件自行弹错的请求透传已有 `skipGlobalError`，仍依赖拦截器提示的调用保留默认。普通错误消费 `utils/error.ts`；中文业务消息与未知枚举兜底消费 `utils/displayText.ts`，具体对象的转换与名称仍归所属领域。新旧诊断版本、未知类型、缺字段、零值、软失败和请求失败须有适用的定向验证；不得在共享展示外壳中猜测任意对象语义或逐页复制翻译规则。

### 统计摘要与下钻

本节适用于展示规模、覆盖、质量等信息的只读统计摘要；承担选择或编辑的卡片、图表行情读数遵循各自组件契约。指标计算与下钻范围涉及业务规则时，按[架构文档维护条件](AGENTS.md#项目定位与维护入口)更新所属专题。

- 标题、主值与单位为第一层，至多一条核心状态为第二层；额外分项、日期与分母进入详情，说明入口按[提示契约](#提示截断与可访问名称)选择。数值按所属组件统一对齐并使用数据字阶、等宽数字，辅助状态使用 caption。不得用最长脚注决定整排高度，也不得以减少字阶替代信息分层。
- 只读统计卡的导航使用具名入口。[DataMetricCard](frontend/src/components/data/DataMetricCard.vue) 用 `actionLabel` 和 `actionTarget` 指明用途与去向。无业务动作时不加按钮，空态恢复动作单独命名。
- 统计详情以 `AppDetailFields` 组织字段—值，口径备注与事实分开；不套用规则教学的问答结构。长内容按视口及界面比例约束，并由 `AppScrollArea` 内部滚动，末项和备注必须可达；不新增页面私有悬浮计时或监听。
- 日期、覆盖、鲜活度和质量状态分别表达，最大日期或零台账问题不能单独代表整体完整。指标的范围、统计单位和状态语义须可查；扫描台账与实时覆盖、估算与精确统计等不同口径不可混写为同一结果。
- 空间不足时按既有响应式策略重排或内部滚动，保留主值、必要状态及具名操作。收起的分项可由明确的详情入口恢复；沿用用户显示及列偏好，不通过断点改写配置。

### 四态反馈总则

页面和组件的数据反馈统一按 `ready / loading / empty / error` 四态处理，代码枚举以 `frontend/src/layout/schema.ts` 的 `COMPONENT_STATES` 为事实源。文档、`COMPONENT_CATALOG.defaultStates`、`LayoutComponentPreview` 和页面实现必须使用同一语义，不新增“暂无/失败/加载中”的私有视觉体系。

| 状态 | 中文口径 | 使用场景 | 组件和图标 | 文案模板 |
|---|---|---|---|---|
| `ready` | 价值态 / 有数据态 | 接口或本地计算已返回可行动内容 | 不额外加状态图标；价值由表格、KPI、图表、详情、状态 tag 自身承载 | 标题或摘要写清范围、日期、数量、来源，例如“2026-07-10 · 预设榜单 · 320 条” |
| `loading` | 加载态 | 首次加载、刷新、保存、运行、远程下拉 | 表格使用 `AppDataTable`；标准非表格异步区使用 `AppAsyncRegion`；只需单个阻断反馈时使用 `AppStateBlock loading`；按钮用 `:loading`；小型导航可用 Element Plus `Loading` 图标 | 页面级“正在加载{对象}…”，按钮级“{动作}中…”，下拉级“加载中…” |
| `empty` | 空态 | 请求成功但当前条件下没有可展示数据，或用户尚未完成前置选择 | 表格由 `AppDataTable` 承接；标准非表格区域由 `AppAsyncRegion` 承接；单个业务子状态用 `AppStateBlock empty`；底层 `el-empty.app-empty*` 不由页面重复拼装 | “暂无{对象}”“请选择{对象}”“运行后在这里展示{结果}”“当前条件无命中” |
| `error` | 异常态 / 无权态 | 主请求失败、局部依赖失败、403/权限失败、详情读取失败 | 标准非表格区域由 `AppAsyncRegion` 承接，单个阻断反馈用 `AppStateBlock error`；底层统一呈现警告结果。两变体二选一：**异常态**必须提供重试入口；**无权态**不提供重试（重试无意义），以「请联系系统管理员调整权限」说明不可重试原因（`AppStateBlock variant="permission"` 默认 `retry:false`，见[加载态与异常态](#加载态与异常态)） | 异常态“{对象}加载失败”+“请检查网络或稍后重试”；无权态“无权限{操作/查看对象}”+“请联系系统管理员调整权限” |

四态运行时入口按区域职责选择，不按页面偏好选择：

| 区域类型 | 必须优先使用 | 状态责任 | 不适用边界 |
|---|---|---|---|
| 标准数据表格 | `AppDataTable` | 组件根据 `loading + data.length` 分流首次骨架与已有表格遮罩，并承接分页和表格空态 | 不得再外套 `AppAsyncRegion` 或在页面重复写表格 loading/empty 分支 |
| 图表、摘要、树、详情、结果等标准非表格异步区 | `AppAsyncRegion` | 调用方提供 `loading + hasContent + error`，组件统一互斥渲染首次骨架、已有内容遮罩、空态和异常态 | 多个必需依赖需聚合、长任务存在额外业务状态、KeepAlive 仅做画布恢复等特殊生命周期可保留领域状态机，但必须复用 `AppStateBlock` / `AppStatusNotice` 的视觉语义并说明理由 |
| 整页首次初始化、单个阻断反馈或标准异步区内部的业务子状态 | `AppStateBlock` | 调用方明确声明单一 `loading / empty / error` 状态 | 不得用它在同一区域重新拼装一套“首次骨架 + 已有内容遮罩 + 错误 + 空态”标准分流 |
| 后台保鲜仍可安全使用缓存内容 | `AppStatusNotice` | 保持 `ready`，只说明降级原因和恢复动作 | 用户主动请求失败或内容已不可信时不得使用 |
| 按钮、远程下拉、小型导航、KeepAlive 画布恢复 | 组件自身 loading 能力 | 只反馈局部操作或生命周期，不改变所属数据区域顶层四态 | 不得代替主数据区域的首次加载、空态或异常态 |

`AppAsyncRegion` 不发请求、不缓存业务数据，也不自行判断内容归属。调用方的 `hasContent` 必须表示“当前区域此刻允许继续展示的可信内容”，不能机械等同于任意旧对象、任意非空数组或组件是否挂载：同一上下文刷新可保留当前内容；主数据范围切换必须先清空；同一列表内用户主动换行可显式保留最后一次成功图表到新响应原子替换；自动选首项、跨上下文恢复和最终空结果不得冒充已有内容。标准区域禁止继续手写与 `AppAsyncRegion` 等价的 `AppStateBlock + v-loading + v-if/else` 分流。

状态互斥与降级规则：

- 每个独立数据区域同一时间只能有一个顶层状态；`ready / loading / empty / error` 不得在同一区域并排或叠加渲染。刷新按钮的 loading、`v-loading` 遮罩等属于当前请求的操作反馈，不扩展顶层状态。
- 状态作用域按“最小可独立恢复的数据区域”确定。多个相邻面板因同一个请求、同一空集合或同一必需依赖失败时，在最近公共父级聚合为一个主状态；主从工作区不得在列表和详情两侧重复大图标、标题和主动作。次级区域确需保留上下文时只显示无图标短文案，不再生成第二个主状态。
- 同一工作区存在多个必需依赖失败时，优先聚合失败对象和一个恢复动作；可选依赖失败只贴近对应控件显示紧凑提示。不得让多个局部实体主按钮与页面主任务竞争。
- 首次进入或当前区域没有可复用旧内容时显示稳定骨架，不在空白内容上只放转圈遮罩，也不和 `empty` 同时出现；已有数据刷新过程中可以暂时保留旧 `ready` 内容并覆盖 `v-loading`，避免闪回空态，但请求失败后必须由 `error` 接管受影响区域并隐藏旧内容，不能继续显示“异常态 + 旧 ready 内容”。表格由 `AppDataTable`、标准非表格区域由 `AppAsyncRegion` 统一执行该分流，消费页不得重复实现。
- 全市场、自选、分组等主数据范围切换视为进入新上下文：必须先撤下上一范围的当前观察与图表内容，列表进入完整骨架加载态，分析区进入未选择空态或新对象首次加载骨架；即使新旧范围包含同一对象，也不得把上一范围图表作为可复用内容覆盖刷新遮罩。同一范围内的搜索、筛选、排序和分页仍属于已有内容刷新，请求期间列表保留现有数据并使用 `v-loading`，图表保持当前对象；新列表返回后，当前对象仍在结果中则保持不变，否则自动选择首个可用对象并以首次加载骨架加载对应图表；没有可用对象时必须清除旧观察与旧图并稳定展示空态。重复点击当前已激活对象保持幂等，不重新请求或重建图表。
- 同一列表上下文内仅点击另一行切换观察对象时，图表属于已有内容刷新：保留最后一次成功图表并使用 `v-loading` 遮罩，新对象成功返回后原子替换；不得先卸载画布再闪回横线骨架。该暂存只允许跨一次行选择请求，列表范围切换、列表最终为空或观察对象被清除时必须同步清空。
- `error` 不只依赖全局 toast；主内容、侧栏列表、详情面板、表格局部依赖失败时，失败区域必须留下页内错误态和“重试”或明确原因。
- 自动轮询、后台保鲜、偏好同步和参考选项同步失败，若当前缓存内容仍有明确来源且可安全继续使用，可以保持 `ready` 并使用 `AppStatusNotice` 说明降级内容与恢复动作；此时不得同时渲染整区 `AppStateBlock error`。用户主动刷新、筛选、分页、排序或切换主结果口径失败不属于该例外，必须由 `error` 接管受影响的主结果区域。
- 自动轮询必须有页面可见的等待说明和固定硬截止时间；服务端任务实例、请求 ID 或重试批次变化不得自动延长同一用户操作的截止时间。服务端返回失败、未就绪或中断终态后必须停止轮询并展示具体原因与可执行恢复动作，禁止失败任务被查询接口反复重建后让页面永久停留在 loading。
- 失败态操作必须真实对应恢复能力：有权限重新执行时使用“重新计算/重新执行”并进入该动作的确认与提交链路；只能重新读取服务端状态时使用“刷新状态”。禁止按钮写“重试”但实际只重复读取同一失败结果。
- 无权限是 `error` 的语义变体，运行时使用 `AppStateBlock state="error" variant="permission"`，不得扩展为第五种顶层状态。
- `empty` 表示“成功返回但无数据”，不能混用来表达接口失败、无权限或加载中。
- `ready` 必须呈现业务价值：至少有主体数据、摘要指标、当前过滤条件或来源说明之一；不要用大段说明文字替代真实数据展示。
- 四态切换不得改变外层 slot 的稳定尺寸；布局系统组件种类的 `loading-state`、`empty-state`、`error-state`、`skeleton` 只作为系统组件和预览语义，业务页面运行时优先复用真实组件和 Element Plus 状态能力。
- `AppStateBlock` 默认尺寸填充父区域并居中；局部反馈按空间使用 `compact`、`tiny` 或无图标的 `inline`，不将局部状态撑成整页。

### 空状态

空状态的视觉事实源在 `frontend/src/styles/global.css`，后续新页面必须复用同一套类名和全局表格空态，不允许临时手写不同图标、不同字号或不同位置。

- `el-table` 无数据时默认使用全局表格空态：居中图标 + 当前表格文案。新页面优先使用表格默认空态；需要补充操作时，`<template #empty>` 使用 `app-table-empty` / `app-table-empty__description` 只提供业务文案和按钮，不得嵌套 `el-empty`、自绘图标或另一套布局。该规则由 `table-system.spec.ts` 契约测试拦截。
- 页面和业务组件的入口按[四态反馈总则](#四态反馈总则)选择，不直接使用 `el-empty`。底层 `el-empty` 只由 `AppStateBlock` 持有，入口门禁按组件来源守卫；标准表格空态继续由 `AppDataTable` 承接。
- `app-empty`、`app-empty--compact`、`app-empty--tiny` 是共享状态组件内部的视觉类。调用方通过 `AppStateBlock.size` 或所属异步区域的状态尺寸选择容量；恢复动作放入共享 `extra` 插槽，保留说明文字。
- 不适合放图标的原生小表格、日志区、选择器下拉空态使用 `class="app-empty-inline"`。
- 文案按业务场景保留差异，例如“运行后在这里展示筛选结果”“暂无历史版本”“请选择左侧角色”；统一的是图标、字号、颜色、间距和居中方式。
- 避免同一区域出现两套空态：需要额外空态动作时优先使用表格空态插槽；确需替换整个表格时以互斥条件渲染共享状态入口，不在表格后并列第二套空态。
- 空态按“插画（可选）→标题→一句说明→动作区”组成。页面和大面板可使用插画；侧栏、字段、选择器和主状态旁的次级区域使用 `inline` 短文案，不使用插画。说明到动作区统一间隔 `--app-space-3`，动作间隔 `--app-space-2`。
- 空态最多提供一个实体主动作，且仅用于创建首条数据、完成必要前置选择、清除当前筛选或返回可用上下文；没有可执行恢复路径时不放按钮。次要动作使用 plain、text 或 link。

### 加载态与异常态

- 页面级初始化失败用 `AppStateBlock state="error"`（内部统一呈现 `el-result`），标题使用“{页面对象}加载失败”，说明“请检查网络或稍后重试”，并只提供一个主动作“重试”。
- 用户主动刷新、筛选、分页、排序或切换查询口径失败时，受影响区域使用同一 `error` 结构接管并隐藏旧内容；标题可按动作使用“{对象}刷新失败”，但不得把紧凑错误块堆在旧表格、旧图表或旧摘要上方。
- 查询、重置与刷新按钮必须通过交互契约测试：禁止含糊的“重置/还原”裸文案；“重置筛选”必须具备 clean 禁用或有筛选条件渲染；“刷新”及刷新类纯图标命令必须绑定 loading；普通列表禁止无声明的显式“查询”按钮。业务前置 disabled 不得替代异步 loading。
- 局部依赖失败只阻断该区域，不阻断已可用的其他区域；例如主表可加载但摘要失败时，摘要区显示局部错误态，主表保持可用。
- 403 / 无权限态不能伪装为空态；标题使用“无权限查看{对象}”或“无权限维护{对象}”，副标题说明联系管理员或切换账号（即不可重试原因）；不放“重试”按钮（重试对无权无意义，实现见 `AppStateBlock variant="permission"` 默认 `retry:false`）。
- 运行、保存、删除、发布等动作使用按钮 `:loading` 和禁用重复提交；动作失败用 `ElMessage.error`，若失败会影响当前区域继续使用，还要同步页内错误态。
- 编辑/保存型表单必须在数据回填完成或弹层打开后，以实际提交负载记录已保存基线；仅当当前提交负载与基线存在实质差异时启用保存按钮，提交函数还必须二次拒绝无变更请求。保存成功后更新基线，失败时保留当前编辑值和脏状态；创建型保存弹层以打开后的初始表单为基线。独立发布、启停、重置密码等本身会改变业务状态的命令不套用“表单未变更”判断；“保存并发布”“保存并启用”等包含保存语义的组合命令仍必须遵守变更基线。
- 远程选择器、懒加载下拉和日志区使用紧凑文案，不放大图标；下拉末尾可用“向下滚动加载更多”“无匹配结果”这类短句。

### 独立业务命令的可用性

- 筛选重置沿用[筛选默认值](#查询重置与刷新)，表单保存沿用提交基线。清空、恢复默认、批量处理、重置交易记录、导出、启停等命令在无目标、已达目标或前提未确认时禁用。空态仍允许能取得新结果的刷新、重试和重新计算。
- 权限决定是否提供入口。允许在弹层补齐输入时，打开入口只校验已有前提，确认按钮再校验目标与输入。禁用原因不直观时，在邻近区域或共享提示中说明如何解除。执行期间展示加载状态。
- 以命令的真实范围为准。重置全部交易记录读取服务端 `has_resettable_records`，不能从持仓或当前页推断。跨页批量操作使用同范围的可处理数量。查询依赖复用 `useResultScope`，请求发起时记录条件，仅接纳通过最新请求校验的成功结果。对象、日期或筛选变化后，旧结果不得授权新范围。
- 共享组件封装公共条件，页面提供业务事实。按钮、处理函数与异步确认返回时复用同一判定，目标、范围或状态失效即停止。后端独立校验权限和业务前提。成功后更新受影响的状态，失败后释放锁并保留可重试输入。
- 同组互斥命令复用 `useCommandGuard`，从确认开始到请求及必要回写完成后解锁。业务条件与执行锁分开计算。列表行的启停和删除可复用 `useRowCommands`，危险操作确认复用 `useScopedConfirmation`。方案操作通过 `useProfileCommands` 固定目标引用和可见性。切换对象后不得把旧请求的结果写给新对象。

### 消息反馈层级

顶部消息条统一使用 Element Plus `ElMessage`，展示时长和关闭方式由 `App.vue` 根级 `ElConfigProvider` 消费 [messagePolicy.ts](frontend/src/utils/messagePolicy.ts) 控制：成功、信息、警告、失败均在 3 秒后自动消失，不要求手动关闭。页面和请求拦截器只提供内容及级别，不单独覆盖 `duration`、`showClose`；长说明和可追溯结果保留在页面详情或任务记录中。确认对话框和悬浮说明分别遵循各自契约，不消费消息条的时序策略。

消息反馈不扩展四态，而是按对当前内容可用性的影响分层：

| 层级 | 使用条件 | 组件与持续时间 | 动作规则 |
|---|---|---|---|
| 瞬时操作反馈 | 保存、复制、删除、提交等动作已完成或失败，但页面当前区域仍可继续使用 | `ElMessage`，自动消失；同一动作不得同时连续弹出同义消息 | 不承载重试入口；需要恢复时由对应区域状态或持久提示提供 |
| 持久降级提示 | 旧数据、本地配置或主体功能仍可安全使用，但同步、保鲜或可选依赖失败 | `AppStatusNotice`，跟随原因持续存在；恢复后自动移除 | 最多一个 text 命令，写明“重新加载”“刷新状态”等真实行为 |
| 阻断状态 | 当前区域没有可行动内容或继续操作会产生错误结果 | `AppStateBlock error`，替换该区域 ready 内容 | 异常态提供一个真实恢复动作；无权态不重试 |
| 确认消息 | 破坏性、高影响或不可逆命令执行前 | `ElMessageBox` / 业务对话框，等待用户决策 | 主按钮写明动作与对象，危险操作使用 danger |

- `AppStatusNotice` 的信息层级为“语义图标→短标题→补充说明→可选文字动作”，不显示大插画，不使用实体 primary。`inline` 用于页头和控件旁，`compact` 用于抽屉、表单和面板内，默认尺寸用于横跨工作区的状态条。
- `el-alert` 只用于不随异步状态变化的说明性提示、字段风险说明和校验结果列表；缓存过期、同步失败、只读模式等运行时状态必须使用 `AppStatusNotice`，页面不得再维护私有 status/readonly/error banner。
- 同一原因只能选择一个反馈层级；禁止同时显示 toast、持久 notice 和阻断 error 三份同义信息。动作失败可先用 toast 告知，若它使区域不可用，随后由阻断状态接管，二者文案分别表达“动作结果”和“当前区域状态”。

### 动效与状态过渡

- 全站动效时长与缓动统一由 `styles/global.css` 的 `--app-motion-content`、`--app-motion-page`、`--app-motion-collapse`、`--app-motion-distance` 与 `--app-motion-ease` 管理；加载旋转共用 `--app-motion-spin`，采用线性循环，不套用交互过渡缓动。数值以该共享入口为准，时长固定使用 ms，不作为页面配置或视觉预设字段。登录品牌匀速循环和浏览器自动填充底色兼容按 `check-design-consistency.mjs` 的选择器/属性/值及原因精确登记，不豁免整页。

| 场景 | 触发与行为 | 必须保持 |
|---|---|---|
| `WorkspaceRouteView` | 路径变化时 `vReveal` 作用于真实根节点，短淡入并从下方 4px 归位 | 不增加外壳或等待旧页。保留 KeepAlive、滚动、图表恢复，同路径 query 不重播 |
| `AppAsyncRegion`、`AppDataTable` | 无内容转有效内容时 `vReveal` 从透明度 0.35 原位淡入，遮罩等时淡出 | 已有内容刷新、轮询和数值更新不重播。错误或换上下文立即撤下旧内容，不叠放或等待骨架 |
| `WorkspaceTabs` | 横栏高度直接到终态，只过渡页签透明度与箭头旋转，沿用折叠时长与缓动 | `v-show` 保留实例，收起立即 inert 和 aria-hidden，快速反向交给 CSS 或 Vue Transition，不加定时器 |
| `SettingsGroup`、`AppSummaryDisclosureCard` | `ElCollapseTransition` 配合 `app-motion-collapse`，正文和箭头同速 | 保留原 v-show 或 v-if 生命周期、懒挂载与编辑值 |
| `PageSegmented` | 常规选中底色渐变，tabs 单一下划线按内容时长和缓动平移，间距共用 `--app-segment-gap` | 指示器跟随受控值与重排，无有效选项则隐藏，不占布局、不拦截点击 |

<a id="菜单与交互卡片"></a>

- **菜单与交互卡片的反馈入口**：统一由 `styles/global.css` 的 `.app-interaction-target`、`.app-interaction-nav` / `.app-interaction-card` 和 `.app-interaction-content` 承载；侧栏组件库生成的下级分组标题使用同一共享选择器。颜色来源沿用§2，交互样式不得硬编码第二套明暗色值或依赖组件库默认悬停色。
- **普通、悬停与按下**：保留原尺寸、圆角、文字与语义底色；仅精细指针且支持悬停时，内容及卡片完整表面上移 `--app-interaction-lift`（2px），增强中性阴影和卡片边界。位移、颜色、边框和阴影过渡共用 `--app-motion-content`（180ms）与 `--app-motion-ease`，宿主颜色过渡统一消费`--app-interaction-color-transition`，包括承载卡片/指标的组件库按钮，按下保持悬停高度，仅收敛中性投影，松开不再次上浮；指针移出时由普通态平滑归位一次，移出后不保留按下投影，避免快速点击触发多次反向位移。选中变化只更新既有定位标记，不额外启动位移动画；不缩放、弹跳或循环。投影分别使用明暗主题下的 `--app-interaction-shadow` / 紧凑导航档 `--app-interaction-nav-shadow`，不混入强调色。
- **选中、焦点与不可操作状态**：悬停不改变真实选择；选中来源只消费现有路由或受控值，移开后归位并保留定位标记，悬停已选中项仍可浮起。键盘焦点使用2px主色内侧框，不依赖位移；委托卡片由宿主显示焦点，内部主选择按钮撤下组件库的重复焦点框，独立链接/帮助按钮仍显示自身焦点；禁用、加载及其后代不浮起、不新增悬停阴影，原有选中和语义反馈保留。无悬停设备取消位移与悬停投影，系统减少动态效果时同时取消过渡，保留即时颜色、边界和焦点反馈。
- **唯一表面与稳定命中**：宿主占位、点击区域、缩进和滚动位置固定，视觉层无指针事件。卡片宿主只保留透明边框占位，由唯一伪元素绘制背景、边框、内侧定位线及投影，并与内容同步上移，禁止固定宿主再画第二套轮廓。承载浮起卡片的滚动区必须为首尾卡片预留真实绘制空间，不能用 `z-index` 绕过滚动裁切。页面直属滚动区和弹窗正文统一在四向借用既有外部间距，并以 `--app-scroll-paint-gutter` 同量内距还原内容坐标；其他独立列表复用 `.app-scroll-paint-space`。普通边框同样受此保护，不以是否存在悬浮卡片作为启用条件。`AppScrollArea` 的实例默认变量通过低优先级 `:where()` 重置，不能因样式加载顺序压过调用方的内距与布局。响应式断点通过 `AppScrollArea.getContentWidth()` 使用扣除内距后的内容宽度；嵌套分栏工作区额外预留 `--app-border-raster-inset` 的细边绘制余量。`LayoutHost` 页面裁切边界同步扩展同量安全区，不改变原内容宽度、断点和弹层定位边界。导航投影不重复绘制边框；一级顶栏的悬停、按下及键盘焦点背景均由32px紧凑伪元素承接，整栏高的按钮宿主在这些状态下保持透明，禁止按下时在文字上下新增灰色块；当前位置下划线固定在顶栏底部。

| 交互角色及使用位置 | 悬停 / 键盘焦点背景 | 选中或当前态 | 反馈边界 |
|---|---|---|---|
| 侧栏可点击入口、可折叠下级分组（`SideMenu` / `SideMenuItem`） | `--chrome-bg-soft-hover`，禁止使用基础表面 `--chrome-bg-soft` 代替 | 叶子使用`--chrome-nav-leaf-active-bg`及主色文字，不叠加常驻左边线，悬停/焦点改用`--chrome-nav-leaf-active-hover-bg`；父分组只增强中性文字 | 只移动图标/文字；分区标题及其蓝色圆点保持静态 |
| 双顶栏一级（`TopNavigation`） | 32px高的中性悬停/焦点面，使用`--chrome-bg-soft-hover`；宿主保持透明 | 保留原有主色图标框、加粗文字及顶栏底部下划线，不套二级选中框 | 点击区保持原位，紧凑面居中；下划线不随内容移动 |
| 双顶栏二级、工作标签（`TopNavigation` / `WorkspaceTabs`） | 普通项使用`--chrome-bg-soft-hover`，当前项保持中性选中底色 | 复用`.app-nav-context-entry`的高度与圆角；二级导航保留轻主色边框和底线，工作页签由连续底托承接并使用强中性边框、主色上沿与图标定位 | 移动标记内容；标签关闭按钮固定，键盘事件独立 |
| 顶栏下拉菜单（`TopNavigation`） | `--chrome-bg-soft-hover`，不得回落为组件库默认蓝色悬停/焦点底 | 当前叶子保留`--chrome-nav-leaf-active-bg`及主色文字 | 只移动内容；普通项悬停不改变真实路由 |
| 可点击卡片：天梯、指标模板、外观预设/导航选项、交易纪律规则选择（`LimitLadderCard`、`ConfigView`、`App`、`RuleMasterList`） | 保留自身基础或告警语义底色，仅增强边界、投影与浮起，不统一刷成菜单灰底；数据概览统计卡为只读外壳，使用具名链接 | 具备选择语义的卡片使用`.app-interaction-card.is-selected`：主色边框、3px内侧线及`--app-interaction-selected-background`的6%浅底；悬停不加深选中底色 | 表面与标记内容同步浮起；金融涨跌和告警文字颜色保持原职责 |
| 连续行情对比指标（`MarketCompareMetricStrip`，消费于`StockAnalysisPanel` / `SectorsView`） | 普通项使用`--chrome-bg-soft-hover`；选中项保持`--app-interaction-selected-background` | 6%浅底与铺满单元格宽度的底线，不使用独立卡片外框、外投影或左侧线 | 只移动内容，保持连续分段栏结构 |

- **背景消费方式**：导航共用`--app-interaction-nav-hover-background` / `--app-interaction-nav-hover-color`，当前态只通过角色变量提供差异，统一规则覆盖组件库hover/focus默认色。卡片通过`--app-interaction-card-background` / `--app-interaction-card-border` / `--app-interaction-card-hover-border`保留各自语义；选中浅底与连续指标共用`--app-interaction-selected-background`，不复制局部透明度配方。
- **点击职责**：天梯卡片通过`.app-interaction-delegated`仅响应`.app-interaction-trigger`主选择区；底部板块链接与帮助入口独立，不触发卡片选择或浮起。其他卡片的内部链接、帮助按钮继续保留原点击边界，不因视觉层扩大父级点击行为。
- **排除范围**：侧栏分区标题、纯展示卡片、普通数据表格/列表行、图表/画布、命令按钮和紧凑筛选标签均不接入浮起机制。页面切换、异步内容、折叠、`PageSegmented`、弹窗/抽屉继续遵循各自既有动效规则，不套用卡片浮起；此处不表示全站所有历史动画均已迁移。
- **接入范围**：仅同角色可操作入口复用以上class和变量，登记组件维护清单；不得给所有`.el-card`、按钮或菜单标题添加笼统悬停规则。
- “减少动态效果”来自操作系统辅助功能，由浏览器映射为 `prefers-reduced-motion`，不是应用新增设置；只降低运动呈现，不关闭加载状态、禁用状态或交互反馈。
- 动效只增强反馈，缺少 Web Animations API 时直接显示内容。系统 `prefers-reduced-motion: reduce` 下不播放上述淡入、位移、折叠和选中指示过渡，停止共享骨架动画；偏好在淡入中变化时立即取消动画，恢复正常可见内容。
- 不给行情数值、大表格行、K线或画布尺寸添加逐项进场、缩放或位移动画。不设置全局 `transition: all`；不使用常驻 `will-change`，动画结束、快速切换和卸载时释放资源。
- 抽屉和弹窗沿用组件库原生动效。

### 卡片、面板与分区

- `AppSummaryDisclosureCard`：规则、操作事实等“列表摘要 + 展开编辑”场景使用默认 `card`；只读检查清单使用 `variant="compact"` 的紧凑行，标题与附加摘要分列单行省略，保留完整原文并接入全局真实截断提示；状态通过 `leading` 插槽注入，无明细时传 `collapsible=false` 渲染静态摘要且不提供无效按钮；业务状态和命令通过插槽注入，组件不持有启停、删除或校验等领域逻辑；展开编辑区保持基础表面并用边框与主色边线表达层级，不使用常驻填充色形成嵌套色块；整块摘要使用带完整 `aria-expanded`、`aria-controls` 和可访问名称的专用原生 disclosure button，不得在消费页复制卡片结构。

- 卡片限独立数据块、表格容器、设置组、工具面板和弹层内容。禁止用永久渐变、内阴影或大胶囊装饰制造无业务语义的常驻层级。
- 同角色普通与可浮起卡片的静止边框统一消费主题边框色，不叠加白色内阴影提亮顶部；悬停时才按交互规范增强边框与投影。
- 卡片阴影遵守 `shadow="never|hover|always"`：全局主题仅适配允许显示阴影的状态，不覆盖显式 `never`；表格结果卡片保持无阴影。
- 普通卡片圆角统一消费 `--layout-card-radius`，默认预设为 10px；设置抽屉和用户中心等浮层卡片可使用 12-16px。
- 普通内容卡片内距消费页面密度（紧凑 12px / 标准 16px / 宽松 24px）。独立主列表统一使用 `AppTableCard` 承接结果区外框：内容体无内距，表头与容器边缘、标题分隔线相接；标题与工具栏放在 header 插槽并保留内距，加载、空态、错误重试和分页必须位于同一外壳内，状态反馈和分页由组件保留空间。已有工作区卡片、`AppWorkspacePane` 或主从面板承接外围边界时，不重复套表格卡片；抽屉、展开行和局部明细表默认沿用所属容器。禁止使用页面私有表格外框或 `AppDataTable.framed`。混合说明、表单或图表的内容卡片不整体清零，禁止为贴边改写表格单元格内距。

### 弹窗与抽屉

复杂表格、批量操作和长流程录入不得塞进普通小弹窗。

- `AssetSearchDrawer`：公开资产页面统一消费，禁止私建同类选择器或搜索弹窗。资产浏览统一使用 `PageDrawer` 的 `xl` 语义宽度；从下拉选择器打开抽屉前必须先收起下拉浮层，禁止两个操作层重叠。无浏览权限时隐藏入口并显示明确无权态，不伪装成空态；加载查看默认不改变当前选择，需要外部展示时使用只读快照，只有“加载即展示结果”的场景才启用 `selectLoaded`。已加载方案作为会话候选按资产 ref 去重，切换、清空选择及复制为我的后仍保留，点击行内“×”只移除对应候选；刷新页面不持久化。列表和下拉统一提供移除入口。移除临时预览不等于删除资产；方案删除由编辑区独立删除按钮承接。移除事件按临时项身份判定，不依赖 `readonly`（本人名下系统内置资产也可能可编辑），并携带是否为当前选择；只有移除当前项时，消费页才同步清理对应请求和外部状态，移除未选中项须保留当前编辑器和结果。mine-only 候选不显示“我的”，外部只读项保留来源；列表失败发 `loadFailed`，消费页结束等待并提供错误反馈和重试。回测的运行快照与清理差异见[回测架构](agent-works/architecture/backtest.md)。下拉形态搜索入口通过 `searchButton="text|icon"` 选择，默认文字按钮；图标形态复用 `AppIconButton` 并以“搜索＋资产名”提供名称和提示，权限及打开抽屉行为保持同源。具体 props、emits 和状态机以组件类型、实现及 `AssetProfileSelect.spec.ts` 为准。

- 弹窗/抽屉必须放在 `#overlays` 插槽。
- 破坏性确认使用 `ElMessageBox`；确认文案必须写清动作与对象，不用表单弹窗模拟二次确认。
- 短表单、单一信息组编辑和轻量查看统一使用 `AppDialog`，业务页面和业务组件禁止直接使用 `el-dialog`。语义宽度固定为 `compact=420px`、`narrow=440px`、`medium=480px`、`large=520px`、`xlarge=560px`、`max=640px`；仅图表、宽表等完整横向工作区可用 `workspace=min(92cqw, 1200px)`，普通表单不得借此拉宽。
- 完整对象详情、分段较多的编辑、历史版本和审计上下文统一使用 `AppDetailDrawer`；它负责标题、副标题、头部动作、四态、正文和 footer 的一致结构。业务详情按 `AppDetailSection` 分区，规则型键值展示使用 `AppDetailFields + AppDetailField`，键值网格支持 1–3 列并在窄容器自动单列，空值统一为 `—`，长值可跨列、代码值可等宽；不得复制私有详情网格或 `el-descriptions`。
- 数据结构体检及同类只读检查报告的展开布局统一为“检查摘要 → 数量/基准日 → 明细表 → 处理说明”。摘要复用 `AppSummaryDisclosureCard variant="compact"`，通过项静态行与可展开项保持同一对齐；明细复用 `AppDataTable embedded + AppTableColumn` 的语义列与 `small` 密度，每个对象占一行、字段名仅在表头出现，板块处置明细与 SQL 样例不得混用逐条字段卡、编号清单或私有表格。共同基准日只在表格上方展示一次，不同日期保留日期列；显示全量计数及实际样例数量，不能将样例数量当作异常总数。表格由 `embedded` 默认复用 `LONG_DOCUMENT_TABLE_MAX_HEIGHT` 限高，宽列在表内横向滚动，报告正文由共享抽屉滚动；处理说明位于明细之后。列出版本等长值时保留完整值的共享溢出查看能力，不靠缩小字号压缩。只有能精确对应台账的对象才提供定位链接。
- `AppDetailDrawer` 基于 `PageDrawer`。页面直接使用 `PageDrawer` 只限实时日志、资产搜索、页面设置以及主从工作区窄屏回退等具有专用交互模型的底层场景；普通详情不得绕过 `AppDetailDrawer`。
- 页面触发的抽屉遮罩和高度限制在当前 `LayoutHost` 内容区；只有应用顶栏触发的用户中心、外观等全局抽屉可以通过 `PageDrawer boundary="app"` 使用视口级浮层。
- Element Plus teleport 生成的浮层 DOM 必须使用唯一全局类或 `:global` 定位内部样式，不要依赖 scoped 深层样式碰运气。
- 复杂图表联动、宽表分析或跨模块工作流优先现有工作区、全屏抽屉或独立页面，不把完整工作台塞进普通弹窗。
- 编辑表单（新建/编辑、任务参数、方案参数、主配置面板）统一使用 `AppForm`，默认 `default` 与所在页面共用密度，高度采用[按钮与输入](#按钮与输入)的共享档位。方案名称、条件字段与相邻工具栏的常规控件保持同档，不因属于表单而整体放大。嵌套业务字段继承尺寸；确需强调的独立表单或紧凑的表格行内编辑可显式声明 `large / small` 并就近说明原因，不能逐个控件拼凑尺寸。表单作用域只覆盖编辑内容，执行工具栏与结果区独立承载；登录页沿用其专章的大尺寸输入形态。
- 可编辑字段只要提交、发布或后端校验不允许为空，对应 `el-form-item` 就必须显示必填标记，并与提交校验保持一致；条件必填项只在条件分支生效时标记，已有默认值不能作为省略标记的理由。只读展示、没有“空值”状态的开关和允许留空的字段不标记，禁止用红色星号表达推荐填写。
- 同一操作组内的同类任务必须采用一致的弹窗触发模型、对齐方式、footer 顺序和提交文案；只要同组任务需要在执行前展示参数，就统一使用参数弹窗，不得混用直接提交、`ElMessageBox` 和表单弹窗。
- 异步任务参数弹窗提交期间，主按钮必须有 loading 并阻止重复提交；提交失败时保留弹窗与已填内容，只有成功后才关闭。
- 抽屉正文可以内滚，但外层页面不能跟随滚动；footer 或关键操作应保持稳定位置。

弹窗文案容量规则（解决窄弹窗内占位/说明文字被截断）：

- 弹窗宽度只使用 `AppDialog` 语义档位，窄档位只放短字段；宽度不足时优先压缩文案、调整字段布局或改用 `AppDetailDrawer`，不靠继续加宽弹窗绕过。
- 控件内直接可见的提示文案（`placeholder`、单选/复选后缀）控制在 15 字以内；更完整的说明移出控件，按内容结构使用 `HelpHint` / `HelpTip`，常显字段说明及表单底部补充说明统一按下文「表单辅助说明」消费 `AppFormHelp`。tooltip 与 popover 的选型遵循[提示契约](#提示截断与可访问名称)，不受该可见文案字数边界约束。
- `AppSelect` / `AppFilterSelect` 等选择控件的占位只写「动作 + 对象」（如「输入代码或名称搜索」）；「可多选」「留空=默认值」等可操作语义放到字段辅助说明行，不拼进 `placeholder`，占位文案在输入框内不换行、不省略。
- 单选项文案过长时拆为「主文案（行内）+ 补充说明（辅助行）」，不让单选标签撑满或截断。
- 验收自检：弹窗内最宽控件的可用宽度 = 弹窗宽度 − 左右内边距（约 48px）− `label-width`；文案超宽就压缩文案或改布局，不能靠改 `width` 硬撑。
- 同页长说明分散到各字段且不重复；新写弹窗时优先复用字段内短占位 + 行内辅助说明的结构，不复制 `IngestView` 中已修正的长占位写法。

### 表单辅助说明

- 全站创建、编辑、任务参数及自定义字段区中的常显辅助说明统一使用 `AppFormHelp`，不局限于弹窗或数据管理页面。说明用于解释输入含义、允许范围、默认值、只读原因或操作后果；表单值、来源时间、选项描述、校验错误和运行状态不属于这一角色，沿用各自的值展示、选择器、表单校验及状态组件。设置抽屉继续使用 `PageSettingItem` 的共享帮助入口，浮层说明继续使用 `HelpHint` / `HelpTip`。
- 单行与多行使用同一规则，不根据字数或实际行数切换标记。组件自动生成一个中性色 `*`，调用方只传正文，不得手写星号、空格缩进或用换行决定是否显示标记。该星号不是字段必填标记，不参与可访问文本。
- 标记独立占列，正文占剩余宽度；自动换行后的每一行都与正文首字对齐，不回到星号位置，也不继承父容器的居中排版。字号/行高使用 caption 的 12px/18px，颜色使用辅助文字 token；确需提醒操作后果时声明 `tone="warning"`，仍保持同一排版。校验失败不得改成带星号的普通说明。
- 普通规则说明不使用 `el-alert type="info"` 的整块底色代替辅助说明；动态执行摘要、运行状态、风险告警和校验报告继续保留各自的语义呈现，禁止全局调浅 info 色阶来处理普通帮助。
- 辅助说明按归属对齐：共享 `AppForm` 的横向标签默认使用原生 `label-position="left"`，使字段标题列和整表说明自然共用表单左侧起点；已有顶部标签表单继续显式使用 `label-position="top"`，必要的位置差异通过原生表单属性声明。字段专属说明放在相应 `el-form-item` 控件下方，与控件列左边界对齐；跨字段的分组说明对齐所属分组内容左边界；整表说明放在表单尾部，直接使用 `AppFormHelp`，不放入保留标签列缩进的无标签表单项。正文及续行按组件内部规则对齐，自定义字段区沿用所属控件容器的起点。`AppFormHelp` 仅负责说明呈现，不测量标签位置、不监听表单布局或回写缩进；调用方也不得按 `label-width` 写死缩进或添加私有字号、标记、续行样式。

### 设置抽屉

**设置归属与顺序**

先判断是否改变完整 slot，再判断替换组件后业务含义是否保留。按下表顺序展示有内容的段落，不按文案或存储位置决定归属。设置项须有默认值、来源、合法值域和重置路径。

| 分组 | 判断与入口 |
|---|---|
| 布局 | 必有。模块显隐、顺序、尺寸和密度走布局旋钮，按 `EditableKnob.group` 组织二级章节。密度归基础布局，完整 slot 显隐归模块显示，用 `slots.<slotId>.visible`，不得复制为 `config.visible`。 |
| 组件设置 | 随实例成立的内部能力，如列、分页和默认模式。仅有适用字段时与管理员编辑器共用 `ComponentAutoSettings`。阶段或权限白名单 `componentSlotIds` 只过滤业务组件，空名单也按 kind 保留抽屉自身并遵循层级限制。 |
| 业务选项 | 换组件仍属于页面业务的偏好，用 `usePageSettings` defaults 和 `#business`。无插槽省略，不加存储徽标，不重复组件字段。 |

**分组与事项**

- 每个 slot 和具名复合项用 `SettingsGroup`。一级卡片，二级起统一 14px，按最近可见父组逐层加缩进和结构线，收展不改深度。`level` 只定义根起点，隐藏的重复标题不算层级。设置分组固定可折叠、默认展开，外部固定工具组可显式关闭折叠。主内容区用 `ConfigPanelSection`，一级说明在组头，二级随内容收展。
- 抽屉根操作只影响一级。含直接子组时由共享树自动提供下级收展，先展开自身，再操作直接子组，不改更深状态。可折叠节点统一箭头。平面选项、固定单图比例是叶子，禁止空事项充当组头或叶子嵌套设置。
- 默认折叠候选按 `componentMeta.collapseSections.parentKey` 排列，清单与父组可折叠，父组独占一行，同级项可并排换行。标题复选框点击和键盘不触发展开，父子独立勾选，按稳定 key 保存，切换页签保留隐藏选值，清单展开态另记。
- 叶子用 `PageSettingItem` 或委托它的 `PageToggleRow`。默认上下，开关与短数值可同行。标题放不下完整一行就回退，不缩字或截断。最近组内有一个非开关上下排列则其余非开关同步，开关和子组独立判断。空间、内容或成员变化后重算，不重挂、不改值。短说明用 `hint`，结构化用 `HelpTip` 与 `HelpTipItem`。

**会话与保存**

- 主区只改会话。先加载偏好与布局默认，再恢复链接或返回现场，最后接受交互，迟到默认不得覆盖。刷新、重新进入重用默认。查询、资产选择与运行参数不进抽屉。复用[默认值投影](agent-works/configurable-layout-system/frontend-layout.md#默认值到会话值的投影)，禁止主区直接绑定持久层。
- 只有抽屉编辑和明确采用才保存。`PageSettingsApplyButton` 紧跟字段、占整行，用 `primary + plain`，不展示像素阈值或档案清单。无实质变化时禁用并在提交时复查，loading 覆盖完整请求、防重并在结束时释放。失败用 `ElMessage.error` 提示并保留值。普通编辑和恢复中性，危险才用 danger。
- [折叠记忆](agent-works/configurable-layout-system/frontend-layout.md#设置渲染与折叠偏好)用 `useDrawerPreferences`，刷新、重开和缓存淘汰后恢复。一级跨页，内部按页和稳定键，业务分区用同页唯一 `sectionKey`，不得用标题、下标或对象 ID。回退及待同步按租户和用户隔离，旧响应不覆盖手动操作。恢复默认重置业务偏好、布局和组件用户层、抽屉尺寸、全局一级及本页全部内部节点（含隐藏项），保留其他页内部记忆。

## 5. 布局原则

所有业务页面走可配置布局系统：页面声明 `PageLayout`，通过 `<LayoutHost>` 渲染，不手写 `.v-page` / `.v-grow` / 视口高度。页面布局与普通组件字段的配置合并顺序固定为：

`default < page < user`

| 层 | 职责 | 维护入口 |
|---|---|---|
| `default` | 页面原型、slot、组件代码默认值 | `frontend/src/layout/pageRegistry.ts`、组件代码 |
| `page` | 单页面默认布局旋钮与组件默认值 | 系统管理 → 布局配置 → 页面布局 |
| `user` | 当前登录用户的页面布局与普通组件覆盖 | 页面设置抽屉 |

视觉预设独立控制外观 token，不参与上述页面布局覆盖链路；业务偏好与专用全局偏好按各自通道保存和消费。

批量密度同步只允许修改当前登录用户的页面 `density`，不得改变页面模板、其他组件偏好或默认授权；同步期间较新的逐页选择应保留。

用户持久偏好按登录身份隔离，以 PostgreSQL 为准。localStorage 仅用于未登录或离线回退、旧偏好迁移及登录前主题读取。[当前视觉预设](agent-works/configurable-layout-system/frontend-layout.md#视觉预设明暗模式与比例装配)只在本机选择，不能据此承诺跨设备恢复。

查询现场按[会话生命周期](agent-works/configurable-layout-system/frontend-layout.md#会话生命周期与返回现场)处理。需要分享或历史导航用 URL，不宜公开的跨路由现场用 `pageSessionStorage`，按租户和用户隔离，刷新可恢复，返回消费一次，关闭 Tab、退出或切换身份即清理。页面不得直接操作浏览器存储。

### 5.1 新建或改造页面

按[页面模板](agent-works/configurable-layout-system/page-template.md)选型并接入。布局取自 `pageRegistry.ts` 的 `PageLayout`，不从旧页面复制临时 CSS。

#### 5.1.1 搜索/筛选行边框

列表页的搜索/筛选交互行统一用卡片边框承载：`<el-card shadow="never" class="filter-card">` 包裹 `AppControlRow` 或 `AppAdvancedSearch`，`filter-card` 使用全局样式（`margin-bottom: 0`，卡片体内边距 `var(--app-density-card-padding)`）。禁止搜索行裸 div 无边框散落在页面。工具栏/操作按钮行不强制套卡。

#### 5.1.2 页面间距承载

页面标题行到主内容区的间距由布局系统统一承载，页面禁止叠加私有间距：

- 操作区内块间距 = `.lh-action` 的 `gap: var(--app-density-section-gap)`，标准档 12px。
- 页面级间距 = `.v-page` 的 `gap: var(--layout-page-gap)`，该变量是 `--app-density-page-gap` 的兼容别名，标准档 12px；视觉预设不得覆盖。
- `.page-head` / `.page-title-row` / `.title-row` 等标题行选择器**禁止再声明 `margin-bottom` / `padding-bottom`**，否则与 `.lh-action` gap 叠加成双倍间距（曾出现 26px/28px）。标题行必须包在 `<div class="lh-action">` 内，间距交给 gap。
- 页头容器（`.page-head` / `.page-toolbar`，以及页头同义换名宿主 `.audit-head` / `.dict-page-head`）统一 `align-items: flex-start`：动作按钮（按钮组、设置抽屉触发钮）与标题顶部平齐，锚定标题顶这条固定水平线，避免随副标题有无或长短浮动。禁止用 `flex-end` / `center` 让动作区随「标题+副标题」整块下沉或居中（曾造成跨页按钮高度不一致）。页头右侧子容器 `.page-head-actions`（承载 32px 控件组）保持 `align-items: center` 不变。内嵌 `HelpTip` 的标题行选择器 `.page-title-row` / `.title-row` 按 §3 保持 `align-items: center`，不在本条范围内。无页面标题的导航工具栏（如板块详情的 `.detail-nav`）不适用本条。该约束由 `typography-spacing-system.spec.ts` 强制。

### 5.2 原型清单与决策流程

| 原型 | 适用 |
|---|---|
| `list` | 筛选/批量 + 一张主表 |
| `master-detail` | 左列表 + 右详情，两栏各自内滚 |
| `dashboard` | KPI、图表、概览面板，平级块可安全重排 |
| `form` | 创建/编辑表单，字段区内滚，按钮稳定 |
| `detail` | 摘要、操作、分区详情 |
| `workbench` | 参数区固定 + 固定分析块 + 主表/主图成长区 |
| `wizard` | 步骤条 + 当前步骤内容 + 导航 |

决策顺序：

1. 有“操作 → 内容”上下级关系时，使用固定操作区 + 主内容区；否则按平级面板处理。
2. 数清主内容区组件数量、最低宽高和主成长组件。
3. 能放下时富余空间给主表/主图；当剩余高度不低于其有效 `minH` 时，主内容区本身不滚动，由组件内部滚动；只有剩余高度低于 `minH` 时，主内容区才整体滚动兜底。
4. 多组件只有满足宽度、阅读顺序和组件可重排条件时才重排；否则保持业务顺序。
5. 单个大表不做多列重排，直接表体内滚。

### 5.3 主内容区策略

所有滚动祖先保持 `min-height: 0`。禁止使用 `height: calc(100vh - Npx)` 或等价视口硬编码驱动页面主体，也不得绕过 `LayoutHost` 手写 `.v-page` / `.v-grow` / `.v-scroll` 外壳。

`LayoutHost` 根据 schema 自动选择主区策略：

| 策略 | 触发 | 行为 |
|---|---|---|
| `grow` | 单组件、非整区滚动型 | `VAdaptiveGrow` 应用有效 `minH`：余量足够时主组件填满且内部滚动，余量不足时主内容区滚动兜底 |
| `scroll` | 单组件整区滚动型 / 多组件不重排且无主成长组件 | 主内容区内部滚动 |
| `mixed` | 多组件不重排且恰一个 `growMain` | `VMixedGrow` 保持固定块自然高，并对主成长组件执行同一 `minH` 条件滚动规则 |
| `columns` | 多组件且允许重排 | 容器宽度足够时多列，窄屏回退单列 |

`growMain` 仅用于主区。顶层主区最多一个成长组件，多组件启用重排时由 `columns` 分配空间，即使窄屏回到单列也不能指定顶层 `growMain`。嵌套组件由父组件布局。

### 5.4 共享工作区与尺寸档案

- [AppWorkspacePane](frontend/src/components/AppWorkspacePane.vue) 统一工作区外框、栏头、工具区与页脚；行情列表页通过 `MarketMasterDetailWorkspace` 消费，个股/板块详情直接用于两栏。栏头以辅助行表示稳定业务类型、主标题表示当前日期或结果批次，使用中性内容面，不提供主色底板；不与图表内部 `StockChartPanelHeader` 合并。栏级操作放 `actions`，紧凑抽屉已有标题时可隐藏重复栏头。
- 主工作区用 `padding="standard"` 和 `fill`；已有表格/图表消费者默认 `padding="none"`、`scroll="delegated"`。普通长内容可用 `scroll="body"`，由内部 `AppScrollArea` 承接；子表格或分栏已持有滚动时必须委托，不能再加滚动层。`toolbar/footer` 位于正文滚动区外并复用 `AppControlRow`，页面不复制边框、内距及占位补偿。
- 通用左右分栏用 [AppSplitWorkspace](frontend/src/components/AppSplitWorkspace.vue)，行情列表与分析区用 [MarketMasterDetailWorkspace](frontend/src/components/MarketMasterDetailWorkspace.vue)；两栏各自内滚，列表容量不足时区内横滚，窄宽回退列表单区并由共享全屏抽屉承载分析。断点、最小栏宽和抽屉几何由共享组件维护，页面不为列表另设固定像素上限，也不重复计算公式。
- 独占主区时用 `fill`，位于长文档末段时用 `adaptive`：余量足够则填满，不足则守住可读下限，由外层滚动承接。[RankedStockWorkbench](frontend/src/components/ranked-stock/RankedStockWorkbench.vue) 默认 `adaptive`，仅独占主区时显式改为 `fill`；最低尺寸与计算统一见 [marketWorkspaceSizing.ts](frontend/src/layout/marketWorkspaceSizing.ts)，页面不复制高度公式，也不得让结果行数撑高工作区。
- 分栏以容器比例连续计算，仅在双侧最小可用宽度冲突时偏离目标比例；实际栏宽、上报比例和保存样本必须一致。默认比例、范围及档案由 [masterDetailRatioProfiles.ts](frontend/src/layout/masterDetailRatioProfiles.ts) 的 `MASTER_DETAIL_RATIO_*`、`closestMasterDetailRatioProfile` / `upsertMasterDetailRatioProfile` 维护，安全边界由 `AppSplitWorkspace` 承接。
- 拖动/键盘只更新会话值；显式采用或直接编辑占比才同时保存默认值与当前有效尺寸档案。控件回显经安全边界调整的配置基线，临时拖动不得提前覆盖；双击恢复匹配档案或默认值，无匹配时回退默认，旧 `masterWidth` 仅兼容读取。
- 股票多图比例按 `pageKey + slotId + 图表组合` 隔离；主从布局以外层工作区 CSS 宽高作为档案尺寸，右栏尺寸只用于重绘与面板最低比例，分栏变化不得切换纵向档案。独立图表才用自身 CSS 宽高，禁止使用物理屏幕尺寸或匹配旧右栏基准档案。
- 多图控件回显满足最低高度的配置基线，显式采用或直接编辑时才保存默认值与当前有效尺寸档案；无有效宽高时禁用采用入口。直接编辑单面板比例由 [StockChartSettingSection.vue::redistributePercentages](frontend/src/components/StockChartSettingSection.vue) 承接，其余可见面板平分余量，合计 100%；拖动只更新待采用值。档案结构与组合匹配见 [closestStockChartRatioProfile / upsertStockChartRatioProfile](frontend/src/layout/stockChartRatioProfiles.ts)，距离、容差和更新算法复用 [sizeProfileMatching.ts](frontend/src/layout/sizeProfileMatching.ts) 及两个档案入口，不在页面重复实现；消费页只转发尺寸事件，无匹配时使用组合默认比例。
- 固定行情区通过 `chart.minHeight` 配置高度；随视口填充的详情及主从工作台不使用固定高度字段，须启用可用高度适配和共享紧凑下限。其它图表守住可见面板最低高度之和与分隔线构成的硬下限。复权、查询范围等业务口径不并入 `chart.stockChart`，会话与默认值遵守[设置抽屉](#设置抽屉)。

## 6. 视觉层次与浮层

层级主要通过背景、边框、轻阴影和密度表达，不使用强装饰和多层浮动卡片。

| 层级 | 表达方式 | 使用场景 |
|---|---|---|
| 页面底 | `--el-bg-color-page` | 工作区背景 |
| 基础表面 | `--el-bg-color` / `--chrome-bg-soft` | 卡片、表格、普通输入框；抽屉及其一级设置组通过 `--page-settings-bg` / `--page-settings-section-bg` 映射到同一 `surfaceBg` |
| 分区表面 | `--app-section-bg` | KPI、指标标签格、查询摘要、主内容区普通配置标题等内部信息区 |
| 浮层 | `--el-bg-color-overlay`、遮罩、边框 | dialog、drawer、popover |
| 强浮层 | `box-shadow: 0 10px 30px ...` | 页面设置抽屉、用户中心 |

规则：

- 普通卡片和控件圆角分别消费 `--layout-card-radius` / `--layout-control-radius`，默认预设分别为 10px / 6px；抽屉卡片可到 16px。
- 卡片主体、抽屉及抽屉一级设置组使用内容面；配置与权限分组标题的共享浅底由58%分区色与42%内容面混合为不透明颜色，不随宿主叠加改变实际底色；接入与透明形态见 §4 分组标题规则。更深层分组可用标题、缩进和分隔线区分，不逐层增加底板。
- 业务页面不通过多层阴影表达层级，优先用边框、间距、标题和背景差异。
- 弹窗遮罩保持轻压暗，不能让背景表格干扰当前任务。
- 高对比预设必须提高边框和文字对比，而不是仅加深背景。
- 共享边框角色由 `themeSurfaces.ts::themeBorderVariables()` 提供，包含控件常规、表面轻边框、分隔、强边框、选中及语义状态边框；`useLayoutPreset.ts` 统一同步组件库边框。表面轻边框与分隔线从预设 `border` 向 `surfaceBg` 派生，浅色与暗色分别使用比例，不新增用户配置字段；库 `light/lighter/extra-light` 保持层级。输入保留完整常规边界，面板与应用外壳用轻边框，内部线用分隔角色；不得通过统一调浅控件边框来削弱结构。背景仍按本节原有层级和 §2 维护。

### 全组件边界所有权与状态适配

颜色事实源保持 `themeSurfaces.ts::themeBorderVariables()`；`styles/borders.css` 统一维护表面、形态例外、库控件变体和输入组合态。组件和页面仅选择角色，不在消费点增加同角色边框配方。普通表面统一接入 `.app-surface`；内嵌、浮层分组、分区底与透明面分别通过 `--inset`、`--floating`、`--section`、`--transparent` 具名修饰类组合；结构草图和只读引用的虚线通过 `--dashed/dotted`，选中及真实状态通过共享 `--selected`、`--{success,danger}-border`、`--notice-success` 等具名状态选择，调用方只保留布局及有真实语义的状态覆盖。交互卡片由共享伪元素绘制可见轻边框，常态不叠加投影；形态通过共享 `app-interaction-card--inset/floating` 声明，不在页面重复画外沿。普通矩形圆角随预设变化；`useLayoutPreset.ts` 同步库基础半径，textarea、radio-button、number 子部件不能回退库默认 4px。

| 角色 | 实现入口与形态 | 边界所有者与适用范围 |
|---|---|---|
| 普通表面 | `AppTableCard`、`AppWorkspacePane`；结构不同的面板用 `.app-surface`；card token | 外沿1 CSS px表面轻边框；配置一级组、权限组、结果面板和页面私有面板同源；排版容器不强制画框 |
| 输入/矩形触发 | control token；库子部件经基础半径及 `borders.css` 适配 | input、textarea、select、range、number、color；显隐先按[编辑态与阅读态](#编辑态与阅读态)判断；确需保留的控件禁用保形，只读可聚焦复制，不把事实值整体灰化 |
| 分段/列表子项 | `--app-radius-item`、`--app-radius-segment` | 默认和small消费同一角色；tabs无外框；选中标记由自身语义承接，hover不覆盖选中，disabled不响应操作 |
| 大弹层 | `--app-radius-overlay`，16px | Dialog、MessageBox、PageDrawerSurface统一1px主题外沿；全屏Dialog贴画布；蒙层与阴影不代替外沿 |
| 锚点浮层/说明 | popover、菜单用card；tooltip用control | 浮层和触发器各自拥有边界；AppHoverInfo显式携带tooltip/popover角色，明底tooltip同样适配 |
| 浮层内分组 | `--app-radius-floating-section`，12px | SettingsGroup、用户中心卡、交易纪律快捷卡；不外推到主内容区普通面板 |
| 软提示/状态强调 | `--app-border-notice-{info,primary,success,warning,danger}` / `--app-border-{success,warning,danger}` | 软提示沿用主题light-7；状态强调框与常规边框混色，保留强调程度差异；字段错误直接消费danger，不借用软提示框 |
| 详情结构网格 | AppDetailFields拥有card外沿，gap1px；AppDetailField向间隙投影1px接缝 | 外沿使用表面轻边框、接缝使用分隔角色；父裁切外侧投影，覆盖单列、跨列和不完整行；不在末行/末列叠加inset外沿，空缺位置保留内容面 |
| 图表画布 | 嵌入图表用 `--app-radius-canvas`（0），独立股票画布用 `.app-stock-chart-frame` | EquityChart/SectorCompareChart/StockCompareChart所有当前消费者已有宿主外框，不再额外套卡；贴边嵌入 `AppWorkspacePane` / `.app-surface` 的 `StockChartWorkspace` 显式传 `embedded`，由共享 `.app-stock-chart-frame--embedded` 去重外框与圆角，不依赖中间异步层的 DOM 深度，不在页面补覆盖；有内距的独立图区继续保留自身外框 |
| 图形/身份 | 圆、胶囊、`--app-radius-mark`及具名图形 | 登录品牌、预览缩略图、图例、拖拽提示保留图形语义；金融涨跌、来源和字典身份沿用领域helper，不映射成系统告警 |

输入优先级为 **disabled > error+focus > error > focus > hover > default**：焦点匹配真实 `.is-focus`、`.is-focused`、range的`.is-active`及textarea`:focus`；错误焦点保留danger内沿与同色光晕。命令按钮继续复用 `buttonStates.css` 和共享焦点轮廓，loading保留角色原色。选中与焦点独立承接；区域loading/empty/error替换内容时保留宿主外框。各组件仅声明和消费真实支持的状态，不因库支持就虚构包装组件的loading/readonly能力。

登录品牌与具名缩略图的边框例外由 `scripts/border-contract.mjs` 精确登记。

## 7. 使用规范与禁用事项

### 7.1 必须遵守

`check:contracts` 解析真实组件来源、选择器与后代、模板绑定、CSS / TS 色值及列表状态。受控库组件仅允许由指定共享包装器持有，改名、深路径导入和动态组件不能形成第二入口。新增稳定角色须同步共享入口、契约及违规反例，不能只补组件清单。

### 7.2 禁止事项

禁止绕过对应章节的统一入口、token、布局或字段契约建立页面私有平行实现。颜色例外须精确到文件、选择器或符号、属性和值集合，并说明业务依据；未命中的过期例外直接失败，禁止整文件豁免普通消费方。局部排版例外的适用范围见 §10，不能扩散为普通页面规则。

### 7.3 组件特性配置治理

`slots.<slotId>.config.<field>` 按 default < page < user 继承。新增字段与页面消费已有字段分别按[总维护清单](agent-works/testing/guide.md#总维护清单)验证。

| 边界 | 约束 |
|---|---|
| 定义 | [COMPONENT_FIELD_DEFS](frontend/src/layout/componentConfig.ts)维护名称、控件、层级上限、默认和值域。同步 `componentSchemas.ts` 和[后端规则](backend/storage/layout_config.py)。值域按 kind 和字段区分，后端同时校验实例归属和结构条件。 |
| 适用性 | `always` 自动进入同 kind 实例。候选型由 `componentMeta` 的 columns、sortFields、tabs、collapseSections 等安全候选启用。结构型取决于 slot config，如 pagination 开启才有 pageSize。不适用须在 `componentMeta.fieldApplicability[field]` 设置 `enabled: false` 并说明原因。 |
| 策略 | 通用控件或专用候选渲染器必须安全呈现。设置抽屉透传 `componentAllowedLayers`，与管理员和页面一致受代码上限及管理员策略约束。丢弃已禁用或不适用的历史值。 |
| 消费 | 每个字段要读出并真实应用。`componentMeta.columns` 不生成列，每个 key 必须控制实际列或列内片段。测试从直接和间接消费点反查缺失的 slot、默认、控件和绑定。 |
| 复合组件 | 封装多实例或承接页面业务口径时，页面显式传 `registryPageKey` 或等价标识，在 `compositeComponentContracts.ts` 登记必需子 slot、字段和绑定。影响结果或展示口径的偏好登记到 `pageBusinessPreferenceContracts.ts`，中间层以必填 prop 原样透传。 |
| 保存 | 页面专属值按 pageKey 和 slotId 隔离。专用全局偏好显式声明 `userPersistence`，按[持久化路由](agent-works/configurable-layout-system/frontend-layout.md#专用字段的持久化路由)写入。用户层许可不决定存储位置。遵守[设置抽屉](#设置抽屉)的单向默认与重置规则。 |

### 7.4 页面 / 组件 / 布局变更维护闭环

生产 Vue 组件须能从[应用入口](frontend/src/main.ts)沿运行时导入关系到达。移除使用点时同步删除无用导入。核对模板、动态绑定和脚本的实际使用，不能只凭导入判断组件仍在渲染。移除最后一个入口时，沿依赖链清理废弃组件、专用代码和登记，把仍有效的测试迁到当前实现。检查范围见[设计门禁](agent-works/testing/guide.md#设计规范变更与门禁覆盖)。

按[实施流程](agent-works/configurable-layout-system/page-template.md#1-实施流程)接入，下列关系由[注册表测试](frontend/src/layout/__tests__/pageRegistry.spec.ts)核对。

- 非公开 View 路由、`pageRegistry` 和页面登记 marker 必须以 `pageKey` 双向一致；registry 页面必须真实渲染 `LayoutHost`、通过 `getPageLayout` 消费布局，并按四态入口矩阵实际渲染 `AppDataTable`、`AppAsyncRegion` 或 `AppStateBlock` 中至少一种标准运行时状态入口，禁止把直接使用 `AppStateBlock` 固化为所有页面的唯一接入方式。
- 已有稳定实现的系统组件必须实际导入并渲染对应入口，包括 `data-table` / `wide-table` → `AppDataTable + AppTableColumn`、`settings-drawer` → `PageSettingsDrawer`、`config-panel` → `ConfigPanelSection`（系统字段表单由 `ConfigGroupForm` 承载；交易纪律由 `StockRuleChecklistEditor` / `StockRuleConditionChecklist` 承载）。`toolbar`、`section`、`tabs` 等组合型种类不要求虚构一对一空壳组件。
- 页面模板与本文件或布局测试冲突时，依据有效契约核对并修正下游模板或代码事实源，不能以重复正文掩盖冲突。

### 7.5 自动化测试锚点

关键点击链路允许使用 `data-testid` 作为测试锚点，但只服务自动化测试，不表达样式或业务状态。

- 必须加锚点的对象：页面级入口按钮、抽屉/弹窗容器、提交/重置/删除等关键命令、分段控件中会被 E2E 断言的选项。
- 不给普通文本、布局装饰、一次性容器批量加锚点；能通过稳定复用组件承载时，不在页面私有 DOM 上重复加。
- 复用组件提供可选 `testId` 时，页面或配置渲染器只在需要 E2E 覆盖的关键实例上传入。

## 8. 响应式行为

当前项目主要面向桌面端本地工作台，仍必须保证低高度和常见桌面宽度下可用。

| 视口 | 规则 |
|---|---|
| `1100×620` | 应用外壳不得滚动；固定区保持可用；余量达到组件 `minH` 时组件内部滚动，否则主内容区滚动兜底 |
| `1366×768` | 主操作、状态列、时间列、核心业务列优先可见；次要说明列截断或进详情 |
| `1440×900` | 默认桌面验收视口；表格、抽屉、工作台应无重叠和无文本溢出 |
| `1920×1080` | 不无限拉宽说明文本；宽屏富余给主表、主图或多列概览 |

响应式原则：

- 自动界面比例先按当前屏幕有效逻辑面积连续确定整套 UI 的视觉尺度；响应式布局再按缩放后的窗口可用空间处理重排、伸缩、截断和滚动。两者共同完成适配，不能把屏幕差异只交给响应式，也不得用大量字号断点模拟整体缩放或让用户依赖浏览器缩放获得合理桌面密度。
- 尺寸断点使用 `@container app-viewport`，由 `#app` 与 body 级独立遮罩提供具名 size 容器；尺寸上限使用布局容器单位 `cqw/cqh`，JavaScript 通过 `useLayoutViewport` 读取同一根画布的 `clientWidth/clientHeight`。`@media` 仅用于主题、像素密度、减少动画、输入能力、打印等设备特性。挂到 body 的锚点浮层自身仍用浏览器视口单位。
- 第三方控件的拖拽、滚动、溢出测量和位置指示也必须遵守坐标契约；依赖补丁统一在 `frontend/patches/` 维护并锁定依赖版本，由安装脚本强制应用，补丁失配必须中断安装。升级时同时复核 ESM/CJS 入口及真实组件交互测试，禁止只修改本机 `node_modules` 或在各页面重复修补。
- `pageRegistry.responsiveProfile` 是页面类型的目标响应式画像，用于说明设计意图，不等同于已完成浏览器验收；实际列数和重排由 `layout.responsive` 决定，运行时滚动由 `LayoutHost` 决定，最终可用性以关键视口浏览器实测为准，Playwright 仅在满足 E2E 准入时使用。页面布局工作台必须显示为“目标响应式策略”，不得把画像名称当成已验证结论。
- 页面布局工作台的结构预览只负责表达页面区域、组件位置和当前选择，配置统一在右侧检查器完成；预览宽度不属于配置。三档宽度列数完全一致时隐藏切换控件并直接说明结果，只有列数确实变化时才显示包含宽度和列数的选择项。响应策略、重排边界和档位结果各保留一处，禁止重复堆叠摘要；配置依据与诊断默认折叠，不与主要编辑项争夺层级。
- 响应式配置必须有 `minWidth=0` 的基础断点。
- 单个大表、大图、大列表不靠多列重排解决高度问题，优先内部滚动。
- 主从布局两侧都是表格、图表等主内容区时，默认分栏必须按容器比例连续计算并设置双侧最小可用宽度与配置比例上限，禁止用单侧固定像素上限让跨屏占比失衡；导航树、索引栏等语义窄栏可以固定宽度，但必须具备窄屏折叠、转单列或滚动兜底。
- 多组件平级块只有在都允许重排、无强阅读顺序且最小宽度满足时才进入 `columns`。
- `workbench` 类页面采用固定分析块 + 主成长区，放不下时由主区域兜底滚动。
- 抽屉宽度统一使用 `PageDrawer` 的受控档位，具体宽度以 [pageDrawerSize.ts](frontend/src/components/pageDrawerSize.ts) 为准。`xs` 用于少量短选项，`sm/md/lg` 承载常规内容，`wide` 用于横向长内容，`xl/xxl` 用于复杂详情，`full` 只用于窄屏承载与桌面同等复杂的工作台。所有档位只铺满 `LayoutHost` 页面区域，不覆盖应用顶栏和导航；业务页面不得私传 px 或百分比，页面设置抽屉只开放 `sm/md/lg`。
- 弹窗和抽屉允许 `max-height` 作为视口安全上限，但不能用视口高度驱动页面主体布局。

### 8.1 信息优先级与降级契约

新增页面和影响布局的改造必须在计划或会话设计说明中，针对新增或受影响区域声明核心内容、辅助内容、触发条件、降级行为、恢复入口与滚动归属，按[页面设计说明](agent-works/configurable-layout-system/page-template.md#2-页面设计说明)中的「响应式设计」执行；不得仅填写 `responsiveProfile` 或“自适应”作为完成结论。规则适用于手写页面和脚手架页面。

| 内容层级 | 空间不足时的要求 |
|---|---|
| 完成主流程必需的操作、当前对象、关键业务值、错误与恢复入口 | 必须保持可达；允许换行、区内滚动或转入有明确入口的工作台抽屉，不得直接隐藏 |
| 热点、指标摘要、次要筛选、辅助分析区 | 优先减少常显数量、折叠或转详情；折叠必须有具名且可键盘操作的展开入口，生效筛选需仍可识别 |
| 辅助说明、重复控件标签、补充描述 | 可以截断、隐藏或放入帮助/详情；隐藏后控件仍须具备可访问名称，不得丢失唯一业务信息 |

降级与恢复期间禁止重挂载有状态控件、改变查询口径或额外发起查询。空间恢复后自动恢复布局，手动展开的区域必要时区内滚动。筛选、选择、草稿和展开状态按[页面实测方法](agent-works/testing/guide.md#页面与响应式实测)验收。禁止无限缩小字号、裁切主内容或整页横滚。表格优先安排核心列，次要说明省略或进详情，超出容量由表格内部横滚承接，不改写用户保存的列显隐偏好。

### 8.2 已有组件的降级规则

[组件清单](agent-works/configurable-layout-system/responsive-components.md)登记 Vue 文件的触发、自然布局或委托、恢复及消费者。断点由真实组件持有，页面不复制。区分应用画布、局部工作区与控件自身容器，按缩放后的布局 CSS 像素判断。

### 8.3 响应式交付门禁

按[页面模板](agent-works/configurable-layout-system/page-template.md#4-交付前核对)完成接入及待验标记处理。按[页面实测方法](agent-works/testing/guide.md#页面与响应式实测)核对受影响状态与断点，更新[验收矩阵](agent-works/configurable-layout-system/responsive-pages.md)。登记和静态检查不证明实际可达或无溢出。

## 9. 页面登记索引

本表由 [页面注册表](frontend/src/layout/pageRegistry.ts) 生成，按注册顺序展示名称、路由、原型、可编辑项及组件摘要，省略通用设置抽屉。变更后按[页面索引同步](agent-works/configurable-layout-system/page-template.md#5-页面索引同步)刷新。保留生成标记，勿手改表格。字段、列、排序及业务状态仍由代码定义。

<!-- page-registry:start -->
| pageKey | 页面与路由 | 原型 | 可编辑项 | 组件清单 |
|---|---|---|---|---|
| `limit-ladder` | 连板天梯 `/limit-ladder` | `master-detail` | `density` | action:`filter-bar` / main:`master-detail` / nested:`section` / nested:`chart` |
| `board` | 每日榜单 `/board` | `master-detail` | `density` | action:`filter-bar` / main:`master-detail` / nested:`wide-table` / nested:`chart` |
| `screen` | 策略筛选 `/screen` | `master-detail` | `density` | action:`filter-bar` / main:`master-detail` / nested:`wide-table` / nested:`chart` |
| `stocks` | 个股查询 `/stocks` | `master-detail` | `density` | action:`filter-bar` / main:`master-detail` / nested:`wide-table` / nested:`wide-table` / nested:`chart` |
| `data-quality` | 数据质量 `/data/quality` | `list` | `density` | action:`filter-bar` / main:`data-table(growMain)` |
| `backtest` | 回测 `/backtest` | `workbench` | `density` | action:`toolbar` / main:`section` / nested:`data-table` / nested:`chart` |
| `training` | 盘感训练 `/training` | `workbench` | `density` | action:`toolbar` / main:`section` / nested:`data-table` / nested:`chart` |
| `trade-discipline` | 交易纪律 `/trade-discipline` | `workbench` | `density` | action:`toolbar` / main:`tabs(growMain)` / nested:`section` / nested:`section` / nested:`section` / nested:`config-panel` / nested:`data-table` / overlay:`detail` / nested:`filter-bar` |
| `config-score` | 评分规则 `/system/config/score` | `workbench` | `density` | action:`toolbar` / main:`section` / nested:`data-table` / main:`master-detail` / nested:`wide-table` / nested:`chart` |
| `config-trade` | 买卖指标 `/system/config/trade` | `workbench` | `density` | action:`toolbar` / main:`section` |
| `config-tech` | 技术指标 `/system/config/tech` | `workbench` | `density` | action:`toolbar` / main:`section` / nested:`filter-bar` / nested:`data-table` / overlay:`form` |
| `config-system` | 系统设置 `/system/config/system` | `workbench` | `density` | action:`toolbar` / main:`section(growMain)` / nested:`config-panel` / nested:`data-table` / nested:`tabs` |
| `user-manage` | 用户管理 `/system/users` | `list` | `density` | action:`filter-bar` / main:`data-table(growMain)` |
| `role-manage` | 角色管理 `/system/roles` | `master-detail` | `density` | action:`toolbar` / main:`master-detail` |
| `tenant-manage` | 租户管理 `/system/tenants` | `list` | `density` | action:`filter-bar` / main:`data-table(growMain)` |
| `menu-manage` | 菜单与功能 `/system/menus` | `master-detail` | `density` | action:`toolbar` / main:`master-detail` / nested:`wide-table` |
| `audit-log` | 审计日志 `/system/audit` | `list` | `density` | action:`toolbar` / main:`kpi-grid` / main:`filter-bar` / main:`wide-table(growMain)` / overlay:`detail` |
| `data-dictionary` | 数据字典 `/system/dicts` | `master-detail` | `density` | action:`toolbar` / main:`master-detail` / nested:`simple-list` / nested:`data-table` / overlay:`form` / overlay:`form` / overlay:`dialog` |
| `stock-detail` | 个股详情 `/stocks/:code` | `master-detail` | `density` / `slots.collectionNavigation.visible` / `slots.relatedBoards.visible` / `slots.indicatorSnapshot.visible` / `slots.tradeEvaluation.visible` | action:`toolbar` / main:`section` / nested:`section` / main:`master-detail` / nested:`chart` / nested:`section` / nested:`section` / nested:`section` |
| `data-ingest` | 数据采集 `/data/ingest` | `workbench` | `density` | action:`toolbar` / main:`section` / main:`tabs(growMain)` / nested:`data-table` / nested:`data-table` / overlay:`form` / overlay:`form` / overlay:`detail` |
| `data-overview` | 数据概览 `/data/overview` | `workbench` | `density` | action:`toolbar` / main:`kpi-grid` / main:`kpi-grid` / main:`tabs(growMain)` / nested:`wide-table` / nested:`data-table` / nested:`stat-strip` / nested:`filter-bar` |
| `data-schedule` | 任务调度 `/data/schedule` | `list` | `density` | action:`toolbar` / main:`data-table(growMain)` / overlay:`detail` / overlay:`detail` |
| `layout-presets` | 视觉预设 `/system/layout/presets` | `list` | `density` | action:`toolbar` / main:`data-table(growMain)` |
| `layout-pages` | 页面布局 `/system/layout/pages` | `workbench` | `density` | action:`toolbar` / main:`tabs(growMain)` |
| `layout-components` | 系统组件 `/system/layout/components` | `detail` | `density` | action:`toolbar` / main:`section` |
| `sectors` | 板块行情 `/sectors` | `master-detail` | `density` | action:`filter-bar` / main:`master-detail` / nested:`wide-table` / nested:`chart` |
| `sectors-detail` | 板块详情 `/sectors/:code` | `master-detail` | `density` | action:`toolbar` / main:`master-detail` / nested:`section` / nested:`chart` / nested:`data-table` |
<!-- page-registry:end -->

除 `supportsPageSettings=false` 的视觉预设、页面布局、系统组件三个平台管理页外，registry 页面必须有 `settings-drawer` overlay slot。三个管理页只管理系统配置，不开放个人设置入口或个人组件配置；仅通过视觉环境接收基础密度同步，并按真实 pageKey 保存和读取该密度。组件字段、slot 结构、候选项和明确例外的事实源在 `COMPONENT_FIELD_DEFS`、slot `config` 和 `componentMeta`，不要在本表重复维护。

## 10. 适用范围与例外

- 本项目桌面工作台优先；响应式规则覆盖低高度和常见桌面宽度，移动端不是当前验收重点。
- 当前没有独立品牌设计稿；视觉方向以本文件的金融科技研究终端规则和现有品牌组件为准。
- 品牌字标、登录主视觉、图表 tooltip、代码值和极窄 badge 允许局部排版特例；新增业务页面不得复制这些特例作为普通排版。
