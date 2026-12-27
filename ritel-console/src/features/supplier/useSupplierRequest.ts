import { ref } from 'vue'
import { supplierAccessDenied, type SupplierGuard } from '@/api/supplier'
import { useDashboardRequest } from '@/composables/useDashboardRequest'

// Ordinary read errors retain the last result. Permission failures must discard it, even on a refresh.
export function useSupplierRequest<T>(guard: SupplierGuard, read: (signal: AbortSignal) => Promise<T>) {
  const denied = ref(false)
  const request = useDashboardRequest(async signal => {
    if (!guard.current()) throw new Error('Supplier session changed')
    try {
      const result = await read(signal)
      if (!signal.aborted && guard.current()) denied.value = false
      return result
    } catch (error) {
      if (!signal.aborted && supplierAccessDenied(error)) deny()
      throw error
    }
  })
  function deny() {
    request.reset()
    denied.value = true
  }
  return { ...request, denied, deny }
}
