// 截图并列出页面问题：
//   node dev/shot.mjs <输出目录> <页面,页面…> [--role=admin|user|supplier|public] [--width=1440,390] [--theme=light,dark] [--locale=zh] [--click=选择器]
import { createRequire } from 'node:module'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { person } from './mock/fixtures.mjs'
import { inspectRenderedControls } from './checks/rendered.mjs'
const [out, list, ...flags] = process.argv.slice(2)
const option = (name, fallback) => flags.find(flag => flag.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
const origin = option('origin', 'http://127.0.0.1:3100')
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')
// Route records have stable names and static import paths. Supply fixture IDs for detail pages.
async function allRoutes() {
  const router = await readFile(new URL('../src/router/index.ts', import.meta.url), 'utf8')
  const records = router.split('const router =')[0].split(/\n {2}\{\s*path:\s*/).slice(1)
  const paths = records.filter(block => block.includes('component:')).flatMap(block => {
    const route = block.split("'")[1]
    if (route === '/supplier/:section?') return ['/supplier', '/supplier/accounts', '/supplier/usage', '/supplier/billing']
    return route.replace(/:id\(.*\)$/, '210').replace(':documentId', 'terms').replace(':token', 'invite-demo')
      .replace(':outTradeNo', 'DEMO').replace('teams/:id', 'teams/7').replace('custom/:id', 'custom/handbook').replace(':pathMatch(.*)*', '404')
  })
  if (!paths.includes('/dashboard') || paths.some(path => path.includes(':'))) throw new Error('请检查路由和模拟参数')
  return [...paths, '/usage?view=records', '/usage?tab=errors', '/usage?tab=api', '/billing?tab=redeem', '/model-plaza?embedded=1', '/keys?create=1', '/admin/usage?view=analysis']
}
function defaultRole(path) {
  if (path.startsWith('/admin/')) return 'admin'
  if (/^\/supplier(?:[/?]|$)/.test(path)) return 'supplier'
  return /^\/(?:home|setup|404|login|auth|qqbot|public|forgot-password|reset-password|register|email-verify|legal|key-usage|model-plaza$)/.test(path) ? 'public' : 'user'
}
const routes = list === 'all' ? await allRoutes() : list.split(',')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const jobs = option('width', '1440').split(',').flatMap(width => option('theme', 'light').split(',').flatMap(theme => routes.map(path => ({ width: Number(width), theme, path }))))
async function run({ width, theme, path }) {
  const role = option('role', defaultRole(path))
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, colorScheme: theme, locale: 'zh-CN', hasTouch: width < 600 })
  await context.addInitScript(({ role, user, locale, theme }) => {
    if (window !== window.top) return
    localStorage.setItem('sub2api_locale', locale); localStorage.setItem('ritel-theme', theme)
    if (role === 'public') return
    localStorage.setItem('auth_token', `mock-${role}`)
    localStorage.setItem('auth_user', JSON.stringify(user))
  }, { role, user: person(role), locale: option('locale', 'zh'), theme })
  try {
    await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort())
    if (path === '/setup') await context.route('**/setup/status', route => route.fulfill({ json: { code: 0, data: { needs_setup: true } } }))
    const page = await context.newPage()
    const problems = []
    const fail = message => { problems.unshift(message); process.exitCode = 1 }
    page.on('pageerror', error => fail(`页面错误 ${error.message}`))
    page.on('console', message => { if (['error', 'warning'].includes(message.type())) problems.push(`${message.type()} ${message.text().slice(0, 240)}`) })
    await page.goto(origin + path, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('#app h1, #app .console-shell, #app .auth-main', { timeout: 5000 }).catch(() => {})
    await page.waitForLoadState('networkidle', { timeout: 4500 }).catch(() => problems.push('网络一直没有空闲'))
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(350)
    if (option('click')) {
      try {
        await page.locator(option('click')).first().click({ timeout: 4000 })
        await page.waitForTimeout(900)
      } catch (error) {
        fail(`点不到 ${option('click')} ${error.message.split('\n')[0]}`)
      }
    }
    const controls = await page.evaluate(inspectRenderedControls)
    problems.push(...controls)
    const found = await page.evaluate(() => ({
      url: location.pathname, len: document.body.innerText.length, title: document.title,
      dark: document.documentElement.classList.contains('dark'),
      active: [...document.querySelectorAll('.nav-item[data-on=true]')].map(el => el.innerText),
      broken: [...document.images].filter(img => img.complete && !img.naturalWidth).length,
      h1: [...document.querySelectorAll('h1')].map(node => node.textContent.trim()),
      overflow: document.documentElement.scrollWidth > innerWidth ? [...document.querySelectorAll('body *')].filter(node => node.getBoundingClientRect().right > innerWidth + 1).slice(-3).map(node => `${node.tagName}.${String(node.className?.baseVal ?? node.className).slice(0, 60)}`) : undefined,
      keys: [...new Set([...(document.body.innerText.match(/\b[a-z][A-Za-z]+(?:\.[a-zA-Z_]+){2,}\b/g) ?? [])])].slice(0, 8),
    }))
    if (role === 'supplier' && new URL(path, origin).pathname !== found.url) fail(`供应商页面跳转到了 ${found.url}`)
    if (controls.length || found.overflow || found.broken) process.exitCode = 1
    const name = `${path.replace(/[/?&=]+/g, '-').replace(/^-/, '')}-${width}${theme === 'dark' ? '-dark' : ''}${option('locale', 'zh') === 'zh' ? '' : `-${option('locale')}`}${option('suffix', '')}.png`
    await page.screenshot({ path: join(out, name), animations: 'disabled', fullPage: !option('click') })
    console.log(JSON.stringify({ name, path, ...found, problems: [...new Set(problems)].slice(0, 6) }))
  } finally { await context.close() }
}
await Promise.all(Array.from({ length: 4 }, async () => { while (jobs.length) { const job = jobs.shift(); await run(job).catch(error => { process.exitCode = 1; console.error(job.path, String(error).slice(0, 300)) }) } }))
await browser.close()
