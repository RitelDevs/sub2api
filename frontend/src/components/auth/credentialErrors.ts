type Translate = (key: string) => string

export function emailError(email: string, t: Translate): string {
  if (!email.trim()) return t('auth.emailRequired')
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? '' : t('auth.invalidEmail')
}

export function passwordError(password: string, t: Translate): string {
  if (!password) return t('auth.passwordRequired')
  return password.length < 6 ? t('auth.passwordMinLength') : ''
}

export function confirmationError(password: string, confirmation: string, t: Translate): string {
  if (!confirmation) return t('auth.confirmPasswordRequired')
  return password === confirmation ? '' : t('auth.passwordsDoNotMatch')
}
