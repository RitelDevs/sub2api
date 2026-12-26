// The error details dialog can open a ticket without leaving the usage page.
export default {
  title: "網站工單",
  bannedNotice:
    "你無法提問或回覆，仍可查看工單。如需協助，請透過其他渠道聯絡。",
  tempBannedNotice: "因多次違規，提問和回覆將於 {time} 恢復。你仍可查看工單。",
  form: {
    title: "開始提問",
    category: "分類",
    categoryPlaceholder: "選擇分類",
    subject: "問題",
    subjectPlaceholder: "用一句話概括問題",
    body: "詳細情況",
    bodyPlaceholder: "甚麼時候發生？看到了甚麼錯誤訊息？",
    secretWarning: "不要在工單裏填寫 API Key 原文、密碼或驗證碼。",
    counter: "{count}/{max}",
    submit: "提交工單",
    submitting: "提交中…",
    openCount: "未關閉 {count} / {max}",
    openLimitReached: "已達 {max} 張上限，請先關閉已解決的工單。",
    created: "工單已提交",
  },
  attachments: {
    add: "新增圖片",
    limits: "最多 {max} 張，每張 {size}",
    paste: "可貼上或拖放",
    hint: "支援點選、Ctrl+V 貼上或拖放。每則訊息最多 {max} 張，單張不超過 {size}",
    uploading: "上傳中",
    failed: "上傳失敗",
    remove: "刪除這張圖片",
    loading: "載入中",
    typeOnly: "只能新增 PNG、JPEG、GIF 或 WebP 圖片",
    tooLarge: "圖片太大了，單張不能超過 {size}",
    tooMany: "每則訊息最多附 {max} 張圖片",
  },
  errors: {
    SUPPORT_TICKET_DISABLED: "網站工單沒有開啟",
    SUPPORT_TICKET_ATTACHMENT_NOT_FOUND: "圖片不存在或已被刪除",
    SUPPORT_TICKET_ATTACHMENT_TYPE_INVALID:
      "只能上傳 PNG、JPEG、GIF 或 WebP 圖片",
    SUPPORT_TICKET_ATTACHMENT_TOO_LARGE: "圖片太大了，單張不能超過 {max_mb}MB",
    SUPPORT_TICKET_ATTACHMENT_TOO_MANY: "每則訊息最多附 {max} 張圖片",
    SUPPORT_TICKET_ATTACHMENT_INVALID: "有一張圖片已失效，請刪除後再加入",
    SUPPORT_TICKET_ATTACHMENT_BOUND: "已發送的圖片不能刪除",
    SUPPORT_TICKET_ATTACHMENT_QUOTA: "圖片上傳太頻繁或用量已達上限，請稍後再試",
    SUPPORT_TICKET_ATTACHMENT_UNAVAILABLE: "此伺服器暫時無法上傳圖片",
    SUPPORT_TICKET_NOT_FOUND: "工單不存在或已被刪除",
    SUPPORT_TICKET_CLOSED: "工單已關閉，請先重新打開",
    SUPPORT_TICKET_NOT_CLOSED: "只有已關閉的工單可以重新打開",
    SUPPORT_TICKET_TOO_MANY_OPEN:
      "未關閉的工單最多 {max} 張，請先關閉已解決的工單",
    SUPPORT_TICKET_TOO_FAST: "發送太快了，1 分鐘內最多發 {max} 條訊息",
    SUPPORT_TICKET_DAILY_LIMIT: "24 小時內最多提交 {max} 張工單",
    SUPPORT_TICKET_FULL: "這張工單的訊息已達 {max} 條上限，請提交新的工單",
    SUPPORT_TICKET_TITLE_REQUIRED: "請填寫標題",
    SUPPORT_TICKET_TITLE_TOO_LONG:
      "內容過長，請精簡後重新提交（上限 {max} 字元）",
    SUPPORT_TICKET_BODY_REQUIRED: "請填寫內容",
    SUPPORT_TICKET_BODY_TOO_LONG:
      "內容過長，請精簡後重新提交（上限 {max} 字元）",
    SUPPORT_TICKET_TOO_MANY_PENDING:
      "您已連續發送多條訊息，請等待管理員回覆後再補充",
    SUPPORT_TICKET_TEMP_BANNED:
      "因多次違規，您暫時無法提交工單，將於 {temp_banned_until} 自動恢復",
    SUPPORT_TICKET_CATEGORY_INVALID: "請選擇分類",
    SUPPORT_TICKET_STATUS_INVALID: "狀態不正確",
    SUPPORT_TICKET_BANNED:
      "您的工單提交權限已被停用，如有問題請透過其他渠道聯絡我們",
    SUPPORT_TICKET_ACCOUNT_TOO_NEW:
      "帳號註冊滿 {min_account_age_days} 天後可提交工單",
    SUPPORT_TICKET_RECHARGE_TOO_LOW:
      "累計充值滿 {min_total_recharge} 元後可提交工單，目前累計 {total_recharged} 元",
    SUPPORT_TICKET_USER_NOT_FOUND: "用戶不存在",
    SUPPORT_TICKET_AI_REVIEW_NOT_CONFIGURED:
      "AI 預審未開啟或尚未完成設定（系統設定 → 功能 → 網站工單）",
  },
  actionFailed: "操作失敗",
};
