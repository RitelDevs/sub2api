// Exercise the entire checkout through its route. Keep external widgets and APIs stubbed.
export const checkoutStubs = {
  AppLayout: { template: '<div><slot name="actions" /><slot /></div>' },
  RouterLink: { template: '<a><slot /></a>' },
  Runs: false,
  CheckoutBalance: false,
  CheckoutRewards: false,
  PlanTerms: false,
  SegmentedControl: false,
  PlanCatalog: false,
  SubscriptionReview: false,
  RechargePanel: false,
  CheckoutReview: false,
  CheckoutHelp: false,
} as const
