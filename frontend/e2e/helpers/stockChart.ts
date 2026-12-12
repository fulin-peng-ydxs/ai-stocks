import { expect, type Locator } from '@playwright/test'

export async function assertThreeChartTitles(workspace: Locator) {
  await expect(workspace.locator('.stock-chart-panel__title')).toHaveText(['K线', '量能', 'MACD'])
  await expect(workspace.getByRole('button', { name: 'K线口径说明', exact: true })).toBeVisible()
  await expect(workspace.getByLabel('MACD（12,26,9·前复权）图例与当前值', { exact: true })).toBeVisible()
}
