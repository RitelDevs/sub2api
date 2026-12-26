import { defineStore } from 'pinia'

export const useOnboardingStore = defineStore('onboarding', () => ({
  isCurrentStep: (_step: string) => false,
  nextStep: (_step?: string | number) => {},
}))
