import personal from "./personal";
import overview from "./admin/overview";
import resources from "./admin/resources";
import batchImage from "./batchImage";
import publicTransit from "./publicTransit";
import companySites from "./companySites";
import supplier from "./supplier";
import connections from "./connections";
import consoleInline from "./consoleInline";
import dashboard from "./dashboard";
import errorInsights from "./errorInsights";
import ipAudit from "./ipAudit";
import lottery from "./lottery";
import mcp from "./mcp";
import securityRecords from "./securityRecords";
import supportTickets from "./supportTickets";
import teams from "./teams";
import videoTasks from "./videoTasks";
import loadBalancer from "./loadBalancer";
import connectHub from "./connectHub";
import billing from "./billing";
import coupon from "./coupon";
import qqbot from "./qqbot";
import upstreamPools from "./upstreamPools";
import matureProviders from "./matureProviders";
import autoCredit from "./autoCredit";
import accountPerformance from "./accountPerformance";
import accountTestTiming from "./accountTestTiming";
import openaiAuth from "./openaiAuth";
import upstreamEntities from "./upstreamEntities";
import channelConfig from "./channelConfig";
import priceCatalog from "./priceCatalog";
import mediaGeneration from "./mediaGeneration";
import upstreamOps from "./upstreamOps";
import channelOps from "./channelOps";
import siwc from "./siwc";
import qualityOps from "./qualityOps";
import accountOps from "./accountOps";
import aiOps from "./aiOps";
import aiOpsFoundation from "./aiOpsFoundation";
import aiOpsControl from "./aiOpsControl";
import openaiRelogin from "./openaiRelogin";
import pelicanTests from "./pelicanTests";
import modelTrace from "./modelTrace";
import tokenGuardV2 from "./tokenGuardV2";
import adminAccessKeys from "./adminAccessKeys";
import gelv from "./gelv";
import paymentRetail from "./paymentRetail";
import squarespaceProvider from "./squarespaceProvider";
import landing from "./landing";
import common from "./common";
import channelMonitorV2 from "./channelMonitorV2";
import channelMonitorV3 from "./channelMonitorV3";
import channels from "./admin/channels";
import misc from "./misc";
import autoConfig from "./autoConfig";

export default {
  ...personal,
  ...dashboard,
  ...supportTickets,
  ...batchImage,
  companySites,
  ...supplier,
  connections,
  consoleInline,
  errorInsights,
  ipAudit,
  lottery,
  mcp,
  securityRecords,
  teams,
  videoTasks,
  loadBalancer,
  connectHub,
  billing,
  gelv,
  paymentRetail,
  squarespaceProvider,
  coupon,
  ...qqbot,
  upstreamPools,
  matureProviders,
  autoCredit,
  accountPerformance,
  accountTestTiming,
  openaiAuth,
  upstreamEntities,
  siwc,
  autoConfig,
  qualityOps,
  channelOps,
  upstreamOps,
  channelConfig,
  priceCatalog,
  mediaGeneration,
  usageDiscount: {
    enable: "Enable discounts",
    stop: "Disable discounts",
    publish: "Publish rules",
    on: "Active",
    waiting: "Awaiting daily update",
    unknown: "Status unavailable",
    running: "Live rules v{revision} · {count} rates published today",
    refresh: "Refresh status",
    publishHint:
      "Save and preview the draft to enable it. Draft edits leave billing unchanged.",
    publishError:
      "Could not update the status. Refresh to check the current rules.",
    confirmHint:
      "Top {n} users spending at least USD {minimum} yesterday. First-place margin reduction {cap}%, {curve}, with {count} group overrides. Applies to new eligible requests on confirmation and refreshes daily in Beijing time.",
    stopHint:
      "New requests will stop receiving automatic discounts. Manual rates and settled bills stay unchanged.",
    liveRate: "Live auto rate",
    published: "Published",
    hasGrant: "Active today",
    simpleMode: "Usage discounts are unavailable in simple mode.",
    algorithm: "Discount curve",
    reciprocal: "Piecewise reciprocal (default)",
    linear: "Piecewise linear",
    saveDraft: "Save global draft",
    draftSaved: "Global draft saved.",
    draftFailed: "Save failed. Your changes are still here. Try again later.",
    reloadDraft: "Reload draft",
    ...personal.usageDiscount,
    privateNote:
      "The simulated view shows only personal rank and the anonymous distribution.",
    privateTitle: "Simulated user view",
    view: "Preview as viewer",
    title: "Usage discounts",
    off: "Disabled",
    scope:
      "Yesterday’s site-wide usage ranking and each group’s costs determine today’s individual rates.",
    minimum: "Minimum usage cost (USD)",
    top: "Top N",
    cap: "First-place margin reduction (%)",
    loading: "Calculating usage…",
    preview: "Preview yesterday",
    error: "Could not load usage. Try again later.",
    caveat:
      "For metered resellers. Usage includes charges awaiting payment. The floor is the highest configured cost at or below the group rate. Missing costs block reductions. Verify price cards, reversals and contract terms separately.",
    empty: "No users reached the threshold.",
    rank: "Rank",
    user: "User ID",
    spend: "Site usage cost yesterday",
    discount: "Default reduction",
    manual: "Current custom rate",
    estimate: "Projected rate",
    groupRates: "Rate details",
    groupRate: "Base rate",
    floor: "Cost floor",
    conflict: "The draft has changed. Reload before editing again.",
    invalid: "Check the amount and reduction range.",
    draftError: "Could not load the global draft.",
    rules: "Site-wide rules",
    timezone: "Yesterday · Beijing time",
    curve: "Margin reduction by rank",
    editGroups: "Group overrides and bulk editing",
    overrideCount: "{count} overrides",
    marginHint:
      "Reductions apply to gross margin. Rates round up to 4 decimals.",
    allGroups: "All groups",
    spentGroups: "With usage",
    maintained: "Unchanged",
    board: "Ranked users",
    start:
      "Enter a minimum cost and preview yesterday to see rankings and group rates.",
    payers: "Paying users",
    requests: "{count} requests",
    qualified: "Ranked / places",
    share: "{percent}% of all costs",
    benefit: "Users with a lower estimate",
    unchanged: "{count} at current rates",
    overrideNote:
      "Defaults to {cap}%. Edit one row or select several. Zero disables the reduction. Clear to inherit. Save the global draft when done.",
    retryGroups: "Retry groups",
    searchGroup: "Find group name or ID",
    onlyOverrides: "Overrides only",
    selectResults: "Select matches ({count})",
    selectAll: "Select all groups ({count})",
    chosen: "{count} selected",
    apply: "Apply to selection",
    inherit: "Reset to global",
    clear: "Clear selection",
    custom: "Custom",
    global: "Global",
    noMatches: "No matching records",
    coverage: "Group coverage",
    usage: "Usage ranking",
    drill:
      "Select a user to see their ranking. Only qualifying users have estimates.",
    group: "Group",
    eligible: "Eligible users",
    existing: "Already discounted",
    improved: "Lower estimate",
    observed: "Lower rate logged yesterday",
    observedHint:
      "Yesterday’s logged rates may differ from today’s base rate. Current custom rates are manual settings. Projected rates are estimates only.",
    detail: "Actions",
    userRates: "Rates for user #{id}",
    yesterday: "Yesterday’s cost",
    observedRate: "Logged rates",
    reduction: "Group reduction",
    outcome: "Outcome",
    searchUser: "Search user ID",
    noReduction: "No reduction",
    missingCost: "Incomplete costs",
    noFloor: "No usable floor",
    noMargin: "At cost",
    keepManual: "Keep custom rate",
    rounded: "No reduction after rounding",
  },
  accountOps,
  aiOps,
  aiOpsFoundation,
  aiOpsControl,
  openaiRelogin,
  pelicanTests,
  modelTrace,
  tokenGuardV2,
  adminAccessKeys,
  apps: {
    ...personal.apps,
    grantCount: "Authorized users",
    emptyGrants: "No authorized apps yet",
    accountChanged: "Your account changed. Reopen the app.",
    group_unavailable: "Group unavailable. Check your access or subscription.",
    model_unavailable: "Default model unavailable. Contact your administrator.",
    loading: "Loading app settings…",
    connecting: "Connecting to {name}…",
    authorizing: "Checking authorization…",
    entering: "Opening {name}…",
    windowHint: "This app opens in a new window.",
    reloadPage: "Reload",
    app_not_found: "App not found. Check the menu client ID.",
    embedError:
      "Check the app’s embedding settings and allowed parent origins.",
    startupFailed:
      "The app could not start. Reload or open it in a new window.",
    launchTimeout:
      "The app did not respond. Reload or open it in a new window.",
    requestError:
      "The app request failed. Check your connection and try again.",
    app_disabled: "This app is disabled.",
    invalid_scope: "Requested permissions do not match the app configuration.",
    title: "OAuth apps",
    authorize: "Authorize",
    open: "Open in a new window",
    error: "Check the app configuration or restart authorization.",
    cost: "This app will use a dedicated key. Model calls will be billed to your account.",
    wallet: "Wallet",
    subscription: "Subscription",
    quota: "Spending cap (USD)",
    unlimited: "Unlimited",
    revoke: "Revoke access",
    create: "Create app",
    rotate: "Rotate secret",
    once: "This client secret is shown only once. Store it on the app server.",
    empty: "No entries yet",
    confirm: "Confirm this action?",
    change:
      "Changes beyond the name, description, icon or default model require reauthorization.",
    calls: "Requests",
    spend: "Spend (USD)",
    last: "Last used",
    user: "User",
    name: "Name",
    icon: "Icon",
    description: "Purpose",
    launch_url: "Launch URL",
    redirect_uris: "Redirect URIs (one per line)",
    allowed_parent_origins: "Parent origins (one per line)",
    allowed_models: "Allowed models (one per line, blank inherits group)",
    edit: "Edit app",
    group_id: "Billing group",
    default_model: "Default model",
    auto_create_key: "Create a dedicated key automatically",
    active: "Enable",
    disabled: "Disable",
    iframe: "Embedded",
    window: "New window",
    auto: "Auto-approve first-party app",
    manual: "Confirm first use",
    allowed: "Allowed",
    required: "Required",
    permission: "Permission",
    section_identity: "Integration",
    section_access: "Models & billing",
    optional: "Optional",
    off: "Off",
    generate: "Generate",
    configureModels: "Configure group and models",
    loginOnly:
      "Sign-in alone needs no group, model or dedicated key. Allow offline access to keep users signed in.",
    icon_modes: { icons: "Built-in", upload: "Upload", url: "Image URL" },
    chooseIcon: "Choose icon",
    iconSafe:
      "Changing or removing only the icon preserves existing authorizations.",
    iconGroups: {
      ai: "AI and creativity",
      chat: "Communication",
      office: "Productivity and data",
      dev: "Development and security",
      general: "General",
    },
    dropIcon: "Click, drop or paste an image",
    iconLinkHelp:
      "Use a public HTTPS image. Keep credentials and private information out of the URL.",
    invalidIconURL:
      "Enter a valid HTTPS image URL without credentials or a fragment.",
    searchIcons: "Search icons",
    iconColor: "Icon background color",
    iconUploadHelp:
      "PNG, JPG and WebP up to 2 MB. Images are resized and converted to WebP.",
    iconUploadInvalid:
      "The image could not be read or uses an unsupported format. Choose PNG, JPG or WebP.",
    iconUrlPlaceholder: "https://example.com/icon.png",
    applyIconUrl: "Use icon",
    iconLoadFailed: "The image cannot be displayed. A default icon is shown.",
    client_id_placeholder: "e.g. my_editor",
    client_id_help:
      "Use 1 to 64 letters, digits, underscores or hyphens for the client ID.",
    name_placeholder: "e.g. Smart Editor",
    icon_placeholder: "https://app.example.com/icon.png",
    launch_placeholder: "https://app.example.com",
    description_placeholder: "What will the app use this access for?",
    invalidName: "Enter an app name of 1 to 72 characters.",
    invalidLaunch:
      "Enter an HTTPS launch URL without a query, wildcard or fragment.",
    redirect_uris_help:
      "Activation requires an HTTPS callback URL without a query, wildcard or fragment.",
    allowed_parent_origins_help:
      "Use an HTTPS origin distinct from the app, without a path or trailing slash.",
    sameOrigin:
      "Embedded callbacks must share the HTTPS launch origin and have no query, wildcard or fragment.",
    useSite: "Add current site",
    allowed_models_help:
      "Leave blank to inherit group access or restrict access to listed models.",
    display_mode: "Launch mode",
    consent_mode: "Consent",
    consent_help:
      "Automatic approval skips user confirmation. Only use it for trusted first-party apps.",
    retention:
      "Requests and spend cover retained request logs from the last 7 days. Log cleanup does not reset quota usage.",
    modelPreference:
      "Optional initial channel preference. It does not restrict sign-in or model access.",
    default_model_placeholder: "Select or enter a model ID",
    quota_help:
      "Applies to each dedicated key. Set to 0 for unlimited spending.",
    auto_create_key_help:
      "Create or reuse a dedicated key per user. Requests are billed to that user.",
    keyWarning: "Users without a dedicated key cannot authorize model calls.",
    invalidQuota: "Enter a spending cap of zero or more.",
    noGroup: "No group",
    chooseGroup: "Select a group for model access.",
    retryGroups: "Failed to load groups. Retry",
    invalidModel:
      "Enter a default model. Any allowlist must include it and cannot contain wildcards.",
    scope_help:
      "Apps can request optional permissions as needed and must request required permissions every time.",
    scope_required: "Allow at least one permission before activation.",
    parent_origin_required:
      "Embedded apps need at least one allowed parent origin.",
    channelRequirements:
      "For channel keys, disable OAuth model listing and invocation, enable key creation and leave the app model list empty.",
    scopes: {
      profile: "Read ID and name",
      email: "Read email",
      "balance:read": "Read balance or subscription",
      "usage:read": "Read app spend",
      "models:read": "List models",
      "channel:read":
        "Receive and store a long-lived API key for all permitted group models. Usage is billed until app access is revoked.",
      "inference:invoke": "Run models",
      offline_access: "Refresh access offline",
    },
  },
  ...landing,
  ...publicTransit,
  ...common,
  ...channelMonitorV2,
  ...channelMonitorV3,
  admin: { ...overview, ...resources, ...channels },
  ...misc,
};
