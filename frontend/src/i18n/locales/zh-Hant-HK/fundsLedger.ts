export default {
  title: '資金渠道流水記錄', unit: '統一單位：人民幣（CNY）',
  from: '開始時間（含）', until: '結束時間（不含）', calculate: '計算利潤',
  today: '今天', last7: '最近 7 天', thisMonth: '本月',
  timezone: '時間按 {timezone} 選擇和顯示。', updated: '查詢時間：{time}',
  income: '總充值', cost: '總成本', profit: '利潤', margin: '利潤率', knownOnly: '已記錄金額',
  formula: '利潤 = 總充值 − 總成本；利潤率 = 利潤 ÷ 總充值 × 100%。全部按系統人民幣金額統計，不做匯率換算。總充值為 0 時，利潤率顯示“—”。',
  unknownIncome: '有 {count} 筆充值沒有金額記錄，未計入頂部合計；目前利潤僅反映已記錄金額。',
  bookValue: '其中 {count} 筆充值採用系統入帳金額，按人民幣記帳口徑統計。',
  refundNote: '該時段有 {count} 筆有退款記錄的訂單。本頁按充值原額計算，不扣除退款；退款資訊可在用戶充值記錄中核對。',
  legacyCards: '該時段有 {count} 筆歷史卡網訂單缺少兌換碼關聯，其留存入帳流水已按統一規則收錄，不會重複計算訂單金額。',
  incomeDetails: '充值收入明細', costDetails: '渠道成本明細', amount: '金額（人民幣）',
  notCounted: '金額未記錄，未計入', empty: '該時段暫無記錄。', page: '第 {page} 頁 · 共 {total} 條',
  invalid: '請選擇有效的時間段，結束時間須晚於開始時間。',
  failed: '查詢未完成，已保留上一份結果及其時間段。請重試或縮小範圍。', loading: '正在彙總所選時段…'
}
