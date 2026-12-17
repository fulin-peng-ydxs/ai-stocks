import { reactive } from 'vue'
import { expect, it } from 'vitest'
import { useResultScope } from '../useResultScope'

it('结果只授权对应的查询范围，数组原地变更和延迟返回均不能错配', () => {
  const filters = reactive({ code: '', types: ['gap'] })
  const scope = useResultScope(() => filters)
  const initial = scope.capture()
  expect(scope.matches.value).toBe(false)
  filters.types.push('lag')
  scope.accept(initial)
  expect(scope.matches.value).toBe(false)
  scope.accept(scope.capture())
  expect(scope.matches.value).toBe(true)
  filters.code = '600000'
  expect(scope.matches.value).toBe(false)
})
