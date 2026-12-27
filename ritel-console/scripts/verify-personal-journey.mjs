// Run against an actual Vite build, with all HTTP responses supplied locally.
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { ago, day, keys, paged, person, usage } from '../dev/mock/fixtures.mjs'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')
const dist = resolve(process.argv[2] || 'dist')
const output = process.argv[3]
if (output) await mkdir(output, { recursive: true })
const html = await readFile(resolve(dist, 'index.html'), 'utf8')
const origin = 'https://dash.ritel.si'
const mocks = new URL('../dev/mock/routes/', import.meta.url)
const handlers = await Promise.all((await readdir(mocks)).filter(name => name.endsWith('.mjs')).sort()
  .map(async name => (await import(new URL(name, mocks))).default))
const user = person('user')
const key = keys[0]
const model = 'gpt-6-luna'
const record = { ...usage[0], model, requested_model: model, upstream_model: model, response_model: model,
  created_at: new Date().toISOString(), first_token_ms: 180, api_key: { id: key.id, user_id: key.user_id, name: key.name } }
const failure = { id: 781, status_code: 429, category: 'rate_limit', key_name: key.name, model,
  message: 'Rate limited', request_id: 'req_example', created_at: ago(1) }
const totals = { requests: 1, total_tokens: record.input_tokens + record.output_tokens + record.cache_read_tokens + record.cache_creation_tokens,
  actual_cost: record.actual_cost, cost: record.total_cost }
const today = day()
const point = { ...totals, date: `${today} ${String(new Date(record.created_at).getHours()).padStart(2, '0')}:00`, input_tokens: record.input_tokens,
  output_tokens: record.output_tokens, cache_read_tokens: record.cache_read_tokens, cache_creation_tokens: record.cache_creation_tokens }

function responseFor(path, query) {
  switch (path) {
    case '/usage': return paged([record], query)
    case `/usage/${record.id}`: return record
    case '/usage/errors': return paged([failure], query)
    case '/usage/stats': return { total_actual_cost: totals.actual_cost, total_cost: totals.cost, total_requests: 1, total_tokens: totals.total_tokens }
    case '/usage/dashboard/models': return { models: [{ ...totals, model }] }
    case '/usage/dashboard/snapshot-v2': return { trend: [point], groups: [{ ...totals, group_id: key.group_id, group_name: key.group.name }] }
    case '/usage/dashboard/api-keys-usage': return { stats: Object.fromEntries(keys.map(k => {
      const cost = k.id === key.id ? totals.actual_cost : 0
      return [k.id, { api_key_id: k.id, today_actual_cost: cost, total_actual_cost: cost }]
    })) }
  }
}

async function respond(route, reads) {
  const request = route.request()
  const url = new URL(request.url())
  const method = request.method()
  const query = url.searchParams
  const path = url.pathname.replace(/^\/api\/v1/, '')
  assert.equal(url.origin, origin)
  assert.ok(method === 'GET' || (method === 'POST' && path === '/usage/dashboard/api-keys-usage'), `Unexpected write ${path}`)
  assert.ok(!keys.some(k => k.key && url.href.includes(k.key)), 'Key value in URL')
  if (request.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: html })
  if (path.startsWith('/auth/') && path.endsWith('.mjs')) {
    const body = path === '/auth/browser.mjs' ? `export async function bootstrapSub2apiConsumer({ onSession }) {
      const session = { user: { uid: 'sub2api:${user.id}' }, csrf: 'fixture' }
      await onSession(session)
      return { session, refresh: async () => session, stop() {} }
    }` : 'export {}'
    return route.fulfill({ contentType: 'text/javascript', body })
  }
  if (/^\/(assets|brand|shared)\/[\w./-]+$/.test(url.pathname)) return route.fulfill({ path: resolve(dist, url.pathname.slice(1)) })
  reads.push({ path, params: Object.fromEntries(query) })
  const ok = data => route.fulfill({ json: { code: 0, data } })
  const data = responseFor(path, query)
  if (data !== undefined) return ok(data)
  for (const handler of handlers) {
    const result = await handler({ role: 'user', path, method, query, body: request.postDataJSON() })
    if (result !== undefined && !result?.__status) return ok(result)
  }
  throw new Error(`Missing fixture for ${method} ${path}`)
}

async function journey(browser, width, locale, theme) {
  const page = await browser.newPage({ viewport: { width, height: width > 768 ? 920 : 844 }, hasTouch: width < 768,
    serviceWorkers: 'block', colorScheme: theme, reducedMotion: 'reduce' })
  const errors = [], reads = []
  const test = id => page.getByTestId(id)
  const pick = selector => page.locator(selector).first()
  // Vue mounts the contents before the overlay becomes opaque. Wait for its enter transition.
  const dialogAction = id => pick(`[role=dialog]:not(.modal-enter-active) [data-testid="${id}"]`)
  const params = () => Object.fromEntries(new URL(page.url()).searchParams)
  const latest = path => reads.findLast(row => row.path === path)?.params
  const capture = async name => {
    await page.evaluate(() => document.fonts.ready)
    const overflow = await page.evaluate(() => [...document.querySelectorAll('html,.modal-body,.dock-item > span,[data-test=toggle-risk-notices] > span')].some(el => el.scrollWidth > el.clientWidth + 1))
    assert.ok(!overflow, `Overflow on ${name}`)
    if (output) await page.screenshot({ path: resolve(output, `${name}-${width}-${locale}.png`), animations: 'disabled' })
  }
  page.setDefaultTimeout(5500)
  page.on('pageerror', e => errors.push(e.message))
  page.on('popup', () => errors.push('Unexpected popup'))
  await page.addInitScript(({ user, locale, theme }) => {
    localStorage.sub2api_locale = locale
    localStorage['ritel-theme'] = theme
    localStorage.auth_token = 'mock-user'
    localStorage.auth_user = JSON.stringify(user)
  }, { user, locale, theme })
  await page.context().route('**/*', route => respond(route, reads).catch(e => { errors.push(e.message); return route.abort() }))
  try {
    await page.goto(origin + '/dashboard')
    const recent = pick(`[data-request="usage:${record.id}"] button`)
    const filter = pick('.recent header button[aria-pressed]')
    await filter.click()
    assert.equal(await recent.count(), 0)
    const failed = pick(`[data-request="error:${failure.id}"] a`)
    assert.equal(new URL(await failed.getAttribute('href'), origin).searchParams.get('error_id'), String(failure.id))
    await filter.click()
    await recent.waitFor()
    await capture('dashboard')
    await recent.click()
    await dialogAction('receipt-key').waitFor()
    const receiptCost = (await pick('.receipt footer strong').innerText()).trim()
    await capture('receipt')
    await test('receipt-key').click()
    const amount = test('key-detail-analysis')
    await amount.waitFor()
    assert.equal(await amount.getAttribute('data-key-id'), String(key.id))
    const cost = (await amount.innerText()).trim()
    assert.equal(cost, receiptCost)
    await capture('key')
    await amount.click()
    await pick('.usage-ranking button').waitFor()
    const expected = { api_key_id: String(key.id), start_date: today, end_date: today }
    for (const [name, value] of Object.entries(expected)) assert.equal(latest('/usage/stats')[name], value, name)
    assert.equal((await test('metric-actual_cost').locator('strong').innerText()).trim(), cost)
    await test('metric-total_tokens').click()
    await page.locator('.usage-by').selectOption('groups')
    await page.waitForURL(url => url.searchParams.get('breakdown') === 'groups')
    await page.reload()
    await pick('.usage-ranking button').waitFor()
    assert.equal(await test('metric-total_tokens').getAttribute('aria-checked'), 'true')
    assert.equal(await page.locator('.usage-by').inputValue(), 'groups')
    await capture('analysis')
    await pick('.usage-ranking button').click()
    await pick('.table-details-toggle:visible').click()
    for (const [name, value] of Object.entries({ ...expected, group_id: String(key.group_id) })) assert.equal(latest('/usage')[name], value, name)
    const receipt = pick(`[data-usage-receipt="${record.id}"]:visible`)
    await receipt.waitFor()
    await capture('records')
    await receipt.click()
    await test('receipt-prices').click()
    await pick('[data-plaza-offer] .model-setup').waitFor()
    assert.deepEqual(params(), { embedded: '1', model })
    await capture('prices')
    await pick('[data-plaza-offer] .model-setup').click()
    const setup = pick('[role=dialog]:not(.modal-enter-active) [data-setup-connect]')
    const target = new URL(await setup.getAttribute('href'), origin)
    assert.equal(target.searchParams.get('model'), model)
    assert.equal(target.searchParams.get('group_id'), String(key.group_id))
    await capture('setup')
    await page.keyboard.press('Escape')
    await test('plaza-clear-target').click()
    await pick('[data-model-card]').waitFor()
    assert.deepEqual(params(), { embedded: '1' })
    assert.deepEqual(errors, [])
    console.log(`PASS ${width} ${locale} ${theme} · receipt → key → analysis → records → prices → setup choice`)
  } catch (error) {
    console.error(`FAIL ${width}`, error.message, errors, new URL(page.url()).pathname)
    if (output) await page.screenshot({ path: resolve(output, `failure-${width}.png`) })
    process.exitCode = 1
  } finally { await page.close() }
}

const browser = await chromium.launch({ channel: 'chrome', args: ['--host-resolver-rules=MAP * ~NOTFOUND'] })
try {
  console.log(`Chrome ${browser.version()} · ${dist}`)
  for (const scenario of [[1440, 'zh', 'light'], [390, 'zh-Hant-HK', 'dark'], [320, 'en', 'light']]) {
    await journey(browser, ...scenario)
    if (process.exitCode) break
  }
} finally { await browser.close() }
