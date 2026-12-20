import { apiClient } from '../client'

export type Protocol = 'http' | 'sse' | 'ws'
export type Suite = 'quick' | 'basic' | 'xhigh' | 'tool'
export interface Scope { model: string; protocol: Protocol; suite: Suite }
export interface Plan extends Scope { id: string; requests: number; expires: string; estimate: string }
export interface Run { suite: Suite; outcome: string; at: string; stale: boolean; requests: number }
export interface Evidence {
  models: string[]; mapped: string; declared: boolean; levels: string[]; blocked: string
  usage: number; complete: number; tools: number; xhigh: number; disabled: number
  persistent: number; peak: number; latest: string | null; history: Run[]
}

const path = (id: number) => `/admin/accounts/${id}/acceptance`

export const acceptance = {
  async view(id: number, model: string, protocol: Protocol) {
    return (await apiClient.get<Evidence>(path(id), { params: { model, protocol } })).data
  },
  async preview(id: number, scope: Scope) {
    return (await apiClient.post<Plan>(`${path(id)}/preview`, scope)).data
  },
  async confirm(id: number, plan: Plan) {
    const { id: planID, model, protocol, suite } = plan
    return (await apiClient.post<Run>(`${path(id)}/confirm`, {
      id: planID, model, protocol, suite, confirmed: true
    }, { timeout: 48000 })).data
  }
}
