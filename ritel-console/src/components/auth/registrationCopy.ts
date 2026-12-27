import { useI18n } from 'vue-i18n'

export function useRegistrationCopy() {
  return useI18n({
    useScope: 'local',
    messages: {
      zh: {
        supplierInvite: '请用邮箱注册。邀请有效时，系统会同时开通供应商身份。',
        centralSupplierInvite: '统一账号暂不支持供应商邀请链接。请联系管理员开通供应商身份。',
        supplierNotGranted: '账号已创建，供应商身份未开通。请联系邀请人。',
        settingsChanged: '注册设置已更新',
        reviewRegistration: '请返回注册页，重新确认后提交。',
        referralCode: '推荐码',
        optionalCodes: '推荐码或优惠码',
        referralBonus: '使用有效推荐码注册可获 {amount} 美元初始余额。',
      },
      'zh-Hant-HK': {
        supplierInvite: '請用電郵註冊。邀請有效時，系統會同時開通供應商身份。',
        centralSupplierInvite: '統一帳戶暫不支援供應商邀請連結。請聯絡管理員開通供應商身份。',
        supplierNotGranted: '帳戶已建立，供應商身份未開通。請聯絡邀請人。',
        settingsChanged: '註冊設定已更新',
        reviewRegistration: '請返回註冊頁，重新確認後提交。',
        referralCode: '推薦碼',
        optionalCodes: '推薦碼或優惠碼',
        referralBonus: '使用有效推薦碼註冊可獲 {amount} 美元初始餘額。',
      },
      en: {
        supplierInvite: 'Sign up with email. A valid invitation also grants supplier access.',
        centralSupplierInvite: 'The account center doesn’t support supplier invitations yet. Contact an administrator for supplier access.',
        supplierNotGranted: 'Account created without supplier access. Contact the person who invited you.',
        settingsChanged: 'Registration settings have changed',
        reviewRegistration: 'Return to registration to review and submit your details again.',
        referralCode: 'Referral code',
        optionalCodes: 'Referral or promo code',
        referralBonus: 'Sign up with a valid referral code to receive US\u0024{amount} in starting balance.',
      },
    },
  }).t
}
