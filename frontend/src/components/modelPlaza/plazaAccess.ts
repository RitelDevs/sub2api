import { inject, type InjectionKey, type ShallowRef } from 'vue'

// A public subscription can be listed in the plaza before the user subscribes.
// Only the key editor's group list can confirm eligibility. null means unknown.
export const plazaGroupAccess: InjectionKey<ShallowRef<ReadonlySet<number> | null>> = Symbol('plaza-group-access')
export const usePlazaGroupAccess = () => inject(plazaGroupAccess, null)
