/** Rebuild the attributed source modules from Obsidian Prism v1.0.9-beta.2. GPL-3.0-only. */
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import postcss from 'postcss'
import { createRequire } from 'node:module'

const upstream = process.argv[2]
const revision = 'bf64fdc9ced2e485b60816e334601a565e1e144b'
if (
  !upstream ||
  execFileSync('git', ['-C', upstream, 'rev-parse', 'HEAD'], {
    encoding: 'utf8'
  }).trim() !== revision
)
  throw new Error('Supply the Obsidian Prism checkout at ' + revision)
const root = dirname(fileURLToPath(import.meta.url))
const notice =
  'Obsidian Prism © 2026 RMvdesi. SPDX-License-Identifier: GPL-3.0-only. 2026-12-02 Ritel.SI browser integration. '
const read = (p) => readFile(resolve(upstream, p), 'utf8')

// Keep guest sprites on the original stage clock, hit testing and tower physics.
// A changed upstream anchor must be reviewed before regenerating the browser rig.
function addGuestSprite(source) {
  const replace = (anchor, code) => {
    if (source.split(anchor).length !== 2) throw new Error(`Unexpected mascot hook: ${anchor}`)
    source = source.replace(anchor, () => code)
  }
  const insert = (anchor, code) => replace(anchor, `${code}\n${anchor}`)
  insert('      return specs;', `      if (options.guest && specs.length) {
        const { id, label } = options.guest;
        specs.push({ id, kind: id, label, phaseTicks: 37, phaseOff: specs.length * 4 });
      }`)
  insert('      const lead = leaderActor() || mains[0];', `      if (options.guest) {
        const reserved = miniPileEnabled ? 148 : 0;
        const gap = min(62, floor((w - reserved - 72) / (n - 1)));
        const first = round((w + reserved - gap * (n - 1)) / 2) - 48;
        return Object.fromEntries(mains.map((a, i) => [a.id, first + gap * i]));
      }`)
  insert('        const rc = a.lastRender, cw = a.canvas.width, ch = a.canvas.height;', `        if (options.guest && id === options.guest.id) {
          options.guest.draw(a.canvas, { pose: effectivePose, now, flip, reducedMotion, lift: snappedTy, sqW, sqH, reset: !a.lastRender.poseKey });
          a.lastRender.poseKey = effectivePose;
          continue;
        }`)
  replace('    const DAILY_POOL = {', `    const DAILY_POOL = {
      ...(options.guest ? { [options.guest.id]: ['walk', 'wave', 'polish', 'write', 'spinHop', 'jiggle'] } : {}),`)
  // The ballistic launch overwrites the first clip with a dangling pose. Let the
  // three signature moves finish instead, while retaining the original multi-tap sequence.
  replace("actor.kind === 'dragon' && random() < 0.55", "actor.kind === 'dragon'")
  replace("actor.kind === 'whale' && random() < 0.55", "actor.kind === 'whale'")
  replace(`        startClip(actor, firstPose, firstPose === 'dragonFlame' || firstPose === 'whaleSpout' ? 1400 : 750, { sym: 'spark' });
        if (fromPointer && !inTower) startBallistic(actor, 0, -4.4, { anticipate: true });`, `        const signature = firstPose === 'dragonFlame' || firstPose === 'whaleSpout' || actor.id === options.guest?.id;
        startClip(actor, firstPose, signature ? 1400 : 750, { sym: 'spark' });
        if (fromPointer && !inTower && !signature) startBallistic(actor, 0, -4.4, { anticipate: true });`)
  // The viewport controller owns position and input on multi-level surfaces.
  // Leave sprite drawing, individual action clips, power management and sleep on Prism's clock.
  for (const anchor of [
    '      const dom = mc.canvas || mc.el;',
    '      if (!actor.el) return;\n      let yPx = actor.y;',
    '      const mini = isMiniEnt(ent), domNode = mini ? ent.canvas : ent.el, dragThreshold = mini ? 2.5 : 7;',
  ]) insert(anchor, '      if (options.roaming) return;')
  insert("      if (actor.dragging) return 'dangle';", '      if (actor.travelPose) return actor.travelPose;')
  // Leave the rising Z sequence visible within the 44px headroom of a shared UI ledge.
  insert('        const rulerOn = !!(inspectState?.ruler);', `        if (options.roaming && sym && (effectivePose === 'sleep' || effectivePose === 'loaf')) {
          const mark = SYMS[sym];
          const index = layers.indexOf(mark);
          if (index >= 0) {
            const y = max(-4, round(mark.oy / 2));
            layers[index] = shiftFrame(mark, 0, y - mark.oy);
          }
        }`)
  replace('      if (reducedMotion || dozing || now < duetUntil) return;',
    '      if (options.roaming || reducedMotion || dozing || now < duetUntil) return;')
  replace('        } else if (miniPileEnabled && allIdle && !crabBusy && random() < 0.18) {',
    '        } else if (!options.roaming && miniPileEnabled && allIdle && !crabBusy && random() < 0.18) {')
  replace('        } else if (allIdle && random() < 0.3) {', '        } else if (!options.roaming && allIdle && random() < 0.3) {')
  insert("      poke(id = 'cat') {", `      travel(id, pose) {
        const actor = getEnt(id);
        if (!actor || disposed) return;
        if (pose === 'dangle' || pose === 'pet') markActivity();
        if (isMiniEnt(actor)) {
          if (pose) actor.bumpUntilTick = tickIdx + 4;
        } else if (pose === 'pet') {
          startClip(actor, 'pet', 1100, { sym: 'heart' });
        } else {
          actor.travelPose = pose;
        }
        renderAllFrames();
      },`)
  return source
}
for (const filename of [
  'LICENSE',
  'NOTICE',
  'THIRD_PARTY_NOTICES.md',
  'CITATION.cff'
])
  await copyFile(resolve(upstream, filename), resolve(root, filename))
await copyFile(resolve(upstream, 'assets/logo.svg'), resolve(root, 'logo.svg'))
const bench = await read('workbench/app.js')
const orb = bench.match(
  /function buildOrbitalGeometrySvg\(\) \{\s+return `([\s\S]*?)`;/
)[1]
await writeFile(
  resolve(root, 'PrismOrbits.vue'),
  `<!-- ${notice}Original orbital geometry from workbench/app.js. -->\n<template>${orb}\n</template>\n`
)
for (const name of ['ripple-core', 'dual-mascot-rig']) {
  const original = await read(name + '.js')
  const start = original.indexOf('globalThis : window, function () {')
  if (start < 0 || !original.trimEnd().endsWith('});'))
    throw new Error('Unexpected module ' + name)
  let body = original
    .slice(start + 'globalThis : window, function () {'.length)
    .trimEnd()
    .slice(0, -3)
  if (name === 'dual-mascot-rig') {
    // Host-specific HTML attributes, style injection and optional persistent settings stay inside the renderer element.
    const begin = body.indexOf('  function mountDualMascotStage(')
    const head = body.slice(0, begin)
    let scope = body
      .slice(begin)
      .replaceAll('doc?.documentElement', 'hostEl')
      .replaceAll('doc.documentElement', 'hostEl')
    scope = scope
      .replace(
        'ensureHabitatStyle(doc, habStyleTok);',
        '/* The component stylesheet includes the habitat lighting. */'
      )
      .replaceAll(
        'releaseHabitatStyle(doc, habStyleTok);',
        '/* No document stylesheet was acquired. */'
      )
    scope = scope.replace(
      "return options.storage || (win?.localStorage) || (typeof localStorage !== 'undefined' ? localStorage : null);",
      'return options.storage || null;'
    )
    scope = scope
      .replace(
        'win?.__agPrismMascotHop || G?.__agPrismMascotHop || null',
        'null'
      )
      .replace('win && (win.__agDomBus || win.__agPrismDomBus)', 'null')
    body = (head + scope)
      .replace(/ {2}const habStyleRefs = new WeakMap\(\);[\s\S]*?(?= {2}const F =)/, '')
      .replace(', dispose: disposeHabitatStyle', '')
      .replace(/^ *const (?:rep|habStyleTok|crabMaxX) = [^;]+;\n/gm, '')
    body = `\n    // 2026-12-12 Ritel.SI: guest sprite, responsive lineup, signature interactions and viewport travel.${addGuestSprite(body)}`
  }
  if (name === 'ripple-core')
    body = body.replace(
      " || (typeof globalThis !== 'undefined' && globalThis.__agRippleForce2D === true)",
      ''
    )
  await writeFile(
    resolve(root, name + '.js'),
    `/*! ${notice}UMD global wrapper replaced with an ESM export. */\nexport default (function () {${body}})()\n`
  )
}
const componentCss = postcss.parse(
  await read('workbench/styles/v2-components.css')
)
const tokens = postcss.parse(await read('workbench/styles/v2-tokens.css'))
const within = (line, start, end) => line >= start && line <= end
const keep = (line) =>
  [
    [38, 86],
    [106, 838],
    [892, 1636],
    [2290, 2302],
    [2395, 2512],
    [2996, 3073],
    [3890, 3920],
    [3959, 3964],
    [4016, 4018],
    [4128, 4177]
  ].some(([a, b]) => within(line, a, b))
const output = postcss.root()
componentCss.walkRules((rule) => {
  if (rule.parent.type === 'atrule' && rule.parent.name === 'keyframes') return
  if (!keep(rule.source.start.line)) rule.remove()
})
componentCss.walkAtRules((rule) => {
  if (rule.name === 'keyframes' && !keep(rule.source.start.line)) rule.remove()
  else if (rule.nodes?.every((n) => n.type === 'comment')) rule.remove()
})
componentCss.walkComments((c) => c.remove())
/* All selectors remain strictly opt-in to the RMvdesi material root. */
function scopeRules(sheet) {
  sheet.walkRules((rule) => {
    if (rule.parent.type === 'atrule' && rule.parent.name === 'keyframes')
      return
    rule.selectors = rule.selectors.map((selector) => {
      if (
        selector.startsWith('::view-transition') ||
        selector.startsWith('html')
      )
        return ':where(.prism-author-home) ' + selector
      if (selector.includes('.ag-v2-stage'))
        return selector.replaceAll(
          '.ag-v2-stage',
          ':where(.prism-author-home).ag-v2-stage'
        )
      return ':where(.prism-author-home) ' + selector
    })
  })
}
const habitat = createRequire(import.meta.url)(
  resolve(upstream, 'dual-mascot-rig.js')
).HABITAT_LIGHT_CSS
const light = postcss.parse(habitat.replaceAll('html', '.ag-v2-mascot-stage'))
scopeRules(tokens)
scopeRules(componentCss)
scopeRules(light)
output.append(
  tokens.nodes.slice(),
  componentCss.nodes.slice(),
  light.nodes.slice()
)
// Solve the original indicator spring once. The browser only needs its sampled CSS curve.
const indicator = createRequire(import.meta.url)(
  resolve(upstream, 'motion-engine.js')
).springLinear('indicator')
output.append(postcss.parse(`
:where(.compare-studio, .spectrum-shell, .spectrum-switch) {
  --prism-spring-duration: 280ms;
  --prism-spring-ease: cubic-bezier(.22, 1.08, .36, 1);
}
@supports (animation-timing-function: linear(0, 1)) {
  :where(.compare-studio, .spectrum-shell, .spectrum-switch) {
    --prism-spring-duration: ${indicator.durationMs}ms;
    --prism-spring-ease: ${indicator.easing};
  }
}`))
await writeFile(
  resolve(root, 'home-material.css'),
  `/*! ${notice}Region-scoped original palette and workbench component declarations. */\n${output.toString()}\n`
)
