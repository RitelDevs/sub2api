import navigation from './navigation'

export default {
  releaseAction: 'Lift and reset',
  title: navigation.securityRecords.title, restricted: 'Model requests restricted', unrestricted: 'No restrictions',
  loginUnaffected: 'Sign-in and account settings still work.',
  observation: 'Observing only; nothing is blocked.',
until: 'Until', session: 'Session', count: 'Count',
  showPrompt: 'Show prompt', hidePrompt: 'Hide', empty: 'No security records', loadFailed: 'Could not load security records. Refresh to try again.', saveFailed: 'Could not save. The policy may have changed elsewhere; refresh and try again.', saved: 'Penalty policy saved',
  policyTitle: 'Request penalties', enabled: 'Enabled', observeOnly: 'Observe only', masterOff: 'Risk control is off, so this policy is inactive.',
  policy: 'Penalty', sessionPolicy: 'Count per session, then block the session', userPolicy: 'Count per user, then block every request', tieredPolicy: 'Route to a restricted group, then block the session',
  threshold: 'Threshold', window: 'Window (hours)', duration: 'Duration (hours)', targetGroup: 'Restricted group',
  routeHint: 'The group must be bound to the user\'s key with balance or a subscription. Otherwise requests are blocked.',
  allGroups: 'Count all groups', exempt: 'Exempt user IDs',
  releaseUser: 'User ID', releaseReason: 'Reason', release: 'Lift restrictions', releaseConfirm: 'Release all session and user request penalties for this user, preserving history?', released: 'Request restrictions released; history retained',
  scopes: { session: 'Session', user: 'All user requests', request: 'This request only (no session identity)' },
  actions: { block: 'Requests rejected', route: 'Restricted group', record: 'Below threshold', observe: 'Observation only', none: 'Unrestricted' },
}
