import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { inspectRenderedControls } from '../dev/checks/rendered.mjs'

const require = createRequire(import.meta.url)
const { chromium, firefox, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const engine = process.env.BROWSER || 'chromium'
const browserType = { chromium, firefox, webkit }[engine]
assert.ok(browserType, 'Expected chromium, webkit or firefox')
assert.ok(process.argv[2], 'Pass the directory containing the built index.html')
const directory = resolve(process.argv[2])
const html = await readFile(resolve(directory, 'index.html'), 'utf8')
const origin = 'http://console.invalid'
const settings = { site_name: 'Ritel.SI', subscription_enabled: true, payment_enabled: true, registration_enabled: true, forgot_password_enabled: true }
const paymentStats = {
  today_amount: { USD: 14560.35, CNY: 15390.66 },
  total_amount: { USD: 1234567.89, CNY: 8765432.10 },
  avg_amount: { USD: 98.55, CNY: 654.65 },
  today_count: 12345,
  total_count: 345678,
  daily_series: [{ date: '2026-12-01', count: 100, amount: { CNY: 13250, USD: 5000 } }],
  payment_methods: [{ type: 'stripe', amount: { USD: 987654.32, CNY: 3423456.78 }, count: 240789 }],
  top_users: { USD: [{ user_id: 1, email: 'long-address-for-testing-layout-and-wrapping@example.invalid', amount: 123456.78 }] },
}
const responses = {
  '/setup/status': { needs_setup: false },
  '/api/v1/settings/public': settings,
  '/api/v1/admin/settings': settings,
  '/api/v1/admin/users': {
    items: [{ id: 2, username: 'Example', email: 'research.department.qa.example.long.test.address@example.invalid', role: 'user', status: 'active', balance: 123456.78, concurrency: 30, allowed_groups: [], created_at: '2026-12-10T13:00:00Z' }],
    total: 1, pages: 1, page: 1, page_size: 20,
  },
  '/api/v1/admin/backups/image-storage': { config: {}, secret_configured: false },
  '/api/v1/admin/settings/beta-policy': { rules: [] },
  '/api/v1/admin/settings/web-search-emulation': { providers: [] },
  '/api/v1/admin/settings/email-templates': { events: [], locales: [], placeholders: [] },
  '/api/v1/admin/proxies/all': ['HTTP', 'HTTPS', 'SOCKS5'].map((name, i) => ({ id: i + 1, name, host: 'fixture.invalid', port: 8000 + i })),
  '/api/v1/admin/proxies': { items: [], total: 0, page: 1, pages: 1, page_size: 20 },
  '/api/v1/admin/payment/dashboard': paymentStats,
  '/api/v1/usage/dashboard/stats': { today_actual_cost: 12589.38 },
}

async function openPage(browser, path, role, locale) {
  const user = { id: 1, username: 'Demo Studio · International Workspace', email: 'fixture@example.invalid', role, status: 'active', balance: 1234567.89, frozen_balance: 1257.34 }
  const page = await browser.newPage({ viewport: { width: 320, height: 760 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(({ user, locale }) => {
    if (user.role) {
      localStorage.setItem('auth_token', 'fixture')
      localStorage.setItem('auth_user', JSON.stringify(user))
    }
    localStorage.setItem('sub2api_locale', locale)
  }, { user, locale })
  await page.route('**/*', route => {
    const { origin: host, pathname } = new URL(route.request().url())
    if (host !== origin) return route.abort()
    if (pathname === path) return route.fulfill({ contentType: 'text/html', body: html })
    if (pathname.startsWith('/api/') || pathname === '/setup/status') {
      const data = pathname === '/api/v1/auth/me' ? user : responses[pathname] ?? []
      return route.fulfill({ json: { code: 0, data } })
    }
    if (!/^\/(assets|brand)\/[\w./-]+$/.test(pathname)) return route.abort()
    return route.fulfill({ path: resolve(directory, pathname.slice(1)) })
  })
  const query = path === '/reset-password' ? '?email=demo%40example.invalid&token=preview' : ''
  await page.goto(origin + path + query)
  assert.equal(new URL(page.url()).pathname, path)
  return { page, errors }
}

async function checkAuthFeedback(browser) {
  for (const path of ['/login', '/register', '/forgot-password', '/reset-password']) {
    const { page, errors } = await openPage(browser, path, null, 'en')
    const emailOnly = path === '/forgot-password'
    const login = path === '/login'
    if (path !== '/reset-password') await page.locator('#email').fill(emailOnly ? 'demo@local' : 'demo@example.invalid')
    if (!emailOnly) await page.locator('#password').fill(login ? 'short' : 'example')
    if (!emailOnly && !login) await page.locator('#confirmPassword').fill('different')
    const field = page.locator(emailOnly ? '#email' : login ? '#password' : '#confirmPassword')
    for (let attempt = 0; attempt < 2; attempt++) {
      await page.locator('form button[type=submit]').click()
      assert.ok(await field.evaluate(input => {
        const reason = document.getElementById(input.getAttribute('aria-describedby'))
        return input === document.activeElement && input.getAttribute('aria-invalid') === 'true' && reason?.innerText.trim()
      }))
    }
    await field.fill(emailOnly ? 'demo@example.invalid' : 'example')
    assert.equal(await field.getAttribute('aria-invalid'), null)
    assert.equal(await page.locator('.input-error-text:visible').count(), 0)
    assert.deepEqual(errors, [])
    await page.close()
  }
}

async function checkGreeting(browser) {
  const { page, errors } = await openPage(browser, '/dashboard', 'user', 'en')
  const heading = page.locator('h1.console-title')
  await heading.waitFor()
  assert.match(await heading.innerText(), /International Workspace/)
  assert.ok(await heading.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth))
  const more = page.locator('.dock button')
  await more.press('Enter')
  const panel = page.locator('.sheet')
  await panel.waitFor()
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  assert.ok(await more.evaluate(element => document.activeElement === element))
  await page.setViewportSize({ width: 1440, height: 600 })
  const trigger = page.locator('.console-rail .account-pill')
  await trigger.press('Enter')
  const account = page.locator('.account-menu')
  await account.waitFor()
  assert.ok(await account.evaluate(element => element.contains(document.activeElement)))
  const themes = account.getByRole('radiogroup')
  await themes.getByRole('radio').first().press('End')
  assert.equal(await themes.getByRole('radio').last().getAttribute('aria-checked'), 'true')
  await themes.getByRole('radio').last().press('Home')
  assert.equal(await themes.getByRole('radio').first().getAttribute('aria-checked'), 'true')
  await page.keyboard.press('Escape')
  await account.waitFor({ state: 'hidden' })
  assert.ok(await trigger.evaluate(element => document.activeElement === element))
  assert.deepEqual(errors, [])
  await page.close()
}

async function checkMobileUser(browser) {
  const { page, errors } = await openPage(browser, '/admin/users', 'admin', 'en')
  await page.addStyleTag({ content: 'html { font-size: 125% !important }' })
  const record = page.locator('.table-mobile-records .table-record').first()
  const email = record.locator('[data-field="email"]')
  await email.waitFor()
  assert.ok((await email.innerText()).includes(responses['/api/v1/admin/users'].items[0].email))
  // PersonCell is the card heading. The redundant column label is hidden on mobile.
  assert.equal(await email.locator(':scope > span').isVisible(), false)
  assert.ok(await email.locator('.person-cell').evaluate(element =>
    element.scrollWidth <= element.clientWidth && element.getBoundingClientRect().right <= innerWidth))
  assert.deepEqual(await page.evaluate(inspectRenderedControls), [])
  const balance = record.locator('[data-field="balance"]')
  assert.ok((await balance.innerText()).includes('123456.78'))
  assert.ok(await balance.evaluate(field => [...field.querySelectorAll('button')].every(button =>
    button.getBoundingClientRect().right <= field.getBoundingClientRect().right + 1)))
  assert.deepEqual(errors, [])
  await page.close()
}

async function checkSettings(browser, locale) {
  const { page, errors } = await openPage(browser, '/admin/settings', 'admin', locale)
  const gateway = page.locator('#settings-tab-gateway')
  const picker = page.locator('.settings-mobile')
  await page.locator('#settings-section-site').waitFor()
  assert.equal(await page.locator('#settings-section-scheduling').count(), 0)
  await picker.selectOption('gateway')
  const summary = page.locator('[data-task="route"] > summary')
  await summary.press('Enter')
  await page.locator('#settings-section-scheduling').waitFor()
  await summary.press('Space')
  await page.locator('#settings-section-scheduling').waitFor({ state: 'hidden' })
  // A cold link must open the matching task and leave its heading below the sticky toolbar.
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 760 })
    await page.goto(`${origin}/admin/settings?tab=general#settings-section-features-risk-control`)
    await page.reload()
    await page.waitForFunction(() => document.activeElement?.id === 'settings-section-features-risk-control')
    assert.ok(await page.evaluate(() => {
      const heading = document.activeElement
      const toolbar = document.querySelector('.settings-tabs-shell')
      return heading.closest('details')?.open && heading.getBoundingClientRect().top >= toolbar.getBoundingClientRect().bottom - 1
    }), `Settings link covered at ${width}px (${locale})`)
  }
  await page.setViewportSize({ width: 320, height: 760 })
  await picker.selectOption('gateway')
  const notices = page.locator('details[data-notices="gateway"]')
  await notices.waitFor()
  assert.deepEqual(await page.evaluate(inspectRenderedControls), [])
  const disclosure = notices.locator('summary')
  await disclosure.press('Enter')
  assert.ok(await notices.evaluate(el => el.open))
  await disclosure.press('Space')
  assert.ok(await notices.evaluate(el => !el.open))
  await disclosure.click()
  const total = await notices.locator('li').count()
  assert.ok(total > 1)
  for (let count = total; count > 0; count--) {
    assert.equal(await gateway.locator('.settings-notice-count').innerText(), String(count))
    await notices.locator('button').first().press('Enter')
    await page.waitForFunction(() => document.activeElement?.matches('details[data-notices="gateway"] button, #settings-tab-gateway, .settings-mobile'))
  }
  await page.reload()
  await picker.waitFor()
  assert.equal(await gateway.locator('.settings-notice-count').count(), 0)
  await picker.selectOption('users')
  const table = page.locator('.platform-quota-table:visible').first()
  const amount = table.locator('tbody input').first()
  await amount.fill('123.45')
  for (const width of [320, 390, 640, 768, 1000, 1001, 1440]) {
    await page.setViewportSize({ width, height: 760 })
    await table.evaluate(element => element.scrollIntoView({ block: 'center' }))
    await page.waitForFunction(() => {
      const tabs = document.querySelector('.settings-tabs-shell').getBoundingClientRect()
      return Math.abs(tabs.top) <= 1
    }, null, { timeout: 3000 })
    const result = await table.evaluate(element => {
      const fields = [...element.querySelectorAll('input')]
      const names = fields.map(field => field.getAttribute('aria-labelledby').split(' ').map(id => document.getElementById(id)?.textContent).join(' '))
      return {
        clipped: fields.some(field => field.getBoundingClientRect().right > innerWidth || field.getBoundingClientRect().left < 0),
        overflow: element.parentElement.scrollWidth - element.parentElement.clientWidth,
        unique: new Set(names).size === fields.length,
      }
    })
    assert.deepEqual(result, { clipped: false, overflow: 0, unique: true }, `${locale} at ${width}px`)
    assert.equal(await amount.inputValue(), '123.45')
  }
  assert.deepEqual(errors, [])
  await page.close()
}

async function checkBilling(browser, locale) {
  const { page, errors } = await openPage(browser, '/billing', 'user', locale)
  await page.waitForFunction(() => document.querySelector('[data-testid="billing-today"]')?.textContent === '$12,589.3800')
  assert.equal(await page.getByTestId('billing-balance').innerText(), '$1,234,567.89')
  assert.equal(await page.getByTestId('billing-total').innerText(), '$1,235,825.23')
  assert.equal(await page.evaluate(() => {
    const root = document.documentElement
    return root.scrollWidth - root.clientWidth
  }), 0)
  assert.deepEqual(errors, [])
  await page.close()
}

async function checkDialog(browser) {
  const { page, errors } = await openPage(browser, '/admin/proxies', 'admin', 'en')
  const trigger = page.getByRole('button', { name: 'Create Proxy' }).first()
  await trigger.click()
  const dialog = page.getByRole('dialog')
  const body = dialog.locator('.modal-body')
  // Protocol now uses the native control. The searchable backup chooser exercises
  // the shared listbox inside a dialog, including its teleported options and focus.
  const protocol = dialog.locator('select').first()
  await protocol.selectOption('socks5')
  assert.equal(await protocol.inputValue(), 'socks5')
  assert.deepEqual(await page.evaluate(inspectRenderedControls), [])
  await dialog.locator('select').last().selectOption('proxy')
  const backup = dialog.locator('button[aria-haspopup="listbox"]')
  const options = page.getByRole('listbox')
  await backup.evaluate(element => element.scrollIntoView({ block: 'center' }))
  await backup.press('ArrowDown')
  const third = options.getByRole('option').nth(2)
  await third.hover()
  const activeLabel = () => options.evaluate(element => {
    const id = element.querySelector('[role=combobox]')?.getAttribute('aria-activedescendant') ?? element.getAttribute('aria-activedescendant')
    return id && document.getElementById(id)?.textContent.trim()
  })
  assert.equal(await activeLabel(), 'SOCKS5 (fixture.invalid:8002)')
  await page.keyboard.press('Escape')
  await options.waitFor({ state: 'hidden' })
  assert.ok(await backup.evaluate(element => element === document.activeElement))
  await backup.press('ArrowDown')
  await options.waitFor()
  await page.keyboard.press('ArrowDown')
  assert.equal(await activeLabel(), 'HTTPS (fixture.invalid:8001)')
  await page.keyboard.press('Escape')
  await options.waitFor({ state: 'hidden' })
  for (const [width, height] of [[320, 320], [667, 280]]) {
    await page.setViewportSize({ width, height })
    assert.ok(await body.evaluate(element => element.scrollWidth === element.clientWidth && element.clientHeight >= 120))
  }
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.ok(await trigger.evaluate(element => element === document.activeElement))
  assert.deepEqual(errors, [])
  await page.close()
}

async function checkRevenue(browser, locale) {
  const { page, errors } = await openPage(browser, '/admin/orders/dashboard', 'admin', locale)
  const metrics = page.locator('.order-metrics')
  await metrics.waitFor()
  assert.ok((await metrics.innerText()).includes('$1,234,567.89'))
  await page.locator('details summary').press('Enter')
  const details = page.locator('details table')
  assert.deepEqual(await details.locator('tbody td').allInnerTexts(), ['13,250.00', '5,000.00', '100'])
  assert.ok(await details.evaluate(table => table.parentElement.scrollWidth === table.parentElement.clientWidth))
  assert.ok(await metrics.evaluate(element => {
    const root = document.documentElement
    return root.scrollWidth === root.clientWidth && [...element.querySelectorAll('.metric-value, .metric-hint')].every(node => node.getBoundingClientRect().right <= root.clientWidth)
  }))
  let releaseEarlier
  const pending = new Promise(resolve => { releaseEarlier = resolve })
  const isDashboard = url => url.origin === origin && url.pathname === '/api/v1/admin/payment/dashboard'
  await page.route(isDashboard, async route => {
    const days = Number(new URL(route.request().url()).searchParams.get('days'))
    if (days === 7) await pending
    await route.fulfill({ json: { code: 0, data: { ...paymentStats, total_amount: { USD: days * 100 } } } })
  })
  const earlier = page.waitForRequest(request => {
    const url = new URL(request.url())
    return isDashboard(url) && url.searchParams.get('days') === '7'
  })
  await page.locator('main > [role=radiogroup] [role=radio]').first().click()
  const earlierRequest = await earlier
  await page.locator('main > [role=radiogroup] [role=radio]').last().click()
  await metrics.getByText('$9,000.00', { exact: true }).waitFor()
  releaseEarlier()
  const response = await earlierRequest.response()
  await response.finished()
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  assert.ok((await metrics.innerText()).includes('$9,000.00'))
  assert.equal(await page.locator('main > [role=radiogroup] [role=radio]').last().getAttribute('aria-checked'), 'true')
  assert.deepEqual(errors, [])
  await page.close()
}

const browser = await browserType.launch({ executablePath: process.env.BROWSER_EXECUTABLE })
try {
  await checkAuthFeedback(browser)
  console.log(`${engine} authentication field feedback passed`)
  await checkGreeting(browser)
  await checkMobileUser(browser)
  console.log(`${engine} mobile greeting, user labels and balance passed`)
  await checkDialog(browser)
  console.log(`${engine} dialog keyboard and pointer passed`)
  for (const locale of ['zh', 'en', 'zh-Hant-HK']) {
    await checkSettings(browser, locale)
    await checkBilling(browser, locale)
    await checkRevenue(browser, locale)
    console.log(`${engine} ${locale} settings, billing and revenue passed`)
  }
} finally {
  await browser.close()
}
