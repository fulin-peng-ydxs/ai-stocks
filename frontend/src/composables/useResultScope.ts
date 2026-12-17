import { computed, ref } from 'vue'

/** 查询参数可能先于结果更新。仅在请求成功且通过已有的竞态检查后登记作用范围。 */
export function useResultScope(readScope: () => unknown) {
  const current = computed(() => JSON.stringify(readScope()))
  const loaded = ref<string>()
  return {
    capture: () => current.value,
    accept: (scope: string) => { loaded.value = scope },
    matches: computed(() => loaded.value !== undefined && current.value === loaded.value),
  }
}
