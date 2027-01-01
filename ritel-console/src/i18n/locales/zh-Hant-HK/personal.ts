import usageWrapped from './usageWrapped'
import pelicanKey from './pelicanKey'
import admin from './admin/shared'
import ipAudit from './keyNotices'
import navigation from './navigation'
import personalPages from './personalPages'
import apiKeyModelPolicy from './apiKeyModelPolicy'
import consoleExperience from './consoleExperience'
import consoleFields from './consoleFields'
import consoleUi from './consoleUi'
import imageUsage from './imageUsage'
import latencyObservability from './latencyObservability'
import requestTiming from './requestTiming'
import supportTickets from './ticketCreation'
import usageApi from './usageApi'

// Includes navigation and dialog labels reachable without leaving the personal pages.
export default {
  ...personalPages,
  ...usageWrapped,
  pelicanTests: { self: pelicanKey },
  ...navigation,
  admin,
  apiKeyModelPolicy,
  consoleExperience,
  consoleFields,
  consoleUi,
  imageUsage,
  ipAudit,
  latencyObservability,
  requestTiming,
  supportTickets,
  usageApi,
}
