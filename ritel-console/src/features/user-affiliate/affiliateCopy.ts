import { useI18n } from 'vue-i18n'

export function useAffiliateCopy() {
  return useI18n({
    useScope: 'local',
    messages: {
      zh: {
        title: '邀请返利', views: '邀请与分润', invites: '我的邀请', ledger: '分润流水', prices: '分组定价',
        threshold: '好友首充满 {minimum}，奖励你 {bonus}',
        transfer: '全部转入余额', confirm: '当前可转入 {amount}。确认后，全部可用返利将转入你的站内余额，仍在冻结的部分会保留。',
        readOnly: '分组定价暂不可修改。', invalid: '卖出倍率须在 {min} 到 100 之间，最多 6 位小数。',
      },
      'zh-Hant-HK': {
        title: '邀請返利', views: '邀請與分潤', invites: '我的邀請', ledger: '分潤流水', prices: '分組定價',
        threshold: '好友首充滿 {minimum}，獎勵你 {bonus}',
        transfer: '全部轉入餘額', confirm: '目前可轉入 {amount}。確認後，全部可用返利將轉入你的站內餘額，仍在凍結的部分會保留。',
        readOnly: '暫時無法修改分組定價。', invalid: '賣出倍率須在 {min} 至 100 之間，最多 6 位小數。',
      },
      en: {
        title: 'Referrals', views: 'Referrals and commissions', invites: 'Invites', ledger: 'Commissions', prices: 'Pricing',
        threshold: 'Earn an extra {bonus} when a friend first tops up by {minimum} or more',
        transfer: 'Transfer all to balance', confirm: 'You have {amount} available. This moves all available rebates to your account balance. Any rebates still frozen will stay here.',
        readOnly: 'Group pricing is currently read-only.', invalid: 'Enter a selling multiplier from {min} to 100 with up to 6 decimal places.',
      },
    },
  })
}
