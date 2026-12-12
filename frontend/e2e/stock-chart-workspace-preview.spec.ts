import { expect, test } from '@playwright/test'
import { assertThreeChartTitles } from './helpers/stockChart'
import { collectConsoleIssues } from './helpers/console'

test('多图工作区三种可见数量、局部错误、主题和键盘高度可重复验收', async ({ page }) => {
  const consoleIssues = collectConsoleIssues(page)

  await page.goto('/e2e/fixtures/stock-chart-workspace-preview.html')

  const panels = page.locator('[data-panel-key]')
  const separators = page.getByRole('separator')
  await expect(panels).toHaveCount(3)
  await expect(separators).toHaveCount(2)
  await assertThreeChartTitles(page.getByRole('region', { name: '行情多图联动工作区' }))

  await page.getByTestId('mode-two').click()
  await expect(panels).toHaveCount(2)
  await expect(separators).toHaveCount(1)
  await expect(page.getByTestId('ratio')).toHaveText('75% · 25%')

  await page.getByTestId('mode-one').click()
  await expect(panels).toHaveCount(1)
  await expect(separators).toHaveCount(0)
  await expect(page.getByTestId('ratio')).toHaveText('100%')

  await page.getByTestId('mode-three').click()
  await page.getByTestId('theme-toggle').click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByTestId('macd-error-toggle').click()
  await expect(page.locator('[data-state="error"]')).toContainText('MACD 加载失败')

  const firstSeparator = page.getByRole('separator', {
    name: '调整K线（前复权）与下一幅图高度',
  })
  await firstSeparator.press('ArrowUp')
  await expect(page.getByTestId('ratio')).toHaveText('58% · 22% · 20%')

  expect(await page.evaluate(() =>
    document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  )).toBe(true)
  expect(consoleIssues).toEqual([])
})

test('根级显示比例变化后 K 线光标仍命中同一数据点', async ({ page }) => {
  await page.goto('/e2e/fixtures/stock-chart-workspace-preview.html')
  const canvas = page.locator('[data-panel-key="kline"] .stock-chart-panel__canvas')
  const date = page.locator('[data-panel-key="kline"] .stock-chart-panel__date')

  await expect(date).toHaveText(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)
  const latest = await date.innerText()
  const hoverAtRelativePosition = async (scale: number) => {
    // 先移出图表，避免上一次悬浮的日期让下一次命中检查误通过。
    await page.mouse.move(0, 0)
    await expect(date).toHaveText(latest)
    await page.evaluate((nextScale) => {
      document.documentElement.style.setProperty('--app-display-scale', String(nextScale))
      window.dispatchEvent(new Event('resize'))
    }, scale)
    // ECharts 响应 ResizeObserver 后，绘图区与缩放后的容器才会重新对齐。
    await expect.poll(() => canvas.evaluate((el, expected) => {
      const surface = el.querySelector('svg')
      return !!surface && el.clientWidth > 0 && el.clientHeight > 0
        && Math.abs(el.getBoundingClientRect().width / el.clientWidth - expected) < 0.01
        && Math.abs(surface.clientWidth - el.clientWidth) <= 1
        && Math.abs(surface.clientHeight - el.clientHeight) <= 1
    }, scale)).toBe(true)
    const box = await canvas.boundingBox()
    expect(box).not.toBeNull()
    await page.mouse.move(box!.x + box!.width * 0.55, box!.y + box!.height * 0.55)
    await expect(date).not.toHaveText(latest)
    return date.innerText()
  }

  const baseline = await hoverAtRelativePosition(1)
  expect(await hoverAtRelativePosition(0.8)).toBe(baseline)
  expect(await hoverAtRelativePosition(0.94)).toBe(baseline)
  expect(await hoverAtRelativePosition(1.2)).toBe(baseline)
})
