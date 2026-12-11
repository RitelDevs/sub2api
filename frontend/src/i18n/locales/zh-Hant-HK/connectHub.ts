export default {
  install: '安裝用戶端', officialDocs: '官方安裝說明', launch: '設定後，在專案目錄的新終端機啟動：',
  title: '接入中心', description: '選擇用戶端和現有 Key，查看對應設定，或匯入本機 CC Switch。',
  chooseClient: '1 · 選擇用戶端', chooseKey: '2 · 選擇 API Key', configure: '3 · 設定用戶端',
  clients: { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini CLI', ccswitch: 'CC Switch' },
  clientHints: { claude: '終端機編程助手', codex: '終端機與編輯器', gemini: '終端機編程助手', ccswitch: '本機設定管理' },
  createKey: '建立 Key', search: '搜尋 Key 名稱', searchButton: '搜尋', loading: '正在載入 Key 與接入設定…',
  loadError: '暫時無法載入接入資訊，請重試。', retry: '重試', empty: '找不到 Key。可建立新 Key，或調整搜尋條件。',
  keyLabel: 'API Key', selectKey: '請選擇可用 Key', noGroup: '未綁定分組', unavailable: '目前用戶端無法使用',
  previous: '上一頁', next: '下一頁', page: '第 {page} / {pages} 頁',
  compatibility: '停用、到期、額度耗盡、未綁定分組或協定不相符的 Key 無法設定。用戶端列表依據 Key 主分組能力；模型可用性仍以該 Key 實際授權為準。',
  manageKeys: '管理 Key、分組與額度', group: '主分組 / 協定',
  multiGroup: '此 Key 綁定多個分組。範例按主分組協定產生，實際調度與模型權限由伺服器決定。',
  importClient: '匯入的用戶端類型', importConsent: '點擊匯入將把此 Key 和接入位址交給本機 CC Switch，請僅在受信任裝置上操作。',
  import: '匯入 CC Switch', importHelp: '瀏覽器無法確認是否成功開啟。若沒有回應，請確認已安裝 CC Switch、允許開啟應用程式，或使用下方手動設定。',
  manual: '查看手動設定', selectHint: '先選擇相容的可用 Key。沒有相符項目時，請到 Key 管理頁檢查分組或建立 Key。',
  secretHint: '設定內容包含密鑰，請勿截圖分享。接入中心不會傳送模型測試請求。'
}
