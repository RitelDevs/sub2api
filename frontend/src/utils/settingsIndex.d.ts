declare module 'virtual:admin-settings-index' {
  /** Only translation keys and public destinations, never a form value. */
  export interface SettingTarget {
    tab: string
    section?: string
    id: string
    label: string
    hint?: string
    group?: string
  }
  const targets: SettingTarget[]
  export default targets
}
