import { defineAsyncComponent, ref, shallowRef, type Component } from 'vue'

/** Use inside one keyed task host. A dialog is requested only when rendered.
 * Keep failures local to that host so an old request cannot close a newer dialog. */
export function useTaskDialogs() {
  const ready = ref(false)
  const retry = shallowRef<() => void>()
  function lazy<T extends Component>(loader: () => Promise<{ default: T }>) {
    return defineAsyncComponent<T>({
      loader: async () => (await loader()).default,
      suspensible: false,
      onError(_error, reload) {
        retry.value = () => {
          retry.value = undefined
          reload()
        }
      },
    })
  }
  return { lazy, ready, retry }
}
