// 这些面板挂载时会请求独立接口。局部表单用例不依赖它们的读写结果。
export const independentEditorStubs = {
  RouterLink: true,
  AccountAntiDistillationSettings: true,
  OpenAIAuthConnections: true,
  SIWCAccountSettings: true,
  UpstreamCostGuardCard: true
} as const
