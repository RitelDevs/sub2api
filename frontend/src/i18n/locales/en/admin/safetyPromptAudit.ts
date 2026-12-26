export default {
  safetyPromptAudit: {
    nav: "Safety injection audit",
    title: "Safety injection audit",
    description:
      "Inject a fixed safety policy into OpenAI OAuth requests and, when the model returns this request's exact marker, replace it with a fixed refusal and record a reviewable event.",
    records: "Matched requests",
    module: "Module settings",
    enabled: "Enable safety injection",
    enabledHint:
      "Add a fixed safety policy to supported OpenAI OAuth requests.",
    signalEnabled: "Enable independent refusal detection",
    signalHint:
      "Responses only. When the entire reply matches the refusal marker for this request, replace it with a standard refusal and log the event.",
    retentionDays: "Event retention (days)",
    retentionHint:
      "1–90 days, up to the latest 500 events. Expired or evicted events cannot be recovered.",
    save: "Save settings",
    saving: "Saving…",
    saved: "Settings saved",
    refresh: "Refresh",
    loading: "Loading…",
    loadFailed: "Could not read the safety injection audit. Please retry.",
    saveFailed:
      "Could not save safety injection settings. Check the values and retry.",
    storageReady: "Event storage OK · {count}/{limit} events",
    storageWarning: "Storage warning: {warning}",
    disabledNotice:
      "Safety injection is disabled; retained events are still visible.",
    filters: {
      from: "From date (local time)",
      to: "To date (inclusive)",
      search: "Search events, requests, models, users or summaries",
      all: "All retained events",
      today: "Today",
    },
    count:
      "Showing {shown} / {total}. Exact model hits, not confirmed violations.",
    badRange: "The start date cannot be later than the end date.",
    empty: "No events match these filters.",
    table: {
      time: "Time",
      id: "Event ID",
      model: "Model / upstream account",
      user: "Request user",
      summary: "Redacted summary",
    },
    unknownUser: "Unknown (not linked by host)",
    requestId: "Request ID",
    upstreamAccount: "Upstream account",
    exportJson: "Export JSON",
    exportCsv: "Export CSV",
    noSummary: "No text summary",
    scopeNote:
      "Upstream safety decisions stay in effect. Accounts are never automatically banned by this module.",
  },
};
