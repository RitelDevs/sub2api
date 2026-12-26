import personal from "./personal";
import overview from "./admin/overview";
import resources from "./admin/resources";
import batchImage from "./batchImage";
import companySites from "./companySites";
import supplier from "./supplier";
import connections from "./connections";
import consoleInline from "./consoleInline";
import dashboard from "./dashboard";
import errorInsights from "./errorInsights";
import ipAudit from "./ipAudit";
import lottery from "./lottery";
import mcp from "./mcp";
import securityRecords from "./securityRecords";
import supportTickets from "./supportTickets";
import teams from "./teams";
import videoTasks from "./videoTasks";
import loadBalancer from "./loadBalancer";
import connectHub from "./connectHub";
import billing from "./billing";
import coupon from "./coupon";
import qqbot from "./qqbot";
import upstreamPools from "./upstreamPools";
import matureProviders from "./matureProviders";
import autoCredit from "./autoCredit";
import accountPerformance from "./accountPerformance";
import accountTestTiming from "./accountTestTiming";
import openaiAuth from "./openaiAuth";
import upstreamEntities from "./upstreamEntities";
import priceCatalog from "./priceCatalog";
import channelConfig from "./channelConfig";
import mediaGeneration from "./mediaGeneration";
import upstreamOps from "./upstreamOps";
import channelOps from "./channelOps";
import siwc from "./siwc";
import qualityOps from "./qualityOps";
import accountOps from "./accountOps";
import aiOps from "./aiOps";
import aiOpsFoundation from "./aiOpsFoundation";
import aiOpsControl from "./aiOpsControl";
import openaiRelogin from "./openaiRelogin";
import pelicanTests from "./pelicanTests";
import modelTrace from "./modelTrace";
import tokenGuardV2 from "./tokenGuardV2";
import adminAccessKeys from "./adminAccessKeys";
import gelv from "./gelv";
import paymentRetail from "./paymentRetail";
import squarespaceProvider from "./squarespaceProvider";
import publicTransit from "./publicTransit";
import landing from "./landing";
import common from "./common";
import channelMonitorV2 from "./channelMonitorV2";
import channelMonitorV3 from "./channelMonitorV3";
import channels from "./admin/channels";
import misc from "./misc";
import autoConfig from "./autoConfig";

export default {
  ...personal,
  ...dashboard,
  ...supportTickets,
  ...batchImage,
  companySites,
  ...supplier,
  connections,
  consoleInline,
  errorInsights,
  ipAudit,
  lottery,
  mcp,
  securityRecords,
  teams,
  videoTasks,
  loadBalancer,
  connectHub,
  billing,
  gelv,
  paymentRetail,
  squarespaceProvider,
  coupon,
  ...qqbot,
  upstreamPools,
  matureProviders,
  autoCredit,
  accountPerformance,
  accountTestTiming,
  openaiAuth,
  upstreamEntities,
  siwc,
  autoConfig,
  qualityOps,
  channelOps,
  upstreamOps,
  priceCatalog,
  channelConfig,
  mediaGeneration,
  usageDiscount: {
    enable: "啟動用量優惠",
    stop: "停用優惠",
    publish: "套用新規則",
    on: "生效中",
    waiting: "等待每日更新",
    unknown: "狀態待確認",
    running: "生效規則 v{revision} · 今日已發佈 {count} 條專屬倍率",
    refresh: "重新整理狀態",
    publishHint: "儲存草稿並預覽昨日後，可確認啟用。僅修改草稿不會改變計費。",
    publishError: "狀態更新失敗，請重新整理並核對最新規則。",
    confirmHint:
      "昨日用量費用滿 {minimum} USD 的首 {n} 名，榜首毛利率讓利 {cap}%，曲線為{curve}，另有 {count} 個分組單獨設定。確認後對符合條件的新請求生效，每日按北京時間更新。",
    stopHint:
      "確認後，新請求停止享有自動優惠。手動專屬倍率和已結算帳單維持不變。",
    liveRate: "今日自動倍率",
    published: "已發佈",
    hasGrant: "今日有優惠",
    simpleMode: "簡易模式不提供用量優惠。",
    algorithm: "優惠曲線",
    reciprocal: "分段倒數（預設）",
    linear: "分段線性",
    saveDraft: "儲存全域草稿",
    draftSaved: "全域草稿已儲存。",
    draftFailed: "儲存失敗，輸入已保留。請稍後重試。",
    reloadDraft: "重新讀取草稿",
    ...personal.usageDiscount,
    privateNote: "模擬視角只顯示本人的全站名次和匿名分佈。",
    privateTitle: "用戶視角（模擬）",
    view: "查看此人視角",
    title: "用量優惠",
    off: "未啟動",
    scope: "按昨日全站用量費用排名，按分組成本和讓利規則計算今日專屬倍率。",
    minimum: "最低用量費用（USD）",
    top: "入榜人數上限",
    cap: "榜首毛利率讓利（%）",
    loading: "正在彙總用量…",
    preview: "預覽昨日",
    error: "未能讀取用量，請稍後重試。",
    caveat:
      "適用於按量結算的中轉站。按使用記錄統計，含待付費用。下限取不高於組價的最高已設定成本，成本缺失時不降價。特殊價卡、沖正與合約價需另行核對。",
    empty: "暫無用戶達到本次門檻。",
    rank: "排名",
    user: "用戶 ID",
    spend: "昨日全站用量費用",
    discount: "預設讓利",
    manual: "目前專屬倍率",
    estimate: "預計採用倍率",
    groupRates: "倍率明細",
    groupRate: "原始倍率",
    floor: "成本下限",
    conflict: "草稿已被他人更新，請重新讀取後再編輯。",
    invalid: "設定無效，請檢查金額與讓利範圍。",
    draftError: "全域草稿載入失敗。",
    rules: "全站優惠規則",
    timezone: "昨日 · 北京時間",
    curve: "各名次毛利率讓利",
    editGroups: "分組讓利與批量編輯",
    overrideCount: "{count} 組單獨設定",
    marginHint: "按原毛利率相對讓利，最終倍率向上取整至 4 位小數。",
    allGroups: "全部分組",
    spentGroups: "昨日有消費",
    maintained: "維持現價",
    board: "全站入榜用戶",
    start: "設定最低費用並點擊「預覽昨日」，查看全站排名和分組倍率。",
    payers: "有消費的用戶",
    requests: "{count} 次請求",
    qualified: "入榜人數 / 名額",
    share: "佔全站費用 {percent}%",
    benefit: "預計可降價人數",
    unchanged: "另有 {count} 人維持現價",
    overrideNote:
      "預設跟隨全域 {cap}%。可直接修改單行，或勾選後批量套用。填 0 表示不讓利，清空恢復跟隨。完成後儲存全域草稿。",
    retryGroups: "重新讀取分組",
    searchGroup: "搜尋分組名稱或 ID",
    onlyOverrides: "僅看單獨設定",
    selectResults: "全選搜尋結果（{count}）",
    selectAll: "選取全部分組（{count}）",
    chosen: "已選 {count} 組",
    apply: "套用至所選",
    inherit: "恢復跟隨",
    clear: "清除選擇",
    custom: "單獨設定",
    global: "跟隨全域",
    noMatches: "沒有符合的記錄",
    coverage: "分組優惠覆蓋",
    usage: "使用記錄排行",
    drill: "點擊用戶查看入榜詳情。未入榜用戶沒有試算結果。",
    group: "分組",
    eligible: "適用人數",
    existing: "已有優惠",
    improved: "預計可降",
    observed: "昨日有低價記錄",
    observedHint:
      "昨日記錄倍率來自使用記錄，低於目前組價只代表曾按更低倍率計費。目前專屬倍率來自手動設定，預計採用倍率僅供試算。",
    detail: "操作",
    userRates: "用戶 #{id} 的倍率對比",
    yesterday: "昨日費用",
    observedRate: "昨日記錄倍率",
    reduction: "實際試算讓利",
    outcome: "試算結果",
    searchUser: "搜尋用戶 ID",
    noReduction: "未設定讓利",
    missingCost: "成本不完整",
    noFloor: "無可用下限",
    noMargin: "成本等於組價",
    keepManual: "保留專屬價",
    rounded: "取整後無降幅",
  },
  accountOps,
  aiOps,
  aiOpsFoundation,
  aiOpsControl,
  openaiRelogin,
  pelicanTests,
  modelTrace,
  tokenGuardV2,
  adminAccessKeys,
  apps: {
    ...personal.apps,
    grantCount: "授權用戶",
    emptyGrants: "尚未授權任何應用程式",
    accountChanged: "登入帳戶已變更，請重新開啟應用程式。",
    group_unavailable: "分組無法使用，請確認分組權限或訂閱狀態。",
    model_unavailable: "預設模型無法使用，請聯絡管理員。",
    loading: "正在讀取應用程式設定…",
    connecting: "正在連線至{name}…",
    authorizing: "正在檢查授權…",
    entering: "正在進入{name}…",
    windowHint: "此應用程式將在新視窗中開啟。",
    reloadPage: "重新載入",
    app_not_found: "應用程式不存在，請檢查選單的 Client ID。",
    embedError: "內嵌設定異常，請檢查應用程式設定和允許的父來源。",
    startupFailed: "應用程式初始化失敗，請重新載入或在新視窗開啟。",
    launchTimeout: "應用程式未回應，請重新載入或在新視窗開啟。",
    requestError: "應用程式請求失敗，請檢查網絡連線後重試。",
    app_disabled: "應用程式已停用。",
    invalid_scope: "申請的權限與應用程式設定不符。",
    title: "OAuth 應用程式",
    authorize: "授權存取",
    open: "在新視窗開啟",
    error: "操作失敗，請檢查應用程式設定或重新發起授權。",
    cost: "授權後，應用程式會使用專屬密鑰呼叫模型，費用從你的帳戶扣除。",
    wallet: "錢包",
    subscription: "訂閱",
    quota: "累計消費上限 (USD)",
    unlimited: "不限",
    revoke: "撤銷授權",
    create: "建立應用程式",
    rotate: "輪換密鑰",
    once: "客戶端密鑰僅顯示一次，請儲存在應用程式後端。",
    empty: "暫無記錄",
    confirm: "確認執行此操作？",
    change:
      "僅修改名稱、描述、圖示或預設模型可保留授權。其他設定變更需重新授權。",
    calls: "呼叫次數",
    spend: "消費 (USD)",
    last: "最近使用",
    user: "用戶",
    name: "名稱",
    icon: "圖示",
    description: "用途",
    launch_url: "啟動網址",
    redirect_uris: "回調網址（每行一個）",
    allowed_parent_origins: "允許的父來源（每行一個）",
    allowed_models: "模型白名單（每行一個，留空沿用分組）",
    edit: "編輯應用程式",
    group_id: "計費分組",
    default_model: "預設模型",
    auto_create_key: "自動建立專屬 Key",
    active: "啟用",
    disabled: "停用",
    iframe: "內嵌",
    window: "新視窗",
    auto: "自營應用程式自動授權",
    manual: "首次確認",
    allowed: "允許",
    required: "必需",
    permission: "權限",
    section_identity: "應用程式接入",
    section_access: "模型與計費",
    optional: "可選",
    off: "關閉",
    generate: "自動產生",
    configureModels: "設定分組與模型",
    loginOnly:
      "僅用於登入時，無需設定分組、模型或專屬 Key。需要保持登入時，請允許離線更新授權。",
    icon_modes: { icons: "內置圖示", upload: "上載圖片", url: "圖片連結" },
    chooseIcon: "選擇圖示",
    iconSafe: "僅更換或移除圖示，現有授權維持有效。",
    iconGroups: {
      ai: "AI 與創意",
      chat: "溝通協作",
      office: "辦公與數據",
      dev: "開發與安全",
      general: "通用",
    },
    dropIcon: "點擊上載、拖入或貼上圖片",
    iconLinkHelp:
      "請使用可公開存取的 HTTPS 圖片。請勿在連結中包含密鑰或私人資料。",
    invalidIconURL: "請輸入有效的 HTTPS 圖片連結，不能包含帳戶、密碼或片段。",
    searchIcons: "搜尋圖示",
    iconColor: "圖示背景顏色",
    iconUploadHelp:
      "支援 PNG、JPG、WebP，原圖最大 2 MB，自動縮放並轉換為 WebP。",
    iconUploadInvalid: "無法讀取圖片或格式不受支援，請選擇 PNG、JPG 或 WebP。",
    iconUrlPlaceholder: "https://example.com/icon.png",
    applyIconUrl: "使用圖示",
    iconLoadFailed: "暫時無法顯示圖片，將使用預設圖示。",
    client_id_placeholder: "例如 my_editor",
    client_id_help: "Client ID 僅支援 1 至 64 個英文字母、數字、底線和連字號。",
    name_placeholder: "例如 智能編輯器",
    icon_placeholder: "https://app.example.com/icon.png",
    launch_placeholder: "https://app.example.com",
    description_placeholder: "向用戶說明授權用途",
    invalidName: "請輸入 1 至 72 個字元的應用程式名稱。",
    invalidLaunch: "請輸入 HTTPS 啟動網址，不能包含查詢參數、萬用字元或片段。",
    redirect_uris_help:
      "啟用時至少登記一個完整的 HTTPS 回調網址，不含查詢參數、萬用字元或片段。",
    allowed_parent_origins_help:
      "請填寫承載應用程式的 HTTPS 網站來源，不能包含路徑、結尾斜線或與應用程式同源。",
    sameOrigin:
      "內嵌應用程式的 HTTPS 回調網址須與啟動網址同源，不能包含查詢參數、萬用字元或片段。",
    useSite: "加入目前網站",
    allowed_models_help: "留空沿用分組範圍，填寫後僅允許清單中的模型。",
    display_mode: "開啟方式",
    consent_mode: "授權確認",
    consent_help: "自動授權會略過用戶確認，僅適用於可信的自營應用程式。",
    retention:
      "呼叫次數和消費僅統計近 7 天內保留的請求日誌。清理日誌不會重置累計額度。",
    modelPreference: "可選，僅用於初始化渠道，不限制登入或可用模型。",
    default_model_placeholder: "選擇或輸入模型 ID",
    quota_help: "每位用戶的專屬 Key 單獨計費，0 表示不限額。",
    auto_create_key_help:
      "授權時為每位用戶建立或重用獨立 Key，呼叫費用記入用戶帳戶。",
    keyWarning: "尚無專屬 Key 的用戶將無法授權呼叫模型。",
    invalidQuota: "請輸入大於或等於 0 的消費上限。",
    noGroup: "未綁定分組",
    chooseGroup: "查看或呼叫模型需要選擇分組。",
    retryGroups: "分組載入失敗，點擊重試",
    invalidModel: "請填寫預設模型。白名單須包含預設模型，且不支援萬用字元。",
    scope_help: "可選權限由應用程式按需申請，必需權限須在每次授權時申請。",
    scope_required: "啟用前至少選擇一項權限。",
    parent_origin_required: "內嵌應用程式必須設定至少一個允許的父來源。",
    channelRequirements:
      "領取渠道密鑰時，請關閉 OAuth 查看模型和呼叫模型權限，開啟自動建立 Key，並留空應用程式模型清單。",
    scopes: {
      profile: "讀取用戶識別碼與暱稱",
      email: "讀取電郵",
      "balance:read": "查詢餘額或訂閱",
      "usage:read": "查詢應用程式消費",
      "models:read": "查看模型",
      "channel:read":
        "領取並儲存長期 API Key，可呼叫分組內全部獲准模型並產生費用，撤銷應用程式授權後停用",
      "inference:invoke": "呼叫模型",
      offline_access: "離線更新授權",
    },
  },
  ...landing,
  ...publicTransit,
  ...common,
  ...channelMonitorV2,
  ...channelMonitorV3,
  admin: { ...overview, ...resources, ...channels },
  ...misc,
};
