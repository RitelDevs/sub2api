import { useI18n } from 'vue-i18n'

// Labels specific to the grouping and save boundaries of this panel.
export function useFeatureCopy() {
  return useI18n({
    useScope: 'local',
    messages: {
      zh: {
        imageRules: '图片限额、预算与保留规则',
        visibility: '渠道与公开资料',
        services: '站点服务',
        rewards: '注册与首充奖励',
        rebate: '充值返利规则',
        independent: '专属配置单独保存。放弃本页更改不会撤销已保存的专属配置。',
      },
      'zh-Hant-HK': {
        imageRules: '圖片限額、預算與保留規則',
        visibility: '渠道與公開資料',
        services: '網站服務',
        rewards: '註冊與首充獎勵',
        rebate: '充值返利規則',
        independent: '專屬設定會獨立儲存。放棄本頁變更不會撤銷已儲存的專屬設定。',
      },
      en: {
        imageRules: 'Image limits, budget and retention rules',
        visibility: 'Channels and public data',
        services: 'Site services',
        rewards: 'Sign-up and first recharge bonuses',
        rebate: 'Recharge rebates',
        independent: 'User overrides are saved separately. Discarding page changes leaves saved overrides in place.',
      },
    },
  }).t
}
