import overview from './admin/overview'
import resources from './admin/resources'
import apiKeyModelPolicy from './apiKeyModelPolicy'
import batchImage from './batchImage'
import companySites from './companySites'
import connections from './connections'
import consoleExperience from './consoleExperience'
import consoleFields from './consoleFields'
import consoleInline from './consoleInline'
import consoleUi from './consoleUi'
import dashboard from './dashboard'
import errorInsights from './errorInsights'
import imageUsage from './imageUsage'
import ipAudit from './ipAudit'
import latencyObservability from './latencyObservability'
import lottery from './lottery'
import mcp from './mcp'
import requestTiming from './requestTiming'
import securityRecords from './securityRecords'
import supportTickets from './supportTickets'
import teams from './teams'
import usageApi from './usageApi'
import videoTasks from './videoTasks'

// Includes navigation and dialog labels reachable without leaving the personal pages.
export default {
  ...dashboard,
  ...supportTickets,
  ...batchImage,
  admin: { ...overview, ...resources },
  apiKeyModelPolicy,
  companySites,
  connections,
  consoleExperience,
  consoleFields,
  consoleInline,
  consoleUi,
  errorInsights,
  imageUsage,
  ipAudit,
  latencyObservability,
  lottery,
  mcp,
  requestTiming,
  securityRecords,
  teams,
  usageApi,
  videoTasks,
}
