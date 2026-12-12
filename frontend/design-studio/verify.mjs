// node design-studio/verify.mjs <standalone HTML> <evidence directory> [Playwright module]
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const [html, output, playwrightPath = 'playwright'] = process.argv.slice(2)
if (!html || !output)
  throw Error('Pass the compiled HTML and the output directory.')
const { chromium } = createRequire(import.meta.url)(playwrightPath)
const file = pathToFileURL(resolve(html)).href
const modes = ['liquid', 'frost', 'island', 'prism']
const directionLabels = { liquid: '液态', frost: '雾面', island: '夜岛', prism: '棱镜' }
async function settings(page, open = true) {
  const control = page.locator('.studio-tuning > summary')
  if ((await control.evaluate((el) => el.parentElement.open)) !== open)
    await control.click()
}
async function changeMode(page, direction) {
  await settings(page)
  const query = {
    name: directionLabels[direction],
    exact: true,
  }
  await page.getByRole('radio', query).click()
  const frame = page.locator(`.console-frame[data-direction="${direction}"]`)
  await frame.waitFor()
  await settings(page)
  // Entering or leaving Prism mounts a different frame and a new settings fieldset.
  const selected = frame.getByRole('radio', { ...query, checked: true })
  await selected.waitFor()
  return selected
}
async function run() {
  await mkdir(output, { recursive: true })
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    headless: true,
  })
  const cases = [],
    requests = new Set(),
    errors = []
  try {
    for (const width of [1440, 390, 320]) {
      const height = width === 1440 ? 900 : width === 390 ? 844 : 700
      const context = await browser.newContext({
        viewport: { width, height },
        locale: 'zh-CN',
        colorScheme: 'light',
        deviceScaleFactor: 1,
        isMobile: width < 500,
        hasTouch: width < 500,
      })
      const page = await context.newPage()
      page.setDefaultTimeout(4000)
      page.on('pageerror', (err) => errors.push(err.message))
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text())
      })
      await context.route(/^https?:/, async (route) => {
        requests.add(route.request().url())
        await route.abort()
      })
      await page.goto(file + '?direction=liquid#keys')
      assert.equal(await page.locator('.studio-tuning').evaluate(el => el.open),false)
      await page
        .getByRole('heading', { name: 'API 密钥', exact: true })
        .waitFor()
      for (const direction of modes) {
        const radio = await changeMode(page, direction)
        const target = await radio.evaluate((input) => {
          const box = input.getBoundingClientRect(),
            label = input.labels[0].getBoundingClientRect()
          return {
            width: box.width,
            height: box.height,
            labelWidth: label.width,
            labelHeight: label.height,
            opacity: getComputedStyle(input).opacity,
            hitsInput: [0.15, 0.85].every(
              (f) =>
                document.elementFromPoint(
                  box.x + box.width * f,
                  box.y + box.height / 2
                ) === input
            ),
          }
        })
        assert.equal(target.opacity, '0')
        assert.ok(
          Math.abs(target.width - target.labelWidth) < 1 &&
            Math.abs(target.height - target.labelHeight) < 1
        )
        assert.ok(
          target.hitsInput,
          `${direction} / ${width} native radio hit area`
        )
        await settings(page, false)
        await page.evaluate(() => document.fonts.ready)
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.waitForTimeout(300)
        const metrics = await page.evaluate(() => {
          const rect = (selector) => {
            const x = document.querySelector(selector).getBoundingClientRect()
            return {
              left: Math.round(x.left),
              top: Math.round(x.top),
              width: Math.round(x.width),
              height: Math.round(x.height),
            }
          }
          return {
            width: innerWidth,
            document: document.documentElement.scrollWidth,
            header: rect('.workbench-heading'),
            directory: rect('.kw-directory'),
            detail: rect('.kw-detail'),
            connect: rect('.kw-row-connect'),
            firstConnect: rect('.kw-connect'),
            nav: rect(document.querySelector('.prism-shell') ? '.prism-titlebar' : '.console-navigation'),
            markerVisible: !!document.querySelector(
              '.console-nav-marker[data-ready], .prism-nav-row[aria-current=page]'
            ),
          }
        })
        assert.equal(
          metrics.document,
          width,
          `${direction} / ${width}: horizontal overflow`
        )
        assert.equal(metrics.markerVisible, true)
        const record = {
          direction,
          width,
          height,
          metrics,
          radioTarget: target,
        }
        if (width !== 320) {
          record.file = `${direction}-${width}.png`
          await page.screenshot({
            path: join(output, record.file),
            animations: 'disabled',
          })
        }
        if (direction === 'liquid') {
          const c = await context.newCDPSession(page)
          await c.send('DOM.enable')
          await c.send('CSS.enable')
          const doc = (await c.send('DOM.getDocument')).root.nodeId
          record.actualFonts = {}
          for (const selector of [
            '.console-brand-name',
            '.workbench-heading h1',
            '.kw-name',
            '.kw-identity code',
          ]) {
            const node = (
              await c.send('DOM.querySelector', { nodeId: doc, selector })
            ).nodeId
            const values = (
              await c.send('CSS.getPlatformFontsForNode', { nodeId: node })
            ).fonts
            assert.ok(
              values.length > 0 && values.every((f) => f.isCustomFont),
              `Missing local font for ${selector}: ${JSON.stringify(values)}`
            )
            record.actualFonts[selector] = values
          }
          await c.detach()
        }
        cases.push(record)
      }
      const routePage = await context.newPage()
      for (const screen of ['usage', 'connection']) {
        await routePage.goto(file + '?direction=liquid#' + screen)
        await routePage
          .getByRole('heading', {
            name: screen === 'usage' ? '用量记录' : '接入说明',
            exact: true,
          })
          .waitFor()
        await routePage.evaluate(() => document.fonts.ready)
        const heading = await routePage.locator('.workbench-heading').boundingBox()
        const direction = await routePage.locator('.console-frame').getAttribute('data-direction')
        const keysHeading = cases.find(c => c.width === width && c.direction === direction).metrics.header
        assert.ok(Math.abs(heading.x-keysHeading.left)<1 && Math.abs(heading.y-keysHeading.top)<1, `${screen} title should align with keys`)

        if (width !== 320)
          await routePage.screenshot({
            path: join(output, `${screen}-${width}.png`),
            animations: 'disabled',
          })
      }
      await routePage.close()
      // Use the sliders through their native keyboard interaction. Read the real shared shell's computed values.
      await changeMode(page, 'liquid')
      const tuning = page.locator('.studio-tuning > summary')
      const visualValues = async () =>
        page.locator('.console-navigation').evaluate((el) => ({
          blur: getComputedStyle(el.closest('.console-chrome'), '::before')
            .backdropFilter,
          duration: getComputedStyle(el.querySelector('.console-nav-marker'))
            .transitionDuration,
          overrides:
            document.querySelector('.studio-app').getAttribute('style') || '',
        }))
      const defaults = await visualValues()
      assert.match(defaults.blur, /blur\(18px\)/)
      await settings(page, false)
      await tuning.focus()
      await page.keyboard.press('Enter')
      const blur = page.getByRole('slider', { name: '玻璃模糊' }),
        motion = page.getByRole('slider', { name: '动效时长' })
      await blur.focus()
      await page.keyboard.press('End')
      await motion.focus()
      await page.keyboard.press('End')
      const tuned = await visualValues()
      assert.match(tuned.blur, /blur\(32px\)/)
      assert.notEqual(tuned.duration, defaults.duration)
      assert.match(tuned.duration, /0\.416s/)
      await page.keyboard.press('Escape')
      await changeMode(page, 'island')
      await changeMode(page, 'liquid')
      assert.deepEqual(await visualValues(), tuned)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      assert.match((await visualValues()).duration, /^0s(?:, 0s)*$/)
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await settings(page)
      await page.getByRole('button', { name: '恢复默认' }).click()
      const reset = await visualValues()
      if(width===390) await page.screenshot({path:join(output,'tuning-390.png'),animations:'disabled'})
      assert.equal(reset.blur, defaults.blur)
      assert.equal(reset.duration, defaults.duration)
      assert.doesNotMatch(
        reset.overrides,
        /--console-(blur-radius|motion-scale)/
      )
      await page.keyboard.press('Escape')
      await changeMode(page, 'island')
      await settings(page, false)
      const activity = page.locator('button.console-island-trigger')
      await activity.click()
      assert.equal(await activity.getAttribute('aria-expanded'), 'true')
      await page.keyboard.press('Escape')
      assert.equal(await activity.getAttribute('aria-expanded'), 'false')
      const search = page.getByRole('searchbox', { name: '搜索密钥' })
      await search.fill('无匹配的测试名称')
      await page.getByRole('heading', { name: '没有匹配的密钥' }).waitFor()
      await page.getByRole('button', { name: '清除筛选' }).click()
      const select = page.getByRole('checkbox', { name: '选择 产品分析' })
      await select.check()
      await page.getByRole('button', { name: /管理所选密钥/ }).click()
      await page.getByRole('button', { name: '查看所选密钥用量' }).click()
      await page
        .getByRole('heading', { name: '用量记录', exact: true })
        .waitFor()
      assert.equal(
        await page
          .getByRole('button', { name: '查看记录', exact: true })
          .count(),
        1
      )
      await page.getByRole('button', { name: '查看记录', exact: true }).click()
      await page.getByRole('heading', { name: '最近请求' }).waitFor()
      await page.keyboard.press('Escape')
      await page.getByRole('link', { name: 'Ritel.SI' }).click()
      await page.getByRole('button', { name: '返回工作台' }).click()
      await page.getByRole('button', { name: '密钥详情 · 产品分析' }).click()
      await page.getByRole('button', { name: '接入应用', exact: true }).click()
      const dialog = page.getByRole('dialog')
      await dialog.waitFor()
      assert.match(
        await dialog
          .getByRole('textbox', { name: '本地示例命令' })
          .inputValue(),
        /DEMO-ONLY-802/
      )
      await dialog.getByRole('button', { name: 'Python', exact: true }).click()
      assert.match(
        await dialog
          .getByRole('textbox', { name: '本地示例命令' })
          .inputValue(),
        /OpenAI\(/
      )
      await dialog.getByRole('button', { name: '复制示例命令' }).click()
      assert.match(
        await dialog.getByRole('status').innerText(),
        /已复制|已选中/
      )
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: '编辑', exact: true }).click()
      await dialog
        .getByRole('textbox', { name: '名称' })
        .fill('已编辑的测试密钥')
      await dialog.getByRole('button', { name: '保存修改' }).click()
      await page
        .getByRole('button', { name: '密钥详情 · 已编辑的测试密钥' })
        .waitFor()
      await page.getByRole('button', { name: '加载更多密钥' }).click()
      await page.getByRole('button', { name: '密钥详情 · 验收环境' }).waitFor()
      const scenes = page.getByRole('combobox', { name: '数据场景' })
      await settings(page)
      await scenes.selectOption('error')
      await settings(page, false)
      await page.getByRole('heading', { name: '无法加载密钥' }).waitFor()
      await page.getByRole('button', { name: '重试', exact: true }).click()
      await page.getByRole('button', { name: '密钥详情 · 开发环境' }).waitFor()
      await settings(page)
      await scenes.selectOption('empty')
      await settings(page, false)
      await page
        .getByRole('heading', { name: '创建你的第一把 API 密钥' })
        .waitFor()
      await page
        .getByRole('button', { name: '创建密钥', exact: true })
        .first()
        .click()
      await dialog.getByRole('textbox', { name: '名称' }).fill('预览测试')
      await dialog.getByRole('button', { name: '创建密钥' }).click()
      await page.getByRole('button', { name: '密钥详情 · 预览测试' }).waitFor()
      await page.getByRole('button', { name: '打开工作区导航' }).click()
      await dialog.getByRole('button', { name: '接入说明' }).click()
      await page.getByRole('heading', { name: '接入说明' }).waitFor()
      await page.getByRole('button', { name: '查看连接' }).click()
      await dialog.getByRole('heading', { name: '连接密钥' }).waitFor()
      await page.keyboard.press('Escape')
      await page.keyboard.press('Alt+2')
      assert.equal(
        await page.locator('.console-frame').getAttribute('data-direction'),
        'frost'
      )
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })
      await page.waitForFunction(() =>
        document.documentElement.classList.contains('dark')
      )
      assert.equal(
        await page
          .locator('html')
          .evaluate((el) => el.classList.contains('dark')),
        true
      )
      const reduced = await page
        .locator('.picker-indicator')
        .evaluate((el) => getComputedStyle(el).transitionDuration)
      assert.equal(reduced, '0s')
      await settings(page)
      await page.getByRole('button', { name: '切换浅色' }).click()
      await settings(page, false)
      assert.equal(
        await page
          .locator('html')
          .evaluate((el) => el.classList.contains('dark')),
        false
      )
      const session = await context.newCDPSession(page)
      await session.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
      })
      assert.equal(
        await page
          .locator('.console-frame')
          .evaluate((el) =>
            getComputedStyle(el)
              .getPropertyValue('--console-glass-filter')
              .trim()
          ),
        'none'
      )
      await session.detach()
      await page.emulateMedia({ forcedColors: 'active' })
      await page.getByRole('link', { name: 'Ritel.SI' }).click()
      await page
        .getByRole('heading', { name: 'API 密钥', exact: true })
        .waitFor()
      await context.close()
    }
    assert.deepEqual(errors, [])
    assert.deepEqual([...requests], [])
    const report = {
      browser: browser.version(),
      file: resolve(html),
      cases,
      interactions: [
        '三页共用标题几何与中文字形、签名和代码字体真实命中',
        '按可访问名称启用透明单选按钮，检查两侧命中及整片标签覆盖',
        '零结果与清除筛选',
        '选中后管理、按选中密钥查看用量与请求',
        '接入与复制示例命令',
        '编辑、新建、加载更多',
        '异常、重试、空工作区',
        '导航、活动状态、快捷键切换外观',
        '玻璃模糊、动效时长键盘调整、跨方向保留、系统减少动效优先和恢复默认',
        '深浅色、减少动态效果、高对比度窗口',
      ],
      remoteRequests: [...requests],
      errors,
    }
    await writeFile(
      join(output, 'verification.json'),
      JSON.stringify(report, null, 2) + '\n'
    )
    console.log(
      `Verified ${cases.length} renders and desktop / touch flows. Screenshots in ${output}`
    )
  } finally {
    await browser.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
