import { AUTO_SCALE_RESPONSIVE_EXPONENT_DEFAULT, normalizeAutoScaleExponent } from '@/layout/displayScalePolicy'
import {
  closestDisplayScaleProfile,
  normalizeDisplayScaleProfiles,
  upsertDisplayScaleProfile,
  type DisplayScaleProfile,
} from '@/layout/displayScaleProfiles'
import { computed, ref } from 'vue'
import { createGlobalPreferenceSync } from './useGlobalPreferenceSync'

export type DisplayScaleMode = 'auto' | 'custom'

interface DisplayScalePreference {
  mode: DisplayScaleMode
  customPercent: number
  customProfiles: DisplayScaleProfile[]
}

export const DISPLAY_SCALE_MIN = 50
export const DISPLAY_SCALE_MAX = 150
export const DISPLAY_SCALE_DEFAULT = 100

const AUTO_SCALE_MIN = 90
const AUTO_SCALE_MAX = 110
const AUTO_SCALE_REFERENCE_AREA = 2560 * 1440
const VIEWPORT_CHANGE_DEBOUNCE_MS = 120
const GEOMETRY_SETTLE_REFRESH_MS = 420
const SCREEN_CHANGE_POLL_MS = 1000
let responsiveExponent = AUTO_SCALE_RESPONSIVE_EXPONENT_DEFAULT
const AUTO_SCALE_EXPONENT_CACHE_KEY = 'ai-stocks:auto-scale-exponent:v1'

/** 系统外观策略只调整自动模式，不改写用户的模式或手动比例。 */
export function setAutoScaleResponsiveExponent(value: unknown): void {
  responsiveExponent = normalizeAutoScaleExponent(value)
  try {
    localStorage.setItem(AUTO_SCALE_EXPONENT_CACHE_KEY, String(responsiveExponent))
  } catch {
    // 站点存储不可用时仍保持当前会话生效。
  }
  if (initialized) refreshScaleForScreen()
}

export interface DisplayScaleArea {
  width: number
  height: number
}

const STORAGE_KEY = 'ai-stocks-display-scale'
const mode = ref<DisplayScaleMode>('auto')
const customPercent = ref(DISPLAY_SCALE_DEFAULT)
const customProfiles = ref<DisplayScaleProfile[]>([])
const autoPercent = ref(DISPLAY_SCALE_DEFAULT)
const currentScreenArea = ref<DisplayScaleArea>({ width: 0, height: 0 })
const geometryRevision = ref(0)
const matchedCustomProfile = computed(() => (
  closestDisplayScaleProfile(customProfiles.value, currentScreenArea.value)
))
const effectivePercent = computed(() => (
  mode.value === 'auto'
    ? autoPercent.value
    : matchedCustomProfile.value?.percent ?? customPercent.value
))

let initialized = false
let resizeTimer: number | undefined
let screenTimer: number | undefined
let geometrySettleTimer: number | undefined
let lastScreenSignature = ''
let dispatchingLayoutResize = false
let dprMediaQuery: MediaQueryList | undefined

function clampPercent(value: unknown, fallback = DISPLAY_SCALE_DEFAULT): number {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return fallback
  return Math.min(DISPLAY_SCALE_MAX, Math.max(DISPLAY_SCALE_MIN, Math.round(numeric)))
}

function readAvailableScreenArea(): DisplayScaleArea {
  const screenWidth = Number(window.screen?.availWidth)
  const screenHeight = Number(window.screen?.availHeight)
  return {
    width: screenWidth > 0 ? screenWidth : window.innerWidth,
    height: screenHeight > 0 ? screenHeight : window.innerHeight,
  }
}

function readScreenGeometrySignature(): string {
  const screen = window.screen as Screen & { availLeft?: number; availTop?: number }
  return [
    Number(screen.availLeft) || 0,
    Number(screen.availTop) || 0,
    Number(screen.availWidth) || window.innerWidth,
    Number(screen.availHeight) || window.innerHeight,
    window.devicePixelRatio || 1,
  ].join(':')
}

/**
 * 以操作系统已经折算后的屏幕可用 CSS 面积估算舒适显示比例：2560×1440 可用面积对应
 * 原始设计尺寸 100%，更小屏幕缩小以保留总览，更大屏幕放大以改善远距离阅读。
 * 低指数曲线和双向边界避免尺寸变化被过度放大。
 * DPR、物理像素和浏览器页级缩放不参与目标比例计算。
 */
export function calculateAutoDisplayScalePercent(
  area: DisplayScaleArea = readAvailableScreenArea(),
  exponent: number = responsiveExponent,
): number {
  const width = Number(area.width)
  const height = Number(area.height)
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return DISPLAY_SCALE_DEFAULT
  }

  const availableArea = width * height
  const scale = Math.pow(
    availableArea / AUTO_SCALE_REFERENCE_AREA,
    normalizeAutoScaleExponent(exponent),
  )
  return Math.max(AUTO_SCALE_MIN, Math.min(AUTO_SCALE_MAX, Math.round(scale * 100)))
}

function normalizePreference(value: unknown): DisplayScalePreference | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const raw = value as Record<string, unknown>
  if (raw.mode !== 'auto' && raw.mode !== 'custom') return undefined
  return {
    mode: raw.mode,
    customPercent: clampPercent(raw.customPercent),
    customProfiles: normalizeDisplayScaleProfiles(raw.customProfiles),
  }
}

function readLocal(): DisplayScalePreference | undefined {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return normalizePreference(raw ? JSON.parse(raw) : undefined)
  } catch {
    return undefined
  }
}

function persistLocal(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      mode: mode.value,
      customPercent: customPercent.value,
      customProfiles: customProfiles.value,
    } satisfies DisplayScalePreference))
  } catch {
    // 隐私模式或禁用站点存储时，显示比例仍应在当前会话生效。
  }
}

function applyScale(forceLayoutRefresh = false): void {
  const percent = effectivePercent.value
  const scale = percent / 100
  const root = document.documentElement
  const resolution = (window.devicePixelRatio || 1) * scale <= 1.5 ? 'low' : 'high'
  const changed = root.style.getPropertyValue('--app-display-scale') !== String(scale)
    || root.dataset.displayScaleMode !== mode.value
    || root.dataset.displayResolution !== resolution
  root.style.setProperty('--app-display-scale', String(scale))
  root.dataset.displayScaleMode = mode.value
  root.dataset.displayScalePercent = String(percent)
  root.dataset.displayResolution = resolution

  // Canvas 与依赖窗口尺寸的第三方组件需要在缩放后的布局稳定后重新测量。
  if (changed || forceLayoutRefresh) {
    const dispatchLayoutResize = () => {
      dispatchingLayoutResize = true
      try {
        window.dispatchEvent(new Event('resize'))
      } finally {
        dispatchingLayoutResize = false
      }
    }
    if (window.requestAnimationFrame) window.requestAnimationFrame(dispatchLayoutResize)
    else dispatchLayoutResize()
  }
}

function refreshScaleForScreen(forceLayoutRefresh = false): void {
  currentScreenArea.value = readAvailableScreenArea()
  autoPercent.value = calculateAutoDisplayScalePercent(currentScreenArea.value)
  // 自定义模式会按当前显示器尺寸重新匹配档案；两种模式都需刷新清晰度分级。
  applyScale(forceLayoutRefresh)
}

const preferenceSync = createGlobalPreferenceSync<DisplayScalePreference>({
  prefKey: 'display-scale',
  debounceMs: 250,
  schemaVersion: 2,
  snapshot: () => ({
    mode: mode.value,
    customPercent: customPercent.value,
    customProfiles: customProfiles.value,
  }),
  normalize: normalizePreference,
  applyRemote(value) {
    mode.value = value.mode
    customPercent.value = value.customPercent
    customProfiles.value = value.customProfiles
    refreshScaleForScreen()
  },
  persistLocal,
})

function schedulePersist(): void {
  preferenceSync.scheduleSave()
}

function onViewportChange(): void {
  // applyScale 为图表等消费方派发的 resize 不是新的视口变化，禁止反向触发重算循环。
  if (dispatchingLayoutResize) return
  if (resizeTimer) window.clearTimeout(resizeTimer)
  resizeTimer = window.setTimeout(() => {
    resizeTimer = undefined
    if (!checkScreenChange()) refreshDisplayGeometry()
    scheduleSettledGeometryRefresh()
  }, VIEWPORT_CHANGE_DEBOUNCE_MS)
}

function refreshDisplayGeometry(): void {
  geometryRevision.value += 1
  refreshScaleForScreen(true)
}

/** 浏览器跨屏时 Screen/DPR 可能分两阶段更新，稳定刷新用于采用最终屏幕参数。 */
function scheduleSettledGeometryRefresh(): void {
  if (geometrySettleTimer) window.clearTimeout(geometrySettleTimer)
  geometrySettleTimer = window.setTimeout(() => {
    geometrySettleTimer = undefined
    if (!document.hidden) refreshDisplayGeometry()
  }, GEOMETRY_SETTLE_REFRESH_MS)
}

function removeDprChangeListener(): void {
  if (!dprMediaQuery) return
  if (typeof dprMediaQuery.removeEventListener === 'function') {
    dprMediaQuery.removeEventListener('change', onDevicePixelRatioChange)
  } else {
    dprMediaQuery.removeListener(onDevicePixelRatioChange)
  }
  dprMediaQuery = undefined
}

/**
 * resolution 查询在当前 DPR 失效时会立即触发，能覆盖 macOS 跨不同缩放屏幕时
 * 没有同步派发 resize/focus 的窗口。每次变化后按新 DPR 重新订阅下一次变化。
 */
function bindDprChangeListener(): void {
  removeDprChangeListener()
  if (typeof window.matchMedia !== 'function') return
  dprMediaQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
  if (typeof dprMediaQuery.addEventListener === 'function') {
    dprMediaQuery.addEventListener('change', onDevicePixelRatioChange)
  } else {
    dprMediaQuery.addListener(onDevicePixelRatioChange)
  }
}

function onDevicePixelRatioChange(): void {
  bindDprChangeListener()
  if (document.hidden) return
  lastScreenSignature = readScreenGeometrySignature()
  refreshDisplayGeometry()
  scheduleSettledGeometryRefresh()
}

// 跨屏不一定改变最终百分比；屏幕位置、可用面积或 DPR 变化仍需刷新自动比例与画布测量。
function checkScreenChange(): boolean {
  if (document.hidden) return false
  const signature = readScreenGeometrySignature()
  if (signature === lastScreenSignature) return false
  lastScreenSignature = signature
  refreshDisplayGeometry()
  return true
}

function pollScreenChange(): void {
  if (checkScreenChange()) scheduleSettledGeometryRefresh()
}

function onVisibilityChange(): void {
  if (!document.hidden) onViewportChange()
}

export function initDisplayScale(): void {
  try {
    const cachedExponent = localStorage.getItem(AUTO_SCALE_EXPONENT_CACHE_KEY)
    responsiveExponent = cachedExponent == null
      ? AUTO_SCALE_RESPONSIVE_EXPONENT_DEFAULT
      : normalizeAutoScaleExponent(Number(cachedExponent))
  } catch {
    responsiveExponent = AUTO_SCALE_RESPONSIVE_EXPONENT_DEFAULT
  }
  const saved = readLocal()
  mode.value = saved?.mode ?? 'auto'
  customPercent.value = saved?.customPercent ?? DISPLAY_SCALE_DEFAULT
  customProfiles.value = saved?.customProfiles ?? []
  lastScreenSignature = readScreenGeometrySignature()
  refreshScaleForScreen()
  if (!initialized) {
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('focus', onViewportChange)
    window.addEventListener('pageshow', onViewportChange)
    window.visualViewport?.addEventListener('resize', onViewportChange)
    document.addEventListener('visibilitychange', onVisibilityChange)
    bindDprChangeListener()
    checkScreenChange()
    screenTimer = window.setInterval(pollScreenChange, SCREEN_CHANGE_POLL_MS)
    initialized = true
  }
}

export function setDisplayScaleMode(value: DisplayScaleMode): void {
  if (value !== 'auto' && value !== 'custom') return
  if (value === 'custom' && mode.value === 'auto') {
    const area = readAvailableScreenArea()
    currentScreenArea.value = area
    if (!closestDisplayScaleProfile(customProfiles.value, area)) {
      customPercent.value = autoPercent.value
      customProfiles.value = upsertDisplayScaleProfile(customProfiles.value, {
        ...area,
        percent: customPercent.value,
      })
    }
  }
  mode.value = value
  refreshScaleForScreen()
  schedulePersist()
}

export function setCustomDisplayScalePercent(value: unknown): void {
  customPercent.value = clampPercent(value, customPercent.value)
  const area = readAvailableScreenArea()
  currentScreenArea.value = area
  customProfiles.value = upsertDisplayScaleProfile(customProfiles.value, {
    ...area,
    percent: customPercent.value,
  })
  mode.value = 'custom'
  applyScale()
  schedulePersist()
}

const canResetDisplayScale = computed(() => mode.value !== 'custom' || customPercent.value !== DISPLAY_SCALE_DEFAULT)

export function resetDisplayScale(): void {
  if (!canResetDisplayScale.value) return
  setCustomDisplayScalePercent(DISPLAY_SCALE_DEFAULT)
}

export async function syncDisplayScalePreference(): Promise<void> {
  await preferenceSync.syncOnce()
}

export function resetDisplayScaleForTests(): void {
  if (screenTimer) window.clearInterval(screenTimer)
  screenTimer = undefined
  lastScreenSignature = ''
  if (resizeTimer) window.clearTimeout(resizeTimer)
  resizeTimer = undefined
  if (geometrySettleTimer) window.clearTimeout(geometrySettleTimer)
  geometrySettleTimer = undefined
  dispatchingLayoutResize = false
  removeDprChangeListener()
  if (initialized) {
    window.removeEventListener('resize', onViewportChange)
    window.removeEventListener('focus', onViewportChange)
    window.removeEventListener('pageshow', onViewportChange)
    window.visualViewport?.removeEventListener('resize', onViewportChange)
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
  initialized = false
  responsiveExponent = AUTO_SCALE_RESPONSIVE_EXPONENT_DEFAULT
  preferenceSync.resetForTests()
  mode.value = 'auto'
  customPercent.value = DISPLAY_SCALE_DEFAULT
  customProfiles.value = []
  autoPercent.value = DISPLAY_SCALE_DEFAULT
  currentScreenArea.value = { width: 0, height: 0 }
  geometryRevision.value = 0
  document.documentElement.style.removeProperty('--app-display-scale')
  delete document.documentElement.dataset.displayScaleMode
  delete document.documentElement.dataset.displayScalePercent
  delete document.documentElement.dataset.displayResolution
}

export function useDisplayScale() {
  return {
    mode,
    customPercent,
    customProfiles,
    autoPercent,
    effectivePercent,
    geometryRevision,
    setMode: setDisplayScaleMode,
    setCustomPercent: setCustomDisplayScalePercent,
    canReset: canResetDisplayScale,
    reset: resetDisplayScale,
    syncPreference: syncDisplayScalePreference,
  }
}
