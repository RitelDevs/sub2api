import { openAIPlanTypeLabel } from '@/utils/planType'
import { describe, it, expect } from 'vitest'
import {
  ANTIGRAVITY_PROJECT_ID_CREDENTIAL_KEY,
  HEADER_OVERRIDE_ENABLED_CREDENTIAL_KEY,
  HEADER_OVERRIDES_CREDENTIAL_KEY,
  OPENCODE_GO_PROTOCOL_RULES_KEY,
  applyAntigravityProjectID,
  applyHeaderOverride,
  applyInterceptWarmup,
  applyOpenCodeGoProtocolRules,
  applyPlanType,
  buildHeaderOverridesObject,
  getHeaderOverrideRowErrors,
  headerOverrideVariableToken,
  parseHeaderOverrideTemplate,
  buildPlanTypeOptions,
  cloneOpenCodeGoProtocolRules,
  cnQuotaCellVisible,
  defaultCNBaseUrl,
  defaultOpenCodeProtocolRules,
  isCustomGrokBaseUrl,
  resolveOpenCodeAccountMode,
  isHeaderOverrideCapable,
  parseHeaderOverridesJson,
  parseOpenCodeGoProtocolRules,
  planTypeDisplayLabel,
  protocolRuleSet,
  readPlanType,
  serializeHeaderOverrideRows,
  splitHeaderOverridesObject,
  validateHeaderOverrideRows
} from '../credentialsBuilder'

describe('applyInterceptWarmup', () => {
  const key = 'intercept_warmup_requests'
  it.each([
    ['create', true, { access_token: 'tok' }, { access_token: 'tok', [key]: true }],
    ['create', false, { access_token: 'tok' }, { access_token: 'tok' }],
    ['edit', true, { api_key: 'sk' }, { api_key: 'sk', [key]: true }],
    ['edit', false, { api_key: 'sk', [key]: true }, { api_key: 'sk' }],
    ['edit', false, { api_key: 'sk' }, { api_key: 'sk' }],
    ['edit', false, { api_key: 'sk', base_url: 'url', [key]: true }, { api_key: 'sk', base_url: 'url' }]
  ] as const)('%s with enabled=%s turns %o into %o', (mode, enabled, initial, expected) => {
    const creds: Record<string, unknown> = { ...initial }
    applyInterceptWarmup(creds, enabled, mode)
    expect(creds).toStrictEqual(expected)
  })
})

describe('applyAntigravityProjectID', () => {
  const key = ANTIGRAVITY_PROJECT_ID_CREDENTIAL_KEY
  const onboard = { project_id: 'onboard-project', model_mapping: { 'gemini-*': 'gemini-2.5-flash' } }
  it.each([
    ['create', '  configured-project  ', { access_token: 'tok' }, { access_token: 'tok', [key]: 'configured-project' }],
    ['create', '   ', { access_token: 'tok' }, { access_token: 'tok' }],
    ['edit', '', { access_token: 'tok', [key]: 'old-project' }, { access_token: 'tok' }],
    ['edit', 'configured-project', onboard, { ...onboard, [key]: 'configured-project' }]
  ] as const)('%s with project id %j turns %o into %o', (mode, projectId, initial, expected) => {
    const creds: Record<string, unknown> = { ...initial }
    applyAntigravityProjectID(creds, projectId, mode)
    expect(creds).toStrictEqual(expected)
  })
})

describe('openCodeGo protocol rules', () => {
  it('resolves missing OpenCode account_mode as GO and zen as Zen', () => {
    expect(resolveOpenCodeAccountMode(undefined)).toBe('go')
    expect(resolveOpenCodeAccountMode('coding')).toBe('go')
    expect(resolveOpenCodeAccountMode('zen')).toBe('zen')
    expect(resolveOpenCodeAccountMode('go')).toBe('go')
  })

  it('uses Zen vs GO default endpoints and protocol rules', () => {
    expect(defaultCNBaseUrl('opencode_go', 'zen', 'adaptive')).toBe('https://opencode.ai/zen/v1')
    expect(defaultCNBaseUrl('opencode_go', 'zen', 'anthropic')).toBe('https://opencode.ai/zen')
    expect(defaultCNBaseUrl('opencode_go', 'go', 'adaptive')).toBe('https://opencode.ai/zen/go/v1')
    expect(defaultCNBaseUrl('opencode_go', 'go', 'anthropic')).toBe('https://opencode.ai/zen/go')
    expect(defaultOpenCodeProtocolRules('zen').some(rule => rule.pattern === 'claude-*')).toBe(true)
    expect(defaultOpenCodeProtocolRules('go').some(rule => rule.pattern === 'minimax-*')).toBe(true)
    const openCodeAccount = (account_mode?: string) => ({ platform: 'opencode_go', type: 'apikey', credentials: { account_mode } })
    expect(cnQuotaCellVisible(openCodeAccount('zen'))).toBe(false)
    expect(cnQuotaCellVisible(openCodeAccount('go'))).toBe(true)
    expect(cnQuotaCellVisible(openCodeAccount())).toBe(true)
  })

  it('parses stored rules and skips invalid entries', () => {
    expect(parseOpenCodeGoProtocolRules(null)).toBeNull()
    expect(parseOpenCodeGoProtocolRules([])).toEqual([])
    expect(
      parseOpenCodeGoProtocolRules([
        { pattern: 'grok-*', protocol: 'responses' },
        { pattern: '', protocol: 'anthropic' },
        { pattern: 'qwen*', protocol: 'adaptive' },
        { pattern: 'minimax-*', protocol: 'anthropic' }
      ])
    ).toEqual([
      { pattern: 'grok-*', protocol: 'responses' },
      { pattern: 'minimax-*', protocol: 'anthropic' }
    ])
  })

  it('round-trips protocol sets with the preferred protocol first', () => {
    const parsed = parseOpenCodeGoProtocolRules([
      { pattern: 'gpt-*', protocol: 'responses', protocols: ['responses', 'chat_completions', 'adaptive', 'chat_completions'] },
      { pattern: 'glm-*', protocols: ['anthropic', 'chat_completions'] },
      { pattern: 'kimi-*', protocol: 'chat_completions', protocols: ['chat_completions'] }
    ])
    expect(parsed).toEqual([
      { pattern: 'gpt-*', protocol: 'responses', extraProtocols: ['chat_completions'] },
      { pattern: 'glm-*', protocol: 'anthropic', extraProtocols: ['chat_completions'] },
      { pattern: 'kimi-*', protocol: 'chat_completions' }
    ])
    expect(protocolRuleSet(parsed![0])).toEqual(['responses', 'chat_completions'])

    const cloned = cloneOpenCodeGoProtocolRules(parsed!)
    expect(cloned).toEqual(parsed)
    expect(cloned[0].extraProtocols).not.toBe(parsed![0].extraProtocols)

    const credentials: Record<string, unknown> = {}
    applyOpenCodeGoProtocolRules(credentials, [{ pattern: ' GPT-* ', protocol: 'responses', extraProtocols: ['chat_completions', 'responses'] }, ...parsed!.slice(2)], 'create')
    expect(credentials[OPENCODE_GO_PROTOCOL_RULES_KEY]).toEqual([
      { pattern: 'gpt-*', protocol: 'responses', protocols: ['responses', 'chat_completions'] },
      { pattern: 'kimi-*', protocol: 'chat_completions' }
    ])
  })

  it('writes lowercase patterns on create and keeps an empty list on edit', () => {
    const created: Record<string, unknown> = {}
    applyOpenCodeGoProtocolRules(created, cloneOpenCodeGoProtocolRules(), 'create')
    expect(created[OPENCODE_GO_PROTOCOL_RULES_KEY]).toEqual(cloneOpenCodeGoProtocolRules())

    const edited: Record<string, unknown> = { api_key: 'sk' }
    applyOpenCodeGoProtocolRules(edited, [], 'edit')
    expect(edited[OPENCODE_GO_PROTOCOL_RULES_KEY]).toEqual([])
  })
})

describe('isHeaderOverrideCapable', () => {
  it('allows apikey accounts of supported platforms, plus grok oauth', () => {
    for (const platform of ['anthropic', 'openai', 'kimi', 'zhipu', 'deepseek', 'minimax', 'opencode_go']) {
      expect(isHeaderOverrideCapable(platform, 'apikey')).toBe(true)
      expect(isHeaderOverrideCapable(platform, 'oauth')).toBe(false)
    }
    expect(isHeaderOverrideCapable('grok', 'apikey')).toBe(true)
    expect(isHeaderOverrideCapable('grok', 'oauth')).toBe(true)
    expect(isHeaderOverrideCapable('grok', 'bedrock')).toBe(false)
    for (const platform of ['gemini', 'antigravity', '']) {
      expect(isHeaderOverrideCapable(platform, 'apikey')).toBe(false)
    }
  })
})

describe('parseHeaderOverridesJson', () => {
  it('parses a flat object and normalizes values to trimmed strings', () => {
    expect(
      parseHeaderOverridesJson('{"User-Agent": " my-client/1.0 ", "x-num": 3, "x-flag": true}')
    ).toEqual([
      { name: 'User-Agent', value: 'my-client/1.0' },
      { name: 'x-flag', value: 'true' },
      { name: 'x-num', value: '3' }
    ])
  })

  it('drops entries with blank names', () => {
    expect(parseHeaderOverridesJson('{"  ": "v", "x-app": "cli"}')).toEqual([
      { name: 'x-app', value: 'cli' }
    ])
  })

  it('rejects invalid JSON, arrays, primitives and nested values', () => {
    expect(parseHeaderOverridesJson('not json')).toBeNull()
    expect(parseHeaderOverridesJson('[1,2]')).toBeNull()
    expect(parseHeaderOverridesJson('"str"')).toBeNull()
    expect(parseHeaderOverridesJson('null')).toBeNull()
    expect(parseHeaderOverridesJson('{"a": {"b": 1}}')).toBeNull()
    expect(parseHeaderOverridesJson('{"a": null}')).toBeNull()
  })

  it('parses an empty object to an empty row list', () => {
    expect(parseHeaderOverridesJson('{}')).toEqual([])
  })
})

describe('serializeHeaderOverrideRows', () => {
  it('serializes named rows and skips empty placeholder rows', () => {
    const text = serializeHeaderOverrideRows([
      { name: ' user-agent ', value: ' my-client/1.0 ' },
      { name: '', value: 'ignored' },
      { name: 'x-app', value: '' }
    ])
    expect(JSON.parse(text)).toEqual({ 'user-agent': 'my-client/1.0', 'x-app': '' })
  })

  it('round-trips with parseHeaderOverridesJson', () => {
    const rows = [
      { name: 'a-header', value: '1' },
      { name: 'b-header', value: '2' }
    ]
    expect(parseHeaderOverridesJson(serializeHeaderOverrideRows(rows))).toEqual(rows)
  })
})

describe('isCustomGrokBaseUrl', () => {
  it('treats the default CLI gateway host, blanks and unparseable values as not customized', () => {
    for (const value of [
      'https://cli-chat-proxy.grok.com/v1',
      'HTTPS://CLI-CHAT-PROXY.GROK.COM:443/',
      '',
      '   ',
      undefined,
      42,
      'not a url'
    ]) {
      expect(isCustomGrokBaseUrl(value), String(value)).toBe(false)
    }
  })

  it('treats official, regional and third-party endpoints as customized (must echo back)', () => {
    for (const value of [
      'https://api.x.ai/v1',
      'https://us-west-2.api.x.ai/v1',
      'https://eu-west-1.api.x.ai/v1',
      'https://relay.example.com/v1',
      'https://relay.example.com/xai/v1',
      'http://relay.example.com/v1'
    ]) {
      expect(isCustomGrokBaseUrl(value), value).toBe(true)
    }
  })
})

describe('validateHeaderOverrideRows', () => {
  it('accepts valid rows and empty placeholder rows', () => {
    expect(
      validateHeaderOverrideRows([
        { name: 'user-agent', value: 'my-agent/1.0' },
        { name: 'x-app', value: '' },
        { name: '', value: '' }
      ])
    ).toBeNull()
  })

  it('rejects empty name with non-empty value', () => {
    expect(validateHeaderOverrideRows([{ name: '', value: 'v' }])).toBe('invalidName')
  })

  it('rejects invalid and oversized header names', () => {
    for (const name of ['bad name', 'bad:name', '名称']) {
      expect(validateHeaderOverrideRows([{ name, value: '' }]), name).toBe('invalidName')
    }
    expect(validateHeaderOverrideRows([{ name: 'x'.repeat(201), value: 'v' }])).toBe('invalidName')
  })

  it('rejects blocked header names case-insensitively', () => {
    for (const name of [
      'Authorization', 'X-Api-Key', 'host', 'Content-Length', 'Content-Type', 'Cookie', 'x-goog-api-key',
      'Sec-WebSocket-Key',
      // per-request session isolation
      'session_id', 'Conversation_ID', 'x-codex-turn-state', 'X-Claude-Code-Session-Id', 'x-client-request-id'
    ]) {
      expect(validateHeaderOverrideRows([{ name, value: '' }]), name).toBe('blockedName')
    }
  })

  it('rejects duplicate names case-insensitively', () => {
    expect(
      validateHeaderOverrideRows([
        { name: 'User-Agent', value: 'a' },
        { name: 'user-agent', value: 'b' }
      ])
    ).toBe('duplicateName')
  })

  it('rejects control characters in values but allows tab', () => {
    expect(validateHeaderOverrideRows([{ name: 'x-app', value: 'a\x0bb' }])).toBe('invalidValue')
    expect(validateHeaderOverrideRows([{ name: 'x-app', value: 'a\tb' }])).toBeNull()
  })

  it('rejects oversized values, measured in UTF-8 bytes to match backend', () => {
    expect(validateHeaderOverrideRows([{ name: 'x-app', value: 'a'.repeat(8193) }])).toBe('invalidValue')
    // 3000 个 CJK 字符 = 3000 UTF-16 code units，但 9000 UTF-8 字节 > 8192
    expect(validateHeaderOverrideRows([{ name: 'x-app', value: '测'.repeat(3000) }])).toBe('invalidValue')
    expect(validateHeaderOverrideRows([{ name: 'x-app', value: '测'.repeat(2000) }])).toBeNull()
  })

  it('rejects too many entries', () => {
    const rows = Array.from({ length: 65 }, (_, i) => ({ name: `x-h-${i}`, value: 'v' }))
    expect(validateHeaderOverrideRows(rows)).toBe('tooManyEntries')
  })
})

describe('buildHeaderOverridesObject / splitHeaderOverridesObject', () => {
  it('lowercases names, trims values and drops empty-name rows', () => {
    expect(
      buildHeaderOverridesObject([
        { name: ' User-Agent ', value: ' my-agent ' },
        { name: 'X-App', value: '' },
        { name: '', value: 'ignored' }
      ])
    ).toEqual({ 'user-agent': 'my-agent', 'x-app': '' })
  })

  it('splits an object into sorted rows and ignores non-string values', () => {
    expect(
      splitHeaderOverridesObject({ 'x-app': 'cli', 'user-agent': 'ua', bogus: 42 })
    ).toEqual([
      { name: 'user-agent', value: 'ua' },
      { name: 'x-app', value: 'cli' }
    ])
    expect(splitHeaderOverridesObject(null)).toEqual([])
    expect(splitHeaderOverridesObject(['a'])).toEqual([])
    expect(splitHeaderOverridesObject('str')).toEqual([])
  })

  it('roundtrips through build and split', () => {
    const rows = [
      { name: 'user-agent', value: 'ua' },
      { name: 'x-app', value: 'cli' }
    ]
    expect(splitHeaderOverridesObject(buildHeaderOverridesObject(rows))).toEqual(rows)
  })
})

describe('applyHeaderOverride', () => {
  const enabledKey = HEADER_OVERRIDE_ENABLED_CREDENTIAL_KEY
  const overridesKey = HEADER_OVERRIDES_CREDENTIAL_KEY
  const rows = [{ name: 'User-Agent', value: 'ua' }]
  it.each([
    ['create', true, rows, { api_key: 'sk' }, { api_key: 'sk', [enabledKey]: true, [overridesKey]: { 'user-agent': 'ua' } }],
    ['create', false, rows, { api_key: 'sk' }, { api_key: 'sk' }],
    ['edit', false, [], { api_key: 'sk', [enabledKey]: true, [overridesKey]: { 'user-agent': 'ua' } }, { api_key: 'sk' }],
    ['edit', true, [{ name: 'x-new', value: 'new' }], { [enabledKey]: true, [overridesKey]: { 'x-old': 'old' } }, { [enabledKey]: true, [overridesKey]: { 'x-new': 'new' } }]
  ] as const)('%s with enabled=%s applies rows %o', (mode, enabled, input, initial, expected) => {
    const creds: Record<string, unknown> = { ...initial }
    applyHeaderOverride(creds, enabled, [...input], mode)
    expect(creds).toStrictEqual(expected)
  })
})

describe('plan_type helpers', () => {
  describe('planTypeDisplayLabel', () => {
    it('labels canonical, alias and loosely formatted values, keeping unknown ones verbatim', () => {
      const labels = {
        plus: 'Plus',
        pro: 'Pro 200',
        chatgptpro: 'Pro 200',
        prolite: 'Pro 100',
        free: 'Free',
        team: 'Business',
        self_serve_business_prolite: 'Business Premium',
        CHATGPTPRO: 'Pro 200',
        PROLITE: 'Pro 100',
        '  Pro Lite  ': 'Pro 100',
        'self-serve-business-pro-lite': 'Business Premium',
        self_serve_business: 'self_serve_business'
      }
      expect(Object.fromEntries(Object.keys(labels).map(value => [value, planTypeDisplayLabel(value)]))).toEqual(labels)
    })
  })

  describe('readPlanType', () => {
    it('reads a string plan_type', () => {
      expect(readPlanType({ plan_type: 'plus' })).toBe('plus')
    })
    it('treats non-string / missing values as empty', () => {
      expect(readPlanType({ plan_type: 42 })).toBe('')
      expect(readPlanType({ plan_type: true })).toBe('')
      expect(readPlanType({})).toBe('')
      expect(readPlanType(undefined)).toBe('')
      expect(readPlanType(null)).toBe('')
    })
  })

  describe('buildPlanTypeOptions', () => {
    it('includes all current SKUs with their status labels', () => {
      const opts = buildPlanTypeOptions('', 'Clear')
      expect(opts[0]).toEqual({ value: '', label: 'Clear' })
      expect(opts).toContainEqual({ value: 'prolite', label: 'Pro 100' })
      expect(opts).toContainEqual({ value: 'pro', label: 'Pro 200' })
      expect(opts).toContainEqual({ value: 'promax', label: 'Pro 500' })
      expect(opts).toContainEqual({ value: 'edu_plus', label: 'Edu Plus' })
      expect(opts).toContainEqual({ value: 'edu_pro', label: 'Edu Pro' })
      expect(opts).toContainEqual({ value: 'enterprise_cbp_automation', label: 'Enterprise (Automation)' })
    })
    it('preserves aliases without duplicating the same SKU', () => {
      for (const [alias, canonical] of [['chatgpt_pro', 'pro'], ['pro_lite', 'prolite'], ['selfservebusinessprolite', 'self_serve_business_prolite']]) {
        const opts = buildPlanTypeOptions(alias, 'Clear')
        expect(opts.filter(option => option.value === alias)).toHaveLength(1)
        expect(opts.some(option => option.value === canonical)).toBe(false)
      }
    })
    it('keeps distinct SKUs that share the Enterprise label', () => {
      const opts = buildPlanTypeOptions('ent26', 'Clear')
      expect(opts.filter(option => option.label === 'Enterprise').map(option => option.value)).toEqual([
        'business', 'enterprise', 'ent26', 'enterprise_cbp_usage_based'
      ])
      for (const value of ['business', 'enterprise', 'ent26', 'enterprise_cbp_usage_based']) {
        expect(applyPlanType({}, value)).toEqual({ plan_type: value })
      }
    })
    it('keeps unknown values and exact presets without duplicates', () => {
      expect(buildPlanTypeOptions('future_sku', 'Clear').at(-1)).toEqual({ value: 'future_sku', label: 'future_sku' })
      for (const value of ['promax', 'team', 'ent26', 'edu_plus']) {
        expect(buildPlanTypeOptions(value, 'Clear').filter(option => option.value === value)).toHaveLength(1)
      }
    })
  })

  describe('applyPlanType', () => {
    it('sets plan_type and preserves all other credential keys', () => {
      const creds = {
        chatgpt_account_id: 'acc',
        email: 'a@b.c',
        subscription_expires_at: '2026-01-01',
        model_mapping: { x: 'y' }
      }
      const out = applyPlanType({ ...creds }, 'plus')
      expect(out).toEqual({ ...creds, plan_type: 'plus' })
    })
    it('trims the value', () => {
      expect(applyPlanType({}, '  pro  ')).toEqual({ plan_type: 'pro' })
    })
    it('deletes the key when cleared (empty), keeping other keys', () => {
      const out = applyPlanType({ plan_type: 'pro', email: 'a@b.c' }, '')
      expect(out).toEqual({ email: 'a@b.c' })
      expect('plan_type' in out).toBe(false)
    })
  })
})

describe('Codex subscription analytics labels', () => {
  it.each([
    ['business', 'Business'], ['self_serve_business_prolite', 'Business'],
    ['enterprise_cbp_automation', 'Enterprise'], ['ent26', 'Enterprise'],
    ['edu', 'Education'], ['edu_plus', 'Education'], ['edu_pro', 'Education'],
    ['unknown', 'Account'], ['promax', 'Pro 500']
  ])('groups %s without changing its status label', (sku, label) => {
    expect(openAIPlanTypeLabel(sku, 'analytics')).toBe(label)
  })
})

describe('header override variables', () => {
  it('builds the placeholder token in code', () => {
    expect(headerOverrideVariableToken('user_id')).toBe('{{user_id}}')
  })

  it('parses known variables mixed with literals', () => {
    expect(parseHeaderOverrideTemplate('u={{ user_id }};k={{api_key_id}}')).toEqual([
      { kind: 'literal', text: 'u=' },
      { kind: 'variable', name: 'user_id' },
      { kind: 'literal', text: ';k=' },
      { kind: 'variable', name: 'api_key_id' }
    ])
    expect(parseHeaderOverrideTemplate('{"team":"a"}')).toEqual([
      { kind: 'literal', text: '{"team":"a"}' }
    ])
  })

  it('rejects unknown, mistyped and malformed placeholders like the backend', () => {
    for (const value of [
      '{{user_email}}',
      '{{userid}}',
      '{{}}',
      'id-{{user_id',
      '{{USER_ID}}',
      '{{ {{user_id}} }}',
      '{{{user_id}}}'
    ]) {
      expect(parseHeaderOverrideTemplate(value), value).toBeNull()
    }
  })

  it('reports per-row errors', () => {
    expect(
      getHeaderOverrideRowErrors([
        { name: 'x-user', value: '{{user_id}}' },
        { name: 'x-bad', value: '{{nope}}' },
        { name: 'X-USER', value: 'dup' },
        { name: 'authorization', value: 'x' },
        { name: '', value: '' },
        { name: '', value: 'orphan' }
      ])
    ).toEqual([null, 'invalidVariable', 'duplicateName', 'blockedName', null, 'invalidName'])
  })

  it('rejects variables on accounts that cannot report identity', () => {
    const rows = [
      { name: 'x-relay', value: 'fixed' },
      { name: 'x-user', value: '{{user_id}}' }
    ]
    expect(validateHeaderOverrideRows(rows)).toBeNull()
    expect(validateHeaderOverrideRows(rows, { allowVariables: true })).toBeNull()
    expect(validateHeaderOverrideRows(rows, { allowVariables: false })).toBe('variableNotAllowed')
    expect(validateHeaderOverrideRows([{ name: 'x-user', value: '{{nope}}' }])).toBe('invalidVariable')
  })
})
