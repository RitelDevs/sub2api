import { useRoute } from 'vue-router'
import type { OAuthLoginStart } from '@/api/auth'
import { resolveAffiliateReferralCode, storeOAuthAffiliateCode } from '@/utils/oauthAffiliate'

export interface OAuthSectionProps {
  disabled?: boolean
  affCode?: string
  promoCode?: string
  /** 多个登录方式并排时只写名字。 */
  compact?: boolean
}
export interface OAuthSectionEmits { (event: 'start', request: OAuthLoginStart): void }

/** 记下邀请码，并给出发起登录所需的公共参数。 */
export function useOAuthStart(props: OAuthSectionProps) {
  const route = useRoute()
  return () => {
    const affiliateCode = resolveAffiliateReferralCode(props.affCode, route.query.aff, route.query.aff_code)
    storeOAuthAffiliateCode(affiliateCode)
    const params: Record<string, string> = { redirect: (route.query.redirect as string) || '/dashboard' }
    const promoCode = props.promoCode?.trim()
    return { params, affiliateCode, promoCode }
  }
}
