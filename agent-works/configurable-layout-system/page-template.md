# 页面开发模板与选型清单

## 1. 实施流程

新页面按顺序接入，既有页面只核对本次影响。局部样式和交互从[选型](#11-页面使用或新增组件的登记决策)及[验证](../testing/guide.md#总维护清单)开始。布局原型指生产布局类型，选择它不要求制作 HTML 原型。

1. 选[布局原型](../../DESIGN.md#52-原型清单与决策流程)，对照同类页面，在现有方案或会话中写明[本次设计](#2-页面设计说明)。
2. 优先用[脚手架](#3-生成页面与接线)生成骨架。手写页面同样从 `createLayout(archetype, pageKey)` 取默认值，登记路由和 [pageRegistry](../../frontend/src/layout/pageRegistry.ts)。
3. 接入实际组件、状态、数据和配置。新增导航、接口或受控操作按[菜单与权限](../architecture/system-rbac-tenant.md#新页面接入菜单和权限)核对守卫、授权和归属。
4. [同步索引](#5-页面索引同步)，处理开发环境的 `assertLayout` 错误。按[总维护清单](../testing/guide.md#总维护清单)选取验证项，完成[响应式实测](../testing/guide.md#页面与响应式实测)并说明缺口。

### 1.1 页面使用或新增组件的登记决策

先查[复用组件目录](component-catalog.md)。同一组件可同时涉及以下几项。

| 判断 | 需要维护的内容 |
|---|---|
| 页面私有片段还是稳定复用单元？ | 私有片段留在页面。业务域、全局复用组件登记源码与使用边界，核对实际消费者。 |
| 需要平台识别新能力吗？ | 查[组件种类](../../frontend/src/layout/components.ts)，优先复用已有 kind。仅封装 UI 不新增 kind。 |
| 有独立布局、成长、滚动或配置语义吗？ | 为实例登记对应 kind 的 slot 并真实渲染。复合组件内部细节不建占位 slot。 |
| 提供可编辑字段或业务偏好吗？ | 按[字段治理](../../DESIGN.md#73-组件特性配置治理)区分定义、实例适用性、复合组件和业务偏好，核对直接与间接消费。内部 props 不登记。 |

## 2. 页面设计说明

仅填写受影响项和选择理由。已有方案引用原文并注明差异。缺少关键信息时标出依赖项。非页面变更跳过。

| 决策 | 需要回答的问题 |
|---|---|
| 主流程与布局 | 用户要完成什么？为何选该原型或需要新增？各区的 slot、kind、最低尺寸、成长与滚动由谁负责？ |
| 响应式设计 | 核心和辅助内容各是什么？按哪个容器、什么条件重排？窄宽及低高度如何访问、恢复并保留选择和草稿？宽屏余量给谁？ |
| 状态与操作 | [四态](../../DESIGN.md#四态反馈总则)如何占位、切换和重试？[命令](../../DESIGN.md#独立业务命令的可用性)的目标、依据、主次与危险性、禁用原因、互斥、焦点、快捷键和刷新范围是什么？ |
| 容量与外观 | 最长文案、常显说明、图标名称和帮助如何呈现？复用哪些字阶、间距、密度、主题和动效？切换、折叠时是否保持挂载和编辑值？ |
| 配置与保存 | 布局旋钮、组件字段、业务偏好各归谁？哪些实例和层级适用？默认值如何进入会话、保存、恢复？见[运行机制](../architecture/frontend-layout.md)。 |
| 浮层 | [选哪种外壳](../../DESIGN.md#弹窗与抽屉)？说明触发点、操作对象、尺寸、覆盖范围、滚动、关闭与取消、失败恢复、草稿保护和焦点归还。 |
| 交付 | 登记哪些组件、消费点与权限？哪些规则有例外？记录实际验证入口、视口、输入、结果和未覆盖状态。 |

## 3. 生成页面与接线

在 `frontend/` 执行，替换示例参数。

```bash
npm run scaffold-page -- --pageKey research --label "研究页" --archetype list --route /research --view ResearchView
```

[脚手架](../../frontend/scripts/scaffold-page.mjs)从[原型](../../frontend/src/layout/archetypes.ts)生成可编辑的初始布局。无操作区时补标题和设置工具栏。写入前执行[布局校验](../../frontend/src/layout/validator.ts)，可加 `--dry-run` 执行同样的校验并查看计划。页面键限 1 至 80 位英文字母、数字、冒号、下划线或连字符。`--view` 只填组件名。

默认地址是 `/<pageKey>`，键里的冒号按字面量处理。自定义 `--route` 使用 Vue Router 绝对路径，可含可选参数、重复参数或自定义正则，例如 `--route '/research/:code?'`。不要带查询串、片段或越界路径段。路由名和匹配模式须避开已有页面、公开路由和重定向。

自定义 `--slots` 时按 `id:组件种类:区域[:grow]` 填写，多个插槽用英文逗号隔开。

- ID 限 1 至 80 位英文字母、数字、下划线或连字符。设置抽屉自动补登，保留 `settings` 标识。按 ID 分发的主区插槽不能占用 `action`、`footer` 或 `overlays`。
- 替换插槽会清除原实例的编辑项，保留原型的重排策略。`grow` 只用于主区，仪表盘多组件重排时不能指定 `grow`。主表需要占满剩余高度时可选列表或工作台。

手写与生成页面共用以下接线。

- 用 `getPageLayout(pageKey)` 取布局，经 `useRemoteLayoutConfig` 将 `effective` 和 `componentValueOf` 传给 `LayoutHost`。声明 slots、editable、responsive 和目标画像，保留 `minWidth=0` 基础断点。不得用本地配置绕过页面层、用户层和管理员策略。
- 在 `#action` 放工具栏，多块用 `.lh-action`。单主区及普通滚动区共用 `#main`，mixed / columns 按 slot id 命名，见[主区策略](../../DESIGN.md#53-主内容区策略)。固定底栏用纯渲染槽 `#footer`，浮层用 `#overlays`。表格按[表格规则](../../DESIGN.md#表格与列表)选成长或嵌入模式，分页实例声明并消费 `config.pagination`。
- 只有使用页面设置的页面才接入 [PageSettingsDrawer](../../DESIGN.md#设置抽屉)。透传组件取值、来源、层级、写入、`componentAllowedLayers` 和 `save: saveRemoteUserConfig`。业务偏好存在时才加 `#business`，`@reset` 合并 `resetLayout` 与业务偏好重置。

## 4. 交付前核对

真实组件与四态接通后移除 `data-scaffold-placeholder`。手写页面也要添加 `responsive-review-pending`，实测后按[验证规范](../testing/guide.md#页面与响应式实测)替换。不能用生成结果代替浏览器结论。

## 5. 页面索引同步

脚手架同步路由、注册表和 [DESIGN 页面索引](../../DESIGN.md#9-页面登记索引)。手写页面或调整名称、路由、原型、旋钮、组件槽后，在 `frontend/` 执行 `npm run docs:pages`，审阅生成差异。发现漂移先核对注册表，勿手改生成区。
