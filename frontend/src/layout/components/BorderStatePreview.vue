<script setup lang="ts">
import AppForm from '@/components/AppForm.vue'
import AppControlRow from '@/components/AppControlRow.vue'
import AppIconButton from '@/components/AppIconButton.vue'
import AppCloseButton from '@/components/AppCloseButton.vue'
import type { ControlRowSize } from '@/components/controlRowSizing'
import { ArrowRight, Refresh } from '@element-plus/icons-vue'
import { ref } from 'vue'
import { APP_BOTTOM_FLOATING_FALLBACKS, APP_BOTTOM_FLOATING_PLACEMENT } from '@/utils/floatingPlacement'
import AppDatePicker from '@/components/AppDatePicker.vue'
import AppSelect from '@/components/AppSelect.vue'
import AppTableCard from '@/components/AppTableCard.vue'
import AppStateBlock from '@/components/AppStateBlock.vue'
import AppDetailFields from '@/components/AppDetailFields.vue'
import AppDetailField from '@/components/AppDetailField.vue'
import AppStatusNotice from '@/components/AppStatusNotice.vue'
import PageSegmented from '@/components/PageSegmented.vue'
import AppFilterSelect from '@/components/AppFilterSelect.vue'
import AppDataTable from '@/components/AppDataTable.vue'
import AppTableColumn from '@/components/AppTableColumn.vue'
import AppRowActions from '@/components/AppRowActions.vue'
import AppDialog from '@/components/AppDialog.vue'
import PageDrawer from '@/components/PageDrawer.vue'

// 样板只改变本地展示状态，使用真实组件，不请求或保存业务数据。
const disabled = ref(false)
const invalid = ref(false)
const commandLoading = ref(false)
const commandSelected = ref(false)
const commandPressed = ref(false)
const value = ref('示例内容')
const range = ref<[string, string]>(['2026-01-01', '2026-01-02'])
const selection = ref('a')
const number = ref(2)
const color = ref('#1677ff')
const columns = ref<1 | 2 | 3>(2)
const state = ref<'loading' | 'empty' | 'error'>('empty')
const options = [{ label: '方案一', value: 'a' }, { label: '方案二', value: 'b' }]
const rowSize = ref<ControlRowSize>('default')
const selections = ref(['a', 'b'])
const dialogOpen = ref(false)
const drawerOpen = ref(false)
const longChoice = ref(false)
const previewRows = [{ name: '共享字阶与表格行操作', description: '较长的候选说明用于核对换行、字号与点击区。' }]
</script>

<template>
  <details class="border-state-preview">
    <summary class="app-section-title">真实组件边界状态样板</summary>
    <p class="app-caption-text">本地样板，可用 Tab 核对焦点；跟随当前主题与圆角，不保存业务数据。</p>
    <AppControlRow class="border-state-preview__tools">
      <el-checkbox v-model="disabled">禁用控件</el-checkbox>
      <el-checkbox v-model="invalid">字段错误</el-checkbox>
      <el-checkbox v-model="commandLoading">命令加载</el-checkbox>
      <el-checkbox v-model="commandPressed">预览按下态</el-checkbox>
      <el-radio-group v-model="columns" aria-label="详情列数">
        <el-radio-button :value="1">一列</el-radio-button>
        <el-radio-button :value="2">两列</el-radio-button>
        <el-radio-button :value="3">三列</el-radio-button>
      </el-radio-group>
      <el-radio-group v-model="rowSize" aria-label="操作行尺寸">
        <el-radio-button value="default">跟随密度</el-radio-button>
        <el-radio-button value="small">小号行</el-radio-button>
        <el-radio-button value="large">大号行</el-radio-button>
      </el-radio-group>
    </AppControlRow>
    <AppForm label-position="top" :disabled="disabled" class="border-state-preview__inputs">
      <el-form-item label="单行输入样板" :error="invalid ? '示例字段错误' : ''">
        <el-input v-model="value" aria-label="单行输入样板" />
      </el-form-item>
      <el-form-item label="文本域样板" :error="invalid ? '示例字段错误' : ''">
        <el-input v-model="value" type="textarea" aria-label="文本域样板" />
      </el-form-item>
      <el-form-item label="范围日期样板" :error="invalid ? '示例字段错误' : ''">
        <AppDatePicker v-model="range" type="daterange" value-format="YYYY-MM-DD"
          start-placeholder="样板开始日期" end-placeholder="样板结束日期" />
      </el-form-item>
      <el-form-item label="选择器样板" :error="invalid ? '示例字段错误' : ''">
        <AppSelect v-model="selection" aria-label="选择器样板">
          <el-option v-for="option in options" :key="option.value" :label="option.label" :value="option.value" />
        </AppSelect>
      </el-form-item>
      <el-form-item label="数字样板"><el-input-number v-model="number" aria-label="数字样板" /></el-form-item>
      <el-form-item label="颜色样板"><el-color-picker v-model="color" aria-label="颜色样板" /></el-form-item>
    </AppForm>
    <AppControlRow :size="rowSize" class="border-state-preview__tools" aria-label="共同高度控件样板">
      <el-input v-model="value" :disabled="disabled" class="app-control-width-short" aria-label="操作行输入样板" />
      <AppSelect v-model="selection" :disabled="disabled" width="short" aria-label="操作行选择样板">
        <el-option v-for="option in options" :key="option.value" :label="option.label" :value="option.value" />
      </AppSelect>
      <AppSelect v-model="selections" multiple collapse-tags :max-collapse-tags="1"
        :disabled="disabled" width="long" aria-label="操作行多选样板">
        <el-option v-for="option in options" :key="option.value" :label="`${option.label} · 较长的候选名称`" :value="option.value" />
      </AppSelect>
      <el-radio-group v-model="selection" :disabled="disabled" aria-label="操作行按钮单选样板">
        <el-radio-button value="a">选项一</el-radio-button><el-radio-button value="b">选项二</el-radio-button>
      </el-radio-group>
      <el-checkbox-group v-model="selections" :disabled="disabled" aria-label="操作行按钮多选样板">
        <el-checkbox-button value="a">甲</el-checkbox-button><el-checkbox-button value="b">乙</el-checkbox-button>
      </el-checkbox-group>
      <AppDatePicker v-model="range" :disabled="disabled" type="daterange" value-format="YYYY-MM-DD"
        class="app-control-width-wide" start-placeholder="开始日期" end-placeholder="结束日期" />
      <el-input-number v-model="number" :disabled="disabled" controls-position="right" class="app-control-width-short" aria-label="操作行数字样板" />
      <PageSegmented v-model="selection" :options="options" :disabled="disabled" aria-label="分段选择样板" />
      <el-segmented v-model="selection" :options="options" :disabled="disabled" aria-label="库分段样板" />
      <el-button :disabled="disabled">普通命令样板</el-button>
      <el-button type="primary" loading>加载命令样板</el-button>
      <AppIconButton label="操作行图标样板" :disabled="disabled"><Refresh /></AppIconButton>
      <el-popover :placement="APP_BOTTOM_FLOATING_PLACEMENT" :fallback-placements="APP_BOTTOM_FLOATING_FALLBACKS" trigger="click" effect="dark" content="浮层形态由内容角色决定，深浅底色不改变卡片圆角。">
        <template #reference><el-button>深底浮层样板</el-button></template>
      </el-popover>
    </AppControlRow>
    <AppControlRow class="border-state-preview__tools" aria-label="无框命令状态样板">
      <el-button :class="{ 'is-active': commandPressed }" text :disabled="disabled" :loading="commandLoading">文字命令样板</el-button>
      <el-button :class="{ 'is-active': commandPressed }" text type="info" :disabled="disabled" :loading="commandLoading">info 文字样板</el-button>
      <el-button :class="{ 'is-active': commandPressed }" text bg :disabled="disabled" :loading="commandLoading">带底文字样板</el-button>
      <el-button data-navigation="page" :class="{ 'is-active': commandPressed }" data-button-kind="navigation" link :disabled="disabled" :loading="commandLoading">导航链接样板<el-icon class="el-icon--right" aria-hidden="true"><ArrowRight /></el-icon></el-button>
      <el-button data-navigation="page" :class="{ 'is-active': commandPressed }" data-button-kind="navigation" link type="info" :disabled="disabled" :loading="commandLoading">info 导航链接样板<el-icon class="el-icon--right" aria-hidden="true"><ArrowRight /></el-icon></el-button>
      <el-button :class="{ 'is-active': commandPressed }" text bg type="danger" :disabled="disabled" :loading="commandLoading">危险命令样板</el-button>
      <el-button :class="{ 'is-active': commandPressed }" type="info" :disabled="disabled" :loading="commandLoading">中性有框样板</el-button>
      <AppIconButton :class="{ 'is-active': commandPressed }" label="无框图标样板" :disabled="disabled" :loading="commandLoading"><Refresh /></AppIconButton>
      <AppIconButton :class="{ 'is-active': commandPressed }" label="带底图标样板" variant="soft" :disabled="disabled" :loading="commandLoading"><Refresh /></AppIconButton>
      <AppIconButton :class="{ 'is-active': commandPressed }" label="图标选择样板" :aria-pressed="commandSelected" :disabled="disabled" :loading="commandLoading"
        @click="commandSelected = !commandSelected"><Refresh /></AppIconButton>
      <AppCloseButton label="关闭命令样板" :disabled="disabled" :loading="commandLoading" />
    </AppControlRow>
    <AppDetailFields :columns="columns">
      <AppDetailField label="字段一" value="普通字段" />
      <AppDetailField label="跨列字段" span="full" value="跨列前存在不完整行，空白区域保持内容面。" />
      <AppDetailField label="字段三" value="普通字段" />
      <AppDetailField label="字段四" />
      <AppDetailField label="字段五" value="普通字段" />
      <AppDetailField label="字段六" value="不完整末行" />
    </AppDetailFields>
    <AppStatusNotice tone="warning" title="软提示边界样板" />
    <AppControlRow class="border-state-preview__tools">
      <el-radio-group v-model="state" aria-label="结果区域状态">
        <el-radio-button value="loading">加载</el-radio-button>
        <el-radio-button value="empty">空</el-radio-button>
        <el-radio-button value="error">错误</el-radio-button>
      </el-radio-group>
    </AppControlRow>
    <AppTableCard><AppStateBlock :state="state" title="结果区域样板" size="compact" /></AppTableCard>
    <AppControlRow aria-label="样式归属接入样板">
      <AppFilterSelect v-model="selections" :options="options" multiple :visible-tag-count="2" aria-label="摘要筛选样板" :disabled="disabled" />
      <el-checkbox v-model="longChoice" class="app-choice-multiline" :disabled="disabled">可换行的较长选项说明，保持完整点击区域</el-checkbox>
      <el-button :disabled="disabled" @click="dialogOpen = true">打开弹窗样板</el-button>
      <el-button :disabled="disabled" @click="drawerOpen = true">打开抽屉样板</el-button>
    </AppControlRow>
    <el-input v-model="value" class="app-textarea-fill app-code-input" type="textarea" :rows="4" aria-label="代码文本样板" :disabled="disabled" />
    <AppTableCard>
      <AppDataTable :data="previewRows" embedded aria-label="样式归属表格样板">
        <AppTableColumn label="名称" prop="name" role="name" />
        <AppTableColumn label="说明" prop="description" role="description" />
        <AppTableColumn label="操作" role="action">
          <template #default>
            <AppRowActions :inline-limit="1" :actions="[
              { key: 'open', label: '查看详情', disabled, onClick: () => { drawerOpen = true } },
              { key: 'disabled', label: '不可用的操作', disabled: true, placement: 'more' },
              { key: 'loading', label: '重新加载样板内容', loading: commandLoading, placement: 'more' },
            ]" />
          </template>
        </AppTableColumn>
      </AppDataTable>
    </AppTableCard>
    <AppDialog v-model="dialogOpen" title="弹窗样板" size="compact">
      <p class="app-body-text">关闭后保留当前样板输入。</p>
      <AppSelect v-model="selection" aria-label="弹窗选择样板">
        <el-option v-for="option in options" :key="option.value" :label="option.label" :value="option.value" />
      </AppSelect>
    </AppDialog>
    <PageDrawer v-model="drawerOpen" title="抽屉样板" size="lg">
      <p class="app-body-text">共享标题、正文和内距。</p>
      <el-input v-model="value" aria-label="抽屉输入样板" />
    </PageDrawer>
  </details>
</template>

<style scoped>
.border-state-preview { min-width: 0; }
.border-state-preview summary { cursor: pointer; }
.border-state-preview summary:focus-visible { outline: var(--app-focus-ring); }
.border-state-preview[open] { display: grid; gap: var(--app-space-3); }
.border-state-preview p { margin: 0; }
.border-state-preview__tools { display: flex; align-items: center; flex-wrap: wrap; gap: var(--app-space-3); }
.border-state-preview__inputs { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: var(--app-space-3); }
.border-state-preview__inputs :deep(.el-form-item) { margin-bottom: 0; min-width: 0; }
.border-state-preview__inputs :deep(.el-date-editor) { max-width: 100%; }
</style>
