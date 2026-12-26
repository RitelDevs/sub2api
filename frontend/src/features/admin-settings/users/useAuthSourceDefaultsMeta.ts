import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AuthSourceType } from '@/api/admin/settings'

interface AuthSourceMeta {
  source: AuthSourceType
  title: string
  description: string
}

// 来源顺序同时决定字段 ID 和保存时首先报告的重复订阅。
export function useAuthSourceDefaultsMeta() {
  const { t } = useI18n()
  return computed<AuthSourceMeta[]>(() => [
    {
      source: 'email',
      title: t('admin.settings.authSourceDefaults.sources.email.title'),
      description: t('admin.settings.authSourceDefaults.sources.email.description')
    },
    {
      source: 'linuxdo',
      title: t('admin.settings.authSourceDefaults.sources.linuxdo.title'),
      description: t('admin.settings.authSourceDefaults.sources.linuxdo.description')
    },
    {
      source: 'oidc',
      title: t('admin.settings.authSourceDefaults.sources.oidc.title'),
      description: t('admin.settings.authSourceDefaults.sources.oidc.description')
    },
    {
      source: 'wechat',
      title: t('admin.settings.authSourceDefaults.sources.wechat.title'),
      description: t('admin.settings.authSourceDefaults.sources.wechat.description')
    },
    {
      source: 'github',
      title: 'GitHub',
      description: t('consoleInline.appliedOnFirstSignupOrFirstBind_d84e1e')
    },
    {
      source: 'google',
      title: 'Google',
      description: t('consoleInline.appliedOnFirstSignupOrFirstBind_9cf813')
    },
    {
      source: 'dingtalk',
      title: t('auth.dingtalkProviderName'),
      description: t('consoleInline.appliedOnFirstSignupOrFirstBind_d94229')
    }
  ])
}
