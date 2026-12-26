export default {
  title: "用量 API",
  intro: "按時間段拉取當前 API Key 的逐條用量和扣費，用於自動對帳。",
  auth: "將 API Key 寫入環境變量 SUB2API_KEY。請求頭支持 Authorization: Bearer sk-...、x-api-key 或 x-goog-api-key。",
  parameters: "查詢參數",
  name: "參數",
  description: "說明",
  params: {
    start_time:
      "必填，包含起點。支持整數 Unix 秒或帶 Z 或時區偏移的 RFC3339 時間，小數秒最多 9 位。",
    end_time:
      "必填，不含終點。終點須晚於 start_time，未來終點先截到當前時間，再校驗有效跨度是否超過 7 天。窗口全在未來時返回空頁，起止時間相同。回應時間統一為 UTC。",
    limit: "每頁 1 到 1000 條，預設 500 條。",
    cursor:
      "首頁省略。下一頁使用上頁的 next_cursor，沿用同一把 Key、同一格式和時間段。結果按 created_at 和 id 升序排列。",
    format: "json（預設）或 csv。",
  },
  examples: {
    curl: "拉取上一個完整小時",
    json: "JSON 回應",
    csv: "下載一頁 CSV",
    python: "用 Python 3 每小時導入",
  },
  csvHelp:
    "每頁為帶 BOM 的 UTF-8 CSV，英文列名和順序與面板導出一致。首頁根據權限確定上游回應模型和快取命中率兩列，後續頁沿用該佈局。權限收緊時返回 HTTP 409，請丟棄本輪已下載的部分，從首頁重讀。請求頭 Accept-Language: zh 可切換中文計費模式。X-Has-More 為 true 時，使用 X-Next-Cursor 繼續請求。合併時只保留一行表頭。需要 id 和 request_id 時使用 JSON。",
  pythonHelp:
    "設定 SUB2API_KEY，使用同一 SQLite 文件，定時在每小時第 10 分鐘運行。首次拉取上一個完整 UTC 小時，以後從本站、本 Key 上次完整導入的終點向前重疊 2 小時，自動按最多 7 天分段補齊並按 id 去重。SUB2API_USAGE_OVERLAP_HOURS 可調整重疊小時數，SUB2API_USAGE_START（Unix 秒）可指定首次起點。SUB2API_USAGE_URL 應指向最終 HTTPS 地址，遇到重定向會停止導入。",
  matchTitle: "關聯自己的請求",
  match:
    "同時儲存網關回應頭 X-Sub2api-Usage-Id 和 X-Request-Id，任一值與 request_id 相同即可對帳。普通 HTTP 生成請求（含 Claude、Gemini 和 Antigravity）使用前者，其值為 client: 加 X-Client-Request-ID。OpenAI HTTP 因 cyber_policy 失敗但寫入用量行時，使用 X-Request-Id 或本地請求 ID。異步生圖儲存提交時的回應頭，每次輪詢有獨立的 ID。",
  exceptions:
    "Responses WebSocket 各輪（含 HTTP 經 WebSocket 橋轉發）優先使用上游回應 ID，Live 使用通話哈希。批量圖片、獨立網頁搜索、Gemini 顯式快取費用、Grok 音頻和實時會話、異步視頻使用各自的操作、會話或任務 ID。區域資金計量使用帳本事件 ID。回應提供任務或輪次標識時請一並儲存。",
  reconcileTitle: "每小時對帳",
  availability:
    "查詢免費。每把 Key 每分鐘最多 60 次，同一用戶所有 Key 合計每分鐘最多 120 次，翻頁也計次。HTTP 429 會說明觸發了哪一層限流，請按 Retry-After 指定的秒數等待。",
  regional:
    "啟用區域鑒權快照的節點返回 HTTP 503，錯誤碼為 REGIONAL_USAGE_RECORDS_UNAVAILABLE。僅啟用區域調度預覽的節點返回通用 HTTP 503。這兩種情況請使用主站地址查詢。沿用主庫鑒權的區域資金模式可以正常查詢。",
  delays:
    "普通請求在轉發完成後準備用量行時設定 created_at。長流式請求可能落入下一小時。隊列積壓和計費恢復會延遲入庫，Live 會話按開始時間歸檔。",
  overlap:
    "翻頁期間才入庫、排序位置早於當前游標的記錄，本輪後續頁會跳過。補拉時用同一窗口從首頁重讀，省略 cursor，按 id 去重。積壓恢復後，補拉所有受影響的小時，包括超出日常重疊範圍的部分。",
  settlement:
    "這裡只返回已寫入的用量行。普通失敗或未計量且無用量行的請求不會出現。已記錄的免費會話或部分策略拒絕可以是零費用。total_cost 為標準價，actual_cost 為記錄的實際計費金額。簡易模式可只記用量。常規退款和錢包結算憑證單獨記錄，已入庫的該行金額保持原值。",
  retention:
    "歷史範圍取決於管理員設定的請求日誌保留天數。已清理的記錄查不到，長期對帳請保留本地副本。",
};
