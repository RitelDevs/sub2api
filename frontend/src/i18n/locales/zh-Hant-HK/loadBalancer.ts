export default {
  lbNotConfigured:
    "執行器尚未確認外部負載均衡使用 /readyz 檢查；一般排空與升級暫不可用，仍可使用強制升級。",
  reconcile: "核對中斷任務的節點狀態",
  networkRates: "主機接收 / 發送速率",

  title: "負載均衡",
  description: "管理當前站點的網關節點、流量接入和滾動升級。",
  refresh: "刷新狀態",
  retry: "重試",
  loading: "正在讀取節點狀態…",
  setupTitle: "尚未連接站點執行器",
  setupHint:
    "在獨立 systemd 服務中安裝執行器，配置本站節點清單，并設定 SUB2API_LB_SOCKET。配置完成后，這里會顯示實時節點數據。",
  setupDocs: "查看安裝與接入說明",
  topology: "當前站點拓撲",
  topologyHint:
    "節點連接當前配置的 PostgreSQL 與 Redis；網絡狀態由節點本地探測。",
  database: "數據庫",
  cache: "快取",
  latencyTrend: "本機健康探測延遲趨勢",
  node: "節點",
  cpu: "進程 CPU",
  memory: "內存",
  disk: "磁盤可用 / 總量",
  requests: "近 60 秒完成請求",
  sampleTime: "采集時間",
  truncated: "（采集已截斷）",
  drainHint:
    "如需維護某個節點，請按「暫停接收新請求」。待現有請求完成後，節點會維持在維護狀態，之後可按「恢復接流量」。",
  active: "在途業務請求",
  qps: "完成 QPS",
  unsupportedDrain: "應用程式未報告流量控制能力，請檢查執行中的版本。",
  drain: "暫停接收新請求",
  resume: "恢復接流量",
  rollingUpgrade: "滾動升級",
  upgradeHint:
    "選擇版本和節點後，系統會在切換流量前完成升級準備，先升級網關，再升級主節點。",
  targetVersion: "目標版本",
  drainTimeout: "每輪排空等待時間（秒）",
  drainTimeoutRange: "10–3600 秒，逾時後可選擇如何繼續。",
  selectVersion: "選擇正式版本",
  releaseRefresh: "刷新版本目錄",
  targetNodes: "升級節點",
  selectEligibleNodes: "全選可升級節點",
  clearSelection: "清除選擇",
  checkAllNodesForUpgrade:
    "如目標版本有待套用的遷移，請先檢查全部已接入節點，並選取所有節點後再升級。",
  startUpgrade: "開始滾動升級",
  forceUpgrade: "強制升級",
  forceUpgradeWarning:
    "強制升級會立即重新啟動目標節點，不會等待處理中的請求完成，因此傳送至該節點的請求可能失敗。若目標節點是唯一可用的後端，網站在重新啟動期間將無法使用。系統仍會檢查正式版本檔案、遷移兼容性及失敗復原能力。",
  migrationHint:
    "可先檢查目標版本的遷移清單。升級任務會在背景執行，關閉頁面不影響進度。",
  networkHint:
    "顯示節點本機 HTTP、數據庫/Redis 往返延遲與配置的節點間 TCP 握手延遲。它們不等于模型首字延遲或可用帶寬。",
  healthLatency: "本機健康探測",
  databaseLatency: "數據庫探測",
  redisLatency: "Redis PING",
  peers: "節點間 TCP",
  unreachable: "無法連接",
  noPeers: "未配置節點間探測",
  dependenciesHint:
    "數據庫連接數來自當前數據庫；Redis 指標來自所連接實例，可能由多個節點共享。這里不執行主從切換、清快取或修改連接配置。",
  role: "角色",
  dbConnections: "連接 / 活躍 / 鎖等待",
  replayAge: "最后一次回放距今",
  appPoolLimit: "應用連接池上限",
  redisClients: "客戶端 / 阻塞",
  evictions: "累計淘汰鍵",
  hitRate: "實例累計命中率",
  noTasks: "暫無管理任務",
  recovery: "失敗恢復",
  cancel: "完成當前步驟后停止",
  cancelling: "已請求停止",
  authorizeMigrationWrite:
    "確認套用已列出的數據庫遷移。即使只升級部分節點，也會修改本站共用的數據庫。回復舊版程式無法撤銷這些變更。",
  migrationWriteDisabled:
    "root 控制器清單已停用遷移寫入。請先在清單中啟用 migration_write_enabled，再套用遷移。",
  upgradeSchemaWarning:
    "確認升級即授權主節點按需要套用目標版本的遷移。即使只選取部分節點，遷移也會影響本站所有節點。回復舊版程式無法撤銷數據庫變更。",
  updateMigrationController:
    "當前控制器不支持用只讀預覽提交升級。請先更新站點控制器，無需為此開啟遷移寫入。",
  autoApplyMigrations:
    "本站已啟用遷移寫入：升級時將自動檢查並應用目標版本的待處理遷移（影響本站共享資料庫，回退程序無法撤銷），無需先手動檢查或勾選授權。",
  appliedSchema: "已套用並覆核的遷移：",
  decisionUnknown: "未能確認操作。請重新整理頁面，核對目前節點和等待輪次。",
  timeoutHint:
    "已達本輪上限，節點仍暫停接收新請求。處理中的請求全部完成後，任務會自動繼續，系統不會自動強制重新啟動。",
  outcome: {
    abort: "已中止排空",
    force: "已略過剩餘等待時間",
    drained: "已排空",
  },
  drainProgress: "正在排空：{node}",
  drainProgressValues:
    "處理中的請求：{active} · 累計等待 {waited} 秒 · 第 {round} 輪剩餘 {remaining} 秒",
  extendDrain: "再等一輪",
  forceAfterTimeout: "強制切換並升級",
  abortDrain: "中止並恢復流量",
  forceDrainTitle: "確認強制切換",
  forceDrainWarning:
    "將略過剩餘等待時間，只重新啟動並升級「{node}」。長時間請求可能中斷，未儲存的非同步任務結果可能會遺失。後續節點仍會正常排空。",
  confirmTitle: "確認管理操作",
  confirmAction: "操作：{action}；節點：{nodes}；目標版本：{version}",
  confirmHint:
    "操作只作用于當前站點列出的節點。任務開始后可查看每一步進度；請求結果不明時請先核對任務記錄。",
  close: "取消",
  confirm: "確認執行",
  readyNodes: "就緒節點",
  versions: "運行版本數",
  site: "站點",
  stale: "數據過期",
  drained: "維護中",
  ready: "就緒",
  unhealthy: "未就緒",
  loadFailed: "節點狀態讀取失敗，正在保留最近一次快照。",
  catalogFailed: "正式版本目錄讀取失敗，可稍后重試。",
  actionUnknown:
    "未能確認操作結果，請先查看任務列表；重試同一次確認會復用原任務 ID。",
  maintenanceSetup: "升級準備",
  controllerVersion: "本站執行器 v{version}",
  workerVersion: "節點組件 v{version}",
  workerMissing: "組件尚未就緒",
  workerRelease: "組件版本",
  syncWorkers: "安裝或更新管理組件",
  checkIngress: "檢查並啟用自動切換流量",
  enrollmentHelp: "查看首次接入方法",
  needSecondNode: "至少需要兩個已就緒的節點，才能將新請求交給另一個節點。",
  routingAvailable:
    "可以進行滾動升級。系統會逐一停止向各節點分配新請求，待現有請求完成後再安裝並恢復流量。",
  checkRoutingFirst:
    "請先按「檢查並啟用自動切換流量」。系統會核對各入口可將請求交給哪些節點，核對成功後即可進行滾動升級。",
  legacyReadOnly:
    "本站組件只支援查看狀態。首次接入管理組件後，即可在此更新組件及啟用流量切換。",
  legacyRouting:
    "現有執行器尚未支援從網頁接管入口。現有的強制升級功能可能會中斷處理中的請求。",
  nodeOffline: "節點未就緒。請在「數據庫與快取」查看連線狀態。",
  nodeStale: "尚未取得最新的節點狀態。",
  nodeReadOnly: "節點組件只有讀取權限。",
  errors: {
    schema_write_not_authorized: "必須先明確授權寫入數據庫遷移。",
    pending_release_migrations:
      "有待套用的遷移，尚未準備安裝套件。請在升級管理中檢查並套用清單後重試，或確認在升級時套用。",
    pending_or_altered_release_migrations:
      "節點未能確認遷移狀態。請先檢查目標遷移。如歷史摘要不符，請核對遷移記錄，切勿強制升級。",
    one_full_node_required: "自動遷移需要唯一的 full 主節點。請核對節點角色。",
    migration_apply_failed_check_history:
      "未能確認遷移已完成，已停止升級。請核對主數據庫遷移記錄與所有節點後再繼續。",
    schema_preview_changed: "數據庫狀態已變更，請重新檢查並確認清單。",
    unrecognized_migration_history:
      "實際數據庫遷移記錄與正式版本不符，已阻止寫入。",
    nodes_do_not_share_schema:
      "各節點連接的數據庫或已套用的遷移不一致，已停止準備。",
    worker_dependencies_unavailable:
      "此節點缺少所需的系統依賴項，亦未提供支援的套件管理器。",
    worker_dependency_install_failed:
      "未能安裝系統依賴項。請檢查發行版的軟件來源後重試。",
    ingress_pool_not_identified:
      "找不到本站專用的 Nginx 後端池，或找到多個相符的後端池。請核對已登記入口的後端池檔案。",
    ingress_node_identity_unavailable:
      "部分應用程式尚未報告節點身分或無法存取。請先將其升級至支援入口檢查的版本，再重試。",
    ingress_no_alternate_backend:
      "此入口只有一條業務線路，維護期間沒有備用節點接收新請求。",
    ingress_configuration_changed:
      "入口設定已變更。請核對任務記錄，恢復已暫停的節點，再重新檢查入口。",
    ingress_backend_identity_mismatch:
      "入口連接的後端與本站節點不符，已停止切換流量。",
    ingress_no_ready_replacement:
      "入口無法連接另一個已就緒的節點，已停止切換流量。",
    release_has_no_worker_bundle:
      "此正式版本未包含管理組件，請選擇包含組件的較新版本。",
    schema_not_ready_for_rolling_upgrade:
      "數據庫與目標版本尚未兼容，安裝尚未開始。",
    invalid_drain_timeout: "排空等待時間必須是 10 至 3600 秒之間的整數。",
    ingress_pool_not_in_use: "Nginx 未使用已登記的後端池，或池內的節點不齊全。",
    ingress_unsupported_directive: "此入口的設定格式暫不支援自動修改。",
  },
  checkDatabase: "檢查目標版本的數據庫",
  databaseReady: "數據庫已就緒。",
  pendingSchema: "需要套用 {count} 項數據庫遷移。",
  prepareDatabase: "套用已列出的遷移",
  schemaWarning:
    "將在目前的主節點執行已列出的遷移。還原至較舊的程式版本無法撤銷數據庫變更。",
  syncHint:
    "將安裝已驗證的正式組件，並在適用的 Linux 節點安裝所需的系統套件。應用程式會繼續執行。",
  errorDetails: "技術資料",
  backToSetup: "返回升級準備",
  taskNeedsAttention:
    "此步驟尚未完成。請核對節點狀態和任務步驟，再處理失敗項目。",
  continueSetup: "繼續準備升級",
  tabs: {
    overview: "節點狀態",
    routing: "分流管理",
    upgrades: "升級管理",
    network: "網絡連通",
    dependencies: "數據庫與快取",
    tasks: "任務記錄",
  },
  actions: {
    schema_preview: "檢查數據庫",
    schema_apply: "套用數據庫遷移",
    check_ingress: "檢查並啟用自動切換流量",
    sync_workers: "安裝或更新管理組件",
    drain: "排空節點",
    resume: "恢復接流量",
    upgrade: "滾動升級",
    force_upgrade: "強制升級",
  },
  phases: {
    checking_schema: "檢查目標遷移",
    verifying_schema: "覆核遷移記錄",
    cleaning: "清理暫存安裝套件",
    applying_schema: "在主節點套用遷移",
    checking_ingress: "正在核對入口及備用節點",
    syncing_worker: "正在同步節點管理組件",
    restarting_controller: "正在切換本站執行器",
    queued: "排隊",
    preparing: "準備產物",
    draining: "等待請求排空",
    drain_timeout_waiting: "排空已達本輪上限，等候選擇後續操作",
    forcing: "強制切換節點",
    installing: "安裝與重啟",
    verifying: "健康驗證",
    restoring: "恢復流量",
    recovering: "失敗恢復",
    node_complete: "節點已完成",
    complete: "已完成",
    failed: "失敗，后續節點未繼續",
    cancelled: "已停止",
    interrupted: "執行器曾重啟，需核對現場",
  },
};
