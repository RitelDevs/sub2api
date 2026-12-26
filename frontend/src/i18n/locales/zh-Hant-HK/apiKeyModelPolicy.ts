export default {
  title: "密鑰帳戶、模型與上下文設定",
  scopeHint:
    "僅管理員可設置，只對當前 API Key 生效；與密鑰的其他信息分別保存。",
  allowedAccounts: "指定上游帳戶",
  accountsHint:
    "不指定時沿用原有調度策略。指定後只會使用所選帳戶中符合分組、模型等條件的帳戶；如全部不可用，請求會失敗，不會切換至其他帳戶。",
  chooseAccounts: "選擇帳戶",
  accountSearch: "搜尋帳戶名稱",
  accountsSelected: "已選 {count} / {max}",
  removeAccount: "移除帳戶 #{id}",
  accountsLoadFailed: "未能載入帳戶清單，已選帳戶維持不變。",
  modelMapping: "模型映射",
  mappingHint:
    "對文本請求精確匹配模型 ID，使用目標模型路由和計費；請求模型和目標模型都需在分組允許範圍內。未匹配的模型保持原樣，最多添加 100 條。",
  noMappings: "尚未設置映射，請求使用原模型 ID。",
  requestedModel: "請求模型",
  targetModel: "目標模型",
  addMapping: "添加映射",
  removeMapping: "刪除映射",
  reasoningEffort: "固定推理強度",
  followClient: "跟隨客戶端",
  effortHint:
    "覆蓋 OpenAI 請求中的推理強度，客戶端未傳時也生效。超過分組上限時，按分組策略降級或拒絕請求；請選擇目標模型支持的檔位。",
  allowLongContext: "允許長上下文",
  longContextHint:
    "默認開啟，僅影響當前 API Key。未設置下方獨立上限時，關閉後按模型閾值和本地 Token 估算，在轉發前拒絕進入長上下文範圍的請求；緩存命中的完整輸入文本同樣計入。估算值與上游實際用量可能有差異。",
  longContextRestrictions:
    "應用上下文限制時，歷史響應引用、遠程文件等未包含完整可見文本的請求也會被拒絕，請發送完整文本供本地估算。",
  contextTokenLimit: "輸入上下文上限（Token）",
  inheritContextLimit: "沿用原規則",
  contextTokenLimitHint:
    "正整數僅對當前 Key 生效，優先於長上下文開關及模型價卡閾值。留空或填 0 時沿用上方開關：開啟則允許長上下文，關閉則按模型閾值（默認 200K）檢查。緩存文本和工具定義同樣計入，上游模型自身限制仍生效。使用 Codex 時，建議將客戶端自動壓縮閾值設在此上限以下；標準 context_length_exceeded 響應不保證當前請求立即壓縮重試。",
  invalidContextTokenLimit: "請輸入 0–2147483647 的整數，或留空沿用原規則。",
  invalidModel: "模型 ID 長度需為 1–200 個 UTF-8 字節，且不含空白或控制字符。",
  duplicateModel: "請求模型“{model}”存在重複映射。",
  tooManyMappings: "最多設置 100 條模型映射。",
  saved: "已儲存密鑰策略",
  saveFailed: "未能儲存密鑰策略",
};
