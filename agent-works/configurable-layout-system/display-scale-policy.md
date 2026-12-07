# 界面比例与自动缩放策略

本文维护自动/自定义比例的适用边界、偏好归属及缩放坐标契约；公式、常量和匹配算法见对应实现，不在消费页面复制。

参考：[设计规范](../../DESIGN.md) · [前端布局实现](../architecture/frontend-layout.md) · [环境配置](../architecture/environment-configuration.md) · [页面检查](responsive-pages.md) · [组件清单](responsive-components.md)。

## 自动比例

自动缩放指数使用系统外观配置 `ui.display.auto_scale_exponent`；后端默认与值域以 [app_config.py](../../backend/storage/app_config.py) 元数据为准，前端非法值回退由 [displayScalePolicy.ts](../../frontend/src/layout/displayScalePolicy.ts) 承接。

自动模式按屏幕可用 CSS 面积连续缩放，公式、基准面积与上下限统一在 [useDisplayScale.ts::calculateAutoDisplayScalePercent](../../frontend/src/composables/useDisplayScale.ts) 维护。保存与首屏缓存恢复应用同一指数，指数为零时保持原始设计比例；手动模式不受指数变化影响。比例不属于视觉预设，切换颜色或圆角不得改变比例策略。

## 自定义尺寸档案

自定义比例的范围与整数归一化由 [useDisplayScale.ts](../../frontend/src/composables/useDisplayScale.ts) 维护；100% 表示原始设计尺寸，「恢复100%」进入自定义模式。

- 用户调整自定义比例时保存 `{width, height, percent}`；尺寸来源与自动模式相同，不使用物理像素、DPR、设备名称或浏览器窗口尺寸。
- 档案匹配与更新统一消费 [displayScaleProfiles.ts](../../frontend/src/layout/displayScaleProfiles.ts) 和 [sizeProfileMatching.ts](../../frontend/src/layout/sizeProfileMatching.ts)，不复制容差和距离算法；宽高均满足匹配条件时取最近档案，接近原档案的调整更新原项，无匹配时回退最近一次自定义比例。
- 从自动切到自定义时继承当前自动比例并保存当前尺寸档案；恢复 100% 同样更新当前档案。
- 档案仅属于当前用户，不直接暴露档案管理界面；随既有 `display-scale` 全局用户偏好同步到 PostgreSQL；旧偏好没有档案时保持原 `customPercent` 行为。

## 配置闭环

- 系统设置表单由 `backend/storage/app_config.py` 元数据驱动，沿用现有系统设置权限、API、审计和 `app_config` 覆盖层。
- 后端只接受范围内有限数值，拒绝布尔值、无法转换的字符串、越界和非有限数值。
- 登录公开配置以独立字段 `auto_scale_exponent` 下发，登录前后共用；本地安全缓存用于接口暂时不可用时的首屏恢复。
- 历史预设字段在幂等迁移中导入该系统配置；优先使用启用的内置预设值，缺失时使用系统元数据默认值。

## 应用缩放、坐标与浮层

`useDisplayScale` 通过根级 `--app-display-scale` 让 `#app` 以左上角为原点整体 `zoom`，统一缩放字体、控件、间距、图表容器及应用内浮层。尺寸输入使用操作系统折算后的当前屏幕可用 CSS 宽高，不枚举设备或分辨率档位；物理像素、DPR 和浏览器页级缩放不能作为目标比例。

浏览器已经按 `zoom` 折算布局画布，不再叠加倒数宽高补偿。布局宽高、滚动量和组件配置使用 `client/offset` 布局像素；只有命中测试、指针位置和视口对齐使用 `getBoundingClientRect/clientX/clientY`，两者相减后经 `displayScaleGeometry.ts` 共享工具换回布局像素。比例变化须触发依赖尺寸的画布重测。

Tooltip、Popover、Select、DatePicker 等 Popper 浮层通过应用级唯一容器入口挂入 `#app`，与触发器共用原生 `zoom` 坐标系；依赖层可通过锁版本补丁将视口裁剪边界换入布局坐标，页面不得增加私有补偿、二次缩放或逐个关闭 Teleport。Dialog、Drawer、MessageBox 的 body 级遮罩复用整体 `zoom`，内部面板不重复缩放，全屏抽屉高度与弹窗上限服从该画布。Message、Notification 按浏览器视口堆叠并保持自身 100% 比例。股票图表的 HTML 行情浮层使用独立的 body 浮层适配。

## 验证

- 前端覆盖自动比例、非法值回退、手动模式隔离、尺寸档案匹配与首屏缓存恢复。
- 后端覆盖元数据默认值、值域校验、公开读取白名单和旧预设迁移。
