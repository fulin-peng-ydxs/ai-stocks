# 前端复用组件目录

按用途查组件，点击名称查看源码。登记条件见[页面选型](page-template.md#11-页面使用或新增组件的登记决策)。第二列的「—」表示无独立布局种类。属性、事件和内部实现以源码为准，触发和恢复见[响应式组件清单](responsive-components.md)。

[外壳与浮层](#外壳与浮层) · [设置与表单](#设置与表单) · [查询与操作](#查询与操作) · [提示与状态](#提示与状态) · [表格与工作区](#表格与工作区) · [采集与数据管理](#采集与数据管理) · [行情与分析](#行情与分析) · [方案与交易](#方案与交易)

<!-- component-catalog:start -->

## 外壳与浮层

| 组件源码 | 布局或依赖 | 使用边界 |
|---|---|---|
| [`BrandMark`](../../frontend/src/components/BrandMark.vue) | — | 应用外壳、登录页等品牌露出直接复用同一外观；禁止场景变体、消费侧 `--brand-*` 覆盖、私有 logo 或第二套字标；窄容器只允许等比缩放 |
| [`SideMenu`](../../frontend/src/components/SideMenu.vue)、[`TopNavigation`](../../frontend/src/components/TopNavigation.vue)、[`WorkspaceTabs`](../../frontend/src/components/WorkspaceTabs.vue)、[`WorkspaceRouteView`](../../frontend/src/components/WorkspaceRouteView.vue)、[`MenuIcon`](../../frontend/src/components/MenuIcon.vue) | — | 应用外壳共用菜单、页签与路由缓存；权限树、焦点和导航布局见[应用外壳](../../DESIGN.md#应用外壳)，业务页不得另建缓存。 |
| [`LayoutHost`](../../frontend/src/layout/components/LayoutHost.vue) | 消费 `PageLayout` 中登记的系统组件种类与区域 | 所有 registry 业务页面统一消费；页面不得绕过宿主手写页面外壳、主成长区、滚动归属或 overlay 边界 |
| [`VAdaptiveGrow`](../../frontend/src/layout/components/VAdaptiveGrow.vue)、[`VMixedGrow`](../../frontend/src/layout/components/VMixedGrow.vue)、[`VColumns`](../../frontend/src/layout/components/VColumns.vue) | 仅由 `LayoutHost` 选择 | 分别处理单个成长区、混合成长区和多列重排。页面按[主区策略](../../DESIGN.md#53-主内容区策略)声明布局，不直接拼装这些容器。 |
| [`AppStatusDot`](../../frontend/src/components/AppStatusDot.vue) | — | 头像待打卡、走势历史提示、天梯热点共用；统一 warning 色、圆点几何和可访问名称，简短说明复用 AppHoverInfo；圆形入口用 top-right 角标模式及宿主定位容器，文本用 inline，不用常驻文字扩宽主体 |
| [`PageDrawer`](../../frontend/src/components/PageDrawer.vue) | 内部唯一消费 `el-drawer` 和 `PageDrawerSurface` | 仅供页面设置、实时日志、资产搜索、主从窄屏回退和应用级专用抽屉直接消费；普通详情使用 AppDetailDrawer，边界与宽度见[弹窗与抽屉](../../DESIGN.md#弹窗与抽屉)。 |
| [`PageDrawerSurface`](../../frontend/src/components/PageDrawerSurface.vue) | 仅由 `PageDrawer` 内部消费 | 外壳差异经语义属性和插槽表达，禁止页面复制面板外观。 |
| [`AppDialog`](../../frontend/src/components/AppDialog.vue) | 内部消费 `el-dialog` | 短表单与轻量查看统一消费；语义宽度、挂载边界及正文滚动见[弹窗与抽屉](../../DESIGN.md#弹窗与抽屉)。 |
| [`AppDetailDrawer`](../../frontend/src/components/AppDetailDrawer.vue) | 内部消费 `PageDrawer` 的统一外壳，默认 `bodyLayout=flow`；单表可声明 `bodyLayout=fill`、`bodyScroll=false` 将剩余高度交给表体内滚 | 普通对象详情、长编辑和审计上下文统一消费；外壳委托 PageDrawer，详情分区见[弹窗与抽屉](../../DESIGN.md#弹窗与抽屉)。 |
| [`AppDetailSection`](../../frontend/src/components/AppDetailSection.vue)、[`AppDetailFields`](../../frontend/src/components/AppDetailFields.vue)、[`AppDetailField`](../../frontend/src/components/AppDetailField.vue) | 作为详情抽屉或页面详情的内容结构 | 详情分区和键值展示统一消费，禁止私建详情网格；布局及空值规则见[弹窗与抽屉](../../DESIGN.md#弹窗与抽屉)。 |
| [`BorderStatePreview`](../../frontend/src/layout/components/BorderStatePreview.vue) | 不单独登记布局种类、插槽或配置字段 | 仅本地展示；覆盖输入错误/禁用、无框命令主色反馈及危险/关闭例外、命令加载/选中禁用、网格列数/跨列与结果三态；不替代业务入口验收。 |

## 设置与表单

| 组件源码 | 布局或依赖 | 使用边界 |
|---|---|---|
| [`PageSettingsDrawer`](../../frontend/src/components/PageSettingsDrawer.vue) | settings-drawer | 注册页面共用。尺寸、滚动、分组偏好见[设置抽屉](../../DESIGN.md#设置抽屉)。 |
| [`PageSettingsTrigger`](../../frontend/src/components/PageSettingsTrigger.vue) | 触发 registry 页面中的 `settings-drawer` | 仅 `pageRegistry.supportsPageSettings !== false` 的真实消费页面显示；平台布局管理页仅接收基础密度同步，不开放个人设置入口，不登记假入口 |
| [`ComponentAutoSettings`](../../frontend/src/components/ComponentAutoSettings.vue) | 按 slot kind 自动消费 `COMPONENT_FIELD_DEFS`，再结合 `componentMeta` / slot `config` / `fieldApplicability` 判定实例适用性 | 页面设置与布局编辑器共用唯一渲染器；候选、默认值和层级限制见[设置抽屉](../../DESIGN.md#设置抽屉)与[组件特性配置治理](../../DESIGN.md#73-组件特性配置治理)。 |
| [`SettingsGroup`](../../frontend/src/components/SettingsGroup.vue) | — | 页面设置、外观及局部工具抽屉共用，层次和折叠见[设置抽屉](../../DESIGN.md#设置抽屉)。主内容区用 ConfigPanelSection。 |
| [`PageSettingSection`](../../frontend/src/components/PageSettingSection.vue) | — | 仅作为 `SettingsGroup level=2` 的业务语义薄封装，以必填 `sectionKey` 声明稳定分区标识；不得维护第二套标题、折叠或间距样式 |
| [`LayoutSettingsSection`](../../frontend/src/layout/components/LayoutSettingsSection.vue) | 读取 `PageLayout.editable` | 设置抽屉按声明分组并渲染布局控件，选项显示业务名称，修改走布局校验。 |
| [`SourceTag`](../../frontend/src/components/SourceTag.vue) | — | 布局与组件设置共用。显示当前生效层和各层的值，未设置的层不能冒充默认值。 |
| [`MasterDetailRatioProfileSettings`](../../frontend/src/components/MasterDetailRatioProfileSettings.vue) | 主从分栏尺寸档案 | 在组件设置区采用当前分栏比例并更新对应尺寸档案。无可用样本时禁用，匹配条件见[尺寸档案](../../DESIGN.md#54-共享工作区与尺寸档案)。 |
| [`PageSettingItem`](../../frontend/src/components/PageSettingItem.vue) | — | 设置抽屉字段块统一消费；简单开关可用行内布局，帮助选型与字阶见[设置抽屉](../../DESIGN.md#设置抽屉)及[字体与排版规范](../../DESIGN.md#3-字体与排版规范)。 |
| [`PageSettingsApplyButton`](../../frontend/src/components/PageSettingsApplyButton.vue) | — | 采用页面当前值的共享入口；保存行为与布局见[设置抽屉](../../DESIGN.md#设置抽屉)，视觉角色见[按钮角色与完整状态矩阵](../../DESIGN.md#按钮角色与完整状态矩阵) |
| [`PageToggleRow`](../../frontend/src/components/PageToggleRow.vue) | — | 业务选项、列显隐、布尔设置优先复用；事项名沿用 `PageSettingItem` 的[字体角色](../../DESIGN.md#35-全站字体角色例外与校验)，默认高度跟随页面密度，显式 `sm` 保持业务小尺寸；简短说明复用 `HelpHint` |
| [`ConfigPanelSection`](../../frontend/src/components/config/ConfigPanelSection.vue) | 对应 `config-panel` 种类；读取 `collapsibleSections`、`defaultCollapsed`、`showGroupDescription`、`showSectionDescription` | 系统设置等主面板配置分组共用；字段帮助使用 HelpHint / HelpTip，组说明随所属层级展示或收展；可选 summary 在收起时保留简短摘要，紧凑子分区标题/摘要自然换行；摘要不伸展占满横向空间，分隔线紧接文案延伸，二级分区间距由共享组件统一维护；不传时保持原有布局。 |
| [`LayoutConfigTransferPanel`](../../frontend/src/layout/components/LayoutConfigTransferPanel.vue) | 不新增布局种类或配置字段 | 统一标题与帮助、工具行、伸展编辑区和底部右对齐操作；文件选择使用标准命令按钮，解析及保存仍由工作区负责。两处消费共用几何与间距，不改变各自校验、权限或持久化范围。 |
| [`ConfigGroupForm`](../../frontend/src/components/config/ConfigGroupForm.vue) | 消费 `config-panel` 的折叠与说明展示配置 | 动态配置组字段渲染优先复用。字段下的操作、校验提示和状态共用 `.app-inline-info.app-inline-info--md`，同行垂直居中，空间不足时自然换行。与输入区的间距由整行承担，单项不加顶部外距。无可见内容时不占位 |
| [`AppForm`](../../frontend/src/components/AppForm.vue) | 不新增布局种类或配置字段 | 默认 `default` 跟随页面密度；动态字段继承尺寸、禁用及校验上下文；通过暴露的 `form` 访问原生校验实例；局部设置例外显式声明尺寸并说明原因。 |
| [`AppFormHelp`](../../frontend/src/components/AppFormHelp.vue) | 不新增布局种类或配置字段 | 表单字段及补充说明统一消费；语义、标记与排版见[表单辅助说明](../../DESIGN.md#表单辅助说明)。 |

## 查询与操作

| 组件源码 | 布局或依赖 | 使用边界 |
|---|---|---|
| [`AppFilterSwitch`](../../frontend/src/components/AppFilterSwitch.vue) | `filter-bar` 内的业务条件，不新增系统组件种类 | 连板天梯的“忽略 ST”“仅一字板”共同消费；名称在开启和关闭时均可见，开关有同名可访问名称；切换只更新筛选值并沿用页面既有查询、默认值和重置流程，不用于表格批量选择或多选集合 |
| [`AppAdvancedSearch`](../../frontend/src/components/AppAdvancedSearch.vue) | `filter-bar.commonFields`，候选与默认值统一由 `layout/searchGroups.ts` 驱动页面登记，运行时权限候选经 `LayoutHost` 共享给设置抽屉 | 每个独立列表 ≥3 个可收纳条件时常显两个，高级区默认收起；收起不清空、不查询；摘要体现隐藏的实际限制（包括默认限制），可定位和按字段清除；复杂日期范围算一个条件，整页上下文不收纳；禁止复制页面私有收展与配置保存逻辑 |
| [`AppControlRow`](../../frontend/src/components/AppControlRow.vue)、[`AppControlItem`](../../frontend/src/components/AppControlItem.vue) | `filter-bar`、`toolbar` | 标签与控件整组换行。尺寸继承、间距和适配见[按钮与输入](../../DESIGN.md#按钮与输入)与[同行布局](../../DESIGN.md#同行布局基础规范)。 |
| [`AppTabToolbar`](../../frontend/src/components/AppTabToolbar.vue) | `tabs` 下属 `filter-bar` / `toolbar` 的真实组合外壳，内部复用 `AppControlRow` | Tab 标签已表达面板名称时，内容区不得重复标题；操作和筛选统一放 `#actions`，说明统一放 `#description`；筛选型默认从左起排，纯命令组可用 `actionsAlign=end` 在当前区域右对齐，此时反馈独立放下一行；没有操作时允许仅右对齐展示说明，不得为填空新增无业务意义的按钮 |
| [`PageSegmented`](../../frontend/src/components/PageSegmented.vue) | — | 枚举选择与轻量视图切换复用；选型见[分段选择](../../DESIGN.md#分段选择)，状态、键盘和动效分别引用对应规范 |
| [`AppRowActions`](../../frontend/src/components/AppRowActions.vue) | — | 行内动作组复用；动作层级、更多菜单及宽度折叠见[行操作组](../../DESIGN.md#行操作组) |
| [`AppIconButton`](../../frontend/src/components/AppIconButton.vue) | — | 纯图标命令复用；尺寸、名称、加载与提示边界见[按钮与输入](../../DESIGN.md#按钮与输入) |
| [`AppCloseButton`](../../frontend/src/components/AppCloseButton.vue) | 复用 `AppIconButton` | 工作标签、抽屉头部、对比队列及临时预览共同消费；档位、颜色、状态与事件边界统一遵循[关闭契约](../../DESIGN.md#按钮与输入)，业务允许判断留在容器，库内置关闭由全局样式适配 |
| [`BuiltinOptionRow`](../../frontend/src/components/BuiltinOptionRow.vue) | — | 交易纪律的内置/自定义原因及打卡买卖规则选择统一复用；内置项只显示中性“内置”提示，自定义项的删除等动作或小号中性类型标签通过默认插槽注入；尾部标签最多占半行并省略，名称使用剩余空间，不在消费页复制选项行布局 |
| [`AppSelect`](../../frontend/src/components/AppSelect.vue) | — | 普通下拉统一消费；容量、定位与等宽例外见[按钮与输入](../../DESIGN.md#按钮与输入)，禁止页面直接使用 el-select。 |
| [`AppMultiSelect`](../../frontend/src/components/AppMultiSelect.vue) | — | 基于 `AppSelect` 的通用多选行为：候选限制、批量粘贴、规范化去重、异步竞态保护及错误反馈。`AppFilterSelect` 多选与业务标的多选共同消费；候选来源、批量校验、值规范化和业务文案通过回调注入，默认禁止创建新值；保留已选名称，失败或过期响应不得覆盖选择；不持有业务接口与领域字典。 |
| [`AppFilterSelect`](../../frontend/src/components/AppFilterSelect.vue) | — | 列表筛选与紧凑多选编辑统一消费；标签/数量模式、全选文案、容量和输入属性见[按钮与输入](../../DESIGN.md#按钮与输入)。 |
| [`AppDragHandle`](../../frontend/src/components/AppDragHandle.vue) | — | 列表与树共用的六点排序把手。基于 AppIconButton 统一尺寸、说明、焦点、禁用与拿起状态；与相邻内容保留 8px 间距，排序按键与指针事件交给共享会话处理 |
| [`AppReorderTree`](../../frontend/src/components/AppReorderTree.vue) | 树内部交互 | 菜单管理消费；和 AppReorderList 共用 AppDragHandle 与 useReorderInteraction，树导航委托 ElTree，业务调用方提供容器资格、权限、保存及失败恢复；保留选中、展开和保存后的焦点 |
| [`AppReorderList`](../../frontend/src/components/AppReorderList.vue) | 列表内部交互 | 交易纪律选股、买入和卖出规则及任务调度下游顺序共用；稳定 key 不依赖下标；拖动松手或键盘确认才提交 reorder，保存归调用方；禁用及单项不显示把手；与树共用 AppDragHandle 和 useReorderInteraction，紧凑行通过 --app-reorder-handle-offset 调整把手对齐，不在页面复制排序输入或上移/下移按钮 |
| [`AppSortControl`](../../frontend/src/components/AppSortControl.vue) | — | 页面只提供稳定选项、当前字段和方向，不得复制下拉菜单、选中勾选和方向按钮；位于筛选或操作栏时固定作为最后一个控件，空间不足按 DOM 顺序整体换行 |
| [`AppSearchInput`](../../frontend/src/components/AppSearchInput.vue) | — | 关键字输入统一消费；防抖编排复用 useDebouncedQuery，查询、归页及刷新见[查询、重置与刷新](../../DESIGN.md#查询重置与刷新)。 |
| [`AppDatePicker`](../../frontend/src/components/AppDatePicker.vue)、[`TradeDatePicker`](../../frontend/src/components/TradeDatePicker.vue) | — | 通用日期输入使用 AppDatePicker，交易日输入使用 TradeDatePicker；浮层与默认最新日期规则见[按钮与输入](../../DESIGN.md#按钮与输入)。 |
| [`StockCodeMultiSelect`](../../frontend/src/components/data/StockCodeMultiSelect.vue) | 作为业务表单内的标的范围控件；默认股票，分时可显式启用指数候选 | 基于 `AppMultiSelect` 的股票/指数领域适配，提供候选来源、代码转大写、存在性及类型校验和业务文案。个股采集范围、数据概览逐股体检、个股走势关联板块调度统一消费；搜索词只过滤候选，禁止创建任意标的；批量粘贴须精确核实存在性及当前标的类型后加入，无效项明确提示，候选或校验失败不得清空已选值；分时表单的指数候选复用市场指数注册表，切换对象须隔离候选与异步响应；消费页只响应标准 `v-model` 与 `change`，不得复制远程搜索、粘贴拆分或去重逻辑 |

## 提示与状态

| 组件源码 | 布局或依赖 | 使用边界 |
|---|---|---|
| [`AppHoverInfo`](../../frontend/src/components/AppHoverInfo.ts)、[`useHoverIntent.ts`](../../frontend/src/composables/useHoverIntent.ts)、[`useTooltipInputModality.ts`](../../frontend/src/composables/useTooltipInputModality.ts) | — | HelpHint、HelpTip、命令及状态说明共用；锚点、触发时序、禁用和清理规则见[提示、截断与可访问名称](../../DESIGN.md#提示截断与可访问名称)。 |
| [`AppActionHint`](../../frontend/src/components/AppActionHint.vue) | 复用 AppHoverInfo | 行操作与独立业务命令共同消费；不持有业务执行逻辑，权限指令作用于其真实 span 根节点，使用边界见[提示契约](../../DESIGN.md#提示截断与可访问名称) |
| [`HelpTip`](../../frontend/src/components/HelpTip.vue)、[`HelpTipItem`](../../frontend/src/components/HelpTipItem.vue)、[`HelpHint`](../../frontend/src/components/HelpHint.vue) | — | 选型、内容结构与交互统一见[提示、截断与可访问名称](../../DESIGN.md#提示截断与可访问名称)。 |
| [`AppJsonViewer`](../../frontend/src/components/AppJsonViewer.vue) | 不新增布局种类或配置字段 | 复用 Element Plus Tree 按需展开字段及数组，根字段默认可见；原值不经过业务摘要转换，旧文本保留原文，滚动委托 AppScrollArea 与共享文档高度。入口与业务摘要的边界遵循[业务内容与技术详情](../../DESIGN.md#业务内容与技术详情)。 |
| [`AppOverflowTooltipHost`](../../frontend/src/components/AppOverflowTooltipHost.vue)、[`overflowTooltip.ts`](../../frontend/src/components/overflow/overflowTooltip.ts) | — | 唯一全局挂载于 App；只识别真实截断，不接管原生 title；触发、原文来源与边界见[提示契约](../../DESIGN.md#提示截断与可访问名称) |
| [`AppAsyncRegion`](../../frontend/src/components/AppAsyncRegion.vue) | 消费 `AppStateBlock` 和 Element Plus `v-loading`，通过调用方提供的 `loading + hasContent + error` 推导区域状态；不负责请求、业务缓存或内容归属判断 | 标准非表格异步区统一复用；只消费调用方状态，不持有请求或缓存，接入边界见[四态反馈总则](../../DESIGN.md#四态反馈总则)。 |
| [`AppStateBlock`](../../frontend/src/components/AppStateBlock.vue) | 对应布局系统中的 `loading-state`、`empty-state`、`error-state`、`skeleton` 语义，但作为真实运行时复用组件消费 | 加载、空、异常与无权反馈统一消费；标准异步区由 AppAsyncRegion 编排，状态及尺寸规则见[四态反馈总则](../../DESIGN.md#四态反馈总则)。 |
| [`AppStatusNotice`](../../frontend/src/components/AppStatusNotice.vue) | 不属于第五种顶层状态；作为 ready 的辅助消息层 | 可安全保留内容时的局部降级提示；使用边界见[四态反馈总则](../../DESIGN.md#四态反馈总则)与[消息反馈层级](../../DESIGN.md#消息反馈层级)。 |
| [`AppSummaryDisclosureCard`](../../frontend/src/components/AppSummaryDisclosureCard.vue) | — | 可展开编辑与只读检查清单共用；变体、摘要和可访问性见[卡片、面板与分区](../../DESIGN.md#卡片面板与分区)。 |
| [`SystemBuiltinTag`](../../frontend/src/components/SystemBuiltinTag.vue) | — | 菜单、功能点、角色、租户、视觉预设、技术指标和系统内置方案等来源标记统一复用；文案固定为“系统内置”，不追加对象名称或保护规则说明；与对象名称或标识并列时统一放在对象后面，独立的来源/类型字段保持标签单独展示 |

## 表格与工作区

| 组件源码 | 布局或依赖 | 使用边界 |
|---|---|---|
| [`AppScrollArea`](../../frontend/src/components/AppScrollArea.vue) | 内部实现组件，不单独登记系统组件种类或假 slot | 正文、侧栏、抽屉、导航、页签和局部列表统一消费；保留原有滚动归属、成长约束及布局，内部 viewport 和内容层由组件统一承载；表格与库控件内部滚动条由全站适配层接管，不再包第二层 |
| [`AppDataTable`](../../frontend/src/components/AppDataTable.vue) | 对应 `data-table`、`wide-table` 种类；读取页面传入的排序、分页、列显隐等消费结果 | 主表与局部明细统一复用；成长、嵌入、列宽和滚动见[表格与列表](../../DESIGN.md#表格与列表)，加载/空态见[四态反馈总则](../../DESIGN.md#四态反馈总则)。 |
| [`AppTableCard`](../../frontend/src/components/AppTableCard.vue) | 不新增布局种类或配置字段 | 用作独立表格结果区的外框，已有工作区面板时不重复套卡。 |
| [`AppTableColumn`](../../frontend/src/components/AppTableColumn.vue)、[`adaptiveColumnWidth.ts`](../../frontend/src/components/table/adaptiveColumnWidth.ts) | `data-table`、`wide-table` 的稳定列宽、语义对齐和表头能力；不是用户可配置字段 | 数据表格列统一消费；语义角色、宽度、对齐和控件容量见[表格与列表](../../DESIGN.md#表格与列表)，禁止页面覆盖列呈现。 |
| [`AppPagination`](../../frontend/src/components/AppPagination.vue) | 由 `data-table`/`wide-table` 的 `pageSize` 配置间接驱动 | 分页页脚统一复用；页面不得直接使用 `el-pagination` 或复制宽度降级逻辑 |
| [`AppWorkspacePane`](../../frontend/src/components/AppWorkspacePane.vue) | `master-detail` 左右栏的内部面板 | 行情列表、分析、详情两栏及交易纪律工作区共用；默认保留贴边正文与内部滚动；标准内距、填满高度及正文滚动按显式属性接入。栏头与内容承接见[共享工作区与尺寸档案](../../DESIGN.md#54-共享工作区与尺寸档案)。 |
| [`AppSplitWorkspace`](../../frontend/src/components/AppSplitWorkspace.vue) | 作为 `master-detail` 的内部真实组件，消费 `masterRatio`、`masterRatioProfiles` | MarketMasterDetailWorkspace、个股及板块详情共用；比例、滚动和窄屏规则见[共享工作区与尺寸档案](../../DESIGN.md#54-共享工作区与尺寸档案)。 |
| [`MarketMasterDetailWorkspace`](../../frontend/src/components/MarketMasterDetailWorkspace.vue) | `master-detail.masterRatio`、`master-detail.masterRatioProfiles` | 个股、榜单、天梯和板块行情共用；高度模式、比例档案与窄屏承接见[共享工作区与尺寸档案](../../DESIGN.md#54-共享工作区与尺寸档案)，业务选择状态由领域组件持有。 |

## 采集与数据管理

| 组件源码 | 布局或依赖 | 使用边界 |
|---|---|---|
| [`BoardTaskScopeFields`](../../frontend/src/components/data/BoardTaskScopeFields.vue) | — | 数据采集与任务调度的板块参数表单共用；采集语义见[板块采集架构](../architecture/board-collection.md)。 |
| [`CurrentDayFallbackField`](../../frontend/src/components/data/CurrentDayFallbackField.vue) | — | 个股与板块增量表单共用；是否允许当日退级由任务方案决定，日期门禁见[采集架构](../architecture/stock-collection.md)。 |
| [`StockIngestScopeFields`](../../frontend/src/components/data/StockIngestScopeFields.vue) | — | 数据采集与任务调度共用；场景编排及安全边界见[采集架构](../architecture/stock-collection.md)，页面不复制参数分支。 |
| [`IntradayTaskScopeFields`](../../frontend/src/components/data/IntradayTaskScopeFields.vue) | — | 分时采集与任务调度共用；统一消费 `intradayIngest.ts` 参数校验、领域控件及 `AppFormHelp`；业务语义见[分时架构](../architecture/stock-intraday.md)。 |
| [`ResultMaintenanceTaskFields`](../../frontend/src/components/data/ResultMaintenanceTaskFields.vue) | — | 数据采集与任务调度统一复用；页面只传任务类型和表单值，不复制目标范围候选、股票范围分支或任务说明 |
| [`DataMetricCard`](../../frontend/src/components/data/DataMetricCard.vue)、[`DataMetricDetails`](../../frontend/src/components/data/DataMetricDetails.vue) | 不新增布局种类或配置字段 | 独立摘要与分类行共用卡片和明细。见[统计摘要](../../DESIGN.md#统计摘要与下钻)及[数据概览映射](../architecture/data-management.md#统计内容与操作映射)。 |

## 行情与分析

| 组件源码 | 布局或依赖 | 使用边界 |
|---|---|---|
| [`RelatedBoardCell`](../../frontend/src/components/RelatedBoardCell.vue)、[`RelatedBoardEmptyValue`](../../frontend/src/components/RelatedBoardEmptyValue.vue)、[`RelatedBoardHistoryHint`](../../frontend/src/components/RelatedBoardHistoryHint.vue) | 作为既有 `data-table` / `wide-table` 业务列内容及天梯卡片紧凑值 | MarketBoardTag 承接走势冠军，区分低可信、首次计算与空结果原因。股票、榜单、筛选表格和天梯共用；调用方提供完整摘要与类型，显示、历史回退和权限见[关联板块架构](../architecture/stock-board-correlation.md#页面api-与权限)。 |
| [`StockQuoteSummary`](../../frontend/src/components/stock-chart/StockQuoteSummary.vue) | 不新增布局种类或配置字段 | 行情摘要复用传入模型、稳定列宽、AppScrollArea 和 HelpHint，见[股票图表工作区](../../DESIGN.md#股票图表工作区)。 |
| [`StockChartPanelHeader`](../../frontend/src/components/stock-chart/StockChartPanelHeader.vue)、[`StockChartLegend`](../../frontend/src/components/stock-chart/StockChartLegend.vue)、[`StockChartPanelDivider`](../../frontend/src/components/stock-chart/StockChartPanelDivider.vue) | 股票画布内部结构，不直接映射布局系统组件种类 | 日 K 与分时面板共用；标题、图例与独立分隔区规则见[股票图表工作区](../../DESIGN.md#股票图表工作区)，页面不另画同类结构。 |
| [`ChartOperationsEntry`](../../frontend/src/components/stock-chart/ChartOperationsEntry.vue) | 图表内局部操作 | 图表操作按钮、抽屉开关、可访问关联与关闭后焦点归还。StockChartWorkspace 和 CompareChartOperations 传入各自的可见宿主及操作组，统一使用 StockChartOperationsDrawer |
| [`CompareChartOperations`](../../frontend/src/components/stock-chart/CompareChartOperations.vue) | 分析区内部操作，不另设布局槽位 | StockAnalysisPanel 和 SectorsView 传入适用字段及候选，复用 ChartOperationsEntry 和 MarketBenchmarkSelect |
| [`MarketAnalysisQuote`](../../frontend/src/components/stock-chart/MarketAnalysisQuote.vue) | MarketAnalysisHeader 摘要区 | StockAnalysisPanel 和 SectorsView 统一消费 useAnalysisHeaderQuote 的日期和状态。按同一布局选择字段容量与网格，页面不得单独指定自适应或自行拼装摘要 |
| [`StockChartOperationsDrawer`](../../frontend/src/components/stock-chart/StockChartOperationsDrawer.vue)、[`ChartOperationGroup`](../../frontend/src/components/ChartOperationGroup.vue) | 图表内部结构，不直接映射布局系统组件种类 | 使用与短选项内容匹配的受控紧凑宽度，边界只覆盖所属 K 线工作区或走势对比分析栏，不得进入页面级覆盖层或遮挡相邻区域；局部枚举保持中性色，主色只用于主视图切换；容器不持有图表领域状态或计算，每类操作独立成组，消费页不得复制同类抽屉、边框、标题和紧凑尺寸 |
| [`StockChartWorkspace`](../../frontend/src/components/stock-chart/StockChartWorkspace.vue) | 固定高度由外层 `StockChartRegion` 管理，随视口成长的详情页不设 `chart.minHeight` | 股票、板块、训练和回测画布共用；交互边界见[股票图表工作区](../../DESIGN.md#股票图表工作区)，主题见 [图表主题](../../DESIGN.md#2-色彩体系与语义角色)，尺寸见[共享工作区与尺寸档案](../../DESIGN.md#54-共享工作区与尺寸档案)。 |
| [`StockIntradayDialog`](../../frontend/src/components/stock-chart/StockIntradayDialog.vue)、[`StockIntradayChart`](../../frontend/src/components/stock-chart/StockIntradayChart.vue) | 作为股票画布的按需覆盖层 | 个股详情及 StockAnalysisPanel 的日 K 下钻共用；业务范围、状态与请求生命周期见[分时架构](../architecture/stock-intraday.md)，画布规范见 [图表主题](../../DESIGN.md#2-色彩体系与语义角色)。 |
| [`StockChartRegion`](../../frontend/src/components/stock-chart/StockChartRegion.vue) | `chart.minHeight` + `chart.stockChart` 的当前组合 | 固定高度股票图表的外层区域，统一接收组件实例总高度、测量可选标题区并把剩余可用高度传给工作区。盘感训练等声明固定图表高度的页面统一消费；页面只传外层总高度及当前图表组合，禁止再手工减标题高度或把总高度直接当工作区高度；容器根据真实标题高度和边框自动计算内容高度，可见面板硬下限不足时扩展外层而不得裁切；个股与板块详情等主从工作台随剩余空间成长，不使用本容器 |
| [`MarketDetailHero`](../../frontend/src/components/MarketDetailHero.vue) | 承载详情页头部内容 | 板块详情与个股详情共同消费；不渲染英文装饰 eyebrow，状态标签、操作、行情摘要、元信息和上下文条分别进入具名插槽；页面不得复制 hero 外壳、背景、间距或响应式规则；默认保持两端布局，摘要需要紧随身份区时显式使用 `asideAlign="start"` |
| [`MarketBoardTag`](../../frontend/src/components/MarketBoardTag.vue) | — | 所属板块用卡片，表格与天梯用 tag，按权限用 RouterLink 或静态 span。见[板块展示](../architecture/stocks-and-groups.md#所属板块与行情日期)。 |
| [`StockBoardMembershipPanel`](../../frontend/src/components/StockBoardMembershipPanel.vue) | `section` | 个股详情按[所属板块](../architecture/stocks-and-groups.md#所属板块与行情日期)排序、去重与换行。 |
| [`MarketAnalysisHeader`](../../frontend/src/components/MarketAnalysisHeader.vue) | `master-detail` 分析子区 | 股票与板块两种模式共用身份、详情和模式操作，随内容增高。宽栏同排并用轻分隔线区分，按[自身容器](responsive-components.md)重排，禁止页面复制。 |
| [`MarketCompareMetricStrip`](../../frontend/src/components/MarketCompareMetricStrip.vue) | 由行情分析区承载 | 行情走势对比的指标摘要与切换条；单项固定为指标名称在上、指标值在下并左对齐，统一激活态、涨跌语义色、键盘按钮语义和紧凑视口降级。板块行情、个股查询、每日榜单共同消费；消费页只提供指标元数据和值，不复制指标条结构或样式；个股页面只接累计及 5/10/20/30/60 日涨跌，不接板块资金流、成员涨跌或领涨股口径 |
| [`CompareQueueRail`](../../frontend/src/components/CompareQueueRail.vue) | 由行情分析区承载 | 股票、榜单和板块对比队列共用；队列交互与状态边界见[股票图表工作区](../../DESIGN.md#股票图表工作区)。 |
| [`MarketBenchmarkSelect`](../../frontend/src/components/MarketBenchmarkSelect.vue) | 由走势分析面板和默认字段组承载 | 基于 `AppSelect` 的市场基准指数单选，图表操作抽屉内铺满，其余使用短枚举容量，统一空值回显和 `MARKET_BENCHMARK_OPTIONS` 选项源。`CompareChartOperations`、`StockAnalysisDefaultFields`、`SectorAnalysisDefaultFields` 和 `BacktestView` 共同消费；输入宽度由组件持有，浮层继承 `AppSelect` 默认策略，消费页不得覆盖宽度；禁止再用面向列表多选筛选的 `AppFilterSelect` 代替或在消费页复制指数选项 |
| [`StockAnalysisDefaultFields`](../../frontend/src/components/StockAnalysisDefaultFields.vue) | `chart.stockAnalysis` 的专用编辑器，嵌入统一组件设置渲染器 | 个股查询、每日榜单、连板天梯共同消费；指标列表不可为空，移除当前默认指标时统一回退到首个可见指标；持久化按 `pageKey + slotId` 隔离，禁止消费页再通过业务插槽维护平行字段 |
| [`SectorAnalysisDefaultFields`](../../frontend/src/components/SectorAnalysisDefaultFields.vue) | `chart.sectorAnalysis` 的专用编辑器，嵌入统一组件设置渲染器 | 板块行情工作台消费；板块指标模型与股票收益指标模型分离，禁止复用 `stockAnalysis` 强行混装；指标列表不可为空，持久化按 `pageKey + slotId` 隔离 |
| [`StockAnalysisPanel`](../../frontend/src/components/StockAnalysisPanel.vue) | `chart.stockAnalysis`（作为 master-detail 的分析子区） | 个股、榜单和天梯共用；配置归属见[组件特性配置治理](../../DESIGN.md#73-组件特性配置治理)，数据范围、口径及异常恢复见[行情分析架构](../architecture/stocks-and-groups.md#查询页共享行情分析工作台)。 |
| [`StockAnalysisNameCell`](../../frontend/src/components/StockAnalysisNameCell.vue) | — | 个股查询普通列表、分组列表和每日榜单共同消费；默认统一走势对比图标、可访问名称和激活反馈，自选星标等同层前置操作通过 `leading` 插槽注入；名称按钮发出 `select`，与宿主整行点击共用业务入口；只管理单元格布局与事件，不持有对比队列或分组状态 |
| [`StockStatusTag`](../../frontend/src/components/StockStatusTag.vue) | — | 股票点时 ST 状态的统一显式标签、日期说明、未知态和上下文去重。研究、选择、交易和复盘场景共同消费；仅 `is_st=true` 默认显示危险语义 `ST`，非 ST 不显示，辅助入口可显式开启未知态；标签跟随名称、无名称时跟随代码，不新增独立列、不允许页面仅靠名称变色或从名称推断 ST；上层已明确限定为纯 ST 集合时通过统一上下文属性隐藏重复标签，离开该上下文后恢复 |
| [`ComparePinButton`](../../frontend/src/components/ComparePinButton.vue) | — | 在个股名称单元格和板块列表中加入或移出走势对比。调用方传入选中状态和含对象名称的操作说明，按钮阻止点击冒泡，避免触发行选择。 |
| [`StockGroupFavoriteButton`](../../frontend/src/components/StockGroupFavoriteButton.vue) | — | 在个股列表和每日榜单中放在名称单元格的走势对比入口之前，在个股详情中放在操作区。空心表示未加入、实心主色表示已加入，点击不得触发行选择；只操作当前用户默认分组，其它自定义分组继续使用 `StockGroupBatchActions`，页面只负责提供默认分组、当前成员态和业务日期 |
| [`StockGroupBatchActions`](../../frontend/src/components/StockGroupBatchActions.vue) | 由列表工具区消费 | 个股查询与每日榜单共享批量操作，消费页控制权限与选中集合，组件统一弹窗校验、请求和成功后清空选择；不得在页面复制分组操作流程 |
| [`StockCompareChart`](../../frontend/src/components/StockCompareChart.vue) | 由 `StockAnalysisPanel` 承载 | 股票相对走势消费方共用，与 SectorCompareChart 共用折线骨架；基期、日历及缺失值见[行情分析架构](../architecture/stocks-and-groups.md#查询页共享行情分析工作台)。 |
| [`SectorCompareChart`](../../frontend/src/components/SectorCompareChart.vue) | 由板块行情分析区承载 | 板块相对走势统一消费，共用股票对比算法及折线骨架；缺失值与偏好隔离见[股票图表工作区](../../DESIGN.md#股票图表工作区)。 |
| [`KlineRangeSelect`](../../frontend/src/components/KlineRangeSelect.vue)、[`KlineSettingSection`](../../frontend/src/components/KlineSettingSection.vue) | `chart.klineRangePreferences` 的专用全局偏好编辑器 | 个股详情、盘感训练等 K线页面统一复用；设置字段只由 `ComponentAutoSettings` 在组件设置中渲染，页面不得复制范围选项、偏好写入逻辑或业务入口 |
| [`StockChartSettingSection`](../../frontend/src/components/StockChartSettingSection.vue) | `chart.stockChart` | 股票多图实例统一由 ComponentAutoSettings 间接消费；尺寸及会话/默认值关系见[共享工作区与尺寸档案](../../DESIGN.md#54-共享工作区与尺寸档案)。 |
| [`EquityChart`](../../frontend/src/components/EquityChart.vue)、[`GrowthChart`](../../frontend/src/components/GrowthChart.vue) | — | 回测与训练各自消费；主题见 [图表主题](../../DESIGN.md#2-色彩体系与语义角色)，基准显隐、读数和颜色见[净值与成长图](../../DESIGN.md#净值与成长图)。 |

## 方案与交易

| 组件源码 | 布局或依赖 | 使用边界 |
|---|---|---|
| [`ProfileVersionContent`](../../frontend/src/components/indicator/ProfileVersionContent.vue) | 不新增布局种类或配置字段 | 历史参数按保存值展示；复用 AppDataTable、AppDetailFields 和 AppSummaryDisclosureCard，原始配置由默认收起的具名入口及 AppJsonViewer 承接，不承担载入或恢复操作。 |
| [`TradeDirectionGroupGrid`](../../frontend/src/components/trade-discipline/TradeDirectionGroupGrid.vue) | 仅承载交易纪律方向分组 | 买卖规则与操作事实统一消费；分组即方向事实源，组内卡片不得再展示重复方向选择器；规则或成交的领域状态留在调用方，通过分组动作和内容插槽注入；规则与成交（含空态）在所有宽度保持买入在上、卖出在下，每条记录独占一行。调用方不复制方向分组结构与样式 |
| [`RuleSummaryCard`](../../frontend/src/components/trade-discipline/RuleSummaryCard.vue) | 仅承载交易纪律规则编辑 | 买入、卖出和选股规则的紧凑摘要卡，基于 `AppSummaryDisclosureCard` 组合规则启停与动作区。同类规则统一复用；默认只展示摘要并一次展开一项，动作通过插槽注入；不得把规则启停语义下沉到通用卡片外壳 |
| [`TradeLedgerRecord`](../../frontend/src/components/trade-discipline/TradeLedgerRecord.vue) | — | 今日打卡的已提交预览、填写核对结果与历史详情共用；规则分区消费 TradeDisciplineSectionPanel，独立阅读默认保留分区外框，嵌入核对结果面板时通过 `borderPlacement=none` 移除内部外框；结果标签使用共享履约映射，不复刻禁用表单；只读分组不改变记账和核对结论 |
| [`TradeLedgerEventTable`](../../frontend/src/components/trade-discipline/TradeLedgerEventTable.vue) | 消费既有 data-table | TradeLedgerRecord的规则成交与账户调整共同消费AppDataTable和AppTableColumn，不在工作台或详情重复维护列和格式 |
| [`TradeDisciplineSectionPanel`](../../frontend/src/components/trade-discipline/TradeDisciplineSectionPanel.vue) | 仅承载交易纪律编辑分区 | 规则、操作事实和履约编辑的同层分区统一复用；领域字段与动作通过插槽注入；空分区可隐藏正文仅保留标题和动作，默认正文仍显示；`borderPlacement=panel`将标题、动作与正文纳入同一普通表面边框，移除正文内框，默认`body`保持既有布局；嵌入已有分区时使用`borderPlacement=none`，复用标题与内容结构并移除正文边框和内距。规则分类通过 `grouped` 显示主色圆点标题、正文缩进与组间留白，填写和只读核对共用；不在消费页复制分区外壳、标题层级和间距 |
| [`StockRuleChecklistEditor`](../../frontend/src/components/trade-discipline/StockRuleChecklistEditor.vue) | 消费 `config-panel` 的默认折叠配置 | 交易纪律规则编辑；消费 stockConditions 配置面板的 defaultCollapsed；字典分类和补充说明复用 ConfigPanelSection，代码默认独立收起，标题摘要保留，新建/校验错误展开定位；分类及排序逻辑复用条件工具和 AppReorderList，基本/风险字段经插槽消费；编辑与阅读态呈现遵循[编辑态与阅读态](../../DESIGN.md#编辑态与阅读态)；增删改由规则草稿统一保存；分类候选来自系统字典，未知或停用分类按既有条件保留，默认折叠候选同步字典编码 |
| [`StockRuleConditionChecklist`](../../frontend/src/components/trade-discipline/StockRuleConditionChecklist.vue) | 消费 `config-panel` 的默认折叠配置 | 今日买入和历史规则/操作快照统一消费；消费同一 stockConditions.defaultCollapsed；字典分类与补充说明复用 ConfigPanelSection，代码默认收起、标题保留摘要/核对数量，开合不卸载字段，状态按操作隔离；结果通过 props/events 传递，未知与未记录分别展示，分类名读取版本快照，服务端负责版本归属与履约守卫；宽度不足自然换行，保留条件、结果与展开入口 |
| [`IndicatorSelect`](../../frontend/src/components/indicator/IndicatorSelect.vue)、[`IndicatorParamFields`](../../frontend/src/components/indicator/IndicatorParamFields.vue) | 作为方案编辑器内部字段 | 技术指标选择与计算参数值的领域复用组件，统一通用指标/快捷预设分组、停用历史项回显、参数单位与范围。筛选、评分、买入和卖出方案统一消费；新选择只展示启用项，当前已选停用项保留“历史兼容”回显；参数值只表达计算口径，比较符、阈值、评分方式和权重仍由下游方案维护，页面不得复制参数循环和单位展示 |
| [`StrategyItemEnabledSwitch`](../../frontend/src/components/strategy/StrategyItemEnabledSwitch.vue) | 作为方案编辑器内部字段 | 筛选条件、评分因子及买卖条件统一复用；调用方传入领域化 `label`，不得在页面继续复制只透传启停值的裸开关包装 |
| [`IndicatorParamSchemaEditor`](../../frontend/src/components/indicator/IndicatorParamSchemaEditor.vue) | 作为指标定义抽屉内部字段 | 自定义指标参数 schema 编辑器，统一参数名、标签、类型、默认值、上下限、单位和说明。只用于平台指标定义维护，不与方案参数值编辑器合并；定义被引用时整体只读，后端仍负责最终占位符和范围校验 |
| [`RankedStockResultTable`](../../frontend/src/components/ranked-stock/RankedStockResultTable.vue) | 消费既有 `wide-table`，不新增系统组件 kind | 每日榜单、策略筛选、评分试算和回测当日榜单共同消费；页面差异只通过列 schema 与具名插槽表达。`rank` 永远是全市场排名，未参与评分时为空；ST 不单独占列，统一在名称后显示显式 `ST` 标签，名称不可见时跟随代码；评级和分项分不得再由页面维护平行实现 |
| [`RankedStockWorkbench`](../../frontend/src/components/ranked-stock/RankedStockWorkbench.vue) | 组合既有 `master-detail`、`wide-table` 与 `chart` | 策略筛选和评分试算直接消费；每日榜单因批量自选与可配置图表继续用同一底层表格、`MarketMasterDetailWorkspace` 和选择状态组合；回测弹窗只消费表格，不嵌入完整工作台 |
| [`AssetVisibilityTag`](../../frontend/src/components/AssetVisibilityTag.vue)、[`AssetProfileLabel`](../../frontend/src/components/AssetProfileLabel.vue)、[`AssetVisibilityActions`](../../frontend/src/components/AssetVisibilityActions.vue) | — | 公开资产来源、可见范围、只读状态、方案名称+版本+归属标签、发布/收回、复制为我的方案和复用参数动作。评分、筛选、买卖、回测等公开资产页面必须复用；方案选择/列表入口统一用 `AssetProfileLabel`，消费页包括 `BoardView`、`ScreenView`、`StockDetailView`、`ConfigView` 评分 tab、`ConfigView` 买卖 tab、`BacktestView` |
| [`ScoreGradeTag`](../../frontend/src/components/ScoreGradeTag.vue) | — | 统一综合评分评级标签：主升浪核心=`danger`、龙头候选=`warning`、观察=`success`、未知评级=`info`。每日榜单、策略筛选、评分试算、回测交易及回测当日榜单统一复用；默认使用表格小号标签和统一垂直居中几何；训练模块的 S/A/B/C/D 属于另一套评级，不套用本组件 |
| [`SubScoreChips`](../../frontend/src/components/SubScoreChips.vue) | 作为既有 `data-table` 业务列内容 | 每日榜单与评分试算共同消费；保留评分胶囊原有的紧凑自适应高度与间距，不为统一提示机制改变业务组件外观；超长内容在胶囊末尾使用原生省略号，不得叠加单元格公共省略遮罩或留下被截断的分数字符；省略原文提示由全局省略宿主自动承接 |
| [`AssetSearchDrawer`](../../frontend/src/components/asset-search/AssetSearchDrawer.vue)、[`AssetProfileSelect`](../../frontend/src/components/asset-search/AssetProfileSelect.vue) | — | 统一跨来源资产搜索抽屉与“我的资产”选择器，支持 `select` / `list` 形态、服务端搜索分页、加载查看、复制或复用。公开资产页面统一消费；list 形态接入共享描边列表变体，状态契约见[紧凑对象列表](../../DESIGN.md#compact-object-lists)；浏览、选择、只读预览与失败恢复见[弹窗与抽屉](../../DESIGN.md#弹窗与抽屉)。 |

<!-- component-catalog:end -->
