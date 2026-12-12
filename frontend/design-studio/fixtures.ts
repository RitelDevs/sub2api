import type { KeyWorkbenchRow } from '@/components/keys/keyWorkbenchTypes'

export interface StudioKey extends KeyWorkbenchRow {
  requests: number
  cost: number
}

export const endpoint = 'https://api.example.test/v1'

export function makeKey(
  id: number,
  name: string,
  groupName: string,
  active: boolean,
  requests: number,
  cost: number
): StudioKey {
  return {
    id,
    name,
    groupName,
    active,
    requests,
    cost,
    quotaUsed: cost,
    quotaLimit: 0,
    maskedKey: `demo-••••-${String(id).padStart(4, '0')}`,
    statusLabel: active ? '使用中' : '已停用',
    usageLabel: `$${cost.toFixed(2)}`,
  }
}

export const exampleKeys = [
  { ...makeKey(801, '开发环境', '通用模型', true, 1248, 3.46), quotaUsed: 23.25, quotaLimit: 50 },
  makeKey(802, '产品分析', '分析任务', true, 486, 1.28),
  { ...makeKey(803, '夜间构建', '通用模型', true, 172, 0.54), quotaUsed: 8.4, quotaLimit: 12 },
  makeKey(804, '归档项目', '分析任务', false, 0, 0),
  makeKey(805, '验收环境', '通用模型', true, 42, 0.09),
]

export function latestRequests(key: StudioKey) {
  if (!key.requests) return []
  return [
    {
      time: '14:32:08',
      model: 'sample-chat',
      status: 200,
      latency: 308 + (key.id % 60),
    },
    {
      time: '14:21:46',
      model: 'sample-text',
      status: 200,
      latency: 214 + (key.id % 30),
    },
  ]
}
