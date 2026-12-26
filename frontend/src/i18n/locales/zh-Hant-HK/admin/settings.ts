import ipRisk from "./ipRisk";

export default {
  settings: {
    siteTheme: {
      title: "網站主題",
      description: "自訂網站外觀",
      preview: "預覽",
      previewText: "適合日常運維的清晰工作區。",
      previewButton: "主要操作",
      previewBadge: "新功能",
      modeHint: "預設模式會套用給新訪客。",
      reset: "重設",
      retry: "重試",
      saved: "主題已儲存",
    },

    ipRisk,
    title: "系統設定",
    description: "管理註冊、電郵驗證、預設值和 SMTP 設定",
    jumpTo: "跳至設定項目",
    fastPolicyUnavailable:
      "未收到 Fast / Flex 規則。請重新整理頁面後再試，其他設定仍可儲存。",
    taskGroups: {
      keys: { title: "密鑰與路由", hint: "多群組、品質評分與工作階段黏性" },
      protocols: {
        title: "協定與圖片",
        hint: "Excel BPS、Prism 瀏覽器橋接與圖片限額",
      },
      records: { title: "請求與風控", hint: "請求擷取、風險攔截與錯誤記錄" },
      visibility: { title: "渠道與模型", hint: "渠道監控、公開狀態與模型廣場" },
      services: { title: "網站與計費", hint: "維運選單、外掛、工單與計費方式" },
      rewards: {
        title: "推廣與回贈",
        hint: "註冊獎勵、儲值回贈與用戶專屬費率",
      },
      identity: {
        title: "註冊與帳戶保護",
        hint: "電郵驗證、登入限制、雙重驗證與通行密鑰",
      },
      network: { title: "存取控制", hint: "來源 IP、請求速率與人機驗證" },
      signin: {
        title: "第三方登入",
        hint: "GitHub、Google、微信、釘釘、QQ、LinuxDo 及 OIDC",
      },
      admin: { title: "管理密鑰", hint: "管理員 API 存取權限與舊密鑰輪換" },
      route: {
        title: "流量調度",
        hint: "帳戶選擇、調度權重與 Serverless 路由",
      },
      limits: {
        title: "冷卻與逾時",
        hint: "429 和 529 冷卻、串流請求與首包逾時",
      },
      policy: {
        title: "請求策略",
        hint: "請求修復、Beta 功能與 Fast / Flex 規則",
      },
      probes: {
        title: "上游用量與效能",
        hint: "倍率偵測、用量重新整理與效能統計",
      },
      clients: {
        title: "用戶端與結算",
        hint: "餘額合併、Claude Code、Codex 與指紋驗證",
      },
      forward: {
        title: "請求轉發",
        hint: "模型對應、提示詞、快取與用戶端版本",
      },
      bridge: {
        title: "搜尋與瀏覽器",
        hint: "搜尋供應商、配額與 Prism 瀏覽器橋接",
      },
      usage: {
        title: "用量記錄",
        hint: "錯誤請求、快取率與上游模型的可見範圍",
      },
    },
    tabs: {
      general: "通用設定",
      appearance: "外觀",
      agreement: "登入條款",
      features: "功能開關",
      security: "安全與認證",
      users: "用戶預設值",
      gateway: "網關服務",
      email: "電郵設定",
      backup: "數據備份",
      payment: "支付設定",
    },
    features: {
      apiKeyMultiGroup: {
        title: "API Key 多分組",
        description:
          "預設開啟。關閉後，新建和編輯 Key 只選擇主分組，網關只使用主分組。已有額外綁定會保留，重新開啟後恢復；歷史用量不變。",
        enabled: "允許 API Key 同時使用多個分組",
      },

      smartOpsSidebar: {
        title: "智能運維側邊欄",
        description:
          "選擇側邊欄中展示的智能運維入口。保存後對所有管理員生效；僅隱藏菜單，不會停止後台任務、修改功能配置或禁止直接訪問頁面。",
        showAll: "全部顯示",
        hideAll: "全部隱藏",
        count: "已選擇 {visible} / {total} 個入口",
        hint: "全部隱藏後，側邊欄將收起智能運維分組。請求採集等入口仍受原有功能啟用條件控制。",
      },
      excelBpsImages: {
        mode: "圖片傳輸方式",
        modeRelay: "臨時 HTTPS 中轉（預設）",
        modeNative: "BPS 原生附件上傳",
        nativeHint:
          "直接通過選中帳戶的 OAuth 和代理上傳至 BPS，無需公網圖片域名。上傳失敗會終止當前請求。",
        policyTitle: "圖片限額處理策略",
        policyOff: "保持現狀",
        policyAuto: "自動壓縮歷史",
        policyWarn: "預警攔截並預留壓縮空間",
        policyWarning: "剩餘多少張時預警",
        policyReserve: "壓縮預留圖片數",
        policyHint:
          "自動模式：歷史圖片與本次新增圖片合計超限時，先壓縮舊歷史再繼續；單次新增圖片自身超限則拒絕。後續通過會話摘要校驗銜接壓縮後的上下文，僅向 BPS 轉發有效歷史；用戶端仍可能上傳舊圖片，原始請求體大小限制仍有效。連續 16 次自動壓縮或會話狀態過期後可能需要手動 compact。預警模式：臨近上限首次攔截，重試可繼續至普通請求上限。自動壓縮會產生額外 Token 用量。",
        policyMarginsHint:
          "要求：預留量 < 預警餘量 < 總上限。預設剩餘 8 張時預警、預留 3 張；總上限 20、請求含 12 張時，用戶看到還可新增 5 張。用戶錯誤提示不展示預留量。",
        nativeRetentionHint:
          "支持 PNG、JPEG、GIF 和 WebP；單張 20 MiB，每請求最多 {maxImages} 張、合計 32 MiB。本機不落盤，僅快取附件 ID（每進程最多 512 條，30 分鐘到期）。快取按帳戶、憑據、API Key 和會話隔離；沒有會話標識時不跨請求複用。圖片上傳至上游後的儲存期限由上游決定。",
        title: "Excel / BPS 圖片支持",
        description:
          "為 base64 圖片和工具截圖選擇臨時 HTTPS 中轉或 BPS 原生附件上傳。",
        enabled: "啟用圖片支持",
        enabledHint:
          "儲存後立即生效, 無需重啟服務. 關閉後停止轉換並禁止訪問臨時圖片.",
        baseUrl: "公網 HTTPS 訪問地址",
        baseUrlHint:
          "填寫可從公網訪問當前服務的 HTTPS 域名, 不要附加 /v1 或其他路徑. 帳戶仍需開啟 Excel / BPS 協議.",
        bodyLimit: "請求體上限 (MiB)",
        budget: "共享資源預算 (MiB)",
        maxRequests: "最大在途請求數",
        budgetHint:
          "共享預算至少為請求體上限的 8 倍. 實際預算取此值與在途上限 × 8 MiB 的較大值; 512 槽對應至少 4096 MiB 預算, 不等於實際內存佔用. 預設在途 128、預算 1024 MiB, 範圍 1–{requests}，儲存後立即生效。大請求還受 server.max_request_body_size、gateway.max_body_size 和反向代理限制；提高設定不會預分配資源，請按伺服器內存與磁盤容量配置。",
        requestLimitsTitle: "請求接入限制",
        imageLimitsTitle: "圖片轉換與暫存限制",
        limitRange: "範圍：1–{max}",
        invalidLimits:
          "圖片限制須為所示範圍內的整數。每請求圖片總大小不能小於單張上限；暫存容量和圖片數須能容納一次請求。",
        maxImageMiB: "單張圖片上限 (MiB)",
        maxImages: "每請求圖片數上限",
        maxTotalMiB: "每請求圖片總大小 (MiB)",
        storageMiB: "進程暫存容量 (MiB)",
        storageEntries: "進程暫存圖片數",
        ttlMinutes: "連結有效期 (分鐘)",
        retentionHint:
          "支持 PNG、JPEG、GIF 和 WebP，單張仍受 64 百萬像素保護。圖片數量和總大小統計整份請求中的內嵌圖片（含歷史訊息、工具截圖和重複項），大小按解碼後計算。儲存後新轉換立即使用新限制；連結有效期從最後一次提交起算，已有連結在再次提交前保留原到期時間。降低暫存上限不會刪除有效圖片，佔用超限時拒絕新增轉換。連結持有者可在有效期內讀取。",
        capacityHint:
          "請求接入限制只作用於轉發給已開啟 Excel / BPS 協議的 OAuth 帳戶的 Responses HTTP 請求, 其他帳戶處理的請求 (包括純文本) 不受影響. 大請求可用併發更低; 超額時先切換其他帳戶, 仍無可用帳戶時返回 503, 不在內存中排隊. 提高預算會增加內存壓力.",
        invalidBaseUrl:
          "請填寫有效的 HTTPS 訪問地址, 不包含路徑, 帳戶密碼, 查詢參數或片段.",
        invalidCapacity:
          "請求體上限須為 1–{bodyMiB} MiB，共享預算為 {minBudgetMiB}–{budgetMiB} MiB 且至少為請求體的 8 倍，在途請求數為 1–{requests}。",
      },
      channelMonitor: {
        title: "渠道監控",
        description:
          "啟用後在 V1 主動探測、V2 被動用量監控、V3 組件狀態頁中三選一。關閉後所有模式的後台任務均停止，用戶端入口隱藏。",
        configureLink: "前往 渠道管理 > 渠道監控 配置監控項",
        enabled: "啟用渠道監控",
        enabledHint:
          "關閉後 V1 調度器與真實請求統計（V2、V3 共用）均停止；已有配置與歷史保留。",
        mode: "監控模式",
        modeHint:
          "預設 V1（主動探測）。同一時間只能啟用一種實現；也可以在「渠道監控」頁面頂部直接切換。",
        modeV2: "V2 被動監控",
        modeV1: "V1 主動探測",
        modeV3: "V3 組件狀態頁",
        modeV2Hint:
          "需主動選擇：基於真實網關流量聚合健康指標，不向上游發送探活請求；啟用期間 V1 探測停止。",
        modeV1Hint:
          "預設模式：按配置的渠道監控項定時發起上游健康檢查（產生探測流量）。",
        modeV3Hint:
          "按分類和組件展示狀態條，狀態來自本站真實用戶請求的統計（和 V2 同一份數據，不額外發請求）；啟用期間 V1 探測停止，V2 頁面對用戶隱藏。組件在「渠道監控」頁面配置。",
        defaultInterval: "預設檢測間隔（秒）",
        defaultIntervalHint:
          "僅 V1 模式使用：新建渠道監控時表單的預設值，可被單個渠道覆蓋。範圍 15 – 3600 秒。",
        hideThroughput: "對用戶隱藏吞吐速率（RPM / TPM）",
        hideThroughputHint:
          "開啟後，用戶端渠道監控頁面與用戶 API 不返回 RPM/TPM，避免用「速率 × 時間窗」反推集羣規模。管理員仍可見完整指標；錯誤率、延遲、快取率照常展示。",
        showQuota: "向用戶展示渠道用量/餘額",
        showQuotaHint:
          "開啟後，配額模式的渠道監控會在用戶端渠道狀態頁展示關聯帳戶的用量滾動窗口/餘額。預設關閉；管理員始終可見。",
        hideUserRanking: "對用戶隱藏用戶排行",
        hideUserRankingHint:
          "開啟後，用戶端渠道監控 V2 不再顯示「用戶排行」頁，用戶 API 也不返回排行數據。管理員仍可查看。",
      },
      availableChannels: {
        title: "可用渠道",
        description:
          "向已登入用戶展示他們能訪問的渠道、模型和定價聚合視圖。預設關閉。",
        configureLink: "前往 渠道管理 > 渠道定價 配置模型價格",
        enabled: "啟用可用渠道",
        enabledHint: "關閉後用戶端側邊欄入口隱藏，接口返回空數組。",
      },
      pelicanShowcase: {
        title: "鵜鶘測智展示",
        movedHint:
          "展示開關、保留規則和按分組的定時測試都移到了「智能運維 → 鵜鶘測智」。",
        movedLink: "前往鵜鶘測智",
      },
      siteBillingMode: {
        title: "站點類型",
        description: "決定用戶端提供哪些購買方式。預設「充值 & 訂閱」。",
        label: "購買方式",
        options: {
          rechargeAndSubscription: "充值 & 訂閱",
          rechargeOnly: "僅充值",
          subscriptionOnly: "僅訂閱",
        },
        hints: {
          rechargeAndSubscription: "用戶端同時提供餘額充值與訂閱套餐。",
          rechargeOnly:
            "用戶端隱藏「我的訂閱」、購買頁訂閱套餐、頂欄訂閱進度與用量頁「計費類型」篩選，直接訪問「我的訂閱」會跳回儀表盤；管理端側邊欄同時隱藏「訂閱管理」入口（頁面仍可通過地址訪問）。已有訂閱的計費與兌換碼發放的訂閱不受影響。",
          subscriptionOnly:
            "用戶端購買頁只保留訂閱套餐，側邊欄入口顯示為「訂閱」，餘額充值下單會被拒絕；兌換碼、返利等餘額入帳不受影響。",
        },
      },
      publicTransit: {
        title: "公開資料出口",
        description: "開放標準公開快照接口，並可選開放可視化頁面。",
        configureLink: "打開公開資料頁面",
        previewLink: "在後台預覽",
        apiEnabled: "公開資料接口",
        apiEnabledHint:
          "公開目錄中的分組名稱、模型、價格、快取命中和可用性。啟用前請檢查公開名稱。",
        pageEnabled: "公開資料頁面",
        pageEnabledHint: "開放 /public/transit 給訪客訪問。",
      },
      modelPlaza: {
        title: "模型廣場",
        description: "展示可用模型和價格，支援按分組或按模型瀏覽。預設關閉。",
        enabled: "啟用模型廣場",
        enabledHint: "開啟後頂欄顯示入口，頁面可通過 /model-plaza 獨立訪問。",
        mode: "模型廣場版本",
        modeV1: "V1 分組價目表",
        modeV2: "V2 模型比價",
        modeV1Hint: "預設按分組列出可用模型和價格。",
        modeV2Hint: "按模型瀏覽，點開模型可比較不同分組的實付價。",
        performance: "展示分組性能",
        performanceHint:
          "僅在模型廣場 V2 生效。開啟後，訪客可查看該模型在可見分組中最近 24 小時的成功率、平均首字延遲和平均響應耗時。允許匿名訪問時，未登入訪客也能查看。權限由模型廣場獨立控制，僅使用渠道監控 V2/V3 的被動統計，不會發起主動探測。",
        requireAuth: "需要登入才可訪問",
        requireAuthHint:
          "開啟後未登入訪問將跳轉登入頁；關閉則公開可見，匿名訪客僅展示非專屬分組。",
        currencyHelp:
          "以下僅控制廣場展示。預認按 1 站內額度 = 1 USD 展示，適用於原有美元價卡；請按本站經營口徑設定，不會改變儲值或計費。",
        customerCurrency: "客戶折後價幣種",
        officialCurrency: "官方參考價預設幣種",
        walletValue: "1 站內額度的參考價值",
        walletCurrency: "額度參考價值幣種",
        overrides: "官方參考價幣種覆蓋",
        overridesHelp:
          "模型規則優先於平台規則，其餘使用預設幣種。平台 ID 和模型 ID 完整匹配，忽略大小寫；不預設地區或供應商名單。",
        scope: "匹配範圍",
        platform: "平台",
        model: "模型",
        target: "平台或模型 ID",
        ruleCurrency: "參考價幣種",
        addRule: "添加覆蓋規則",
        invalidRules: "請填寫完整且不重複的平台或模型 ID。",
        displayExchangeRate: "廣場美元／人民幣展示匯率",
        displayExchangeRateHint:
          "1 USD 對應的 CNY，預認 7.00。固定參考值，僅供廣場幣種切換；不修改儲值、訂閱、渠道價或扣費。",
        priceDescription: "價格說明（Markdown）",
        priceDescriptionHint:
          "展示在模型廣場頁面頂部，可用於說明計費規則、匯率、優惠活動等。",
      },
      supportTickets: {
        title: "網站工單",
        description:
          "用戶在網站上提交問題，管理員在後台回覆。支援圖片附件，有新訊息時菜單上顯示紅點，不發電郵。",
        enabled: "啟用網站工單",
        enabledHint:
          "關閉後用戶和管理員的菜單都會隱藏，已有的工單會保留，重新打開後還在。",
        openPage: "打開工單管理",
        categories: "工單分類",
        categoriesHint:
          "用戶提交時從這裏選。全部刪掉表示不分類。最多 {max} 個，每個不超過 {length} 個字。",
        categoryPlaceholder: "分類名稱",
        addCategory: "添加分類",
        removeCategory: "刪除分類",
        maxOpen: "每個用戶最多同時開着的工單數",
        maxOpenHint: "1–{max} 張，已關閉的不算。",
        minAccountAgeDays: "新建工單最低註冊時間（天）",
        minAccountAgeDaysHint:
          "註冊未滿該天數的新用戶不能新建工單（已有工單的回覆不受影響）。預設 7，填 0 關閉。",
        minTotalRecharge: "新建工單最低累計充值（元）",
        minTotalRechargeHint:
          "按用戶歷史累計充值總額計算，未達到不能新建工單（已有工單的回覆不受影響）。預設 500，填 0 關閉。",
        maxMessageChars: "單條內容長度上限（字元）",
        maxMessageCharsHint:
          "標題與正文共用，建單和回覆都驗證。預設 10000，填 0 恢復預設。",
        maxPendingUserMessages: "未回覆連發上限（條）",
        maxPendingUserMessagesHint:
          "自管理員最後一次回覆以來，用戶在同一工單內可連發的條數；管理員回覆後歸零。預設 5，填 0 關閉。",
        violationLimit: "懲罰觸發攔截次數",
        violationWindowHours: "攔截統計時段（小時）",
        tempBanHours: "一階臨時禁發時間（小時）",
        punishmentHint:
          "每次因內容過長或連續發送超出上限而被攔截，記 1 次。統計時段內達到觸發次數，第一階段暫停提交工單，第二階段永久禁止提交，直至管理員解除限制。觸發次數填 0 可停用分級限制。統計時段預設為 24 小時，暫停提交時間預設為 24 小時，填 0 可恢復預設值。",
        attachmentMaxSize: "單張圖片大小上限（MB）",
        attachmentMaxSizeHint: "1–{max} MB，只接受 PNG、JPEG、GIF、WebP。",
        attachmentMaxPerMessage: "每則訊息最多圖片數",
        attachmentMaxPerMessageHint: "1–{max} 張，工單和回覆都算。",
        notice: "提交頁說明",
        noticePlaceholder: "例如：工作時間 9:00–21:00，一般 2 小時內回覆",
        noticeHint: "顯示在用戶提交工單的表單上方，可以不填，最多 {max} 字。",
        aiReview: "AI 預審",
        aiReviewHint:
          "新工單提交後，用站內分組的模型異步做一次文本分析（摘要、緊急度、真實度、相關性、注入風險），結果只給管理員看，不影響用戶提交工單。",
        aiReviewEnabled: "啟用 AI 預審",
        aiReviewGroup: "預審分組",
        aiReviewGroupPlaceholder: "選擇分組",
        aiReviewModel: "預審模型",
        aiReviewModelPlaceholder: "選擇模型",
        aiReviewModelHint:
          "模型清單來自所選分組的可用模型；呼叫走站內分組路由，不需要額外的 API Key。",
      },
      pluginManagement: {
        title: "插件管理",
        description:
          "控制管理員側邊欄是否顯示插件管理入口。此開關不控制插件運行狀態。",
        enabled: "顯示插件管理菜單",
        enabledHint:
          "關閉後僅隱藏側邊欄菜單；已載入或正在運行的插件不會因此停止。",
      },
      riskControl: {
        title: "風控中心",
        description: "啟用內容審計菜單和全端點請求審核入口。預設關閉。",
        configureLink: "前往 風控中心 配置內容審計",
        enabled: "啟用風控中心",
        enabledHint: "關閉後管理員側邊欄入口隱藏，網關內容審計不會執行。",
        cyberSessionBlock: "cyber 會話自動屏蔽",
        cyberSessionBlockHint:
          "開啟後，被上游網絡安全策略（cyber_policy / Claude Safeguard）攔截的工作階段將在 TTL 內被本地屏蔽。缺少工作階段 ID 時，會用可見請求內容的指紋匹配完全相同的重試；其它請求不受影響。不根據 IP、用戶端類型、快取 key 或歷史長度推斷封鎖。",
        riskControlUserAllowlist: "風控白名單",
        riskControlUserAllowlistHint:
          "輸入任意電郵關鍵詞進行模糊搜索。 白名單中的用戶不會觸發封號或本地屏蔽，但仍然無法突破上游攔截。該功能通常用於可信的下游中轉站。",
        cyberSessionBlockTTL: "屏蔽時長(秒)",
        cyberSessionIdentityStrict: "嚴格要求明確會話身份",
        cyberSessionIdentityStrictHint:
          "高風險選項，預設關閉。開啟後，缺少、非法或衝突的會話身份會在選擇帳戶和請求上游前被拒絕。WebSocket 後續輪次可繼承本連接首次確認的身份，但顯式切換身份會關閉連接。請先確認所有用戶端都穩定傳遞 thread_id 或 session_id。",
      },
      affiliate: {
        title: "邀請返利",
        description:
          "老用戶邀請新用戶註冊，新用戶充值後老用戶按比例獲得返利額度。預設關閉。",
        agentReseller: "啟用代理商消費分潤",
        enabled: "啟用邀請返利",
        enabledHint:
          "關閉後新儲值不再產生返利，已有返利額度仍可轉入餘額。代理商消費分潤獨立控制，仍可使用代理商邀請連結。",
        adminRechargeRebate: "管理員充值參與返利",
        adminRechargeRebateHint:
          "開啟後，通過“用戶管理 > 充值”增加的餘額會產生邀請返利；設定餘額和扣款不參與返利。",
        rebateRate: "全局返利比例",
        rebateRateHint:
          "充值後返給邀請人的預設比例（0-100%，例如填寫 10 表示返利 10%）。",
        signupBonus: "邀請註冊贈送站內餘額",
        signupBonusHint:
          "通過有效邀請碼註冊的新用戶可一次性獲贈站內餘額，贈送額度不產生充值返利。0 = 不贈送，最高 1000 站內額度。",
        firstRechargeBonus: "邀請人首充獎勵（站內餘額）",
        firstRechargeBonusHint:
          "受邀用戶首筆餘額充值達標後，向邀請人餘額一次性贈送，在原有比例返傭之外額外發放。0 = 關閉；最高 1,000。贈金不計返傭，既有充值不補發。",
        firstRechargeMinAmount: "首充最低金額（充值本金）",
        firstRechargeMinAmountHint:
          "首筆在線餘額充值或餘額兌換碼面額須達到此金額，不計充值贈送額度。多筆不累計，首筆不足則後續不補。管理員加餘額、訂閱購買不計入。0 = 任意正額首充。",
        firstRechargeAmountInvalid: "首充獎勵和最低金額必須為有效的非負金額。",
        freezeHours: "返利凍結期（小時）",
        freezeHoursDesc: "新產生的返利將在凍結期內無法提現。0 = 不凍結。",
        durationDays: "返利有效期（天）",
        durationDaysDesc:
          "被邀請用戶註冊後多少天內的充值產生返利。0 = 永久有效。",
        perInviteeCap: "單人返利上限",
        perInviteeCapDesc: "每個被邀請用戶最多產生的返利總額。0 = 無上限。",
        agentResellerHint:
          "與邀請充值返傭獨立。代理商可調整已授權分組的客戶售價，餘額消費分潤由管理員登記結算。",
        customUsers: {
          title: "專屬用戶配置",
          description:
            "為指定用戶設定專屬邀請碼或專屬返利比例。僅展示已設定過專屬配置的用戶。",
          addButton: "添加專屬用戶",
          searchPlaceholder: "搜索電郵或用戶名",
          batchButton: "批量設定比例（已選 {count}）",
          empty: "暫無專屬配置用戶",
          customBadge: "自定義",
          useGlobal: "沿用全局",
          resetTitle: "重置該用戶的專屬配置",
          resetMessage:
            "確認將 {email} 的專屬配置全部重置為預設？\n• 專屬返利比例將清除（沿用全局）\n• 邀請碼將重新生成為系統隨機碼（已分發的舊邀請連結將失效）",
          totalLabel: "共 {total} 條",
          col: {
            email: "電郵",
            username: "用戶名",
            code: "邀請碼",
            rate: "專屬比例",
            actions: "操作",
          },
        },
        modal: {
          addTitle: "添加專屬用戶",
          editTitle: "編輯專屬配置",
          userLabel: "用戶",
          userPlaceholder: "搜索電郵或用戶名",
          changeUser: "更換用戶",
          codeLabel: "專屬邀請碼（可選）",
          codePlaceholder: "例如 VIP2026",
          codeHint:
            "4-32 位，僅支持大寫字母、數字、下劃線、連字符；留空表示不修改；輸入將自動轉大寫。",
          rateLabel: "專屬返利比例（可選）",
          ratePlaceholder: "例如 30",
          rateHint: "0-100%；留空（編輯模式下）表示清除專屬比例並沿用全局。",
          errorBadRate: "請輸入 0-100 之間的比例",
          errorEmpty: "至少填寫一項：專屬邀請碼或專屬返利比例",
        },
        batchModal: {
          title: "批量設定專屬比例（已選 {count} 個用戶）",
          hint: "為所選用戶統一設定專屬返利比例。",
          placeholder: "例如 30",
          clearHint: "留空提交將清除所選用戶的專屬比例。",
        },
      },
    },
    emailTabDisabledTitle: "電郵驗證未啟用",
    emailTabDisabledHint:
      "請在「安全與認證」選項卡中啟用電郵驗證後，再配置 SMTP 設定。",
    registration: {
      title: "註冊設定",
      description: "控制用戶註冊和驗證",
      enableRegistration: "開放註冊",
      enableRegistrationHint: "允許新用戶註冊",
      emailVerification: "電郵驗證",
      emailVerificationHint: "新用戶註冊時需要驗證電郵",
      emailSuffixWhitelist: "電郵域名白名單",
      emailSuffixWhitelistHint:
        "僅允許使用指定域名的電郵註冊帳戶；留空則不限制（例如 {'@'}qq.com, {'@'}gmail.com, *.edu.cn）",
      emailSuffixWhitelistPlaceholder: "{'@'}example.com, *.edu.cn",
      emailSuffixWhitelistInputHint:
        "留空則不限制。使用 *.edu.cn 可匹配 edu.cn 及其子域名。",
      emailAliasBlock: "屏蔽郵箱別名注冊",
      emailAliasBlockHint:
        "默認開啟：拒絕 Gmail/Googlemail 用戶名中帶點號、郵箱中帶 +標簽、域名末尾帶點號的地址注冊（含第三方新用戶注冊）。其他域名用戶名中的正常點號不受影響；已有帳號仍可登錄。關閉后仍會對同一郵箱的別名進行注冊去重。",
      emailDomainQuota: "非白名單域名限量註冊",
      emailDomainQuotaHint:
        "開啟後，白名單非空時，其他可註冊主域名各限註冊一個帳戶；關閉時非白名單域名直接拒絕註冊。白名單為空時本開關無效果",
      promoCode: "優惠碼",
      promoCodeHint: "允許用戶在註冊時使用優惠碼",
      invitationCode: "邀請碼註冊",
      invitationCodeHint: "開啟後，用戶註冊時需要填寫有效的邀請碼",
      passwordReset: "忘記密碼",
      passwordResetHint: "允許用戶通過電郵重置密碼",
      frontendUrl: "前端地址",
      frontendUrlPlaceholder: "https://example.com",
      frontendUrlHint: "用於生成電郵中的密碼重置連結，例如 https://example.com",
      totp: "雙因素認證 (2FA)",
      totpHint: "允許用戶使用 Google Authenticator 等應用進行二次驗證",
      totpKeyNotConfigured:
        "請先在環境變量中配置 TOTP_ENCRYPTION_KEY。使用命令 openssl rand -hex 32 生成密鑰。",
    },
    emailCodeProtection: {
      title: "電郵驗證碼濫用防護",
      description:
        "發信前統一檢查註冊、OAuth 補註冊、重設密碼、綁定電郵、通知電郵和 TOTP。預設關閉。開啟後仍保留 Turnstile 和原有的限流，普通通知電郵不受影響。",
      windowHint:
        "所有入口合併計算每個 IP 和帳號的發送次數。一般驗證、重設密碼和 TOTP 各自計算電郵配額和冷卻時間，最長為 15 分鐘。OAuth 補註冊另按待註冊的工作階段限制。若帳號使用的電郵地址數目超出上限，只會暫停發送驗證碼。",
      window_minutes: "統計時段（分鐘）",
      cooldown_seconds: "同一電郵地址的冷卻時間（秒）",
      ip_max: "每個 IP 的驗證碼發送次數上限",
      ip_distinct_max: "每個 IP 可傳送驗證碼的電郵地址數目上限",
      user_max: "每個帳號的驗證碼發送次數上限",
      user_distinct_max: "每個帳號可傳送驗證碼的電郵地址數目上限",
      email_max: "每個電郵地址的驗證碼發送次數上限（按用途計算）",
      user_block_minutes: "帳號暫停發送驗證碼時間（分鐘）",
      shared_per_minute: "全站共用額度（次／分鐘）",
      reserve_per_minute: "每種用途預留額度（次／分鐘）",
      reserveHint:
        "共用額度用完後，註冊與 OAuth 共用一份預留，重設密碼、綁定電郵、通知電郵和 TOTP 各有一份。全站每分鐘最多放行 {total} 次。",
      warning:
        "共用出口和電郵別名可能共用額度，請檢查可信代理。Redis 指令碼異常時沿用共用記錄並收緊限制，無法安全儲存驗證碼時會暫停發送。",
      conflict: "其他管理員已更新電郵驗證碼防護。請重新整理頁面後重新修改。",
      invalid: "請將“{field}”設為 {min} 到 {max} 之間的整數。",
    },
    security: {
      loginRateLimit: "登入限流",
      registrationIPLimit: "同 IP 注冊數量限制",
      registrationIPLimitHint:
        "默認開啟，同一 IP 最多注冊 2 個帳號（含郵箱和第三方登錄注冊）。共享網絡可能導致正常用戶受限。關閉僅取消此數量限制，不影響驗證碼、郵箱驗證、請求限流和登錄防護；保存后立即生效。已有計數不會清空，關閉期間不累計，重新開啟后繼續使用保留的計數。",
      loginRateLimitHint:
        "預設開啟。限制登入請求頻率，15 分鐘內驗證失敗 10 次後封禁 IP 1 小時。關閉後，密碼、二次驗證、Passkey 及第三方綁定登入將跳過頻率限制和 IP 封禁；儲存後立即生效，對管理員和普通用戶均有效。已有封禁在重新開啟後仍按原有效期生效。",
      passkey: "Passkey 登入",
      passkeyHint: "當依賴方配置有效時，允許無密碼登入及用戶自行管理 Passkey。",
      passkeyConfigured: "WebAuthn 依賴方配置有效。",
      passkeyNotConfigured:
        "請先配置有效的 RP ID 與允許的 HTTPS 來源，再啟用 Passkey 登入。",
      passkeyRPID: "RP ID",
      passkeyOrigins: "允許的 HTTPS 來源",
      passkeyValueNotConfigured: "未配置",
      passkeyDeploymentHint:
        "請由伺服器運維在部署配置中將 webauthn.enabled 設為 true，填寫 webauthn.rp_id（僅域名）與 webauthn.rp_origins（完整 HTTPS 來源），然後重啟服務。",
      stepUp: "敏感操作二次驗證 (step-up 2FA)",
      stepUpHint:
        "開啟後，帳戶/代理導出、備份建立與下載、S3 配置修改、提升管理員等敏感操作需要先完成 TOTP 二次驗證（15 分鐘內有效）。開啟前需本人已啟用 2FA；關閉該開關本身也需要二次驗證。",
      stepUpEnableRequiresTotp:
        "開啟敏感操作二次驗證前，請先在個人資料中為當前帳戶啟用 2FA (TOTP)。",
      sessionBinding: "會話 IP/UA 綁定",
      sessionBindingHint:
        "將登入會話與用戶端 IP 和 User-Agent 綁定，任一變化即強制該會話失效並需重新登入（提升被盜憑證的利用門檻）。",
      auditRetention: "操作日誌保留天數",
      auditRetentionHint:
        "超過該天數的操作日誌將被自動清理；填 0 表示永久保留（僅支持手動清空）。",
    },
    panelRateLimit: {
      title: "面板接口限流",
      description:
        "限制面板 API 的請求頻率，防止高頻刷接口（如用量統計、儀表盤查詢）打爆數據庫",
      proxySafeNote:
        "登入後的接口按「用戶帳戶」維度計數，與來源 IP 無關——反向代理、NAT 共享出口等場景不會被誤攔截；公開接口按真實用戶端 IP 計數，迴環與內網地址（反代內部轉發地址）會自動跳過。",
      enabled: "啟用面板接口限流",
      enabledHint:
        "對登入後的面板接口按帳戶限流；超出閾值返回 429，窗口重置後自動恢復。",
      userRpm: "每帳戶請求上限",
      userRpmHint:
        "單個帳戶每分鐘允許的面板 API 請求總數，正常頁面操作遠達不到該閾值；0 表示不限制。",
      heavyRpm: "重查詢請求上限",
      heavyRpmHint:
        "單個帳戶每分鐘允許的用量/儀表盤等聚合統計查詢次數（這類請求對數據庫壓力最大）；0 表示不限制。",
      publicIpRpm: "公開接口每 IP 上限",
      publicIpRpmHint:
        "無需登入的公開接口（如站點公開設定）每個真實用戶端 IP 每分鐘的請求上限；0 表示不限制。",
      perMinute: "次/分鐘",
      exemptAdmin: "管理員豁免",
      exemptAdminHint:
        "開啟後管理員帳戶不受面板限流約束，避免批量運維操作被誤攔。",
      saved: "面板接口限流配置已儲存",
      saveFailed: "儲存面板接口限流配置失敗",
    },
    turnstile: {
      title: "Cloudflare Turnstile",
      description: "登入和註冊的機器人防護",
      enableTurnstile: "啟用 Turnstile",
      enableTurnstileHint: "需要 Cloudflare Turnstile 驗證",
      siteKey: "站點密鑰",
      secretKey: "私密密鑰",
      siteKeyHint: "從 Cloudflare Dashboard 獲取",
      cloudflareDashboard: "Cloudflare Dashboard",
      secretKeyHint: "服務端驗證密鑰（請保密）",
      secretKeyConfiguredHint: "密鑰已設定，留空以保留目前值。",
      loginExemptThreshold: "登入累計充值豁免閾值",
      loginExemptThresholdHint:
        "累計充值超過該金額的帳號登入時免 Turnstile 驗證（部分用戶網絡無法載入 Cloudflare 驗證元件時仍可登入）；0 表示關閉豁免，所有人照常驗證。",
    },
    captcha: {
      title: "人機驗證",
      description: "登入和註冊的機器人防護",
      enable: "啟用人機驗證",
      enableHint: "開啟後登入、註冊等入口需要通過人機驗證",
      provider: "驗證服務商",
      providerTurnstile: "Cloudflare Turnstile",
      providerTencent: "騰訊天御驗證碼",
      providerAliyun: "阿里雲驗證碼 2.0",
    },
    tencentCaptcha: {
      title: "騰訊天御驗證碼",
      description: "為登入、註冊及第三方登入建立帳戶流程提供滑動驗證碼保護",
      enable: "啟用騰訊天御驗證碼",
      enableHint: "啟用後將在所有原 Turnstile 場景使用騰訊滑動驗證碼",
      keepExisting: "留空以保留當前值",
      configured: "已配置，留空不會覆蓋。",
      required: "啟用前必須填寫此項。",
      mutualExclusion:
        "騰訊天御驗證碼與 Cloudflare Turnstile、阿里雲驗證碼互斥，開啟其中一個會自動關閉其它。",
      region: "服務站點",
      regionCn: "中國站",
      regionIntl: "國際站",
      regionHint:
        "決定前端載入的 SDK 腳本與服務端校驗接入點，需與 CaptchaAppId 所屬站點一致；國際站請在 tencentcloud.com 控制枱建立驗證",
      appCredentialsTitle: "驗證碼應用密鑰",
      appCredentialsHint:
        "CaptchaAppId 與 AppSecretKey 來自驗證碼控制枱的驗證管理頁面。",
      cloudCredentialsTitle: "雲 API 調用密鑰",
      cloudCredentialsHint:
        "SecretId 與 SecretKey 用於服務端調用 DescribeCaptchaResult 接口。",
      appId: "CaptchaAppId",
      appSecretKey: "AppSecretKey",
      cloudSecretId: "騰訊雲 SecretId",
      cloudSecretKey: "騰訊雲 SecretKey",
      camPermissionHint:
        "推薦建立 CAM 子用戶並授予 QcloudCaptchaFullAccess，避免使用主帳戶永久密鑰。",
      aidEncryptedHint:
        "當前版本暫不支持 aidEncrypted，請先不要在驗證碼控制枱開啟 CaptchaAppId 強制校驗。",
      openCaptchaConsole: "打開驗證碼控制枱",
      createCloudKeys: "建立 SecretId / SecretKey",
      openWebDocs: "查看 Web 接入文檔",
    },
    aliyunCaptcha: {
      accessKeyId: "AccessKey ID",
      accessKeyIdHint:
        "用於服務端驗證的阿里雲 AccessKey ID，建議使用僅含驗證碼權限的 RAM 子帳戶",
      accessKeySecret: "AccessKey Secret",
      accessKeySecretHint: "服務端驗證密鑰（請保密）",
      accessKeySecretConfiguredHint: "密鑰已配置，留空以保留當前值。",
      sceneId: "場景 ID",
      sceneIdHint:
        "在阿里雲驗證碼控制枱建立驗證場景後獲取；驗證方式（無痕/滑塊/拼圖）在控制枱按場景配置",
      prefix: "身份標（prefix）",
      prefixHint: "在控制枱概覽頁實例基本資訊中獲取",
      region: "服務地域",
      regionCn: "中國內地",
      regionSgp: "新加坡",
      regionHint:
        "決定前端腳本接入區域與服務端接入點，需與阿里雲驗證碼實例所屬地域一致",
    },
    apiKeyAcl: {
      title: "API Key IP 訪問控制",
      description:
        "控制 API Key 白/黑名單、操作審計日誌與會話 IP/UA 綁定使用哪個用戶端 IP 判斷",
      trustForwardedIp: "信任反代傳遞的用戶端 IP",
      trustForwardedIpHint:
        "為保證升級兼容預設開啟。開啟後 CF-Connecting-IP、X-Real-IP 或 X-Forwarded-For 會直接接管用戶端 IP 解析並覆蓋 server.trusted_proxies；關閉後嚴格使用 server.trusted_proxies 配置的 Gin 可信代理鏈。僅在源站無法被直接訪問時開啟接管模式。切換會改變現有會話的 IP 指紋。",
      forwardedClientIpHeaders: "自定義用戶端 IP 請求頭",
      forwardedClientIpHeadersHint:
        "添加 CDN 或反代請求頭名稱，解析時優先於內置請求頭。",
      forwardedClientIpHeadersPlaceholder: "X-Client-IP",
      forwardedClientIpHeadersRiskHint:
        "源站可被直接訪問時，這些原始請求頭可被偽造；請先限制源站訪問再信任它們。",
      forwardedClientIpHeaderInvalid: "請輸入有效的 HTTP 請求頭名稱。",
      forwardedClientIpHeadersLimit:
        "自定義用戶端 IP 請求頭最多允許 {max} 個。",
      removeForwardedClientIpHeader: "移除 {header}",
    },
    linuxdo: {
      title: "LinuxDo Connect 登入",
      description: "配置 LinuxDo Connect OAuth，用於 Sub2API 用戶登入",
      enable: "啟用 LinuxDo 登入",
      enableHint: "在登入/註冊頁面顯示 LinuxDo 登入入口",
      clientId: "Client ID",
      clientIdPlaceholder: "例如：hprJ5pC3...",
      clientIdHint: "從 Connect.Linux.Do 後台獲取",
      clientSecret: "Client Secret",
      clientSecretPlaceholder: "********",
      clientSecretHint: "用於後端交換 token（請保密）",
      clientSecretConfiguredPlaceholder: "********",
      clientSecretConfiguredHint: "密鑰已配置，留空以保留當前值。",
      redirectUrl: "回調地址（Redirect URL）",
      redirectUrlPlaceholder:
        "https://your-domain.com/api/v1/auth/oauth/linuxdo/callback",
      redirectUrlHint:
        "需與 Connect.Linux.Do 中配置的回調地址一致（必須是 http(s) 完整 URL）",
      quickSetCopy: "使用當前站點生成並複製",
      redirectUrlSetAndCopied: "已使用當前站點生成回調地址並複製到剪貼板",
    },
    qqConnect: {
      title: "QQ 互聯",
      description:
        "設定騰訊 QQ 互聯網站登入與帳戶綁定。首次註冊需驗證電郵；關閉註冊時僅允許綁定已有帳號。",
      searchKeywords:
        "QQ 登入 騰訊 QQ 互聯 AppID AppKey 應用程式 ID 應用程式密鑰 回調位址",
      enable: "啟用 QQ 登入",
      appId: "應用程式 ID（App ID）",
      appKey: "應用程式密鑰（App Key）",
      appKeyConfigured: "已配置",
      appKeyHint: "留空以保留現有應用程式密鑰。",
      redirectUrl: "回調位址",
      redirectUrlHint: "請在 QQ 互聯中登記此回調地址：{url}",
    },
    dingtalk: {
      title: "釘釘登入",
      description: "配置釘釘 OAuth，用於 Sub2API 用戶登入",
      enable: "啟用釘釘登入-企業內部應用",
      enableHint: "在登入/註冊頁面顯示釘釘登入入口",
      clientId: "Client ID（AppKey）",
      clientIdPlaceholder: "例如：dingxxxxxxxxxxxxxxxx",
      clientIdHint: "從釘釘開放平台應用詳情頁獲取",
      clientSecret: "Client Secret（AppSecret）",
      clientSecretPlaceholder: "********",
      clientSecretHint: "用於後端交換 token（請保密）",
      clientSecretConfiguredPlaceholder: "********",
      clientSecretConfiguredHint: "密鑰已配置，留空以保留當前值。",
      redirectUrl: "回調地址（Redirect URL）",
      redirectUrlPlaceholder:
        "https://your-domain.com/api/v1/auth/oauth/dingtalk/callback",
      redirectUrlHint:
        "需與釘釘開放平台中配置的回調地址一致（必須是 http(s) 完整 URL）",
      corpPolicy: {
        label: "企業限制策略",
        hint: "控制哪些釘釘帳戶（企業）可以登入",
        none: "不限制（所有釘釘帳戶均可登入）",
        internalOnly: "僅本企業（Internal Only）",
      },
      bypassRegistration: "開放釘釘註冊",
      bypassRegistrationHint: "即使「開放註冊」關閉時也可以通過釘釘登入來註冊",
      syncDisplayName: "同步釘釘姓名",
      syncDisplayNameHint:
        "登入時將釘釘姓名寫入 username 字段（同時記錄到 dingtalk_name 屬性）",
      syncCorpEmail: "同步企業電郵",
      syncCorpEmailHint:
        "登入時將釘釘企業電郵寫入 dingtalk_email 屬性（不影響登入電郵）",
      syncCorpEmailPermissionHint:
        "需在釘釘開放平台 → 應用 → 權限管理中為本應用申請「電郵等個人資訊（fieldEmail）」權限，否則 OAPI 不會返回企業電郵字段",
      syncDept: "同步部門",
      syncDeptHint:
        "登入時將釘釘首個部門完整路徑寫入 dingtalk_department 屬性（每次登入實時拉取）",
      syncDeptPermissionHint:
        "需在釘釘開放平台 → 應用 → 權限管理中為本應用申請「通訊錄部門資訊讀權限（qyapi_get_department_list）」，否則無法遞歸出部門路徑",
      syncDisplayNameTarget: "屬性鍵",
      syncDisplayNameTargetHint:
        "預設 dingtalk_name / 釘釘姓名；儲存設定時按上述屬性鍵和顯示名稱自動建立用戶屬性（已存在則僅同步顯示名稱）",
      syncCorpEmailTarget: "屬性鍵",
      syncCorpEmailTargetHint:
        "預設 dingtalk_email / 釘釘企業電郵；儲存設定時按上述屬性鍵和顯示名稱自動建立用戶屬性（已存在則僅同步顯示名稱）",
      syncDeptTarget: "屬性鍵",
      syncDeptTargetHint:
        "預設 dingtalk_department / 釘釘部門；儲存設定時按上述屬性鍵和顯示名稱自動建立用戶屬性（已存在則僅同步顯示名稱）",
      syncAttrDisplayName: "顯示名稱",
    },
    oidc: {
      title: "OIDC 登入",
      description: "配置標準 OIDC Provider（例如 Keycloak）",
      enable: "啟用 OIDC 登入",
      enableHint: "在登入/註冊頁面顯示 OIDC 登入入口",
      providerName: "Provider 名稱",
      providerNamePlaceholder: "例如 Keycloak",
      clientId: "Client ID",
      clientIdPlaceholder: "OIDC client id",
      clientSecret: "Client Secret",
      clientSecretPlaceholder: "********",
      clientSecretHint: "用於後端交換 token（請保密）",
      clientSecretConfiguredPlaceholder: "********",
      clientSecretConfiguredHint: "密鑰已配置，留空以保留當前值。",
      issuerUrl: "Issuer URL",
      issuerUrlPlaceholder: "https://id.example.com/realms/main",
      discoveryUrl: "Discovery URL",
      discoveryUrlPlaceholder: "可選，留空將基於 issuer 自動推導",
      authorizeUrl: "Authorize URL",
      authorizeUrlPlaceholder: "可選，可通過 discovery 自動獲取",
      tokenUrl: "Token URL",
      tokenUrlPlaceholder: "可選，可通過 discovery 自動獲取",
      userinfoUrl: "UserInfo URL",
      userinfoUrlPlaceholder: "可選，可通過 discovery 自動獲取",
      jwksUrl: "JWKS URL",
      jwksUrlPlaceholder: "可選；啟用嚴格 ID Token 校驗時必填",
      scopes: "Scopes",
      scopesPlaceholder: "openid email profile",
      scopesHint: "必須包含 openid",
      redirectUrl: "後端回調地址（Redirect URL）",
      redirectUrlPlaceholder:
        "https://your-domain.com/api/v1/auth/oauth/oidc/callback",
      redirectUrlHint: "必須與 OIDC Provider 中配置的回調地址一致",
      quickSetCopy: "使用當前站點生成並複製",
      redirectUrlSetAndCopied: "已使用當前站點生成回調地址並複製到剪貼板",
      frontendRedirectUrl: "前端回調路徑",
      frontendRedirectUrlPlaceholder: "/auth/oidc/callback",
      frontendRedirectUrlHint: "後端回調完成後重定向到此前端路徑",
      tokenAuthMethod: "Token 鑑權方式",
      clockSkewSeconds: "時鐘偏移（秒）",
      allowedSigningAlgs: "允許的簽名算法",
      allowedSigningAlgsPlaceholder: "RS256,ES256,PS256",
      usePkce: "啟用 PKCE",
      validateIdToken: "校驗 ID Token",
      requireEmailVerified: "要求電郵已驗證",
      userinfoEmailPath: "UserInfo 電郵字段路徑",
      userinfoEmailPathPlaceholder: "例如 data.email",
      userinfoIdPath: "UserInfo ID 字段路徑",
      userinfoIdPathPlaceholder: "例如 data.id",
      userinfoUsernamePath: "UserInfo 用戶名字段路徑",
      userinfoUsernamePathPlaceholder: "例如 data.username",
    },
    defaults: {
      title: "用戶預設設定",
      description: "新用戶的預設值",
      defaultBalance: "預設餘額",
      defaultBalanceHint: "新用戶的初始餘額",
      affiliateRebateRate: "邀請返利比例",
      affiliateRebateRateHint:
        "充值後返給邀請人的比例（0-100%，例如填寫 10 表示返利 10%）",
      defaultConcurrency: "預設併發數",
      defaultConcurrencyHint: "新用戶的最大併發請求數",
      defaultUserRpmLimit: "預設用戶 RPM 限制",
      defaultUserRpmLimitHint:
        "新用戶預設每分鐘最大請求數，0 = 不限制；僅作用於新用戶建立時初始化",
      defaultSubscriptions: "預設訂閱列表",
      defaultSubscriptionsHint: "新用戶建立或註冊時自動分配這些訂閱",
      addDefaultSubscription: "添加預設訂閱",
      defaultSubscriptionsEmpty: "未配置預設訂閱。新用戶不會自動獲得訂閱套餐。",
      defaultSubscriptionsDuplicate:
        "預設訂閱存在重複分組：{groupId}。每個分組只能出現一次。",
      subscriptionGroup: "訂閱分組",
      subscriptionValidityDays: "有效期（天）",
      defaultPlatformQuotas: "預設平台限額（註冊時分配）",
      defaultPlatformQuotasHint:
        "新用戶註冊時自動獲得這裏配置的限額；已有用戶不受影響。留空 = 該平台該窗口不限制。",
      platformQuotaNotice: "月限額為 30 天滾動窗口，非自然月",
    },
    platformQuota: {
      platform: "平台",
      daily: "日限額 (USD)",
      weekly: "周限額 (USD)",
      monthly: "月限額 (USD, 30天滾動)",
      placeholder: "不限",
    },
    balanceMergeSettlement: {
      title: "餘額合併結算",
      description:
        "個人錢包的普通按 Token 計費用量可分批扣款。各節點約每 5 秒讀取一次後台設定，首次修改前使用 config.yaml。",
      enabled: "啟用合併結算",
      enabledHint: "關閉後，新請求會逐筆扣費，後台繼續清算現有帳單。",
      userIds: "用戶 ID（選填）",
      userIdsPlaceholder: "留空表示所有用戶",
      userIdsHint:
        "啟用時，留空即適用於所有用戶；填寫 ID 則只適用於名單內的用戶。多個 ID 請用逗號或空格分隔。",
      invalidUserIds:
        "請輸入正整數 ID，並用逗號或空格分隔；如要套用至所有用戶，請留空。",
    },
    claudeCode: {
      title: "Claude Code 設定",
      description: "控制 Claude Code 用戶端訪問要求",
      minVersion: "最低版本號",
      minVersionPlaceholder: "例如 2.1.63",
      minVersionHint:
        "拒絕低於此版本的 Claude Code 用戶端請求（semver 格式）。留空則不檢查版本。",
      maxVersion: "最高版本號",
      maxVersionPlaceholder: "例如 2.5.0",
      maxVersionHint:
        "拒絕高於此版本的 Claude Code 用戶端請求（semver 格式）。留空則不限制最高版本。",
    },
    scheduling: {
      title: "網關調度設定",
      description: "控制 API Key 的調度行為",
      allowUngroupedKey: "允許未分組 Key 調度",
      allowUngroupedKeyHint:
        "關閉後，未分配到任何分組的 API Key 將無法發起請求（返回 403）。建議保持關閉以確保所有 Key 都歸屬明確的分組。",
      accountSchedulingThresholdsTitle: "平台帳戶自動停調閾值",
      accountSchedulingThresholdsDescription:
        "當帳戶當前原生用量窗口（OpenAI Codex/Anthropic 會話，或 Grok 請求/Token 利用率）達到該百分比時，Sub2API 會臨時將其移出調度，直到窗口重置。填 100 表示禁用。",
      accountSchedulingThresholdsGlobalHint:
        "系統級預設值，作用於該平台全部帳戶。可在帳戶編輯頁對單個帳戶覆蓋。",
      accountSchedulingThresholdsDisabledHint:
        "100 表示禁用該平台自動停調；1–99 表示達到該利用率後暫停調度。",
      accountSchedulingThresholdsRangeHint:
        "整數 1–100（百分比）。僅 OpenAI / Anthropic / Grok。",
    },
    upstreamBillingProbe: {
      balanceRecoveryHint:
        "渠道 API Key 因餘額不足 403 停用後，下一次成功檢測到可用餘額會自動恢復。自動檢測需同時開啟全局和帳號開關；手動檢測也可恢復。人工關閉調度、其他錯誤或舊版已停用帳戶不會自動開啟。",
      title: "上游渠道聲明自動探測",
      description:
        "定期獲取 API Key 帳戶所連接上游 Sub2API 站點聲明的計費倍率與餘額；只有另行開啟“同步上游聲明倍率”的帳戶才會更新帳戶倍率。",
      enabled: "啟用全局自動探測",
      enabledHint:
        "開啟後，僅對帳戶自身已啟用自動檢測的帳戶執行定時探測；關閉後停止所有定時探測，手動探測不受影響。",
      intervalMinutes: "探測週期（分鐘）",
      intervalHint: "範圍 5–1440 分鐘。成功探測結果的有效期為兩個探測週期。",
      saved: "上游渠道聲明自動探測設定已儲存",
      saveFailed: "儲存上游渠道聲明自動探測設定失敗",
    },
    ollamaCloudUsage: {
      title: "Ollama Cloud 用量刷新",
      description:
        "在模型請求驅動下刷新帳戶在 Ollama 官方設定頁展示的用量；預設關閉。無新請求時不會自動抓取。",
      enabled: "啟用全局自動刷新",
      enabledHint:
        "僅刷新已儲存瀏覽器會話且帳戶自身也開啟自動刷新的帳戶；需有後續模型請求才會觸發。手動刷新不受影響。",
      intervalMinutes: "持續請求最長等待（分鐘）",
      intervalHint:
        "範圍 15–1440 分鐘。請求持續不斷導致 debounce 一直後移時，最晚在此時間強制刷新。",
      debounceMinutes: "請求安靜等待（分鐘）",
      debounceHint:
        "範圍 1–60 分鐘。最後一次模型請求安靜滿此時長後再抓取用量。",
      saved: "Ollama Cloud 用量刷新設定已儲存",
      saveFailed: "儲存 Ollama Cloud 用量刷新設定失敗",
    },
    opencodeGoUsage: {
      title: "OpenCode Go 用量刷新",
      description:
        "刷新上游 OpenCode Go 帳戶上報的用量窗口；預設關閉，僅對單獨開啟的帳戶生效。",
      enabled: "啟用全局自動刷新",
      enabledHint: "僅刷新帳戶自身也開啟自動刷新的帳戶。手動刷新不受影響。",
      intervalMinutes: "請求持續時的最長等待（分鐘）",
      intervalHint:
        "範圍 5–1440 分鐘。請求持續不斷導致 debounce 一直後移時，最晚在此時間強制刷新。",
      debounceMinutes: "請求安靜等待（分鐘）",
      debounceHint:
        "範圍 1–60 分鐘，且必須小於刷新間隔。最後一次模型請求安靜滿此時長後再抓取用量。",
      saved: "OpenCode Go 用量刷新設定已儲存",
      saveFailed: "儲存 OpenCode Go 用量刷新設定失敗",
    },
    gatewayForwarding: {
      omitEncryptedHistory400: "400 加密歷史有損恢復",
      omitEncryptedHistory400Hint:
        "默認關閉。原生 HTTP Responses 明確返回加密內容無效的 400、常規恢復未成功時，最多增加一次同帳戶恢復，且本次恢復不得超過第 3 次上游發送。省略當前可讀任務之前的舊密文，保留可讀文本和工具關係；被省略的上下文將丟失，不保證續接成功。支持 409 省略後的合格請求。當前加密任務、壓縮狀態、服務端會話指針、WebSocket、200 流內錯誤、已有輸出和交付不確定不適用。",

      omitEncryptedHistory409: "409 省略加密內容",
      omitEncryptedHistory409Hint:
        "默認關閉。HTTP Responses 和已確認當前輪尚未發送的 WebSocket 可基於現存可讀任務及已完成工具結果，自動選擇合格帳戶並在需要時建立新的上游會話；舊不可讀歷史可能丟失，無需確認或重開客戶端會話。發送前已知原帳戶受 429 限流時，可保留可讀任務繼續恢復，無需等待原帳戶限流解除。啟用後，成功交付的任務可在內部共享存儲保留最多 30 分鐘的可讀上下文，每個用戶/API Key 最多八條、合計 512 KiB，僅供同一任務恢復，不寫正文日誌。無可讀線索、交付未確認、存儲故障及 503 拒絕仍不恢復。不會自動重放已發送的生成或已完成工具，不能保證上游接受。",
      sameUserContinuation: "同一用戶跨 Key、跨分組續聊",
      sameUserContinuationHint:
        "預設關閉，需同時開啟「409 省略加密內容」。同一用戶在同一工作階段中切換 Key 或分組後，HTTP Responses 可核驗用戶端帶回的同模型、同任務工具搜尋記錄。僅對開啟後建立且仍有效的記錄生效，索引最長保留 30 分鐘。權限和計費按新 Key 和分組執行，部分加密上下文可能丟失。",
      title: "請求轉發行為",
      description: "控制請求轉發到上游 OAuth 帳戶時的行為",
      grokDefaultTextModel: "預設 Grok 文本模型",
      grokDefaultTextModelHint:
        "用於空模型值；僅在右側開關開啟時也用於其他用戶端模型命名空間。允許填寫自定義 Grok 模型 ID。",
      grokCrossClientMap: "映射其他用戶端模型到 Grok",
      grokCrossClientMapHint:
        "為兼容用戶端，預設開啟。GPT、Codex、o 系列和 Claude 模型 ID 會路由到左側預設 Grok 文本模型；關閉後必須使用 Grok 模型 ID。",
      grokDefaultBaseURLMode: "預設 Grok 上游",
      grokDefaultBaseURLModeHint:
        "僅用於 Grok 帳戶未配置顯式 base URL 的文本請求；媒體和語音仍使用官方 API 主機。",
      grokVideoSourceURL: "返回 Grok 視頻原始地址",
      grokVideoSourceURLHint:
        "開啟後，已完成的視頻狀態會額外返回 video.source_url（經校驗的 xAI 臨時媒體地址，可匿名下載），供可信下游直接轉存；video.url 仍是需要鑑權的本站代理地址。xAI 地址通常在一天內失效。關閉時不返回該字段，並移除上游帶來的同名字段。",
      grokBaseURLModeCLI: "CLI 聊天代理",
      grokBaseURLModeAPI: "公共 API",
      grokBaseURLModeUSEast1: "區域 API（us-east-1）",
      grokBaseURLModeUSWest2: "區域 API（us-west-2）",
      grokBaseURLModeEUWest1: "區域 API（eu-west-1）",
      openaiTTFTMode: "OpenAI Responses 首 token 統計口徑",
      openaiTTFTModeSemantic: "歷史兼容（語義事件）",
      openaiTTFTModeVisible: "真實可見輸出",
      openaiTTFTModeHint:
        "預設在收到 response.created、response.in_progress、推理增量或首個語義輸出時記錄 first_token_ms，以最早者為準；不代表用戶端已經看到文字。選擇真實可見輸出後，僅在首個非空文字、工具參數或圖片內容到達時記錄。",
      fingerprintUnification: "指紋統一化",
      fingerprintUnificationHint:
        "統一共享同一 OAuth 帳戶的用戶的 X-Stainless-* 請求頭。關閉後透傳用戶端原始請求頭。",
      metadataPassthrough: "Metadata 透傳",
      metadataPassthroughHint:
        "透傳用戶端原始 metadata.user_id，不進行重寫。可能提高上游快取命中率。",
      cchSigning: "CCH 簽名",
      cchSigningHint:
        "對轉發請求的 billing header 進行 CCH 哈希簽名。關閉時保留原始佔位符。",
      claudeOAuthSystemPromptInjection: "Claude OAuth System 注入",
      claudeOAuthSystemPromptInjectionHint:
        "為非 Claude Code 用戶端的 Claude OAuth 請求注入 Claude Code 形態的 system blocks。預設開啟。",
      claudeOAuthSystemPrompt: "Claude OAuth 擴展提示詞",
      claudeOAuthSystemPromptPlaceholder:
        "留空時使用內置 Claude Code 擴展提示詞。",
      claudeOAuthSystemPromptHint:
        "兼容舊配置：僅控制第三個注入的 system block。",
      claudeOAuthSystemPromptBlocks: "Claude OAuth System Blocks",
      claudeOAuthSystemPromptBlocksHint:
        "每個 block 會儲存為帶 enabled、type、text、可選 cache_control 的 JSON。{'{'}billing_header{'}'} 會按請求動態生成；Claude Code 身份提示詞和擴展提示詞可直接編輯，也可用預設恢復預設值。",
      systemBlockTitle: "System Block {index}",
      systemBlockPreset: "預設",
      systemBlockPresetBilling: "Billing Header",
      systemBlockPresetIdentity: "Claude Code 身份提示詞",
      systemBlockPresetExpansion: "Claude Code 擴展提示詞",
      systemBlockPresetCustom: "自定義",
      systemBlockType: "類型",
      systemBlockTypeText: "文本",
      systemBlockText: "內容",
      systemBlockCacheControl: "Cache Control",
      systemBlockHide: "隱藏 block 詳情",
      systemBlockShow: "展示 block 詳情",
      addSystemBlock: "添加 block",
      resetSystemBlocks: "恢復預設",
      cacheTTL5m: "5 分鐘",
      cacheTTL1h: "1 小時",
      anthropicCacheTTL1hInjection: "Anthropic 快取 TTL 注入",
      anthropicCacheTTL1hInjectionHint:
        "開啟後，對 Anthropic OAuth/Setup Token 請求體中已有的 ephemeral 緩存塊強制寫入 1h，Claude Code 壓縮請求除外，寫入 5m；響應 usage 默認按 5m 回寫計費，帳號級 TTL 計費設置優先。",
      rewriteMessageCacheControl: "改寫訊息快取斷點",
      rewriteMessageCacheControlHint:
        "預設關閉，保留用戶端在 messages 內容塊中的 cache_control。開啟後會清除用戶端斷點並注入代理斷點，適合不自行管理快取策略的用戶端。",
      clientDatelineNormalization: "用戶端 dateline 歸一化",
      clientDatelineNormalizationHint:
        '預設開啟。將 Anthropic OAuth/Setup Token 請求體中 "Today\'s date is …" 語句裏的撇號與日期分隔符還原為 ASCII 撇號 + 短橫線 (2026-07-01) 的規範形態，抹除某些用戶端在檢測到非官方 base URL 時注入的隱寫指紋位。僅作用於 system prompt 與 <system-reminder> 塊內，API Key 帳戶不受影響。',
      antigravityUserAgentVersion: "Antigravity UA 版本",
      antigravityUserAgentVersionPlaceholder: "1.23.2",
      antigravityUserAgentVersionHint:
        "留空時使用 ANTIGRAVITY_USER_AGENT_VERSION 或內置預設值 1.23.2；填寫後後台設定優先。",
      openaiCodexUserAgent: "OpenAI Codex UA",
      openaiCodexUserAgentPlaceholder:
        "codex_cli_rs/0.146.1 (Ubuntu 22.4.0; x86_64) WindowsTerminal",
      openaiCodexUserAgentHint:
        "出站統一使用的完整 Codex User-Agent，用於自訂 OS / 架構 / 終端指紋。留空則按下方版本號組成標準 codex_cli_rs 形式（建議）。填寫後首段和尾部的版本號仍會被下方版本號同步覆蓋，避免這條 UA 停留在填寫時的舊版本——上游會根據用戶端身分和版本進行風控分層，過時或非官方形式可能傳回 server_is_overloaded。",
      openaiCodexClientVersion: "Codex 用戶端版本號",
      openaiCodexClientVersionPlaceholder: "留空則跟隨自動同步",
      openaiCodexClientVersionHint:
        "網關對上游聲明的 Codex 用戶端版本號，User-Agent 與 version 頭同源使用。留空表示使用自動同步到的官方最新穩定版；填寫後固定為該版本，不再跟隨同步。",
      openaiCodexVersionAutoSync: "自動同步 Codex 版本號",
      openaiCodexVersionAutoSyncHint:
        "每 6 小時從官方倉庫獲取最新穩定版用戶端版本號，無需為了跟版本而升級本服務。關閉後僅使用上方手填版本或內置版本。",
      openaiCodexVersionSyncedValue: "當前同步到：{version}",
      claudeCodeClientVersion: "Claude Code 用戶端版本號",
      claudeCodeClientVersionHint:
        "網關偽裝為官方 Claude Code CLI 時對上游聲明的用戶端版本號。留空表示使用自動同步到的官方最新版本；填寫後固定為該版本，不再跟隨同步。僅在手填值和同步值均不可用時，才回退到環境變量 SUB2API_CLAUDE_CLI_VERSION 或內置版本。",
      claudeCodeVersionAutoSync: "自動同步 Claude Code 版本號",
      claudeCodeVersionAutoSyncHint:
        "每小時從官方發佈渠道獲取最新版本的 Claude Code 用戶端版本號，無需為了跟版本而升級本服務。關閉後停止獲取新版本，已同步的版本仍可使用；上方手填版本始終優先。",
      claudeCodeVersionSyncedValue: "當前同步到：{version}",
      codexHardeningTitle: "Codex 設定",
      requestTimezoneEnabled: "請求時區綁定",
      requestTimezoneEnabledDesc:
        "未配置時保持關閉，保留已有帳戶手動時區；按請求出口 IP 自動識別需單獨選擇。開啟後替換已有環境上下文、網頁搜索時區及受支持的時區請求頭。保留日期和普通對話；關閉後不改寫。此功能不保證改善模型表現。",
      requestTimezoneMode: "時區來源",
      requestTimezoneManual: "手動：使用帳戶配置",
      requestTimezoneAuto: "自動：跟隨出口 IP",
      requestTimezoneModeDesc:
        "手動模式預設 Asia/Singapore；自動模式經請求出口識別 IP 時區，切換代理後重新識別，失敗時保留原文。保留日期和普通對話，不保證改善模型表現。",
      codexTicketEnabled: "自動打票",
      codexTicketEnabledDesc:
        "控制後台自動採票和業務請求中的票據注入。手動採票在本頁單獨發起。",
      codexTicketFailClosed: "無票時暫停目標模型",
      codexTicketFailClosedDesc:
        "預設關閉。關閉時，票據缺失、過期或未通過校驗隻影響注入，帳戶仍可正常調度；開啟後，無有效票據的目標模型帳戶會暫停調度。",
      codexTicketModels: "打票模型",
      codexTicketModelsDesc:
        "只對勾選的模型打票和注入；取消勾選後該模型按原鏈路轉發。",
      codexTicketHarvestProxy: "採票出口",
      codexTicketHarvestProxyDesc:
        "選擇採票使用的出口，儲存後後續探針生效。已入庫票據繼續使用各自綁定的出口。靜態代理留空表示保留已儲存的地址。",
      codexTicketHarvestProxyPlaceholder:
        "http://user:pass{'@'}proxy.example.com:1080",
      codexTicketHarvestProxyConfigured:
        "已配置（密碼已隱藏）。要更換請整段粘貼新的代理 URL。",
      codexTicketProxyMode: "打票出口類型",
      codexTicketProxyModeMihomo: "Mihomo/VPN 內核",
      codexTicketProxyModeStatic: "靜態住宅代理",
      codexTicketProxyModeIPPool: "IP 管理代理池",
      codexTicketProxyIPPoolHint:
        "使用「IP 管理」裏全部啟用且未過期的代理輪換打票，某個出口失敗會換下一個；每張門票記住出票時的出口，後續對話固定走同一出口。代理增刪或啟停約 15 秒內生效。並行多路採集仍需 Mihomo 內核。",
      codexTicketProxyMihomoEndpoint: "內核本地出口",
      codexTicketProxyMihomoSelected:
        "已選擇 Mihomo，請點擊“儲存採票出口”後生效。",
      codexClientRestrictionTitle: "Codex 用戶端限制",
      codexHardeningDesc:
        "僅對已開啟「僅允許 Codex 官方用戶端」的 OpenAI OAuth 帳戶生效（全局）。在 User-Agent/Originator 之外，用版本區間、引擎指紋門與黑/白名單鞏固判定。",
      minCodexVersion: "最低 Codex 版本",
      minCodexVersionPlaceholder: "例如 0.142.0",
      maxCodexVersion: "最高 Codex 版本",
      maxCodexVersionPlaceholder: "例如 0.200.0",
      codexVersionHint:
        "僅對官方用戶端生效，校驗其版本是否落在 [最低, 最高] 區間。留空表示該側不限制。",
      codexFingerprintSignals: "Codex 引擎指紋信號",
      codexFingerprintSignalsDesc:
        "定義引擎指紋信號：勾「必須」的信號需全部命中（AND），每條 / 分隔的變體取或（OR）；一條都不勾即不校驗。預設只勾 x-codex- 前綴。類型：頭精確 / 頭前綴 / body 路徑。",
      codexFpTypeHeaderExact: "頭精確",
      codexFpTypeHeaderPrefix: "頭前綴",
      codexFpTypeBodyPath: "body 路徑",
      codexFpMatchPlaceholder:
        "匹配，變體用 / 分隔（如 session-id / session_id 或 x-codex-）",
      codexFpRequired: "必須",
      codexFingerprintNoRequiredWarn:
        "未勾選任何「必須」信號——引擎指紋門當前不生效，等於放行所有通過身份/版本的候選。如需啟用校驗，請至少勾選一條信號。",
      codexAllowAppServer: "Codex app-server",
      codexAllowAppServerDesc:
        "放行內嵌 Codex 引擎、經 app-server 協議接入的第三方用戶端（如 Claude Code 的 codex 插件）。預設關閉；開啟後此類用戶端通過引擎指紋門（下方信號列表）即放行，關閉則僅放行官方用戶端與白名單。",
      codexBlacklist: "User-Agent/Originator 黑名單",
      codexBlacklistDesc:
        "命中任一字段即拒，優先於一切放行。originator 精確匹配，User-Agent 為包含匹配（多個用逗號分隔）。",
      codexWhitelist: "User-Agent/Originator 白名單",
      codexWhitelistDesc:
        "放行官方集之外的用戶端：需 originator 精確，且每個 User-Agent 標記都命中。預設仍需過引擎指紋門，勾「跳過引擎指紋」可免。",
      codexWhitelistSkipFingerprint: "跳過引擎指紋",
      codexWhitelistSkipFingerprintTooltip:
        "風險：勾選後該條僅憑 originator + User-Agent（均可偽造）放行，不再要求引擎指紋兜底。僅用於確屬可信、但本身不發 codex 引擎指紋的第三方用戶端。",
      codexOriginatorPlaceholder: "originator（精確，如 opencode）",
      codexUaContainsPlaceholder:
        "User-Agent 包含標記，逗號分隔（如 opencode/）",
      codexAddRow: "添加一條",
      codexRemoveRow: "刪除",
    },
    webSearchEmulation: {
      title: "Web Search 模擬",
      description:
        "為不原生支持搜索的 Anthropic API Key 帳戶注入 web search 能力",
      enabled: "啟用 Web Search 模擬",
      enabledHint: "全局開關。關閉後所有渠道和帳戶的 web search 模擬均不生效。",
      providers: "搜索服務商",
      addProvider: "添加服務商",
      deepSeekHint:
        "使用 DeepSeek 獨立 Search API 和 DeepSeek API Key。查詢須為 1–128 個 Unicode 字符；返回搜索結果，不抓取完整網頁。",
      providerType: "服務商類型",
      apiKey: "API Key",
      apiKeyPlaceholder: "輸入 API Key",
      apiKeyConfigured: "已配置",
      showApiKey: "顯示",
      hideApiKey: "隱藏",
      copyApiKey: "複製",
      copied: "已複製",
      quotaLimit: "配額上限",
      quotaLimitHint: "留空表示無限制；填寫時必須大於 0",
      quotaLimitMustBePositive: "配額上限必須大於 0",
      subscribedAt: "訂閱時間",
      subscribedAtHint: "配額從此日期起每月自動重置；留空則不自動重置",
      quotaUsage: "用量",
      resetUsage: "重置",
      resetUsageConfirm: "確定要重置此服務商的用量計數嗎？",
      resetUsageSuccess: "用量已重置",
      proxy: "代理",
      removeProvider: "刪除",
      noProviders: "未配置搜索服務商",
      test: "測試",
      testDefaultQuery: "搜索今年世界大事件",
      testing: "搜索中...",
      testResultTitle: "搜索結果",
      testResultProvider: "服務商",
      testNoResults: "無搜索結果",
    },
    site: {
      title: "站點設定",
      description: "自定義站點品牌",
      backendMode: "僅管理員登入",
      backendModeDescription:
        "禁用用戶註冊、公開頁面和自助服務功能。僅管理員可以登入和管理平台。",
      siteName: "站點名稱",
      siteNameHint: "顯示在電郵和頁面標題中",
      siteNamePlaceholder: "Sub2API",
      siteSubtitle: "站點副標題",
      siteSubtitleHint: "顯示在登入和註冊頁面",
      siteSubtitlePlaceholder: "訂閱轉 API 轉換平台",
      apiBaseUrl: "API 端點地址",
      apiBaseUrlHint:
        '用於"使用密鑰"、"導入到 CC Switch"和回調地址建議，留空則使用當前站點地址',
      apiBaseUrlPlaceholder: "https://api.example.com",
      tablePreferencesTitle: "通用表格設定",
      tablePreferencesDescription: "設定後台與用戶側表格組件的預設分頁行為",
      tableDefaultPageSize: "預設每頁條數",
      tableDefaultPageSizeHint: "必須為 5-1000 之間的整數",
      tablePageSizeOptions: "可選每頁條數列表",
      tablePageSizeOptionsPlaceholder: "10, 20, 50, 100",
      tablePageSizeOptionsHint:
        "使用英文逗號分隔，取值範圍 5-1000，儲存時會自動去重並排序",
      tableDefaultPageSizeRangeError: "預設每頁條數必須在 {min}-{max} 之間",
      tablePageSizeOptionsFormatError:
        "可選每頁條數格式無效，請輸入 {min}-{max} 之間的整數並用英文逗號分隔",
      customEndpoints: {
        title: "自定義端點",
        description:
          "添加額外的 API 端點地址，用戶可在「API Keys」頁面快速複製",
        itemLabel: "端點 #{n}",
        name: "名稱",
        namePlaceholder: "如：OpenAI Compatible",
        endpointUrl: "端點地址",
        endpointUrlPlaceholder: "https://api2.example.com",
        descriptionLabel: "介紹",
        descriptionPlaceholder: "如：支持 OpenAI 格式請求",
        add: "添加端點",
      },
      contactInfo: "客服聯繫方式",
      contactInfoPlaceholder: "例如：QQ: 123456789",
      contactInfoHint: "填寫客服聯繫方式，將展示在兌換頁面、個人資料等位置",
      docUrl: "文檔連結",
      docUrlHint: "文檔網站的連結。留空則隱藏文檔連結。",
      docUrlPlaceholder: "https://docs.example.com",
      siteLogo: "站點Logo",
      uploadImage: "上傳圖片",
      remove: "移除",
      logoHint: "PNG、JPG 或 SVG 格式，最大 300KB。建議：80x80px 正方形圖片。",
      logoSizeError: "圖片大小超過 300KB 限制（{size}KB）",
      logoTypeError: "請選擇圖片文件",
      logoReadError: "讀取圖片文件失敗",
      homeContent: "首頁內容",
      homeContentPlaceholder: "輸入 Markdown、HTML 或網頁連結",
      homeContentHint: "自訂內容會取代首頁狀態資訊。",
      homeContentIframeWarning: "如網頁無法顯示，請確認該網站允許嵌入。",
      compactHome: "簡潔首頁",
      compactHomeHint: "未設定自定義首頁內容時，展示簡潔的站點資訊頁面。",
      hideCcsImportButton: "隱藏 CCS 導入按鈕",
      hideCcsImportButtonHint: '啟用後將在 API Keys 頁面隱藏"導入 CCS"按鈕',
    },
    purchase: {
      title: "充值/訂閱頁面",
      description:
        "在側邊欄展示“充值/訂閱”入口，並在頁面內通過 iframe 打開指定連結",
      enabled: "顯示充值/訂閱入口",
      enabledHint: "僅在標準模式（非簡單模式）下展示",
      url: "充值/訂閱頁面 URL",
      urlPlaceholder: "https://example.com/purchase",
      urlHint: "必須是完整的 http(s) 連結",
      iframeWarning:
        "⚠️ iframe 提示：部分網站會通過 X-Frame-Options 或 CSP（frame-ancestors）禁止被 iframe 嵌入，出現空白時可引導用戶使用”新窗口打開”。",
      integrationDoc: "支付集成文檔",
      integrationDocHint: "包含接口說明、冪等語義及示例代碼",
    },
    customMenu: {
      title: "自定義菜單頁面",
      description:
        "添加自定義 iframe 頁面到側邊欄導航。每個頁面可以設定為普通用戶或管理員可見。",
      itemLabel: "菜單項 #{n}",
      nameZh: "中文名稱",
      nameZhPlaceholder: "如：幫助中心",
      nameEn: "英文名稱",
      nameEnPlaceholder: "e.g. Help Center",
      fallbackName: "舊版本名稱回退",
      fallbackNamePlaceholder: "留空時自動使用中文名稱，其次使用英文名稱",
      url: "頁面 URL",
      urlPlaceholder: "https://example.com/page",
      hideOpenButton: "隱藏“新窗口打開”按鈕",
      iconSvg: "SVG 圖標",
      iconSvgPlaceholder: "<svg>...</svg>",
      iconPreview: "圖標預覽",
      uploadSvg: "上傳 SVG",
      removeSvg: "清除",
      visibility: "可見角色",
      visibilityUser: "普通用戶",
      visibilityAdmin: "管理員",
      add: "添加菜單項",
      remove: "刪除",
      moveUp: "上移",
      moveDown: "下移",
    },
    payment: {
      title: "支付設定",
      description: "配置支付系統選項",
      configGuide: "支付配置指南",
      enabled: "啟用支付",
      enabledHint: "控制公眾支付；已獲伺服器授權的商戶聯調帳戶可在關閉時測試",
      catfkEnabled: "啟用卡網儲值",
      catfkShop: "雲貓店鋪 URL",
      catfkHint:
        "開啟並填寫有效的雲貓店鋪 URL 後，側邊欄才會顯示卡網儲值，並隱藏同地址的自定義菜單。",
      enabledPaymentTypes: "啟用的服務商",
      enabledPaymentTypesHint: "儲存後，停用的服務商及其對應實例將停止收款。",
      pendingDisables: "待停用實例：{names}",
      findProvider: "正在尋找合適的易支付服務商？",
      minAmount: "最低金額",
      maxAmount: "最高金額",
      dailyLimit: "每日限額",
      balanceRechargeMultiplier: "餘額充值倍率",
      balanceRechargeMultiplierHint:
        "用戶每支付 1 CNY 可獲得多少 USD 餘額（最多 6 位小數，可按實時匯率配置）",
      balanceRechargePreview: "預覽：1 CNY = {usd} USD",
      subscriptionUsdToCnyRate: "訂閱 CNY 換算匯率",
      subscriptionUsdToCnyRateHint:
        "CNY 支付通道下，套餐每 1 USD 價格收取多少 CNY（如 7.15）。0 或留空 = 不換算，訂閱按 price 數值直接收款。啟用後所有套餐 price 必須按 USD 定價",
      subscriptionUsdToCnyRateDisabled: "未啟用（按 price 直付）",
      rechargeFeeRate: "充值手續費率",
      waiverTitle: "免手續費門檻",
      waiverRegular: "普通充值",
      waiverUSDT: "USDT 充值",
      waiverHint:
        "按訂單計價幣種填寫。輸入金額達到門檻（含）即免本站手續費，此門檻按折扣及贈送前的金額計算。0 關閉。USDT 包含鏈上 USDT 和幣安、歐易 UID。訂閱及鏈上費用不受影響。",
      rechargeFeeRateHint:
        "充值和訂閱支付的全站默認手續費百分比，0 表示不收取；服務商及其支付方式的自定義費率優先",
      providerFeeTitle: "服務商手續費",
      providerFeeHint:
        "支付方式自定義費率優先於服務商默認費率，服務商默認費率優先於全站設置。0 表示免手續費；選擇繼承可清除覆蓋。禁用方式保留費率，刪除自定義方式則清除其費率。適用於充值和訂閱支付。",
      providerDefaultFee: "服務商默認手續費率（%）",
      feeInheritGlobal: "繼承全站設置",
      feeInheritProvider: "繼承服務商默認費率",
      feeCustom: "自定義費率",
      feeEffectiveDefault:
        "當前默認有效費率：{rate}%。繼承全站時使用已保存的設置。",
      feeEffectiveUnknown:
        "有效費率待確認；請檢查全站設置或輸入有效的自定義費率。",
      methodFeeLabel: "{method} 手續費率（%）",
      feeValidation:
        "手續費率須為 0–100 的數字，最多兩位小數；免手續費請填 0。",
      feeGlobalSummary: "手續費：繼承全站 {rate}%",
      feeCustomSummary: "手續費：自定義 {rate}%",
      feeMethodOverrides: "{count} 種支付方式使用自定義費率",
      rechargeFeePreview: "預覽：充值 100 元，手續費 {fee} 元",
      rechargeBonus: {
        label: "充值優惠階梯",
        hint: "餘額充值按用戶輸入的金額命中檔位（取不超過該金額的最大檔）；不配置則無優惠。訂閱訂單不參與。",
        modeLabel: "優惠方式",
        modeBonus: "贈金",
        modeDiscount: "折扣 OFF",
        modeBonusHint:
          "贈金：實付不變，在到帳基數（輸入金額 × 充值倍率）之上額外贈送對應百分比的餘額。",
        modeDiscountHint:
          "折扣：到帳不變（輸入金額 × 充值倍率），實付金額按對應百分比打折；百分比必須小於 100。",
        addTier: "添加檔位",
        empty: "尚未配置優惠檔位，充值按原價到帳。",
        minAmountLabel: "充值金額 ≥",
        percentLabel: "贈送",
        percentLabelDiscount: "優惠",
        removeTier: "刪除檔位",
        invalidMinAmount: "金額需為 ≥ 0 且最多兩位小數的數字",
        invalidPercent: "百分比需在 0 ~ 1000 之間，最多兩位小數",
        invalidDiscountPercent: "折扣模式下百分比必須小於 100",
        duplicateMinAmount: "該金額檔位已存在",
        incompleteRow: "金額與百分比都填寫後該檔位才會生效",
        previewTitle: "區間預覽",
        previewRange: "{from} ~ {to}：贈送 {percent}%",
        previewRangeNone: "{from} ~ {to}：不贈送",
        previewRangeDiscount: "{from} ~ {to}：{percent}% OFF",
        previewOpen: "≥ {from}：贈送 {percent}%",
        previewOpenDiscount: "≥ {from}：{percent}% OFF",
        previewOpenNone: "≥ {from}：不贈送",
        noticeLabel: "充值贈送活動文案",
        noticeHint: "支持 Markdown，展示在充值頁金額選擇區頂部；留空則不展示。",
        noticePlaceholder:
          "例如：🎁 限時活動：單筆充值滿 $100 送 20%，滿 $500 送 30%……",
      },
      orderTimeout: "訂單超時時間",
      orderTimeoutHint: "單位：分鐘，至少 1 分鐘",
      maxPendingOrders: "最大待支付訂單數",
      cancelRateLimit: "限制取消頻率",
      cancelRateLimitHint:
        "啟用後，用戶在時間窗口內取消訂單次數超限將無法建立新訂單",
      cancelRateLimitEvery: "每",
      cancelRateLimitAllowMax: "最多",
      cancelRateLimitTimes: "次",
      cancelRateLimitWindow: "時間窗口",
      cancelRateLimitUnit: "週期",
      cancelRateLimitMax: "最大取消次數",
      cancelRateLimitUnitMinute: "分鐘",
      cancelRateLimitUnitHour: "小時",
      cancelRateLimitUnitDay: "天",
      cancelRateLimitWindowMode: "窗口模式",
      cancelRateLimitWindowModeRolling: "滾動",
      cancelRateLimitWindowModeFixed: "固定",
      alipayForceQRCode: "支付寶強制二維碼支付",
      alipayForceQRCodeHint:
        "啟用後，移動端支付寶用戶將統一使用二維碼掃碼支付，不再跳轉至手機網站支付",
      alipayMobilePrecreateDeepLink: "支付寶移動端當面付喚起",
      alipayMobilePrecreateDeepLinkHint:
        "啟用後，移動端官方支付寶訂單調用當面付並嘗試打開支付寶；失敗時顯示動態二維碼。該設定優先於強制二維碼支付",
      helpText: "幫助文本",
      helpImageUrl: "幫助圖片連結",
      manageProviders: "管理服務商",
      balancePaymentDisabled: "禁用餘額充值",
      noLimit: "留空表示不限制",
      helpImage: "幫助圖片",
      helpImagePlaceholder: "上傳或輸入圖片連結",
      helpTextPlaceholder: "輸入幫助說明文本...",
      providerEasypay: "易支付",
      providerQufu: "玩付寶",
      qufuHint:
        "玩付寶按商戶後台綁定的分帳戶自動分帳，不支援網上退款。掃碼與 H5 通道需分別開通。",
      qufuApiBaseHint:
        "請從玩付寶商戶後台複製 HTTPS 網關地址，可填寫網關的網域名稱或完整的 /pay/gateway 地址。",
      qufuAlipayChannelHint:
        "支付寶掃碼請選擇 10（QR）。使用支付寶 H5 請選擇 20，請先在玩付寶後台確認通道已開通。",
      qufuWxpayChannelHint:
        "微信掃碼請選擇 11（QR）。使用微信 H5 請選擇 21，請先在玩付寶後台確認通道已開通。",
      field_ipv6Compatibility: "IPv6 相容方式",
      qufuIPv6CompatibilityHint:
        "預設保留原始 IPv6。網關拒絕 IPv6 時可選擇 IPv6 → IPv4，僅向玩付寶發送按原地址產生的合成相容地址；訂單和安全記錄保留真實 IPv6。合成地址不能用於真實定位或身份判斷，需另行核對平台的風控處理方式。",
      field_merchantKey: "商戶通訊密鑰",
      field_alipayChannel: "支付寶通道",
      field_wxpayChannel: "微信通道",
      providerAlipay: "支付寶官方",
      providerWxpay: "微信官方",
      providerStripe: "Stripe",
      providerAirwallex: "Airwallex",
      providerBinancePay: "幣安 UID 轉帳",
      providerOKXPay: "OKX UID 內部轉帳",
      okxPayHint:
        "使用主帳戶只讀 API Key、Secret、Passphrase 和相同 UID 收取 USDT；支援內部轉帳，自動核驗成功儲值記錄。共用 USDT 匯率設定，退款需人工處理。不同獨立站點請使用獨立收款 UID。",
      okxTimeoutHint:
        "預設 5 分鐘，可設定 1–60 分鐘。刷新或重複下單不會延長付款期限。",
      field_proxyUrl: "API 代理位址",
      okxProxyHint:
        "支援 HTTP / HTTPS / SOCKS5 / SOCKS5H。編輯留空保留原代理；勾選欄位下方的清除選項並保存即可移除。代理失敗不會回退直連。",
      okxClearProxy: "清除已儲存的 OKX API 代理",

      binanceRateTitle: "UID 收款 USDT 匯率",
      binanceRateHint:
        "與鏈上 USDT 共用匯率介面位址、同步週期、來源、調整值和手動鎖定設定。修改會影響兩類通道的新訂單；已建立訂單保持原匯率和付款金額。",
      field_orderTimeoutMinutes: "訂單有效期（分鐘）",
      binanceTimeoutHint:
        "預設 5 分鐘，可設定 1–60 分鐘。僅影響新建幣安 UID 訂單，重新整理或重複下單不會延長原訂單。",
      field_receiveLink: "幣安個人收款連結",
      binanceReceiveHint:
        "填寫幣安 App 官方收款碼解析出的 https://app.binance.com/uni-qr/ 連結。本站建立訂單並顯示二維碼，客戶填寫頁面金額；備註可選，同金額訂單重疊時需備註或人工核對。建議使用不固定金額的收款碼；連結須屬於本實例 UID。",
      binanceProxyHint:
        "可選，幣安 API 請求使用的 HTTP、HTTPS、SOCKS5 或 SOCKS5H 代理。未設定時沿用伺服器網絡；編輯時留空保留原值，勾選清除後保存即可移除。代理認證資訊隨服務商配置儲存，不回傳完整位址。",
      clearSavedProxy: "清除已儲存的代理",
      binancePayHint:
        "收取 USDT，按實例計價幣種和共享匯率設定換算付款金額，沿用充值倍率、優惠和手續費。僅使用允許讀取的 API Key；退款需在幣安手動處理。",
      providerBEpusdt: "BEpusdt 加密貨幣",
      field_mode: "收款模式",
      bepusdtEmbedded: "Sub2API 內置收款",
      bepusdtExternal: "外接 BEpusdt 網關",
      bepusdtEmbeddedHint:
        "在下方內置收款面板配置錢包地址、網絡節點和匯率，無需填寫網關地址或 API Token。用戶在本站付款；請僅勾選已經配置收款錢包的網絡。",
      collectionTitle: "內置加密貨幣收款：錢包、節點與匯率",
      collectionHint:
        "BEpusdt 引擎在 Sub2API 內運行。添加收款地址、設置節點與匯率後，創建“內置收款”服務商即可使用。這裏只需要公開收款地址。",
      collectionError: "無法加載或保存收款設置。",
      wallets: "收款錢包",
      addWallet: "新增錢包",
      walletName: "錢包名稱",
      walletNetwork: "幣種與網絡",
      walletAddress: "收款地址",
      walletRemark: "備註",
      noWallets: "添加收款錢包後即可開啟鏈上收款。",
      deleteWalletConfirm: "確認刪除此收款錢包？存在待支付訂單的錢包不能刪除。",
      nodes: "網絡節點與自動匯率同步",
      nodesHint:
        "默認使用公共節點。Tron 填寫 gRPC 主機:端口，其餘網絡填寫 HTTP(S) RPC 地址。請為啟用的網絡配置可靠節點；API Key 留空保留原值。",
      scanStatus: "鏈上掃描狀態",
      scanHint:
        "有待收款訂單時掃描對應網絡。EVM 轉帳達到網絡確認深度後才完成支付；點擊刷新查看最近狀態。",
      scanIdle: "暫無區塊掃描記錄。創建待支付訂單後，對應網絡開始掃描。",
      scanBlock: "最近區塊",
      scanSuccess: "掃描成功率",
      scanHead: "節點最新區塊",
      scanNeverSucceeded: "尚未成功掃描",
      scanRetrying: "掃描異常，正在重試並補查",
      usingFallback: "使用備用節點",
      checkNodes: "檢測已保存節點",
      nodeHealthy: "區塊與交易接口正常",
      nodeUnavailable: "節點不可用，請檢查配置",
      rateSource: "CoinGecko 服務地址",
      rateInterval: "匯率同步間隔（秒）",
      rates: "兌換匯率",
      syncRates: "立即同步匯率",
      ratesHint:
        "每個幣種和計價幣種可選擇匯率通道或手動鎖定；僅影響新訂單，已有訂單保持原匯率。",
      rateChannel: "匯率通道",
      binanceC2C: "幣安 C2C",
      c2cDual: "C2C 雙源（歐易+幣安）",
      lockedRate: "手動鎖定匯率",
      lockedRateHint:
        "儲存後持續使用此匯率，自動同步與重啟不會覆蓋，也不疊加調整值。",
      c2cDirection: "C2C 報價方向",
      c2cSell: "賣出加密貨幣（收取法幣）",
      c2cBuy: "買入加密貨幣（支付法幣）",
      c2cHint:
        "使用 C2C 參考報價，不使用 USD 外匯牌價。儲存後點擊同步獲取報價；不支援的幣種、地區限制或取價失敗會報錯，不自動切換通道。",
      rateAdjustment: "匯率調整值",
      rateAdjustmentHint:
        "在通道原始報價上加減固定數值，不是百分比。例如 6.65 + (-0.05) = 6.60。調整後必須大於 0。",
      savedRate: "已儲存的匯率設定",
      baseRate: "原始報價",
      effectiveRate: "最終匯率",
      quoteTime: "報價時間",
      noRateQuote:
        "暫無此幣種的報價。儲存通道後點擊同步；手動鎖定無需外部報價。",
      coin: "加密貨幣",
      fiat: "計價法幣",
      manualRate: "手動匯率",
      bepusdtHint:
        "先在 BEpusdt 後台配置對應網絡的收款錢包，再勾選本站開放的幣種和網絡。新建實例默認選擇 USDT (BEP20)。付款時打開 BEpusdt 收銀台查看轉帳地址和精確金額；訂單超時至少 2 分鐘，暫不支持在線退款。",
      bepusdtApiBaseHint:
        "填寫 BEpusdt 服務根地址，例如 https://pay.example.com，不要包含 /api/v1/order/create-transaction。API Token 在 BEpusdt 後台「系統管理 → 基本設置 → API 設置 → 對接令牌」獲取。",
      bepusdtCurrencyHint:
        "訂單計價法幣，BEpusdt 按其匯率換算為所選網絡的加密貨幣金額。CNY 通道的訂閱沿用本站訂閱匯率配置；實際轉帳金額以 BEpusdt 收銀台為準。",
      typeDisabled: "類型已禁用",
      enableTypesFirst: "請先在上方啟用至少一種服務商",
      easypayRedirect: "跳轉",
      paymentMode: "支付模式",
      modeRedirect: "跳轉",
      modeQRCode: "二維碼",
      modePopup: "彈窗",
      validationNameRequired: "服務商名稱不能為空",
      validationTypesRequired: "請至少選擇一種支持的支付方式",
      validationFieldRequired: "{field} 不能為空",
      validationEasyPayCustomMethodRequired:
        "每個易支付自定義方式都必須填寫支付方式和上游 type",
      validationEasyPayCustomMethodTypeInvalid:
        "易支付自定義支付方式只能包含小寫字母、數字、下劃線和短橫線",
      validationEasyPayCustomMethodUpstreamTypeInvalid:
        "易支付上游 type 只能包含小寫字母、數字、點號、下劃線和短橫線",
      validationEasyPayCustomMethodReserved:
        "易支付自定義支付方式不能使用內置的 alipay 或 wxpay",
      validationEasyPayCustomMethodPrefixReserved:
        "易支付自定義支付方式不能以 alipay 或 wxpay 開頭",
      validationEasyPayCustomMethodDuplicate: "易支付自定義支付方式不能重複",
      field_apiBase: "API 基礎地址",
      field_notifyUrl: "異步通知地址",
      field_returnUrl: "同步跳轉地址",
      callbackBaseUrl: "回調基礎地址",
      field_privateKey: "私鑰",
      field_publicKey: "公鑰",
      field_mpAppId: "公眾號 App ID",
      field_mchId: "商戶號",
      field_apiV3Key: "API v3 密鑰",
      field_publicKeyId: "公鑰 ID",
      field_certSerial: "證書序列號",
      field_h5AppName: "H5 應用名稱",
      field_h5AppUrl: "H5 應用地址",
      wxpayConfigHint:
        "微信支付通常只需要填寫 App ID。公眾號 App ID、H5 應用名稱、H5 應用地址僅在公眾號支付或 H5 場景有特殊要求時再填寫。",
      wxpayAdvancedOptions: "微信支付高級可選項",
      field_secretKey: "密鑰",
      field_clientId: "Client ID",
      field_apiKey: "API Key",
      field_publishableKey: "公開密鑰",
      field_webhookSecret: "Webhook 密鑰",
      field_countryCode: "國家/地區代碼",
      field_currency: "支付幣種",
      field_accountId: "Airwallex 帳戶 ID",
      field_airwallexApiBaseHint:
        "必須和 API Key 所屬環境一致：沙箱/測試密鑰使用 https://api-demo.airwallex.com/api/v1，生產密鑰使用 https://api.airwallex.com/api/v1。環境混用會返回 credentials_invalid / Access Denied。",
      field_paymentCurrencyHint:
        "預設 CNY。Stripe 和 Airwallex 可按帳戶支持從下拉項選擇 HKD、USD 等幣種；微信、支付寶、易支付仍按 CNY。",
      field_accountIdHint:
        "不涉及多帳戶、組織級密鑰或連接帳戶收款時可以不填；單帳戶 Scoped API Key 會預設使用所選帳戶。",
      field_cid: "支付渠道 ID",
      field_cidAlipay: "支付寶渠道 ID",
      field_cidWxpay: "微信渠道 ID",
      field_refundSuccessCode: "退款成功碼",
      field_refundSuccessCodeHint:
        "按當前網關的退款接口文檔選擇成功碼。默認 1（如 ZPAY），僅在網關文檔規定時選擇 0。此設置隻影響退款，下單和查單仍要求成功碼為 1。",
      easypayCustomMethods: "易支付自定義支付方式",
      easypayCustomMethodsHint:
        "添加當前易支付服務商額外支持的支付方式。支付方式會記錄到 Sub2API 訂單中，上游 type 會作為易支付 type 參數提交。",
      addCustomMethod: "添加方式",
      customMethodType: "支付方式",
      customMethodUpstreamType: "上游 type",
      customMethodDisplayName: "顯示名稱",
      customMethodDisplayNamePlaceholder: "如：信用卡",
      stripeWebhookHint:
        "請在 Stripe Dashboard 中將以下地址配置為 Webhook 端點：",
      stripeWebhookApiVersionHint:
        "Webhook 端點的 API 版本請與當前集成的 Stripe SDK 對齊，建議選擇 {version}；版本不一致可能導致回調事件解析失敗。",
      airwallexWebhookHint:
        "請在 Airwallex 後台將以下地址配置為 Webhook 端點；事件至少選擇 Payment Intent -> Succeeded（payment_intent.succeeded），建議同時選擇 Payment Intent -> Cancelled（payment_intent.cancelled）；API version 選擇帳戶預設或最新穩定版本。",
      airwallexGuideSummary:
        "建立 Airwallex Scoped API 密鑰時，建議只在帳戶級權限中為 Payment Acceptance 勾選讀取和寫入。",
      airwallexGuideNote:
        "不需要勾選 Spend、Payouts、Transfers、Funds Splits、POS 終端等與在線收款無關的權限。Webhook 事件至少選擇 payment_intent.succeeded，建議同時選擇 payment_intent.cancelled；API version 選擇帳戶預設或最新穩定版本。",
      limitsTitle: "限額配置",
      limitSingleMin: "單筆最低",
      limitSingleMax: "單筆最高",
      limitDaily: "每日限額",
      limitsHint: "全部留空使用全局配置，部分填寫時留空項表示不限制",
      limitsUseGlobal: "使用全局配置",
      limitsNoLimit: "不限制",
      productNamePrefix: "商品名前綴",
      productNameSuffix: "商品名後綴",
      preview: "預覽",
      loadBalanceStrategy: "負載均衡策略",
      strategyRoundRobin: "輪詢",
      strategyLeastAmount: "最少金額",
      providerManagement: "服務商管理",
      providerManagementDesc: "管理支付服務商實例",
      createProvider: "添加服務商",
      editProvider: "編輯服務商",
      deleteProvider: "刪除服務商",
      deleteProviderConfirm: "確定要刪除此服務商嗎？",
      providerName: "服務商名稱",
      providerKey: "服務商類型",
      selectProviderKey: "選擇服務商類型",
      providerConfig: "憑證配置",
      paymentGuideTrigger: "查看支付方式說明",
      guideOpenLabel: "開通：",
      guideCallLabel: "調用：",
      guideFallbackLabel: "降級：",
      alipayGuideSummary:
        "桌面優先掃碼單，失敗再走收銀台；移動預設手機網站支付，也可啟用當面付喚起。",
      alipayGuideFaceToFaceTitle: "當面付 / 掃碼支付",
      alipayGuideFaceToFaceOpen: "需開通當面付或掃碼支付能力。",
      alipayGuideFaceToFaceCall:
        "桌面端下單時優先調用 alipay.trade.precreate，前台直接渲染二維碼。",
      alipayGuideFaceToFaceFallback:
        "接口不可用或返回失敗時，自動降級到電腦網站支付。",
      alipayGuidePagePayTitle: "電腦網站支付",
      alipayGuidePagePayOpen: "需開通電腦網站支付。",
      alipayGuidePagePayCall:
        "桌面端當面付不可用時調用 alipay.trade.page.pay，並繼續把返回連結渲染成二維碼。",
      alipayGuidePagePayFallback:
        "同時保留打開收銀台入口，用戶可手動重新拉起支付頁。",
      alipayGuideWapTitle: "手機網站支付",
      alipayGuideWapOpen: "需開通手機網站支付。",
      alipayGuideWapCall:
        "預設調用 alipay.trade.wap.pay；開啟移動端當面付喚起後改用 alipay.trade.precreate。",
      alipayGuideWapFallback:
        "未開通或返回異常時，前端自動改走掃碼支付並提示未開通移動支付。",
      wxpayGuideSummary:
        "桌面優先 Native 掃碼，移動端按瀏覽器環境走 JSAPI 或 H5。",
      wxpayGuideNote:
        "當前表單預設共用一個 App ID，適合同主體下統一配置網頁、移動和公眾號場景。",
      wxpayGuideNativeTitle: "Native / 掃碼支付",
      wxpayGuideNativeOpen: "需開通 Native 或掃碼支付能力。",
      wxpayGuideNativeCall: "桌面端預設調用 Native，下發二維碼內容給前台渲染。",
      wxpayGuideNativeFallback:
        "移動端無法走 JSAPI 或 H5 時，也會自動回退到這裏。",
      wxpayGuideJsapiTitle: "JSAPI / 公眾號支付",
      wxpayGuideJsapiOpen:
        "需開通公眾號支付，並保證當前瀏覽器在微信內且能拿到 OpenID。",
      wxpayGuideJsapiCall:
        "微信內瀏覽器完成授權後調用 JSAPI，直接拉起微信支付。",
      wxpayGuideJsapiFallback:
        "未配置、Bridge 不可用或拉起失敗時，自動改走掃碼支付。",
      wxpayGuideH5Title: "H5 支付",
      wxpayGuideH5Open: "需開通 H5 支付。",
      wxpayGuideH5Call:
        "移動端非微信瀏覽器且有用戶端 IP 時調用 H5 支付，跳轉微信收銀台。",
      wxpayGuideH5Fallback: "未開通 H5 或下單失敗時，自動改走掃碼支付。",
      noProviders: "暫無服務商實例",
      supportedTypes: "支持的支付方式",
      supportedTypesHint: "逗號分隔，如 alipay,wxpay",
      refundEnabled: "允許退款",
      allowUserRefund: "允許用戶退款",
      enableConflict:
        "{method} 已有啟用中的服務商實例：{provider}。請先停用現有實例後再啟用或切換。",
    },
    balanceNotify: {
      title: "餘額不足提醒",
      description: "當用戶餘額低於閾值時發送電郵提醒",
      enabled: "啟用餘額不足提醒",
      threshold: "預設提醒閾值",
      thresholdHint: "用戶未自定義時使用此值",
      thresholdPlaceholder: "輸入金額",
      rechargeUrl: "充值頁面 URL",
      rechargeUrlPlaceholder: "https://example.com/payment",
      rechargeUrlHint: "設定後電郵中將包含充值連結按鈕",
    },
    quotaNotify: {
      title: "帳戶限額通知",
      description: "當帳戶配額用量達到告警閾值時通知管理員",
      enabled: "啟用帳戶限額通知",
      emails: "通知電郵",
      emailsHint: "留空則不發送通知",
      addEmail: "添加電郵",
      emailPlaceholder: "輸入電郵地址",
    },
    subscriptionExpiryNotify: {
      title: "訂閱到期提醒",
      description: "控制是否向用戶發送訂閱即將到期的電郵提醒。",
      enabled: "啟用訂閱到期提醒",
      enabledHint:
        "開啟後，系統會在訂閱到期前 7 天、3 天、1 天各發送一次提醒。",
    },
    smtp: {
      title: "電郵傳送設定",
      description: "設定用於傳送帳戶電郵和通知電郵的服務",
      provider: "電郵服務商",
      smtpHint: "使用現有 SMTP 伺服器。預設服務商仍為 SMTP。",
      resendHint:
        "使用 Resend 傳送電郵。請先建立 API Key 並在 Resend 驗證發件網域。",
      resendAPIKey: "Resend API Key",
      resendKeyPlaceholder: "re_…",
      resendKeyConfiguredPlaceholder: "********",
      resendKeyHint: "密鑰在服務端加密儲存，API 不會返回密鑰內容。",
      resendKeyConfiguredHint: "API Key 已配置。留空即可保留現有密鑰。",
      testConnection: "測試連接",
      testing: "測試中...",
      host: "SMTP 主機",
      hostPlaceholder: "smtp.gmail.com",
      port: "SMTP 端口",
      portPlaceholder: "587",
      username: "SMTP 用戶名",
      usernamePlaceholder: "your-email{'@'}gmail.com",
      password: "SMTP 密碼",
      passwordPlaceholder: "********",
      passwordHint: "留空以保留現有密碼",
      passwordConfiguredPlaceholder: "********",
      passwordConfiguredHint: "密碼已配置，留空以保留當前值。",
      fromEmail: "發件人電郵",
      fromEmailPlaceholder: "noreply{'@'}example.com",
      fromName: "發件人名稱",
      fromNamePlaceholder: "Sub2API",
      useTls: "使用 TLS",
      useTlsHint: "為 SMTP 連接啟用 TLS 加密",
    },
    testEmail: {
      title: "發送測試電郵",
      description: "發送測試電郵以驗證 SMTP 配置",
      recipientEmail: "收件人電郵",
      recipientEmailPlaceholder: "test{'@'}example.com",
      sendTestEmail: "發送測試電郵",
      sending: "發送中...",
      enterRecipientHint: "請輸入收件人電郵地址",
    },
    emailTemplates: {
      title: "電郵模板",
      description: "按事件和語言自定義通知電郵主題與 HTML 內容。",
      event: "事件",
      locale: "語言",
      localeEn: "英文",
      localeZh: "中文",
      subject: "主題",
      subjectPlaceholder: "輸入電郵主題",
      html: "HTML 模板",
      htmlPlaceholder: "編輯電郵 HTML 模板",
      placeholders: "可用佔位符",
      placeholdersHelp: "點擊佔位符可複製。後端發送電郵時會替換這些值。",
      livePreview: "實時預覽",
      previewSecurityHint:
        "預覽 HTML 由後端預覽接口生成，並在禁用腳本的沙盒 iframe 中展示。",
      preview: "預覽 / 刷新",
      previewing: "預覽中...",
      save: "儲存模板",
      saving: "儲存中...",
      restoreOfficial: "恢復官方模板",
      restoring: "恢復中...",
      restoreConfirm:
        "確定恢復此事件和語言的官方模板嗎？當前自定義版本將被替換。",
      restoreSuccess: "已恢復官方模板",
      saveSuccess: "電郵模板已儲存",
      placeholderCopied: "佔位符已複製",
      validationRequired: "主題和 HTML 模板不能為空",
      empty: "暫無可用的電郵模板事件或語言。",
      noPreview: "刷新預覽後查看渲染後的電郵主題。",
      customized: "已自定義",
    },
    opsMonitoring: {
      title: "運維監控",
      description: "啟用運維監控模塊，用於排障與健康可視化",
      disabled: "運維監控已關閉",
      enabled: "啟用運維監控",
      enabledHint: "啟用運維監控模塊（僅管理員可見）",
      realtimeEnabled: "啟用實時監控",
      realtimeEnabledHint: "啟用實時請求速率和指標推送（WebSocket）",
      queryMode: "預設查詢模式",
      queryModeHint: "運維監控預設查詢模式（自動/原始/預聚合）",
      queryModeAuto: "自動（推薦）",
      queryModeRaw: "原始（最準確，但較慢）",
      queryModePreagg: "預聚合（最快，需預聚合）",
      metricsInterval: "採集頻率（秒）",
      metricsIntervalHint: "系統/請求指標採集頻率（60-3600 秒）",
    },
    adminApiKey: {
      title: "管理員 API Key",
      description: "用於外部系統集成的全局 API Key，擁有完整的管理員權限",
      notConfigured: "尚未配置管理員 API Key",
      configured: "管理員 API Key 已啟用",
      currentKey: "當前密鑰",
      regenerate: "重新生成",
      regenerating: "生成中...",
      delete: "刪除",
      deleting: "刪除中...",
      create: "建立密鑰",
      creating: "建立中...",
      regenerateConfirm: "確定要重新生成嗎？當前密鑰將立即失效。",
      deleteConfirm: "確定要刪除管理員 API Key 嗎？外部集成將停止工作。",
      keyGenerated: "新的管理員 API Key 已生成",
      keyDeleted: "管理員 API Key 已刪除",
      copyKey: "複製密鑰",
      keyCopied: "密鑰已複製到剪貼板",
      keyWarning: "此密鑰僅顯示一次，請立即複製儲存。",
      securityWarning: "警告：此密鑰擁有完整的管理員權限，請妥善保管。",
      usage: "使用方法：在請求頭中添加 x-api-key: <your-admin-api-key>",
    },
    overloadCooldown: {
      title: "529 過載冷卻",
      description: "配置上游返回 529（過載）時的帳戶調度暫停策略",
      enabled: "啟用過載冷卻",
      enabledHint: "收到 529 錯誤時暫停該帳戶的調度，冷卻後自動恢復",
      cooldownMinutes: "冷卻時長（分鐘）",
      cooldownMinutesHint: "帳戶暫停調度的持續時間（1-120 分鐘）",
      saved: "過載冷卻設定儲存成功",
      saveFailed: "儲存過載冷卻設定失敗",
    },
    rateLimit429Cooldown: {
      title: "429 預設迴避",
      description: "配置上游返回 429 且沒有明確重置時間時的預設帳戶迴避策略",
      enabled: "啟用 429 預設迴避",
      enabledHint: "收到無重置時間的 429 時暫停該帳戶調度，冷卻後自動恢復",
      cooldownSeconds: "迴避時長（秒）",
      cooldownSecondsHint:
        "預設迴避持續時間（1-7200 秒）；上游返回明確 reset 時仍優先使用上游時間",
      saved: "429 預設迴避設定儲存成功",
      saveFailed: "儲存 429 預設迴避設定失敗",
    },
    streamTimeout: {
      title: "流超時處理",
      description: "配置上游響應超時時的帳戶處理策略，避免問題帳戶持續被選中",
      enabled: "啟用流超時處理",
      enabledHint: "當上遊響應超時時，自動處理問題帳戶",
      timeoutSeconds: "超時閾值（秒）",
      timeoutSecondsHint: "流數據間隔超過此時間視為超時（30-300秒）",
      action: "處理方式",
      actionTempUnsched: "臨時不可調度",
      actionError: "標記為錯誤狀態",
      actionNone: "不處理",
      actionHint: "超時後對帳戶執行的操作",
      tempUnschedMinutes: "暫停時長（分鐘）",
      tempUnschedMinutesHint: "臨時不可調度的持續時間（1-60分鐘）",
      thresholdCount: "觸發閾值（次數）",
      thresholdCountHint: "累計超時多少次後觸發處理（1-10次）",
      thresholdWindowMinutes: "閾值窗口（分鐘）",
      thresholdWindowMinutesHint: "超時計數的時間窗口（1-60分鐘）",
      saved: "流超時設定儲存成功",
      saveFailed: "儲存流超時設定失敗",
    },
    openaiResponseHeaderTimeout: {
      title: "OpenAI 響應頭超時",
      description:
        "限制 OpenAI/Codex HTTP 上傳完成後的響應頭等待。超時後切到下一個帳號；第一次嘗試可能已在上游計費，成功請求會按 1:1 追加一次費用。已收到響應頭的正文流、原生上游 WebSocket 使用各自時限。",
      enabled: "啟用響應頭超時",
      enabledHint: "關閉後不設 OpenAI 專用響應頭超時（等價於 0）",
      seconds: "超時時間（秒）",
      secondsHint:
        "範圍 1–600 秒，默認 20 秒。慢非流式響應及 SSE 響應頭可能在首 token 前超時；已收到響應頭的正文流、原生上游 WebSocket 使用各自時限。",
      imageTitle: "生圖放寬分組",
      imageHint:
        "選中的分組裏，生圖和改圖請求按下面的時間等待，其他請求和其他分組仍按上面的超時。適合要等圖出完才返回的上游。",
      imageGroups: "放寬的分組",
      imageSeconds: "生圖超時時間（秒）",
      imageSecondsHint:
        "範圍 1–600 秒，默認 180 秒。不大於上面的超時時間時不生效。",
      saved: "OpenAI 響應頭超時設置保存成功",
      saveFailed: "保存 OpenAI 響應頭超時設置失敗",
      loadFailed: "無法加載已保存的超時設置，請重新加載後編輯。",
    },
    openaiWebSocketIngress: {
      title: "OpenAI WebSocket 入站路由",
      description:
        "控制 Responses WebSocket 入站握手，並在可用性變化時自適應橋接到 HTTP。",
      modes: {
        auto: {
          title: "自適應無損路由（推薦）",
          description:
            "按分組帳號能力決定是否放行握手。無可用 WebSocket 帳號時在握手前引導用戶端使用 HTTP，混合號池或上游拒絕時自動橋接並記錄冷卻。",
        },
        enabled: {
          title: "始終允許 WebSocket 入站",
          description:
            "始終接受 Responses WebSocket 升級握手。混合號池或上游握手被拒時仍自動橋接回 HTTP。",
        },
        disabled: {
          title: "關閉 WebSocket 入站",
          description:
            "在 101 握手前統一返回 HTTP 426，引導相容用戶端使用 HTTP POST /v1/responses，不影響已建立連線與普通 HTTP 請求。",
        },
      },
      saved: "OpenAI WebSocket 入站設定儲存成功",
      loadFailed: "無法載入 OpenAI WebSocket 入站設定，請重試。",
      saveFailed: "儲存 OpenAI WebSocket 入站設定失敗。",
      verifyFailed: "無法驗證儲存後的 OpenAI WebSocket 入站設定。",
      mismatch: "伺服器端回讀值與提交值不一致，請檢查後端設定。",
    },
    rectifier: {
      title: "請求整流器",
      description:
        "當上遊返回特定錯誤時，自動修正請求參數並重試，提高請求成功率",
      enabled: "啟用請求整流器",
      enabledHint: "總開關，關閉後所有整流功能均不生效",
      thinkingSignature: "Thinking 簽名整流",
      thinkingSignatureHint:
        "當上遊返回 thinking block 簽名校驗錯誤時，自動去除簽名並重試",
      thinkingBudget: "Thinking Budget 整流",
      thinkingBudgetHint:
        "當上遊返回 budget_tokens 約束錯誤（≥1024）時，自動將 budget 設為 32000 並重試",
      apikeySignature: "API Key 簽名整流",
      apikeySignatureHint:
        "當 API Key 帳戶的上游返回簽名相關錯誤時，自動去除簽名並重試（內置規則始終生效）",
      apikeyPatterns: "自定義匹配關鍵詞",
      apikeyPatternsHint:
        "額外的關鍵詞，匹配響應體中的內容（不區分大小寫）。內置規則始終生效，此處用於補充額外匹配。",
      apikeyPatternPlaceholder: "例如：thinking_error 或 簽名無效",
      addPattern: "添加關鍵詞",
      saved: "整流器設定儲存成功",
      saveFailed: "儲存整流器設定失敗",
    },
    betaPolicy: {
      title: "Beta 策略",
      allowlist: "Beta 放行白名單",
      loadFailed: "未能載入 Beta 策略，請重試後再編輯。",
      allowlistHint:
        "帳號或目前調度分組命中任一名單時，跳過本條規則的過濾。兩項都留空時沿用全域策略。明確攔截仍生效。",
      accountAllowlist: "帳號放行白名單",
      groupAllowlist: "分組放行白名單",
      searchAccounts: "搜尋上游帳號名稱",
      searchGroups: "搜尋分組名稱",
      pickerFailed: "載入失敗，已選項保留",
      noMatches: "沒有找到匹配項",
      previousPage: "上一頁",
      nextPage: "下一頁",
      description:
        "配置轉發 Anthropic API 請求時如何處理 Beta 特性。僅適用於 /v1/messages 接口。",
      action: "處理方式",
      actionPass: "透傳（不處理）",
      actionFilter: "過濾（移除）",
      actionBlock: "攔截（拒絕請求）",
      scope: "生效範圍",
      scopeAll: "全部帳戶",
      scopeOAuth: "僅 OAuth 帳戶",
      scopeAPIKey: "僅 API Key 帳戶",
      scopeBedrock: "僅 Bedrock 帳戶",
      errorMessage: "錯誤訊息",
      errorMessagePlaceholder: "攔截時返回的自定義錯誤訊息",
      errorMessageHint: "留空則使用預設錯誤訊息",
      saved: "Beta 策略設定儲存成功",
      saveFailed: "儲存 Beta 策略設定失敗",
      modelWhitelist: "模型白名單",
      modelWhitelistHint:
        "留空則對所有模型生效。支持精確匹配和通配符前綴（如 claude-opus-*）",
      modelPatternPlaceholder: "例如: claude-opus-* 或 claude-opus-4-6",
      addModelPattern: "添加模型規則",
      removePattern: "移除",
      fallbackAction: "未匹配模型處理方式",
      fallbackActionHint: "當請求模型不在白名單中時的處理方式",
      fallbackErrorMessagePlaceholder: "未匹配模型被攔截時返回的自定義錯誤訊息",
      quickPresets: "快捷預設",
      presetOpusOnly: "僅 Opus 允許 1M",
      presetOpusOnlyDesc: "Opus 透傳，其他模型過濾",
      commonPatterns: "常用模式",
    },
    openaiFastPolicy: {
      title: "OpenAI Fast/Flex 策略",
      description:
        "基於請求體 service_tier 字段攔截/過濾/透傳 OpenAI fast(priority)、ultrafast 與 flex 請求；僅作用於 OpenAI 網關。“全部 tier 值”僅包含顯式傳入的 tier。",
      empty: "尚未配置任何規則。點擊下方按鈕新增。",
      ruleHeader: "規則 #{index}",
      removeRule: "刪除規則",
      addRule: "新增規則",
      saveHint: "儲存時隨系統設定一起提交（點擊頁面底部「儲存」按鈕）。",
      serviceTier: "service_tier 匹配",
      tierAll: "全部 tier 值",
      tierMissing: "省略 tier",
      tierPriority: "priority（fast）",
      tierUltrafast: "ultrafast",
      tierFlex: "flex",
      action: "處理方式",
      actionPass: "透傳（保留 service_tier）",
      actionFilter: "過濾（移除 service_tier）",
      actionForcePriority: "強制設定 priority（fast）",
      actionBlock: "攔截（拒絕請求）",
      scope: "生效範圍",
      scopeAll: "全部帳戶",
      scopeOAuth: "僅 OAuth 帳戶",
      scopeAPIKey: "僅 API Key 帳戶",
      scopeBedrock: "僅 Bedrock 帳戶",
      userIds: "指定用戶",
      userIdsHint:
        "輸入任意電郵關鍵詞進行模糊搜索。留空表示對全部 Sub2API 用戶生效；選中用戶的 API Key 請求優先匹配用戶規則。",
      userSearchPlaceholder: "輸入用戶電郵搜索",
      userSearchEmpty: "未找到匹配用戶",
      userDeleted: "（已刪除）",
      userIdFallback: "用戶 #{id}",
      removeUser: "移除用戶",
      errorMessage: "錯誤訊息",
      errorMessagePlaceholder: "攔截時返回的自定義錯誤訊息",
      errorMessageHint: "留空則使用預設錯誤訊息。",
      modelWhitelist: "目標模型",
      modelWhitelistHint:
        "列表內模型使用“處理方式”，列表外模型使用“其他模型處理方式”。留空時“處理方式”應用於全部模型。支持精確匹配與前綴通配符（如 gpt-5.6*）。",
      modelPatternPlaceholder: "例如: gpt-5.6-sol 或 gpt-5.6*",
      addModelPattern: "添加目標模型",
      fallbackAction: "其他模型處理方式",
      fallbackActionHint: "僅應用於目標列表之外的模型。",
      fallbackErrorMessagePlaceholder: "其他模型被攔截時返回的自定義錯誤訊息",
      summaryTargetModels: "目標模型",
      summaryAllModels: "全部模型",
      summaryOtherModels: "其他模型",
      summaryAction: {
        pass: "透傳",
        filter: "過濾",
        block: "攔截",
        force_priority: "強制 priority",
      },
    },
    wechatConnect: {
      title: "微信登入",
      description: "用於微信開放平台或公眾號/小程序的第三方登入配置。",
      enabledLabel: "啟用微信登入",
      enabledHint: "開啟後可使用微信第三方登入回調與授權配置。",
      appIdLabel: "AppID",
      appIdPlaceholder: "微信開放平台 AppID",
      appSecretLabel: "AppSecret",
      appSecretConfiguredPlaceholder: "密鑰已配置，留空以保留當前值。",
      appSecretPlaceholder: "微信開放平台 AppSecret",
      appSecretConfiguredHint: "密鑰已配置，留空以保留當前值。",
      appSecretHint: "填寫後會覆蓋當前微信密鑰。",
      modeLabel: "模式",
      openModeLabel: "非微信環境使用開放平台",
      openModeHint: "瀏覽器不在微信內時，自動走開放平台掃碼授權。",
      mpModeLabel: "微信環境使用公眾號",
      mpModeHint: "瀏覽器在微信內時，自動走公眾號授權。",
      redirectUrlLabel: "回調地址",
      redirectUrlPlaceholder:
        "https://your-site.com/api/v1/auth/oauth/wechat/callback",
      generateAndCopy: "使用當前站點生成並複製",
      redirectUrlSetAndCopied: "已使用當前站點生成回調地址並複製到剪貼板",
      frontendRedirectUrlLabel: "前端回調地址",
      frontendRedirectUrlPlaceholder: "/auth/wechat/callback",
      frontendRedirectUrlHint:
        "通常用於前端路由回調地址，需與後端配置保持一致。",
    },
    authSourceDefaults: {
      title: "認證來源預設值",
      description: "按註冊來源配置新用戶預設餘額、併發、訂閱與授權策略。",
      requireEmailLabel: "第三方註冊強制補充電郵",
      requireEmailHint:
        "啟用後，Linux DO、OIDC、微信註冊缺少電郵時必須先補充電郵地址。",
      enabledHint:
        "以下預設值會在該來源註冊新用戶時發放；首次綁定時授權僅作用於已有帳戶綁定該來源。",
      sources: {
        email: {
          title: "電郵註冊",
          description: "適用於電郵密碼註冊的新用戶預設配額。",
        },
        linuxdo: {
          title: "Linux DO 登入",
          description: "適用於 Linux DO 第三方註冊的新用戶預設配額。",
        },
        oidc: {
          title: "OIDC 登入",
          description: "適用於 OIDC 第三方註冊的新用戶預設配額。",
        },
        wechat: {
          title: "微信登入",
          description: "適用於微信第三方註冊的新用戶預設配額。",
        },
      },
      grantOnFirstBindLabel: "首次綁定時授權",
      grantOnFirstBindHint: "已有帳戶首次綁定該來源時發放預設權益。",
      defaultSubscriptionsLabel: "預設訂閱",
      defaultSubscriptionsHint:
        "僅對當前認證來源生效，未配置時不追加來源專屬訂閱。",
      noSourceSubscriptions: "當前來源未配置專屬預設訂閱。",
      platformQuotasOverride: "平台限額覆蓋",
      platformQuotasOverrideHint:
        "留空的字段繼承「系統預設平台限額」；填 0 表示禁止該窗口使用。",
    },
    paymentVisibleMethods: {
      methodLabel: "{title} 可見方式",
      methodHint: "控制前台結算頁是否展示該方式，以及展示時使用的來源鍵。",
      sourceLabel: "支付來源",
      sourceHint:
        "支付方式是否可用由已啟用的服務商決定。僅有一個服務商時可自動選擇；多個服務商共用此方式時，請明確選擇來源。新增服務商不會自動切換。",
      sourceRequiredError: "{title} 已啟用，請先選擇支付來源。",
    },
    openaiExperimentalScheduler: {
      title: "OpenAI 實驗調度策略",
      description:
        "預設關閉。開啟後僅影響本網關在 OpenAI 帳戶間的實驗性調度選擇邏輯，不代表上游 OpenAI 官方能力。",
      lowRatePriorityTitle: "低倍率優先",
      lowRatePriorityDescription:
        "開啟後優先選擇計費倍率較低的帳戶；倍率相同時，再比較帳戶優先級和當前負載等。啟用實驗調度策略後，此開關不生效。",
      oauthRateTitle: "OAuth 調度參考倍率",
      oauthRatePriorityDescription:
        "OAuth 帳戶按此參考倍率參與低倍率優先排序；留空時使用各自的帳戶倍率。API Key 帳戶優先使用有效探測倍率，無有效探測時使用帳戶倍率。",
      oauthRateWeightedDescription:
        "計算“計費倍率”得分時，OAuth 帳戶使用此參考倍率；留空時使用各自的帳戶倍率。API Key 帳戶優先使用有效探測倍率，無有效探測時使用帳戶倍率。",
      oauthRateInvalid:
        "OAuth 調度參考倍率必須是非負數字，或留空以使用帳戶倍率。",
      stickyWeightedTitle: "粘性加權",
      stickyWeightedDescription:
        "開啟後 previous_response_id 和 session_hash 粘性進入高級調度打分；關閉時仍按舊邏輯硬命中粘性帳戶。",
      subscriptionPriorityTitle: "訂閱優先",
      subscriptionPriorityDescription:
        "開啟後先在 ChatGPT 訂閱帳戶池中按權值選取；訂閱池拿不到席位時再回退到非訂閱帳戶池。",
      weightsTitle: "調度權值覆蓋",
      weightsDescription:
        "留空時使用配置/環境變量值；配置未設定時使用內置預設值。頁面非空設定優先。",
      defaultPlaceholder: "配置/預設：{value}",
      topKLabel: "TopK",
      priorityWeight: "優先級",
      loadWeight: "負載",
      queueWeight: "排隊",
      errorRateWeight: "錯誤率",
      ttftWeight: "首包延遲",
      resetWeight: "重置窗口",
      quotaHeadroomWeight: "額度餘量",
      upstreamCostWeight: "計費倍率",
      previousResponseWeight: "previous_response 粘性",
      sessionStickyWeight: "session_hash 粘性",
    },
    usageRecords: {
      title: "使用記錄",
      description: "與終端用戶可見的用量及失敗請求記錄相關的設定。",
    },
    user_error_view: {
      label: "允許用戶查看自己的錯誤請求",
      description:
        "開啟後，用戶可在用量頁查看自己失敗請求的精簡資訊（不含內部/上游錯誤細節）。需運維監控開啟才有數據。",
    },
    long_context_badge: {
      label: "展示長上下文計費標識",
      description:
        "開啟後，使用詳情中觸發長上下文階梯計費的記錄會在費用旁顯示 x2 標識；預設開啟。",
    },
    cache_rate: {
      label: "顯示使用記錄快取率",
      description:
        "開啟後，使用記錄的狀態列顯示單條請求的快取率。關閉後管理端和用戶端都不顯示。預設開啟。",
    },
    cache_rate_to_users: {
      label: "向用戶展示快取率",
      description:
        "開啟後，用戶在自己的用量頁也能看到單條請求的快取率。預設關閉，僅管理端可見。",
    },
    upstream_response_model_to_users: {
      label: "向用戶展示上游實際響應模型",
      description:
        "開啟后，用戶在用量記錄中可以看到上游響應里聲明的實際模型。默認關閉，僅管理端可見。不影響計費，也不會展示映射后的請求模型或帳號信息。",
    },
    saveSettings: "儲存設定",
    saving: "儲存中...",
    settingsSaved: "設定儲存成功",
    smtpConnectionSuccess: "SMTP 連接成功",
    testEmailSent: "測試電郵發送成功",
    failedToLoad: "載入設定失敗",
    failedToSave: "儲存設定失敗",
    failedToTestSmtp: "SMTP 連接測試失敗",
    failedToSendTestEmail: "發送測試電郵失敗",
  },

  // Error Passthrough Rules
  errorPassthrough: {
    title: "錯誤透傳規則",
    description: "配置上游錯誤如何返回給用戶端",
    createRule: "建立規則",
    editRule: "編輯規則",
    deleteRule: "刪除規則",
    noRules: "暫無規則",
    createFirstRule: "建立第一條錯誤透傳規則",
    allPlatforms: "所有平台",
    passthrough: "透傳",
    custom: "自定義",
    code: "狀態碼",
    body: "訊息體",
    skipMonitoring: "跳過監控",

    // Columns
    columns: {
      priority: "優先級",
      name: "名稱",
      conditions: "匹配條件",
      platforms: "平台",
      behavior: "響應行為",
      status: "狀態",
      actions: "操作",
    },

    // Match Mode
    matchMode: {
      any: "錯誤碼 或 關鍵詞",
      all: "錯誤碼 且 關鍵詞",
      anyHint: "狀態碼匹配任一錯誤碼，或訊息包含任一關鍵詞",
      allHint: "狀態碼匹配任一錯誤碼，且訊息包含任一關鍵詞",
    },

    // Form
    form: {
      name: "規則名稱",
      namePlaceholder: "例如：上下文超限透傳",
      priority: "優先級",
      priorityHint: "數值越小優先級越高，優先匹配",
      description: "規則描述",
      descriptionPlaceholder: "描述此規則的用途...",
      matchConditions: "匹配條件",
      errorCodes: "錯誤碼",
      errorCodesPlaceholder: "422, 400, 429",
      errorCodesHint: "多個錯誤碼用逗號分隔",
      keywords: "關鍵詞",
      keywordsPlaceholder: "每行一個關鍵詞\ncontext limit\nmodel not supported",
      keywordsHint: "每行一個關鍵詞，不區分大小寫",
      matchMode: "匹配模式",
      platforms: "適用平台",
      platformsHint: "不選擇表示適用於所有平台",
      responseBehavior: "響應行為",
      passthroughCode: "透傳上游狀態碼",
      responseCode: "自定義狀態碼",
      passthroughBody: "透傳上游錯誤資訊",
      customMessage: "自定義錯誤資訊",
      customMessagePlaceholder: "返回給用戶端的錯誤資訊...",
      skipMonitoring: "跳過運維監控記錄",
      skipMonitoringHint: "開啟後，匹配此規則的錯誤不會被記錄到運維監控中",
      enabled: "啟用此規則",
    },

    // Messages
    nameRequired: "請輸入規則名稱",
    conditionsRequired: "請至少配置一個錯誤碼或關鍵詞",
    ruleCreated: "規則建立成功",
    ruleUpdated: "規則更新成功",
    ruleDeleted: "規則刪除成功",
    deleteConfirm: '確定要刪除規則 "{name}" 嗎？',
    failedToLoad: "載入規則失敗",
    failedToSave: "儲存規則失敗",
    failedToDelete: "刪除規則失敗",
    failedToToggle: "切換狀態失敗",
  },

  // TLS 指纹模板
  tlsFingerprintProfiles: {
    title: "TLS 指紋模板",
    description: "管理 TLS 指紋模板，用於模擬特定用戶端的 TLS 握手特徵",
    createProfile: "建立模板",
    editProfile: "編輯模板",
    deleteProfile: "刪除模板",
    noProfiles: "暫無模板",
    createFirstProfile: "建立你的第一個 TLS 指紋模板",

    columns: {
      name: "名稱",
      description: "描述",
      grease: "GREASE",
      alpn: "ALPN",
      actions: "操作",
    },

    form: {
      pasteYaml: "粘貼 YAML 配置",
      pasteYamlPlaceholder: "將 TLS 指紋採集器複製的 YAML 粘貼到這裏...",
      pasteYamlHint:
        "粘貼從 TLS 指紋採集器複製的 YAML 配置，自動填充所有字段。",
      openCollector: "打開採集器",
      parseYaml: "解析 YAML",
      yamlParsed: "YAML 解析成功，字段已自動填充",
      yamlParseFailed: "YAML 解析失敗：未找到 name 字段",
      name: "模板名稱",
      namePlaceholder: "例如 macOS Node.js v24",
      description: "描述",
      descriptionPlaceholder: "可選的模板描述",
      enableGrease: "啟用 GREASE",
      enableGreaseHint: "在 TLS ClientHello 擴展中插入 GREASE 值",
      cipherSuites: "密碼套件",
      cipherSuitesHint: "逗號分隔的十六進制值，例如 0x1301, 0x1302, 0xc02c",
      curves: "橢圓曲線",
      curvesHint: "逗號分隔的曲線 ID",
      pointFormats: "點格式",
      signatureAlgorithms: "簽名算法",
      alpnProtocols: "ALPN 協議",
      alpnProtocolsHint: "逗號分隔，例如 h2, http/1.1",
      supportedVersions: "支持的 TLS 版本",
      keyShareGroups: "密鑰共享組",
      pskModes: "PSK 模式",
      extensions: "擴展",
    },

    deleteConfirm: "刪除模板",
    deleteConfirmMessage:
      '確定要刪除模板 "{name}" 嗎？使用此模板的帳戶將回退到內置預設值。',
    createSuccess: "模板建立成功",
    updateSuccess: "模板更新成功",
    deleteSuccess: "模板刪除成功",
    loadFailed: "載入模板失敗",
    saveFailed: "儲存模板失敗",
    deleteFailed: "刪除模板失敗",
  },
};
