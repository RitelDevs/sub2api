import navigation from './navigation'

export default {
  description: '查看和下载视频生成结果',
  allKeys: '全部密钥',
  allStatuses: '全部状态',
  keyID: '内部 ID',
  title: navigation.videoTasks.title, taskID: '任务 ID', model: '模型', status: '状态', apiKey: 'API Key', unnamedKey: '未命名 Key',
  createdAfter: '开始时间', createdBefore: '结束时间', search: '搜索', reset: '重置', refresh: '刷新', details: '任务详情', copy: '复制 ID', unknown: '未知', empty: '没有视频任务', loading: '读取中…', retry: '重试',
  invalidDates: '结束时间要晚于开始时间。', readError: '没能读取任务，请重试。',
  statusUnavailable: '暂时读不到最新状态，显示的是上次结果。',
  pollingPaused: '已暂停自动刷新。',
  endpoint: '调用端点', resolution: '输出分辨率', requestedResolution: '请求分辨率',
  videoDuration: '视频时长', requestedDuration: '请求时长', generationDuration: '总生成耗时', createdAt: '创建时间',
  precharged: '已预扣', review: '待核对', settling: '结算中', released: '已释放', pending: '退款中', refunded: '已退款', holdAmount: '预扣金额', refundAmount: '退款金额',
  actualCost: '实际钱包扣费', settlement: '结算状态', settled: '已结算', refund: '退款状态', refreshStatus: '刷新状态', noMedia: '还没有可播放的视频。',
  output: '输出 {number}', preview: '加载预览', download: '下载', retryMedia: '重试读取视频',
  mediaError: '视频还没就绪或已过期。重试只会重新读取，不会重新生成。',
  statuses: { submitted: '已提交', queued: '排队中', in_progress: '生成中', completed: '已完成', failed: '失败', cancelled: '已取消', unknown: '未知' },
  columns: { task_id: '任务', model: '模型', status: '状态', api_key_name: 'API Key', created_at: '创建时间', generation_duration_ms: '生成耗时', actual_cost: '实际扣费' }
}
