# 页面开发模板与选型清单

本文用于新建或改造页面的选型、设计说明与接线。布局原型（archetype）是 `list` 等生产布局类型，评审原型是 HTML／结构图产物；选择前者不要求先制作后者。共享入口变化时同步示例。

参考：[设计规则](../../DESIGN.md) · [配置运行机制](../architecture/frontend-layout.md) · [验证与总维护清单](../testing/guide.md) · [菜单与权限接入](../architecture/system-rbac-tenant.md#新页面接入菜单和权限)。

## 1. 实施流程

新页面执行适用步骤；既有页面仅处理受影响部分，不重新选择未变化的布局原型或重复登记。布局原型和组件能力分别以 `frontend/src/layout/archetypes.ts`、`frontend/src/layout/components.ts` 为准。

1. 按 DESIGN §5.2 选择布局原型，查真实复用组件清单与同类页面，按本文 §2 说明设计和必要例外。
2. 优先用 §6 脚手架生成。`data-scaffold-placeholder` 在接入真实组件与四态后删除；`responsive-review-pending` 在完成响应式设计和实测后替换为具体结论。手写页面同样添加响应式待验收标记，并以 `createLayout(archetype, pageKey)` 起默认布局，按需声明 slots、editable、responsive。
3. 按 §3–§4 接入 registry、`useRemoteLayoutConfig`、`LayoutHost` 同名 slot 与真实组件；浮层放 `#overlays`，表格复用 `AppDataTable + AppTableColumn`，按 DESIGN 声明列语义及成长/嵌入模式。
4. 按下方登记决策同步组件、配置和消费者。新增导航、API 或受控按钮时，按[权限专题](../architecture/system-rbac-tenant.md#新增受控功能)选择守卫并完成菜单与授权接入。
5. 核对路由、registry 与 DESIGN `page-registry` 的唯一同名行；脚手架会同步生成，手写时使用 §5 登记块。DEV 下 `LayoutHost` 调用 `assertLayout` 抛错必须解决，不能跳过布局校验。
6. 组合总维护清单的基础行与专项行完成验证，交付记录实际结果和缺口。

### 1.1 页面使用或新增组件的登记决策

先查 DESIGN「组件资产分层」及现有组件，再按本次用途判断；系统不会从 Vue 标签自动推断 kind。字段归属及适用性以 DESIGN §7.3 和「设置抽屉」为准。

| 本次用途 | 接入动作 |
|---|---|
| 已有组件承担独立布局、成长、滚动或配置能力 | 登记对应 kind 的 slot，由 LayoutHost 同名插槽承载并真实消费字段 |
| 仅为复合组件内部实现，无独立布局/配置语义 | 直接复用，不登记假 slot |
| 复合组件封装多个可配置实例或业务口径 | 按 DESIGN §7.3 接入复合组件与业务偏好契约，反查直接/间接消费者，避免整项漏登 |
| 新真实 Vue 组件 | 判断页面私有、业务域复用或全局复用；稳定复用单元维护组件清单、实际消费者和测试 |
| 需要布局平台识别的新能力 | 新增或关联系统 kind；只做 UI 复用时不新增 kind |
| 页面设置/布局需真实消费的新属性 | 按字段治理契约接入定义、schema、后端、安全渲染器和消费者；纯内部 props 不登记 |

说明本次采用的分类及维护项；局部变更可在会话中简述，不填写无关分类。

## 2. 页面设计说明

按[独立业务命令的可用性](../../DESIGN.md#独立业务命令的可用性)列出各命令的作用范围、依据字段、禁用原因、互斥操作与完成后的刷新方式。共享入口优先在组件内统一判定。

- **新页面和布局改造**：实施前使用下方模板，覆盖页面定位、布局与组件、响应式、四态、配置、复用和验证；仅填写实际存在的区域，关键例外说明理由。布局原型选择说明理由及是否需要新增；缺少正确性所需输入时注明缺项，只暂停依赖部分。
- **局部组件、样式或交互改动**：只说明受影响区域与契约、复用入口、需同步的维护项和验证范围；影响响应式时补充相应触发、恢复及状态保留设计。无需复制完整模板或逐项填写“不适用”。
- **不涉及页面呈现的改动**：不填写本节。

页面设计说明嵌入已有计划的所属任务或会话；已有独立方案时引用并补本次差异。

填写时按属性所有者区分布局、组件字段和业务偏好，补齐文案容量、常显字段说明、图标和帮助正文设计；响应式说明须给出核心内容的降级或可达路径，不能只写“自适应”。按总维护清单选取实际维护项及验证范围，已有入口未变时不重复登记。

下列提纲只填写本次差异和选择理由；共用规则引用 DESIGN，具体 props 和生成结构查源码，不再次抄录。

```md
## 前端页面设计闭环

### 页面定位与布局选型

- 新建/改造范围、页面类型、用户主流程：
- 布局原型及理由；需要新增时说明既有原型为何不足：
- 区域与 slotId / kind、growMain、滚动归属、重排条件及最低尺寸：

### 响应式设计

| 区域 / 组件 | 核心与辅助内容 | 尺寸来源与触发条件 | 降级方式与可达路径 | 恢复入口与状态保留 |
|---|---|---|---|---|
| 本次新增或受影响区域 |  |  |  |  |

- 目标画像、实际断点、复用组件及消费点；低高度冲突的承接方式、宽屏余量去向：

### 四态反馈设计

- ready / loading / empty / error 的共享入口、占位与切换、重试及必要例外：

### 控件、排版与主题

- 命令影响范围、主次/危险角色、工具区与共享入口；忙态/禁用/焦点、提示、键盘入口与可访问名称：
- 表格/表单的容量、长内容承接、字体/间距/密度的语义 token / 类与继承范围、菜单标题入口及必要例外：
- 主题或品牌变化时的共享事实源、消费者及明暗验证：

### 配置设计

- 布局旋钮（editable）、组件字段（COMPONENT_FIELD_DEFS）与业务偏好（usePageSettings）各自的字段、层级和落点：
- 组件实例的 kind / slotId、字段适用性、真实消费、管理员策略接线及默认值到会话态的投影：

### 动效设计

- 复用 WorkspaceRouteView / AppAsyncRegion / AppDataTable，避免叠加显现动画；折叠复用 SettingsGroup / AppSummaryDisclosureCard，保持编辑值和挂载语义：
- 本次改变的状态及消费者：

### 浮层设计

- 触发来源、共享组件及选型理由、尺寸档位、页面/视口边界、正文滚动：
- 关闭按钮/遮罩/Esc/完成后的关闭策略、草稿保护和返回焦点：
- Teleport 的唯一全局样式类或 :global：

### 复用、维护与验收

- 复用/新增布局和真实组件、消费点；页面私有/业务域/全局分类及必要例外：
- 按 §1.1 判断独立 slot、内部实现、新 kind、字段或业务态；复用组件维护 DESIGN 清单与测试：
- 受影响的页面登记、响应式说明、设计门禁及测试；导航/API/受控动作的 RBAC 接入：
- 按总维护清单选择定向验证、构建准入；记录实际入口、视口/状态/输入、结果和未验证项：
```

## 3. PageLayout 骨架（列表页示例）

结构骨架由 [scaffold-page.mjs](../../frontend/scripts/scaffold-page.mjs) 生成，布局默认由 [archetypes.ts](../../frontend/src/layout/archetypes.ts) 的 `createLayout()` 提供；实际登记写入 [pageRegistry.ts](../../frontend/src/layout/pageRegistry.ts)。手写时同样须声明 slots、editable 和含 `minWidth=0` 基础断点的 responsive；分页实例须声明 `config.pagination` 并真实消费字段，不复制另一份默认值表。

以下只展示必须接通的运行时入口；完整初始文件使用 §6 脚手架生成：

```ts
// 页面运行时：必须从 registry 取布局并使用远端入口，不能直接 useLayoutConfig 绕过
// page/user 层与管理员字段策略。
import { ref } from 'vue'
import { getPageLayout } from '@/layout'
import { useRemoteLayoutConfig } from '@/composables/useRemoteLayoutConfig'

const pageKey = 'my-page'
const settingsOpen = ref(false)
const editOpen = ref(false)
const detailOpen = ref(false)
const pageLayout = getPageLayout(pageKey)
const {
  effective,
  resetAll: resetLayout,
  knobs: layoutKnobs,
  valueOf,
  sourceOf,
  layerValuesOf,
  setKnob,
  componentValueOf,
  setComponentKnob,
  componentSourceOf,
  componentLayerValuesOf,
  componentAllowedLayers,
} = useRemoteLayoutConfig(pageLayout)

const drawerConfig = {
  knobs: layoutKnobs,
  valueOf,
  sourceOf,
  layerValuesOf,
  setKnob,
  componentValueOf,
  setComponentKnob,
  componentSourceOf,
  componentLayerValuesOf,
  componentAllowedLayers,
}
```

## 4. 模板骨架

### 4.1 浮层选型

根据触发位置、内容容量和操作范围选择共享入口：

| 触发位置与用途 | 共享入口 | 计划中核对 |
|---|---|---|
| 破坏性确认 | `ElMessageBox` | 动作、对象、取消与失败恢复 |
| 短表单、单组编辑、轻量查看 | `AppDialog` | 内容容量、语义档位、提交状态 |
| 完整业务详情、长编辑、历史版本 | `AppDetailDrawer` | 四态、正文分区、关闭与草稿保护 |
| 实时日志、资产搜索、窄屏工作区回退 | 专用 `PageDrawer` | 专用交互模型及所属页面边界 |
| 页面设置 | `PageSettingsDrawer` | 自动配置/业务偏好归属、来源与重置 |
| 用户中心、视觉环境等应用级入口 | `PageDrawer boundary="app"` | 应用级覆盖边界与返回焦点 |

页面和应用外壳均不得直接使用 `el-drawer`，也不得直接消费 `PageDrawerSurface`。共享组件关系见 DESIGN 的真实组件清单；具体 props、插槽和实现以组件源码为准。

### 4.2 页面骨架

```vue
<template>
  <LayoutHost :layout="effective" :component-value-of="componentValueOf">
    <template #action> <!-- 筛选/批量/工具栏，固定不滚；多个固定块用 <div class="lh-action"> 包一层 --> </template>
    <template #main>   <!-- 主表/主图/主列表 --> </template>
    <template #footer> <!-- 可选：固定底部批量条/购物车条（选择跨页累积）；纯渲染槽，不入 schema --> </template>
    <template #overlays>
      <AppDialog v-model="editOpen" title="编辑名称" size="medium">
        <!-- 短表单或轻量查看 -->
      </AppDialog>

      <AppDetailDrawer v-model="detailOpen" title="业务详情" size="xl">
        <!-- 页面业务详情；长内容在抽屉正文内滚 -->
      </AppDetailDrawer>

      <PageSettingsDrawer
        v-model="settingsOpen"
        title="页面名称"
        :page-key="pageKey"
        :config="drawerConfig"
        @reset="resetLayout"
      />
    </template>
  </LayoutHost>
</template>
```

> 使用 `usePageSettings` 业务偏好的页面，需把其 reset 与 `resetLayout` 组合为同一重置函数并绑定 `@reset`；上述最小骨架未声明业务偏好；仅在有实际业务项时添加 `#business` 插槽。组件导入和业务字段由实际页面补齐；完整可运行的初始文件优先由脚手架生成。
> 多组件主区（mixed/columns）按 `slot.id` 具名放置：`<template #<slotId>>…</template>`。可参考已登记且通过契约测试的同原型页面。
> 业务代码不得直接使用 `el-dialog`、`el-descriptions` 或 `el-drawer`。Teleport 生成的内部 DOM 样式使用唯一全局类或 `:global`。

## 5. 页面登记块（填好贴进 DESIGN.md `page-registry` 表格）

```text
| pageKey | 页面 | 原型 | 可编辑旋钮 | 组件清单 |
| `<page-key>` | `<PageView>`（中文名） | `<archetype>` | `density` | action:`toolbar` / main:`section` |
```

## 6. 布局原型与脚手架

在 `frontend/` 下执行，替换 pageKey、中文名、布局原型、路由和 View 名，再接入真实业务内容：

```bash
npm run scaffold-page -- --pageKey research --label "研究页" --archetype list --route /research --view ResearchView
```

布局原型的适用条件统一见 [DESIGN §5.2](../../DESIGN.md#52-原型清单与决策流程)，初始 slot 结构以 [脚手架](../../frontend/scripts/scaffold-page.mjs) 和 [布局原型](../../frontend/src/layout/archetypes.ts) 为准。脚手架只提供骨架，生成后仍须按 §1 完成真实组件、字段消费、权限和验收接入。
