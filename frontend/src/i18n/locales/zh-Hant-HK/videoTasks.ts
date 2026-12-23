import navigation from './navigation'

export default {
  description: '查看和下載影片生成結果',
  allKeys: '全部密鑰',
  allStatuses: '全部狀態',
  keyID: '內部 ID',
  title: navigation.videoTasks.title, taskID: '任務 ID', model: '模型', status: '狀態', apiKey: 'API Key', unnamedKey: '未命名 Key',
  createdAfter: '開始時間', createdBefore: '結束時間', search: '搜索', reset: '重置', refresh: '刷新', details: '任務詳情', copy: '復制 ID', unknown: '未知', empty: '沒有影片任務', loading: '讀取中…', retry: '重試',
  invalidDates: '結束時間要晚於開始時間。', readError: '未能讀取任務，請重試。',
  statusUnavailable: '暫時讀不到最新狀態，顯示的是上次結果。',
  pollingPaused: '已暫停自動重新整理。',
  endpoint: '調用端點', resolution: '輸出分辨率', requestedResolution: '請求分辨率',
  videoDuration: '視訊時長', requestedDuration: '請求時長', generationDuration: '總生成耗時', createdAt: '建立時間',
  precharged: '已預扣', review: '待核對', settling: '結算中', released: '已釋放', pending: '退款中', refunded: '已退款', holdAmount: '預扣金額', refundAmount: '退款金額',
  actualCost: '實際錢包扣費', settlement: '結算狀態', settled: '已結算', refund: '退款狀態', refreshStatus: '重新整理狀態', noMedia: '尚未有可播放的影片。',
  output: '輸出 {number}', preview: '加載預覽', download: '下載', retryMedia: '重試讀取視訊',
  mediaError: '影片尚未就緒或已過期。重試只會重新讀取，不會重新生成。',
  statuses: { submitted: '已提交', queued: '排隊中', in_progress: '生成中', completed: '已完成', failed: '失敗', cancelled: '已取消', unknown: '未知' },
  columns: { task_id: '任務', model: '模型', status: '狀態', api_key_name: 'API Key', created_at: '建立時間', generation_duration_ms: '生成耗時', actual_cost: '實際扣費' }
}
