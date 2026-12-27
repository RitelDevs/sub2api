import type { LocationQuery } from 'vue-router'
import { CONNECT_CLIENTS, isSetupTool, readSetupId, readModelHint, type ConnectClient, type SetupMode } from '@/data/connectHub'

// A link carries only public selectors. Each destination checks the live account and group.
export interface SetupSelection {
  client?: ConnectClient
  tool?: SetupMode
  groupId?: number
  model?: string
  pickKey?: boolean
}
export interface KeyCreationHints extends SetupSelection {
  returnToConnect: boolean
  returnKeyId?: number
}

export function readSetupSelection(query: LocationQuery): SetupSelection {
  const client = CONNECT_CLIENTS.find(id => id === query.client)
  const tool = query.tool
  return {
    client,
    tool: client && !isSetupTool(client) && (tool === 'manual' || tool === 'magpie' || tool === 'ccswitch') ? tool : undefined,
    groupId: readSetupId(query.group_id),
    model: readModelHint(query.model),
    pickKey: query.pick === '1',
  }
}

export function readCreationHints(query: LocationQuery): KeyCreationHints | undefined {
  const selection = readSetupSelection(query)
  const returnToConnect = query.returnTo === 'connect'
  // Historic /keys?create=1&returnTo=connect links mean Claude Code.
  if (returnToConnect) selection.client ??= 'claude'
  else selection.tool = undefined
  if (selection.client || selection.groupId || selection.model) {
    return { ...selection, returnToConnect, returnKeyId: returnToConnect ? readSetupId(query.key) : undefined }
  }
}

export function setupQuery({ client, tool, groupId, model, pickKey }: SetupSelection = {}, keyId?: number) {
  return {
    ...(keyId ? { key: String(keyId) } : pickKey ? { pick: '1' } : {}),
    ...(client ? { client } : {}),
    ...(client && !isSetupTool(client) && tool ? { tool } : {}),
    ...(groupId ? { group_id: String(groupId) } : {}),
    ...(model ? { model } : {}),
  }
}

export function createKeyLocation(selection: SetupSelection, returnKeyId?: number) {
  const query = setupQuery(selection, returnKeyId)
  if (query.client === 'claude' && !query.tool) delete query.client
  return { path: '/keys', query: { create: '1', returnTo: 'connect', ...query } }
}
