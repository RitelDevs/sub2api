import type { RegistrationCodes } from '@/types'

/** Only the registration endpoint accepts these fields. Never spread a URL or a stored draft into a request. */
export function registrationCodes(input: RegistrationCodes): RegistrationCodes {
  const promo = codeValue(input.promo_code)
  const invitation = codeValue(input.invitation_code)
  const referral = codeValue(input.aff_code)
  const supplier = codeValue(input.supplier_invite_token)
  return {
    promo_code: promo || undefined,
    invitation_code: invitation || undefined,
    ...(referral && { aff_code: referral }),
    ...(supplier && { supplier_invite_token: supplier }),
  }
}

export function codeValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}
