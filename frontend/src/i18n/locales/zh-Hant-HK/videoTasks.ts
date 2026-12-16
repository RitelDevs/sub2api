import navigation from './navigation'

export default {
  keyID: '內部 ID',
  title: navigation.videoTasks.title, description: '查看視訊請求的進度，并逐項播放、下載生成結果。',
  historyHint: '僅記錄任務歷史啟用后接受的任務。更早的任務及未提供的字段可能缺失。',
  taskID: '任務 ID', taskIDHint: '精確匹配面板任務 ID', model: '模型', status: '狀態', apiKey: 'API Key', all: '全部', unnamedKey: '未命名 Key',
  createdAfter: '建立起始時間（含）', createdBefore: '建立結束時間（不含）', timezone: '日期顯示和篩選使用 {zone} 時區。',
  search: '搜索', reset: '重置', refresh: '刷新', details: '任務詳情', copy: '復制 ID', copied: '已復制任務 ID',
  unknown: '未知', empty: '沒有符合篩選條件的視訊任務。', loading: '讀取中…', retry: '重試讀取',
  invalidDates: '請輸入有效日期范圍，結束時間應晚于起始時間。', readError: '無法讀取任務，請重試。',
  statusUnavailable: '最新狀態暫時無法讀取，當前顯示上次已知狀態，請稍后重試讀取。',
  pollingHint: '頁面可見時，未完成任務每 10 秒刷新一次；自動刷新在 10 分鐘后暫停。',
  pollingPaused: '自動刷新已暫停，點擊“刷新”可繼續讀取任務狀態。',
  endpoint: '調用端點', resolution: '輸出分辨率', requestedResolution: '請求分辨率',
  videoDuration: '視訊時長', requestedDuration: '請求時長', generationDuration: '總生成耗時', createdAt: '建立時間',
  durationHint: '缺少可信的上游生成計時證據時，總生成耗時顯示未知。首次查詢到狀態的時間和視訊本身的時長都不能用于推算生成耗時。',
  precharged: '已預扣', review: '待核對', settling: '結算中', released: '已釋放', pending: '退款中', refunded: '已退款', holdAmount: '預扣金額', refundAmount: '退款金額',
  actualCost: '實際錢包扣費', settlement: '結算狀態', settled: '已結算', refund: '退款狀態', prompt: '提示詞脫敏摘要',
  costHint: '僅顯示有憑據的實際錢包扣費。訂閱或配額用量、缺少扣款憑據的費用保持未知，任務失敗不代表已退款。',
  refreshStatus: '讀取最新狀態', noMedia: '暫無可讀取的視訊輸出。任務狀態為完成并不代表文件已可播放。',
  output: '輸出 {number}', preview: '加載預覽', download: '下載此輸出', retryMedia: '重試讀取視訊',
  mediaHint: '加載此輸出后即可播放或下載，單個視訊最大 64 MiB。',
  mediaError: '視訊可能尚未就緒、已過期、格式不支援或讀取失敗。可重試讀取，不會重新生成視訊。',
  statuses: { submitted: '已提交', queued: '排隊中', in_progress: '生成中', completed: '已完成', failed: '失敗', cancelled: '已取消', unknown: '未知' },
  columns: { task_id: '任務 ID', model: '模型', status: '狀態', api_key_name: 'API Key', prompt_summary: '脫敏提示詞', output_count: '輸出數量', created_at: '建立時間', generation_duration_ms: '生成耗時', actual_cost: '實際扣費', actions: '操作' }
}
