// PLAYWRIGHT_MODULE="$PWD/../../ritel-account/node_modules/playwright" node scripts/verify-connect-journey.mjs 3117
// Pass a loopback Vite port or a built directory (default: dist). No live backend or clipboard.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { ago, groups, keys, paged, person, usage } from '../dev/mock/fixtures.mjs'

const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')
const target = process.argv[2] || 'dist'
const dev = /^\d+$/.test(target)
const origin = dev ? `http://127.0.0.1:${target}` : 'https://dash.ritel.si'
const directory = dev ? resolve(import.meta.dirname, '..') : resolve(target)
const gateway = 'https://gateway.invalid'
const model = 'gpt-6-luna'
const user = person('user')
const fallback = groups[0]
const primary = { ...groups[4], name: 'Upstream', subscription_type: 'standard' }
const subscription = { ...primary, name: 'Studio Plus', subscription_type: 'subscription' }
const subsite = { ...primary, name: 'Local Plus' }
const original = { ...keys[0], name: 'Phone', group_id: primary.id, group_ids: [primary.id, fallback.id] }
const secondary = { ...keys[1], group: fallback, group_id: fallback.id, group_ids: [fallback.id, primary.id] }
const newId = 899
const by = (page, id) => page.getByTestId(id)
const records = state => [secondary, state.key, state.saved].filter(Boolean)

function checkLink(raw, path, expected) {
  const url = new URL(raw, origin)
  assert.ok(url.origin === origin && url.pathname === path && !url.hash && !url.username && !url.password, `Expected a local ${path} link`)
  for (const [name, value] of Object.entries(expected)) {
    assert.ok(url.searchParams.get(name) === String(value), `${path} lost or changed ${name}`)
  }
  assert.equal(url.searchParams.size, Object.keys(expected).length, `Unexpected parameters on ${path}`)
}

async function device(browser, mobile, group) {
  const screen = mobile ? devices['iPhone 13'] : { viewport: { width: 1440, height: 900 } }
  const page = await browser.newPage({ ...screen, locale: 'zh-CN', serviceWorkers: 'block', reducedMotion: 'reduce' })
  page.setDefaultTimeout(8000)
  const key = { ...original, group: group === subsite ? primary : group }
  const state = { page, key, group, copies: [], errors: [], catalogs: [], creates: [], launches: [] }
  page.on('pageerror', error => state.errors.push(error.message))
  page.on('download', () => state.errors.push('Unexpected download'))
  page.on('popup', () => state.errors.push('Unexpected popup'))
  await page.exposeFunction('recordCopy', text => { state.copies.push(text) })
  await page.exposeFunction('recordLaunch', raw => {
    // Retain only the outcome. The CC Switch protocol contains a synthetic secret.
    const url = new URL(raw, origin)
    const params = url.searchParams
    const bridge = new URLSearchParams(url.hash.slice(1))
    if (url.protocol === 'ccswitch:' && params.get('apiKey') === state.saved?.key && params.get('model') === model) {
      state.launches.push('ccswitch')
    } else if (url.origin + url.pathname === 'https://usemagpie.ai/import' && bridge.get('id')?.endsWith(`-${newId}`) &&
      bridge.get('models')?.split(',')[0] === model && !records(state).some(k => raw.includes(k.key))) {
      state.launches.push('magpie')
    } else state.errors.push('Unexpected import URL, key or model')
  })
  await page.addInitScript(user => {
    localStorage.sub2api_locale = 'zh'
    localStorage.auth_token = 'fixture'
    localStorage.auth_user = JSON.stringify(user)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: window.recordCopy } })
    window.open = raw => { void window.recordLaunch(raw); return null }
    document.addEventListener('copy', e => { e.preventDefault(); void window.recordCopy('unexpected fallback') })
  }, user)
  await page.context().route('**/*', route => respond(route, state))
  return state
}

function respond(route, state) {
  const request = route.request()
  const url = new URL(request.url())
  const path = url.pathname
  if (records(state).some(k => url.href.includes(k.key))) {
    state.errors.push('Key in request URL')
    return route.abort()
  }
  if (url.origin === gateway && path === '/v1/models') {
    const headers = { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'Authorization' }
    if (request.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 })
    state.catalogs.push(records(state).find(k => request.headers().authorization === `Bearer ${k.key}`)?.id)
    return route.fulfill({ headers, json: { models: [{ slug: 'gpt-6-astra' }, { slug: model }] } })
  }
  if (url.origin !== origin) {
    state.errors.push('Blocked external request')
    return route.abort()
  }
  const ok = data => route.fulfill({ json: { code: 0, data } })
  if (path === state.fault) return route.fulfill({ status: 503, json: { code: 503, message: 'Fixture unavailable' } })
  if (path === '/setup/status') return ok({ needs_setup: false })
  if (path.startsWith('/auth/') && path.endsWith('.mjs')) {
    const body = path === '/auth/browser.mjs' ? `export async function bootstrapSub2apiConsumer({ onSession }) {
      const session = { user: { uid: 'sub2api:${user.id}' }, csrf: 'fixture' }
      await onSession(session)
      return { session, refresh: async () => session, stop() {} }
    }` : 'export {}'
    return route.fulfill({ contentType: 'text/javascript', body })
  }
  if (path.startsWith('/api/v1/usage') && request.method() === 'GET' && state.saved) {
    const row = { ...usage[1], id: 301, user_id: user.id, api_key_id: newId, api_key: { id: newId, name: state.saved.name },
      model, requested_model: model, response_model: model, upstream_model: model, created_at: ago(1) }
    if (path === '/api/v1/usage/301') return ok(row)
    if (path === '/api/v1/usage' && url.searchParams.get('api_key_id') === String(newId)) return ok(paged([row], url.searchParams))
  }
  if (path === '/api/v1/keys' && request.method() === 'POST') {
    const body = request.postDataJSON()
    state.creates.push(body)
    state.saved = { ...state.key, ...body, id: newId, key: 'fixture-new', group: body.group_id === primary.id ? state.key.group : fallback }
    return ok(state.saved)
  }
  if (path.startsWith('/api/v1/')) {
    // The list matches secondary groups too. Keep the new key off-page to require a fresh ID lookup.
    const active = state.group === subscription && !state.revoked
    const data = {
      'auth/me': user, announcements: [], 'groups/rates': {}, 'user/key-risks': { items: [] }, 'usage/dashboard/api-keys-usage': { stats: {} },
      'settings/public': { site_name: 'Ritel.SI', api_base_url: gateway, subsite_id: state.group === subsite ? 2 : null,
        subscription_enabled: state.group === subscription, quick_key_default_groups: { openai: fallback.id } },
      'subscriptions/active': active ? [{ id: 71, user_id: user.id, status: 'active', group: subscription, group_id: primary.id, expires_at: ago(-60) }] : [],
      'groups/available': state.revoked ? [fallback] : [fallback, state.group],
      keys: paged([secondary, state.key], url.searchParams), 'keys/concurrency': { items: [] },
      [`keys/${original.id}`]: state.key, [`keys/${newId}`]: state.saved,
    }[path.slice('/api/v1/'.length)]
    if (data !== undefined) return ok(data)
  } else if (request.method() === 'GET') {
    // Read the actual shell directly so Vite cannot inject a different backend's public settings.
    if (['/connect', '/keys'].includes(path)) return route.fulfill({ path: resolve(directory, 'index.html') })
    if (dev && !/^\/(api|v1|setup|auth)\//.test(path)) return route.continue()
    if (/^\/(assets|shared|brand)\/[\w./-]+$/.test(path)) return route.fulfill({ path: resolve(directory, path.slice(1)) })
  }
  state.errors.push(`Unhandled ${request.method()} ${path}`)
  return route.abort()
}

async function copyLink(phone, choices) {
  const { page } = phone
  const staleModel = choices.tool === 'manual'
  await page.goto(origin + (staleModel ? '/connect?model=gpt-removed' : '/connect'))
  const app = by(page, `connect-agent-card-${choices.client}`)
  await app.waitFor({ state: 'attached' })
  if (!await app.isVisible()) await page.locator('.connect-more > summary').tap()
  await app.tap()
  await by(page, 'connect-key-select').selectOption(String(original.id))
  await by(page, 'connect-manual').tap()
  if (staleModel) {
    await by(page, 'model-hint-unavailable').waitFor()
    assert.equal(await by(page, 'copy-desktop-link').count(), 0)
    await by(page, 'use-default-model').tap()
  }
  await by(page, `setup-mode-${choices.tool}`).tap()
  await by(page, 'advanced-configuration').locator(':scope > summary').tap()
  await by(page, 'application-model-picker').getByText(model, { exact: true }).tap()
  assert.equal(phone.copies.length, 0)
  await by(page, 'copy-desktop-link').tap()
  assert.equal(phone.copies.length, 1)
  assert.ok(phone.copies[0].startsWith(origin + '/connect?'), 'Expected an absolute desktop link')
  checkLink(phone.copies[0], '/connect', choices)
  assert.deepEqual(phone.catalogs, [original.id])
  return phone.copies[0]
}

async function checkSetup(desk, choices) {
  const { page, group } = desk
  if (desk.fault) {
    const retry = by(page, 'connect-hub').getByRole('alert').getByRole('button')
    await retry.waitFor()
    assert.equal(await by(page, 'connect-manual').count(), 0)
    desk.fault = null
    await retry.click()
  }
  const picker = by(page, 'connect-key-select')
  await by(page, 'connect-manual').waitFor()
  checkLink(page.url(), '/connect', choices)
  assert.equal(await picker.inputValue(), String(choices.key))
  assert.equal(await picker.locator(`option[value="${secondary.id}"]:enabled`).count(), 0)
  assert.ok((await picker.locator('option:checked').innerText()).includes(group.name))
  await by(page, 'connect-manual').click()
  await by(page, 'advanced-configuration').waitFor()
  assert.equal(await page.locator('#connection-application-panel').getAttribute('data-application'), choices.client)
  assert.equal(await by(page, `setup-mode-${choices.tool}`).getAttribute('aria-checked'), 'true')
  assert.equal(await by(page, 'application-model-picker').locator(':checked').inputValue(), model)
  const action = { magpie: 'connection-magpie', ccswitch: /^connection-ccs-/, manual: 'connection-steps' }[choices.tool]
  const control = by(page, action).first()
  await control.waitFor()
  assert.ok(await control.isEnabled())
  assert.deepEqual(desk.launches, [])
  return control
}

async function replaceKey(desk, choices) {
  const { page } = desk
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  const create = by(page, 'connect-create')
  checkLink(await create.getAttribute('href'), '/keys', { ...choices, create: 1, returnTo: 'connect' })
  await create.click()
  await page.getByRole('dialog').getByRole('button', { name: '返回', exact: true }).click()
  await by(page, 'connect-manual').waitFor()
  checkLink(page.url(), '/connect', choices)
  assert.equal(await by(page, 'connect-key-select').inputValue(), String(original.id))
  if (choices.tool === 'manual') {
    const originalUrl = page.url()
    await create.click()
    await page.locator('#key-form-group:enabled').click()
    await page.getByRole('option', { name: new RegExp(fallback.name) }).click()
    await page.getByRole('dialog').getByRole('button', { name: '返回', exact: true }).click()
    const picker = by(page, 'connect-key-select')
    await picker.waitFor()
    checkLink(page.url(), '/connect', { client: choices.client, tool: choices.tool, group_id: fallback.id, pick: 1 })
    assert.equal(await by(page, 'connect-manual').count(), 0)
    await picker.selectOption(String(secondary.id))
    await by(page, 'connect-manual').waitFor()
    assert.equal(await picker.inputValue(), String(secondary.id))
    await page.goto(originalUrl)
    await by(page, 'connect-manual').waitFor()
  }
  assert.equal(desk.creates.length, 0)
  await create.click()
  await page.locator('#key-form-group:enabled').waitFor()
  checkLink(page.url(), '/keys', {})
  assert.ok((await page.locator('#key-form-group').innerText()).includes(desk.group.name))
  assert.equal(await by(page, 'key-creation-model').innerText(), model)
  await by(page, 'key-form-name').fill('Replacement')
  const extras = by(page, 'key-additional-groups')
  await extras.locator('summary').click()
  await extras.getByRole('checkbox', { name: new RegExp(fallback.name) }).check()
  if (choices.tool === 'magpie') desk.fault = `/api/v1/keys/${newId}`
  await by(page, 'key-form-submit').click()
  const action = await checkSetup(desk, { ...choices, key: newId })
  assert.deepEqual(desk.creates.map(({ name, group_id, group_ids }) => [name, group_id, group_ids]),
    [['Replacement', primary.id, [primary.id, fallback.id]]])
  return action
}

async function resume(page) {
  await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/groups/available' && r.ok()),
    page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))),
  ])
}

async function revokeOnResume(desk) {
  const { page } = desk
  if (desk.group === subsite) {
    // The actual teleported dialog must keep edits across a foreground refresh.
    await page.locator('.app-picker > summary').click()
    await page.locator('[data-app-tab=codex]').click()
    await by(page, 'setup-mode-magpie').click()
    await resume(page)
    await page.locator('[role=dialog] .modal-body > [aria-busy=false]').waitFor()
    assert.equal(await page.locator('[data-application]').getAttribute('data-application'), 'codex')
    assert.equal(await by(page, 'setup-mode-magpie').getAttribute('aria-checked'), 'true')
  }
  desk.revoked = true
  await resume(page)
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await by(page, 'connect-group-empty').waitFor()
  assert.equal(await by(page, 'connect-manual').count(), 0)
  assert.equal(await by(page, 'connect-key-select').locator('option:enabled').count(), 0)
  const create = new URL(await by(page, 'connect-create').getAttribute('href'), origin)
  assert.ok(!create.searchParams.has('key'), 'Unavailable key carried into creation')
}

async function journey(browser, tool, client, group) {
  const choices = { client, tool, group_id: primary.id, model, key: original.id }
  const phone = await device(browser, true, group)
  const desk = await device(browser, false, group)
  try {
    const link = await copyLink(phone, choices)
    if (tool === 'ccswitch') desk.fault = '/api/v1/groups/available'
    await desk.page.goto(link)
    await checkSetup(desk, choices)
    const action = await replaceKey(desk, choices)
    if (tool !== 'manual') {
      await action.click()
      await by(desk.page, 'import-follow-up').waitFor()
    }
    if (tool === 'magpie') {
      await by(desk.page, 'setup-check-request').click()
      const history = by(desk.page, 'setup-records')
      checkLink(await history.getAttribute('href'), '/usage', { view: 'records', api_key_id: newId, usage_id: 301 })
      assert.ok((await by(desk.page, 'setup-latest-request').innerText()).includes(model))
      await history.click()
      const receipt = desk.page.locator('[data-usage-receipt="301"]:visible').first()
      await receipt.waitFor()
      assert.ok((await receipt.getAttribute('aria-label')).includes(model))
    } else await revokeOnResume(desk)
    assert.deepEqual(desk.catalogs, [original.id, newId])
    assert.deepEqual(desk.launches, tool === 'manual' ? [] : [tool])
    assert.deepEqual(phone.launches, [])
    assert.equal(phone.copies.length, 1)
    assert.equal(desk.copies.length, 0)
    assert.deepEqual([...phone.errors, ...desk.errors], [])
    const resume = tool === 'magpie' ? '' : group === subscription ? ' · subscription expired' : ' · subsite group removed'
    console.log(`PASS ${tool} ${client} ${original.id} → ${newId} group=${primary.id} ${group.name} model=${model}${resume}`)
  } finally {
    await Promise.all([phone.page.close(), desk.page.close()])
  }
}

const browser = await chromium.launch({
  ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : { channel: 'chrome' }),
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
})
try {
  console.log(`Chrome ${browser.version()} · ${dev ? origin : resolve(target)}`)
  for (const [tool, client, group] of [['magpie', 'codex', subsite], ['ccswitch', 'codex', subscription], ['manual', 'opencode', subsite]]) {
    try { await journey(browser, tool, client, group) }
    catch (error) { process.exitCode = 1; console.error(`FAIL ${tool} ${group.name}`, error.message) }
  }
} finally {
  await browser.close()
}
