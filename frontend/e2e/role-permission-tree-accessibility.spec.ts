import { expect, test } from '@playwright/test'
import { loginAsDebugUser } from './helpers/auth'
import { collectConsoleIssues } from './helpers/console'
import { openPageAndWaitForHeading } from './helpers/navigation'

test('角色权限树支持键盘展开并提供唯一的读屏名称', async ({ page, request }) => {
  const consoleIssues = collectConsoleIssues(page)
  await loginAsDebugUser(page, request, 'debug_system')
  await openPageAndWaitForHeading(page, '/system/roles', '角色管理')

  const activeRoleHeading = page.getByRole('heading', {
    level: 2,
    name: /系统管理员.*系统内置/,
  })
  await expect(activeRoleHeading).toBeVisible({ timeout: 20_000 })
  expect((await activeRoleHeading.textContent())?.trim().endsWith('系统内置')).toBe(true)
  for (const name of ['全选', '清空']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeDisabled()
  }
  const groupToggle = page.getByRole('button', { name: /已选 \d+\/\d+/ }).first()
  await expect(groupToggle).toBeVisible()
  await expect(groupToggle).toHaveAttribute('aria-controls', /permission-group-region-/)
  await expect(groupToggle).toHaveJSProperty('tabIndex', 0)

  const initialExpanded = await groupToggle.getAttribute('aria-expanded')
  await groupToggle.focus()
  await expect(groupToggle).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(groupToggle).toHaveAttribute(
    'aria-expanded',
    initialExpanded === 'true' ? 'false' : 'true',
  )
  await page.keyboard.press('Space')
  await expect(groupToggle).toHaveAttribute('aria-expanded', initialExpanded ?? 'false')
  if (initialExpanded !== 'true') {
    await page.keyboard.press('Enter')
    await expect(groupToggle).toHaveAttribute('aria-expanded', 'true')
  }

  const resourceTriggers = page.getByRole('button', { name: /功能权限 \d+\/\d+/ })
  await expect(resourceTriggers.first()).toBeVisible()
  const accessibleNames = await resourceTriggers.evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute('aria-label') ?? ''))
  expect(accessibleNames.length).toBeGreaterThan(0)
  expect(accessibleNames.every((name) => name.includes('功能权限'))).toBe(true)
  expect(new Set(accessibleNames).size).toBe(accessibleNames.length)

  const firstResourceTrigger = resourceTriggers.first()
  const resourceRegionId = await firstResourceTrigger.getAttribute('aria-controls')
  expect(resourceRegionId).toBeTruthy()
  const resourceRegion = page.locator(`#${resourceRegionId}`)
  await expect(resourceRegion).toBeAttached()
  await expect(resourceRegion).toBeHidden()

  await firstResourceTrigger.click()
  await expect(resourceRegion).toBeVisible()

  const firstPermission = resourceRegion.getByRole('checkbox').first()
  await expect(firstPermission).toHaveAccessibleName(/\S+/)
  expect(consoleIssues).toEqual([])
})

test('还原权限失败保留草稿，再次还原成功才清除修改', async ({ page, request }) => {
  await loginAsDebugUser(page, request, 'debug_system')
  await openPageAndWaitForHeading(page, '/system/roles', '角色管理')
  await page.getByRole('button', { name: /^普通用户/ }).click()
  const clear = page.getByRole('button', { name: '清空', exact: true })
  const restore = page.getByRole('button', { name: '还原修改', exact: true })
  const save = page.getByRole('button', { name: '保存并刷新权限', exact: true })
  await expect(clear).toBeEnabled()
  await clear.click()
  await expect(save).toBeEnabled()
  await page.route('**/api/roles/*/perms', route => route.fulfill({
    status: 503, json: { code: 503, msg: '测试读取失败' },
  }), { times: 1 })
  const failed = page.waitForResponse(response =>
    response.url().endsWith('/perms') && response.status() === 503)
  await restore.click()
  await failed
  await expect(clear).toBeDisabled()
  await expect(save).toBeEnabled()
  await restore.click()
  await expect(clear).toBeEnabled()
  await expect(restore).toBeDisabled()
  await expect(save).toBeDisabled()
})

test('菜单系统内置标签后置且功能点不重复展示标签', async ({ page, request }) => {
  const consoleIssues = collectConsoleIssues(page)
  await loginAsDebugUser(page, request, 'debug_system')
  await openPageAndWaitForHeading(page, '/system/menus', '菜单与功能')

  await page.getByRole('treeitem', { name: /^拖动排序：用户管理 用户管理$/ }).click()

  const menuTitle = page.getByRole('heading', {
    level: 2,
    name: /用户管理.*系统内置/,
  })
  await expect(menuTitle).toBeVisible()
  expect((await menuTitle.textContent())?.trim().endsWith('系统内置')).toBe(true)

  const resourceTable = page.getByRole('table', { name: '功能点', exact: true })
  await expect(resourceTable.getByRole('row').filter({ hasText: 'user:list' })).toBeVisible()
  await expect(resourceTable.getByText('系统内置', { exact: true })).toHaveCount(0)
  expect(consoleIssues).toEqual([])
})
