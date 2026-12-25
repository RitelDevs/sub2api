// Exercise the entire checkout through its route. Keep external widgets and APIs stubbed.
export const checkoutStubs = {
  AppLayout: { template: '<div><slot name="actions" /><slot /></div>' },
  SegmentedControl: false,
  PlanCatalog: false,
  SubscriptionReview: false,
  RechargePanel: false,
  CheckoutReview: false,
  CheckoutHelp: false,
} as const
