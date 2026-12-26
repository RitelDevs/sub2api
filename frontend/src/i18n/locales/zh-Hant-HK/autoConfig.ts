export default {
  accountDefaults: {
    title: "OpenAI 套餐模板",
    hint: "新增 OpenAI OAuth 帳號時立即按套餐應用程式模板。請同時開啟上方的 OAuth 首次設定，並選擇共用分組。",
    scopeHint:
      "套餐值替代通用的容量和模型設定。保存後作用於新帳戶，不重設已有帳號的容量或分組。",
    empty: "請先添加套餐模板及其允許的模型，再啟用此設定。",
    summary: "並行 {concurrency} · 負載 {load} · 優先級 {priority}",
    preserve: "與併發數相同",
    loadHint: "負載因子留空時預設與併發數相同。優先級數值越小越優先。",
    namePrefix: "帳號名稱前綴",
    namePrefixHint:
      "新增帳號時添加，已有相同前綴不重複添加；以 #Self 開頭的名稱保持原樣。末尾空格會保留。",
    selfPriority: "#Self 帳號優先級",
    selfPriorityHint:
      "對所有平台建建帳號、修改名稱或優先級時生效。留空則不覆蓋優先級。",
    invalidSelfPriority: "#Self 優先級須為 0–10000 的整數，或留空。",
    invalidNamePrefix: "名稱前綴最多 100 個 UTF-8 字節，不能含控制字符。",
    models: "允許的模型與映射",
    modelsHint:
      "僅允許這裏列出的請求模型。直通模型的兩側填寫相同名稱；匯入的其他模型規則會被替換。",
    removeTier: "移除此套餐模板",
    plan: "要添加的套餐",
    addTier: "添加套餐模板",
    countries: "獨佔代理的出口國家",
    countriesHint:
      "填寫逗號分隔的兩位國家代碼。配置後會選擇經檢測、未佔用且出口 IP 不重覆的代理；留空則儲留匯入代理。",
    exclusionsHint:
      "已儲留 {count} 個帳戶的模型排除規則，品質聯動規則繼續生效。",
    templatesRequired: "啟用套餐預設設定前，請至少添加一個套餐模板。",
    modelsRequired: "每個套餐模板至少需要一個允許的模型。",
    invalid:
      "並行和負載因子須為 1–10000 的整數，優先級須為 0–10000 的整數。負載因子可留空。",
    invalidCountries: "請使用兩位國家代碼，例如 US、GB 或 DE。",
    plans: {
      free: "Free",
      go: "Go",
      plus: "Plus",
      prolite: "Pro5x (Pro100)",
      pro: "Pro20x (Pro200)",
      promax: "Pro500",
      business_premium: "Business Premium",
      business: "Business / Team",
    },
  },

  pool: {
    coverage: "有效週額度樣本 {count} / {total}；未知不計入剩餘均值",
    nextReset: "最近預計重置：",
    settings: "觸發與恢複設定",
    dispositionSettings: "新號加入後的處置設定",
    title: "OAuth 與渠道 Key 帳號自動調度",
    description:
      "統一管理自建 OAuth 號池與渠道 API Key 號池。自動開啟與新號加入後的處置分別啟停，目標名單分別保留；修改後儲存生效。",
    customize: "設定觸發與恢複選項",
    configuredHint:
      "按下方條件檢查 OpenAI 自建號池，滿足條件後開啟所選渠道帳號。各項條件和恢複動作均可設定。",
    mode: "執行方式",
    execute: "自動執行",
    observe: "僅觀察，記錄判斷，不修改帳號",
    scope: "自建 OAuth 號池監測範圍",
    all: "全部 OpenAI OAuth 母帳號",
    groups: "指定 OpenAI 分組",
    accounts: "手選 OpenAI OAuth 帳號",
    scopeHint:
      "只統計當前範圍的 OpenAI OAuth 母帳戶；按分組監測成員動態變化。開啟渠道不改變分組與模型映射，請確認目標帳號覆蓋所需模型和業務分組。",
    conditions: "觸發條件",
    capacity: "自建號池容量不足時開啟渠道",
    capacityMode: "容量判定方式",
    availableMode: "無可調度帳號 / 可調度帳戶不足",
    quotaMode: "僅按有效額度耗盡證據判斷",
    threshold: "剩餘可用帳號數 ≤",
    quality: "OAuth 請求品質下降時開啟渠道",
    samples: "品質判定最小請求樣本數",
    combination: "多個條件的關係",
    any: "任一滿足（OR）",
    every: "全部滿足（AND）",
    unknownHint:
      "嚴格額度模式要求完整有效額度證據。空池、讀取失敗、樣本不足或額度未知均不當作耗盡；質量統計只含監測範圍內的 OAuth 請求。",
    triggerSeconds: "條件持續時間（秒）",
    cooldown: "最短動作間隔（秒）",
    recovery: "自建號池恢復後的渠道動作",
    keep: "保持開啟，手動關閉",
    close: "穩定恢復後關閉調度",
    pause: "穩定恢復後臨時暫停，到期恢復",
    recoveryAvailable: "恢復所需可調度帳戶數 ≥",
    recoverySeconds: "恢復穩定時間（秒）",
    recoveryHint:
      "恢復處置只作用於本規則自動開啟且此後未被修改的帳號。新 OAuth 加入後的處置獨立生效；選擇保持開啟不會關閉該獨立規則。",
    cancelPending:
      "停用或修改規則時，取消本規則已排的恢複任務（預認保留；不含人工任務及新號加入任務）",
    manualHint:
      "同一故障週期只開啟一次。手動修改後不會在下一輪重新開啟；修改並儲存本策略可重新納入控制。自動開啟會撤銷本面板的舊配對任務，保留其他人工/每日任務。仍在兜底期間延後本面板的關閉動作。調度開關影響帳號所有分組，開啟不代表已經成功接管流量。",
    pauseAll: "暫停兩條自動規則（保存後生效）",
    copyTargets: "將開啟名單複製到新號加入後的處置名單",
    channelCount: "自動開啟目標 {count} 個",
    status: "後台狀態",
    snapshot: "統計時間：",
    savedStatus: "顯示已儲存規則的快照；超過 45 秒請刷新核實",
    since: "目前等待開始：",
    history: "最近 100 條執行結果",
    quotaSummary:
      "有效週額度剩餘均值 {mean}% / 中位數 {median}%（未知樣本不計入）",
    missing: "帳號或分組已失效",
    loadFailed: "監測帳號列表載入不完整或含失效選擇，請重試或移除失效項。",
    invalid: "請檢查監測範圍、觸發條件和整數時間；恢復帳戶數須大於觸發閾值。",
    timerSource: "號池恢復自動處置",
    cancelled: "號池規則變更後取消",
    channelStats: { open: "已開調度", standby: "待命", invalid: "失效選擇" },
    stats: {
      total: "自建帳號",
      available: "可調度",
      exhausted: "額度耗盡",
      unknown: "額度未知",
    },
    phases: {
      fallback_active: "兜底已啟用",
      disabled: "已關閉",
      watching: "觀察中",
      waiting_trigger: "故障條件滿足 / 等待開啟",
      waiting_recovery: "已恢複 / 等待處置",
      unknown: "資料不足",
    },
    actions: {
      open: "開啟",
      disable: "關閉",
      pause: "臨時暫停",
    },
    results: {
      changed: "已開啟",
      scheduled: "已建建定時任務",
      missing: "帳號不存在",
      ineligible: "帳號狀態不允許",
      manual_override: "帳號已變更，保留現狀",
      pending_task: "有其他待執行任務，跳過",
      already_open: "原本已開啟",
    },
  },
  oauthPool: {
    removeMissing: "清理 {count} 條已刪除代理引用",
    title: "OAuth 帳號代理池",
    manage: "在 IP 管理中維護",
    summary: "OAuth 帳號代理池 · {count} 條",
    assignmentHint:
      "新 OAuth 帳號使用 IP 管理中的代理池。北京時間每天每個 IP 只分配一次，無可用 IP 時停止分配，禁止直連和回退。",
    empty: "代理池為空，請先在 IP 管理中加入靜態公網代理。",
    allProxies: "全部代理",
    member: "OAuth 代理池",
    loadingFailed: "OAuth 代理池讀取失敗，請重新整理後重試。",
    addSelected: "將選中項加入 OAuth 池",
    removeSelected: "將選中項移出 OAuth 池",
    addFiltered: "將目前篩選加入 OAuth 池",
    removeFiltered: "將目前篩選移出 OAuth 池",
    actionHint:
      "搜尋或篩選後可直接批量加入、移出；也可操作列表中已選的代理。僅允許有效靜態公網 IP，禁止代理回退。若批量操作期間代理發生變化，請重新整理後再次操作以包含可能遺漏的匹配項。",
    noEligible: "目前範圍沒有可加入的有效靜態代理。",
    emptyEnabled:
      "代理分配已開啟，不能移出最後一個代理；請先關閉自動配定中的代理分配。",
    saved: "OAuth 代理池已更新，共 {count} 條。",
    saveFailed: "儲存失敗，請重新整理後重試；現有池成員不會被清空。",
  },

  staticProxy: {
    todayCount: "當日 OAuth 使用次數",
    todayHint:
      "按北京時間統計自動設定選中 IP 的次數：授權準備與新帳號分配分別計數；已提交的授權準備即使失敗或預約過期也保留次數。相同 IP 的代理條目共享計數，次日歸零；從啟用此版本後開始記錄。",
    proxy: "代理 IP",
    boundCount: "綁定帳號數",
    enable: "自動設定代理 IP",
    hint: "僅用於所選平台的新 OAuth 帳號。從 IP 管理中的 OAuth 帳號代理池中隨機選擇北京時間當天未使用的 IP；同一天每個 IP 只能選擇一次，次日可再次使用。當天 IP 用盡時停止分配，請先補充 IP 代理池再添加 OAuth 帳號。代理綁定與帳號建立一併儲存後才允許調度或探測；無有效代理時建建失敗，禁止直連和代理回退。已有帳戶不變。 遠端 2FA 先完成授權，匯入帳號時再綁定業務代理；本地 Worker 必須先綁定再授權。 完成本機授權並綁定代理後，業務請求複用帳號會話和固定出口，不重複進行票據衝突攔截；不再提供跨帳號借票。",
    loadFailed: "代理池載入失敗，已選項會保留。",
    bindings: "{count} 個綁定帳號",
    unavailable: "目前不可用（不會用於分配）",
    empty: "沒有可用靜態代理，請先在代理管理中添加並關閉回退。",
    select: "請先在 IP 管理中加入至少一個靜態代理。",
  },
  rpm: {
    label: "RPM 限制",
    hint: "OpenAI OAuth 首次設定時寫入帳號，預認 200；0 表示關閉。僅在啟用首次設定後應用於新建或導入帳戶，不修改已有帳號。",
    invalid: "RPM 限制須為 0–10000 的整數",
  },
  importSchedulingHint:
    "取消勾選後，新帳號仍儲存憑據並應用首次配置，調度保持關閉。停用首次配置後，這兩個選項均不生效。",
  twoFALoginScheduling: "2FA 登錄自動啟用調度",
  jsonImportScheduling: "JSON 導入自動啟用調度",
  apikeyDisposition: {
    timerSource: "OAuth 首次配置自動處置",
    superseded: "帳號已變更或配對關閉未執行，已跳過自動處置",
    title: "API Key 帳戶自動處置",
    hint: "所選平台的新 OAuth 帳號完成首次配置後，自動暫停或關閉指定 API Key 帳號的調度。已有帳號、重新授權和手動編輯不觸發。",
    initialDisabled: "首次配置尚未啟用；本規則將在首次配置啟用後觸發。",
    action: "處置方式",
    pause: "臨時暫停調度，到期恢復",
    disable: "關閉調度，不自動恢復",
    delay: "首次配置後延遲（分鐘）",
    duration: "暫停時長（分鐘，180 = 3 小時）",
    timezone: "任務展示時區",
    scope: "處置範圍",
    manual: "手動勾選 API Key 帳號",
    allGroups: "所選分組內全部 API Key 帳號",
    groupHint:
      "每次觸發時確定所選分組中的同平台 API Key 母帳號，多個分組合併去重。關閉的是帳號全局調度，也會影響該帳號所在的其他分組。",
    accounts: "API Key 帳號名單（最多 1000 個）",
    selectionHint:
      "重用帳號選擇器；按名稱、#ID、分組篩選，可全選篩選結果或逐個勾選，跨頁保留選擇。帳號全局調度會影響其所有分組。",
    selectionLimit: "已達 1000 個帳號上限",
    accountsFailed:
      "帳號列表載入不完整，已保留選擇。請重新整理後再啟用，也可先關閉本規則。",
    unavailableHint:
      "部分已選帳號不存在或不屬於當前平台的 API Key 母帳號，請取消勾選後儲存。",
    invalid:
      "請選擇帳號或分組；延遲為 0～43200 整數分鐘，暫停為 1～43200 整數分鐘。",
    executionHint:
      "預設關閉。0 分鐘表示下次後台輪詢執行（約 30 秒）；暫停從實際關閉時計時。跳過已關閉調度、無效帳號和已有待執行定時任務，不因連續匯入延長暫停。任務直接顯示在帳號列表，可手動取消；手動調度變更會取消待執行任務。帳號在暫停後被其他操作修改時不自動恢復。規則停用或修改不撤銷已創建的任務。若同一帳號啟用了兜底處置，兜底仍可按其規則重新開啟調度。",
  },
  apikeyFallback: {
    title: "兜底處置",
    hint: "獨立於首次配置。OpenAI OAuth 帳號全部不可調度，或選定週期內的 OpenAI OAuth 指標低於所填閾值時，自動開啟勾選 API Key 帳號的調度；兩項條件滿足任意一項即可。",
    metric: "監控指標",
    metrics: {
      sla: "OpenAI OAuth SLA",
      health_score: "OpenAI OAuth 請求健康分數",
    },
    threshold: "低於此閾值時開啟",
    scoreUnit: "分",
    window: "數據週期（分鐘）",
    minutes: "分鐘",
    accounts: "兜底 OpenAI API Key 帳號（最多 100 個）",
    selectionHint:
      "僅列出啟用狀態、未過期的 OpenAI API Key 母帳號，包含調度已關閉的帳號。可按名稱、#ID 或分組篩選；跨頁保留勾選，批量選擇最多保留 100 個帳號。",
    selectionLimit: "已達 100 個上限，請先取消其他帳號",
    reloadAccounts: "刷新帳號列表",
    schedulingOn: "調度已開啟",
    schedulingOff: "調度已關閉",
    noAccounts: "暫無啟用狀態的 OpenAI API Key 帳號。",
    accountsFailed:
      "未能取得完整帳號列表，已保留選擇。請刷新列表後再啟用；仍可關閉此規則。",
    retainedIds: "保留的帳號 ID：",
    unavailableHint:
      "已選帳號不可用，已保留選擇。請取消勾選後再啟用；仍可關閉此規則。",
    unavailableAccount: "帳號不存在、不符合條件或已停用",
    chooseAccounts: "請至少勾選一個可用的 OpenAI API Key 帳號。",
    invalid:
      "請選擇有效指標、0～100 的閾值、1～1440 的整數分鐘週期，以及最多 100 個不同的有效帳號。",
    recoveryHint:
      "僅統計可歸因於 OpenAI OAuth 帳號的請求；API Key、Qwen 等兼容接口流量及無法歸屬的錯誤不參與指標計算。健康分數不包含全站基礎設施和後台任務。沒有有效樣本時不觸發指標條件。規則只自動開啟帳號，恢復後需手動關閉兜底帳號；停用本規則也不會關閉已開啟的帳號。",
    status: "最近檢查",
    refreshStatus: "刷新狀態",
    statusFailed: "狀態刷新失敗，仍顯示上一次檢查結果。",
    notChecked: "尚無檢查結果；保存並啟用後由後台檢查。",
    lastChecked: "檢查時間：",
    lastMetricChecked: "指標統計時間：",
    oauthAvailable: "可調度 OAuth：",
    samples: "有效樣本：",
    lastTrigger: "最近觸發原因：",
    lastEnabled: "最近開啟時間：",
    reasons: {
      oauth_unavailable: "OAuth 帳號全部不可調度",
      metric_below_threshold: "OAuth 請求指標低於閾值",
    },
    errors: {
      accounts_unavailable: "帳號狀態讀取失敗。",
      metric_unavailable: "監控指標讀取失敗。",
      account_enable_failed: "部分兜底帳號開啟失敗，請檢查帳號狀態。",
    },
  },
  degradation: {
    independentScope:
      "429 觸發統計與複測只看實際轉發到 Sol、Astra 的請求，排除 gpt-6-sol：該模型自身的 429 限流不作為降智依據。每個帳號和模型取最近一小時內最多 200 個業務樣本。複測確認後執行下方勾選的帳號處置動作。啟用模型限制時，按保留模型白名單更新帳號映射。",
    independentSamples: "最少業務請求樣本（20–200）",
    independentHint:
      "啟用後，業務 429 達到閾值會對原帳號和模型發起複測。只有同一輪複測連續 5 次收到上游 HTTP 429，才執行降智後處置。逾時、空答、截斷和正文裏的數字 429 都不能計入連續 429。",
    independentEnable: "達到 429 閾值後自動複測",
    title: "降智後處置",
    hint: "普通探針分支保留原確認流程。HTTP 429 壓力只觸發下方獨立測試，不代表答案錯誤，也不直接降低帳號併發。",
    conditions: "判斷條件（滿足任一項）",
    conditionsRequired: "請勾選 429 條件或啟用糖果題複核。",
    candyRetest:
      "即時複核兩次糖果題，每次答錯或答題限流（HTTP 429）均計入處置條件",
    probeEvent: "降智 {percent}% ≥ {threshold}% · {samples} 個明確輪次",
    candyEvent: "{model} 糖果複核 · 答錯 {wrong} 次，答題限流 {rateLimited} 次",
    upstream429: "429 錯誤率過高",
    upstreamErrorThreshold: "上游錯誤率閾值（%）",
    upstream429ShareThreshold: "429 佔錯誤響應閾值（%）",
    upstream429Hint:
      "按原帳號和目標模型統計 HTTP 錯誤率與錯誤中的 429 佔比。每個業務請求跨重試只計一次，以首次 HTTP 響應為準；無響應的傳輸錯誤和後台測試不計入。",
    upstream429Event:
      "429 錯誤過高 · 錯誤 {failures}/{total}（閾值 {errorThreshold}%）· 429 {rateLimited}/{failures}（閾值 {shareThreshold}%）· 本進程 HTTP 響應 · {actions} · 窗口 {start} — {end}",
    threshold: "降智率閾值（%）",
    actions: "達到閾值後執行（可多選）",
    limitConcurrency: "限制併發",
    limitModels: "限制模型",
    limitGroups: "限制分組",
    actionsRequired: "啟用時至少勾選一項處置。",
    concurrency: "目標併發數（默認 10）",
    thresholdRequired: "請先設置閾值；未設置時不能啟用。",
    models: "處置後模型範圍（與帳號已有授權取交集）",
    empty: "沒有允許模型時關閉帳號調度；可在帳號編輯中配置模型後重新開啟。",
    groups: "關閉這些分組的帳號綁定",
    groupsHint:
      "選擇最多 100 個分組。被處置帳號會移出這些分組，之後可在帳號編輯中重新綁定；保留其他分組，不會關閉分組本身或影響組內其他帳號。",
    groupsRequired: "請至少勾選一個要關閉綁定的分組。",
    unavailableGroup: "分組不可用，已保留選擇；取消勾選可移除此 ID",
    scope:
      "處置只執行一次，直接修改帳號的併發、模型映射或分組綁定，之後可在帳號編輯中查看和調整。併發只降低；模型與已有授權取交集，沒有允許模型時關閉調度。指標改善、關閉開關或修改閾值不會回改已有帳號配置。",
    invalid:
      "請至少勾選一個判斷條件和一項處置；質量檢測閾值為 0–100%，HTTP 兩項閾值須大於 0 且不超過 100%；檢查已勾選項的目標併發（1–10000 的整數）、精確模型 ID（最多 500 個）或分組選擇（1–100 個）。",
    event:
      "降智 {percent}% ≥ {threshold}% · {samples} 個明確輪次 · {actions} · 窗口 {start} — {end}",
    concurrencyEvent: "併發 {before} → {after}",
    modelsEvent: "模型：{models}",
    groupsEvent: "所選分組：{groups}；實際移出：{removed}",
  },
  selection: {
    accountHint:
      "此帳號保留首次模型範圍（空範圍表示禁用全部）。普通保存和重新授權會保留；更改模型映射會轉為手動配置。",
    takeOver: "保存時由手動模型配置接管（解除首次範圍；空映射將恢復默認支持）",
    title: "首次模型選擇",
    enable: "為新 OAuth 帳號限定模型範圍",
    hint: "關閉或未設置時保持原模型行為。啟用後只允許勾選的具體請求模型及目標模型；候選來自帳號編輯的同一平台模型目錄，不代表上游一定可用。",
    all: "勾選全部候選",
    none: "取消全部勾選",
    custom: "添加自定義模型（精確名稱）",
    add: "添加並勾選",
    empty:
      "當前全不選：保存後，新帳號將不支持任何模型。這與帳號編輯的空映射恢復默認不同；如需沿用原行為，請關閉模型範圍。",
    scope:
      "僅初始化新帳號，已有帳號和重新授權不受模板影響。導入白名單與選擇取交集；映射源和目標都須勾選。自動模型同步不會恢復排除項；手動更改帳號模型範圍後由手動配置接管。",
  },
  admission: {
    pending: "待準入：21 連續 {count}/{required}",
    passed: "準入已通過",
    isolated: "已隔離：停止自動升檔",
    isolationPending: "隔離分組不可用，已暫停客戶調度并等待隔離",
    streak29: "29 連續 {count}/{required}",
    outcomes: {
      admission_passed: "準入通過，已開放調度",
      admission_isolated: "已移入隔離分組",
      admission_conflict: "準入快照不匹配，未修改帳號",
      admission_isolation_pending: "隔離分組不可用，已暫停客戶調度",
    },
    title: "新 OpenAI 2FA 帳號先驗證再開放調度",
    hint: "僅作用于后續通過 2FA 導入新建的適用帳號；導入后固定 1 并發并關閉客戶調度，后臺測試繼續。重登和重復導入不會重新初始化。",
    model: "測試模型",
    effort: "思考等級",
    wait_seconds: "完成后等待（秒）",
    pass_count: "連續答對 21 次數",
    passed_concurrency: "通過后并發",
    isolation_count: "連續回答 29 次數",
    group: "隔離目標分組",
    chooseGroup: "請選擇啟用的 OpenAI 分組",
    unavailableGroup: "分組 #{id} 不可用，請重新選擇",
    active: "啟用",
    passHint:
      "連續 {count} 次完整答對 21 后，自動升至 {concurrency} 并發并打開調度。普通并發升檔從通過后開始計客戶成功請求。",
    isolationRule: "連續 {count} 次完整回答 29，移入所選隔離分組。",
    isolationHint:
      "隔離會移出全部原分組，保留代理和當前并發、停止自動升檔；測試繼續，后續答對不會自動恢復。此處配置保存后用于新帳號，已有帳號沿用導入時規則。其他答案、報錯或不完整回復會打斷連續計數。",
    invalid:
      "請填寫有效的測試模型、思考等級、正整數次數/并發/間隔，并選擇啟用的 OpenAI 隔離分組。",
    efforts: {
      none: "無",
      minimal: "極低",
      low: "低",
      medium: "中",
      high: "高",
      xhigh: "極高",
      max: "最大",
      ultra: "超高",
    },
  },
  quality: {
    title: "首次加入質量運維",
    hint: "選擇已有質量規則，為所選平台的新 OAuth 帳戶複製一份。留空則不自動建立。",
    none: "不自動加入質量運維",
    saved: "已儲存的質量規則副本",
    loadFailed: "質量規則列表載入失敗，已儲存的配置仍會保留。",
    copyHint:
      "複製檢測模型、計劃、處置方式及啟停狀態。儲存後與來源規則獨立；已有帳戶、重新授權和手動編輯不受影響。",
  },
  title: "自動配置",
  description:
    "統一管理 BPS 預設配置、模型計價、新 OAuth 帳戶初始化和併發升級。",
  modelBilling: {
    groups: "適用分組（每條規則獨立）",
    allGroups: "全部分組（不勾選即適用於全部，包括無分組請求）",
    selectedGroups: "僅適用於已選的 {count} 個計費分組；無分組請求不匹配",
    clearGroups: "清空選擇，適用於全部分組",
    unavailableGroup: "分組不可用，已保留選擇；取消勾選會移除此 ID",
    loadingGroups: "正在載入全部分組…",
    groupsFailed:
      "分組列表載入失敗，原範圍已保留，暫不能更改分組；重試後再編輯。",
    invalidGroups: "適用分組 ID 必須為正的安全整數。",

    title: "模型計價",
    hint: "為指定低價模型設定額外收費倍率，默認 10 倍。獨立啟用後，按每條規則所選計費分組對新請求生效；不勾選分組則適用於全部。只增加用戶 token 扣費，不改變模型基礎價格和帳戶上游成本。",
    model: "計費模型 / 前綴規則",
    multiplier: "收費倍率",
    remove: "刪除規則",
    add: "添加模型（預設 10×）",
    matchHint:
      "按實際定價採用的模型匹配，支援完整名稱或末尾 * 前綴通配。先過濾不適用當前計費分組的規則，再按精確名稱優先、最長前綴次之匹配；多條規則不重複疊加。倍率範圍為 1–1000。",
    example:
      "例如：分組倍率 0.2×、模型倍率 10×，最終 token 扣費為基礎價格的 2×，再疊加已有帳戶和高峯倍率。未匹配模型維持原計費；按次費用與搜索附加費不加倍。儲存後最多約 15 秒生效。",
    invalid:
      "請填寫 1–100 條不重複的模型規則，倍率須為 1–1000；只支持完整模型名稱或末尾 * 通配。",
  },
  mapping: {
    title: "模型映射",
    hint: "隨首次配置一起生效：為所選平台的新 OAuth 帳戶補充映射、覆蓋同名直通規則，保留已有自定義映射。OpenAI 預設示例為 gpt-5.4 → gpt-5.5，可修改或刪除全部規則。",
    from: "請求模型",
    to: "目標模型",
    add: "添加映射",
    remove: "刪除映射",
    allowlistHint:
      "沿用帳戶模型映射規則：非空映射同時作為模型白名單。需要直接使用的其他模型，請添加“模型名 → 相同模型名”。請求模型支持末尾 *，目標模型不能包含 *。",
    invalid:
      "請填寫有效的請求和目標模型（最多 256 字節，無空白或控制字符）；僅請求模型末尾允許 *。",
    duplicate: "請求模型不能重複。",
    applied: "模型映射",
    tooMany: "最多配置 100 條模型映射。",
  },
  initial: "OAuth 帳戶首次配置",
  enable: "啟用",
  initialHint:
    "僅對所選平台的新 OAuth 帳號生效，字段和開關的模板值優先於導入值。已有帳號、重新授權和手動編輯不觸發首次配置。",
  ws: {
    modeHint:
      "隨首次配置為新 OpenAI OAuth 帳號設置 WS 模式，默認上下文池；選擇“關閉”可禁用 WS。全局 WS 開關仍生效，其餘模式需 gateway.openai_ws.mode_router_v2_enabled=true 才按所選方式連接，未開啟時統一使用上下文池。",
    accelerationHint:
      "隨首次配置為新 OpenAI OAuth 帳號設置加速開關，默認不勾選。已有帳號、重新授權和手動編輯不受影響。",
  },
  platform: "OAuth 平台",
  priority: "優先級",
  load_factor: "負載因子",
  concurrency: "初始併發",
  cost_multiplier: "成本倍率",
  groups: "首次加入分組",
  totp429: {
    label: "429 後自動更換 2FA",
    hint: "隨首次配置為新 OpenAI OAuth 帳號啟用。遇到 429 時，使用憑證運營已保存的郵箱、密碼和當前 2FA 更換密鑰，新密鑰加密保存。同一帳號 1 小時內最多自動創建一次更換任務；憑據不完整或更換結果待確認時不自動更換。",
  },
  disableScheduling429: {
    label: "429 且 7 天額度超閾值後關閉調度",
    hint: "隨首次配置為新 OpenAI OAuth 帳號啟用。僅在收到上游 429 且 7 天額度使用率超過所填閾值時關閉調度，默認 98%；5 小時用量不參與判斷，無有效 7 天用量時不關閉。可手動重新開啟，也可與自動更換 2FA 同時啟用。",
    threshold: "7 天額度使用率閾值",
    invalidThreshold: "7 天額度使用率閾值必須是 0～100 之間的有效數值。",
  },
  noGroups: "暫無符合條件的啟用分組，請先在分組管理中建立。",
  loadHint:
    "優先級數值越小越優先；負載因子影響調度頻率，與實際併發上限、計費倍率獨立。",
  upgrade: "帳戶併發升級",
  upgradeHint:
    "僅處理選定分組中的真實生成請求。失敗清零成功進度並冷卻；用戶端取消不計數。併發只升不降，不修改負載因子和分組。",
  successes_per_step: "每檔連續成功次數",
  upgrade_step: "每次提升併發",
  max_concurrency: "最高併發",
  cooldown_seconds: "失敗 / 升檔後冷卻（秒）",
  upgradeGroups: "允許升級的帳戶分組",
  rule: "連續成功 {count} 次後提升 {step} 併發，最多升至 {max}。",
  saveHint: "儲存後生效；各開關獨立控制。現有帳戶不會被預設模板批量覆蓋。",
  saving: "儲存中…",
  saved: "自動配置已儲存",
  retry: "重新載入",
  loadFailed: "配置或分組載入失敗，請重試。",
  saveFailed: "儲存失敗，請檢查分組是否仍可用後重試。",
  invalid: "請檢查數值範圍，併為啟用的功能選擇分組。",
  blocked:
    "升級隊列或存儲出現異常，自動升檔已暫停。排除異常後重新儲存配置恢復。",
  progress: "本檔成功 {count}/{required}，下一檔 {next}",
  tier: "併發檔位 {current}/{max}",
  history: "自動升級記錄",
  cooling: "冷卻至 {time}",
  logs: {
    savedPlanDetail:
      "首次配置：{initial}；自動升檔：{upgrade}。按套餐（{count} 檔）套用。",
    importedProxy: "保留匯入代理",
    oauth429Detail: "被測模型 {model}：{verdicts}",
    oauth429Reasons: {
      five_consecutive_429: "追加測試連續 5 次 429",
      two_wrong_answers: "連續兩次完整錯答",
    },
    oauth429ModelBlocked: "已限制該模型",
    oauth429Verdicts: {
      rate_limited: "上游 HTTP 429",
      correct: "正確",
      incorrect: "明確錯答",
      inconclusive: "無法確定",
    },
    title: "近期日誌",
    description: "查看配置儲存、OAuth 首次配置及帳戶併發變化，按最新記錄排序。",
    filter: "篩選日誌類型",
    all: "全部類型",
    refresh: "刷新",
    time: "時間",
    account: "帳戶 / 範圍",
    event: "事件",
    detail: "變更詳情",
    snapshot: "查看配置快照",
    savedRule:
      "升檔規則：連續成功 {count} 次，提升 {step} 併發，上限 {max}，冷卻 {seconds} 秒。",
    global: "全局配置",
    empty: "暫無自動配置日誌",
    emptyFiltered: "暫無此類日誌",
    emptyHint: "儲存配置、首次應用或觸發併發變化後，可在這裏查看記錄。",
    scopeHint:
      "僅記錄此功能上線後的操作；正常請求進度與同一冷卻期內的重複失敗不逐條記錄。",
    more: "載入更多",
    loadFailed: "日誌載入失敗，請重試。已載入的記錄會保留。",
    on: "開啟",
    off: "關閉",
    savedDetail:
      "首次配置：{initial}；併發升級：{upgrade}。初始併發 {concurrency}，優先級 {priority}，負載因子 {load}。",
    initialDetail:
      "併發 {concurrency}，優先級 {priority}，負載因子 {load}；加入分組 {groups}。",
    upgradeDetail: "併發 {before} → {after}，進入 {seconds} 秒冷卻。",
    cooldownDetail:
      "請求失敗，成功進度已清零，冷卻 {seconds} 秒；併發保持 {concurrency}。",
    kinds: {
      oauth429_review_completed: "429 獨立測試完成",
      degradation_applied: "降智後處置",
      config_saved: "配置已儲存",
      initial_applied: "首次配置已應用",
      concurrency_upgraded: "併發已升級",
      failure_cooldown: "失敗冷卻",
    },
  },
  bps: {
    title: "Excel / BPS 預設配置",
    subtitle:
      "在帳戶裏選擇“使用預設配置”開啟 BPS 時，填入這裏儲存的模型和選項。",
    scopeHint:
      "這裏只儲存預設模板。帳戶內提供“使用預設配置”和“使用初始配置”兩種開啟方式；新建、導入和同步帳戶不會自動開啟 BPS。",
    models: "預設使用的模型",
    ws_sse_accelerationHint: "儲存 HTTP 流式 WS 加速的預設勾選狀態，預設關閉。",
    auto_enable_on_degradationHint:
      "儲存降智後自動開啟 BPS 的預設勾選狀態，預設關閉。",
    options: "預設勾選的選項",
    reset: "恢復推薦選項",
    advanced: "更多選項",
    advancedHint: "工具、圖片、403 恢復與會話代理",
    ignore_encrypted_contentHint:
      "跳過 BPS 無法讀取的歷史加密內容，保留明文與工具調用關係。",
    auto_disable_on_403Hint:
      "收到符合條件的上游 403 時關閉 BPS，帳戶仍可使用原 Codex 通道。",
    cache_creation_as_inputHint:
      "快取建立 token 按普通輸入單價計費，上游快取行為不變。",
    omit_unsupported_toolsHint:
      "省略 BPS 不支持的託管工具；實時搜索和圖片生成將不可用。",
    auto_recover_on_403Hint:
      "需要開啟 403 自動關閉。按間隔發送文本探測，成功後重新開啟 BPS，會消耗少量額度。",
    auto_move_on_403Hint:
      "遇到符合條件的 403 時移入目標分組；可選擇退出全部分組。",
    session_proxyHint:
      "需要已配置可用的 Mihomo 或 IP 管理代理池；出口不穩定會影響請求。",
    modelsRequired: "請至少選擇一個預設 BPS 模型，或啟用全部模型。",
    applying: "讀取預設配置…",
    loadFailed: "預設配置讀取失敗，原設定未改動。請再次點擊預設配置開關重試。",
    manage: "管理預設配置",
    mode: {
      defaults: "使用預設配置開啟",
      defaultsHint: "打開時填入已儲存的預設模型和勾選項，可繼續調整。",
      initial: "使用初始配置開啟",
      initialHint: "打開時使用原始模型選項，附加功能不勾選，再自行配置。",
      defaultsApplied: "已填入預設配置，儲存帳戶後生效。",
      initialApplied: "已填入初始配置，可自行勾選，儲存帳戶後生效。",
    },
    modeHint:
      "兩種方式互斥；切換會重新填入模型和選項，關閉當前開關即關閉 BPS。",
    adminOnly: "預設模板僅管理員可用，仍可使用初始配置並手動調整。",
  },
};
