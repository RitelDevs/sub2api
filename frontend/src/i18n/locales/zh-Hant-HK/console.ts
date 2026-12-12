import personal from './personal'
import overview from './admin/overview'
import resources from './admin/resources'
import batchImage from './batchImage'
import companySites from './companySites'
import connections from './connections'
import consoleInline from './consoleInline'
import dashboard from './dashboard'
import errorInsights from './errorInsights'
import ipAudit from './ipAudit'
import lottery from './lottery'
import mcp from './mcp'
import securityRecords from './securityRecords'
import supportTickets from './supportTickets'
import teams from './teams'
import videoTasks from './videoTasks'
import subsiteAdmin from './subsiteAdmin'
import loadBalancer from './loadBalancer'
import connectHub from './connectHub'
import billing from './billing'
import coupon from './coupon'
import qqbot from './qqbot'
import matureProviders from './matureProviders'
import autoCredit from './autoCredit'
import accountPerformance from './accountPerformance'
import accountTestTiming from './accountTestTiming'
import openaiAuth from './openaiAuth'
import upstreamEntities from './upstreamEntities'
import channelConfig from './channelConfig'
import mediaGeneration from './mediaGeneration'
import profitOps from './profitOps'
import upstreamOps from './upstreamOps'
import channelOps from './channelOps'
import siwc from './siwc'
import priorityScheduling from './priorityScheduling'
import qualityOps from './qualityOps'
import controlledExperiments from './controlledExperiments'
import accountOps from './accountOps'
import aiOps from './aiOps'
import aiOpsFoundation from './aiOpsFoundation'
import aiOpsControl from './aiOpsControl'
import openaiRelogin from './openaiRelogin'
import pelicanTests from './pelicanTests'
import modelTrace from './modelTrace'
import tokenGuardV2 from './tokenGuardV2'
import adminAccessKeys from './adminAccessKeys'
import qq from './qq'
import gelv from './gelv'
import paymentRetail from './paymentRetail'
import squarespaceProvider from './squarespaceProvider'
import landing from './landing'
import common from './common'
import channelMonitorV2 from './channelMonitorV2'
import channelMonitorV3 from './channelMonitorV3'
import channels from './admin/channels'
import misc from './misc'
import autoConfig from './autoConfig'

export default {
  ...personal,
  ...dashboard,
  ...supportTickets,
  ...batchImage,
  companySites,
  connections,
  consoleInline,
  errorInsights,
  ipAudit,
  lottery,
  mcp,
  securityRecords,
  teams,
  videoTasks,
  subsiteAdmin,
  loadBalancer,
  connectHub,
  billing,
  qq,
  gelv,
  paymentRetail,
  squarespaceProvider,
  coupon,
  ...qqbot,
  matureProviders,
  autoCredit,
  accountPerformance,
  accountTestTiming,
  openaiAuth,
  upstreamEntities,
  siwc,
  autoConfig,
  priorityScheduling,
  qualityOps,
  channelOps,
  upstreamOps,
  channelConfig,
  mediaGeneration,
  profitOps,
  controlledExperiments,
  accountOps,
  aiOps,
  aiOpsFoundation,
  aiOpsControl,
  openaiRelogin,
  pelicanTests,
  modelTrace,
  tokenGuardV2,
  adminAccessKeys,
  ...landing,
  ...common,
  ...channelMonitorV2,
  ...channelMonitorV3,
  admin: { ...overview, ...resources, ...channels },
  ...misc,
}
