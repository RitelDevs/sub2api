// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { inspectDesign } from '../../../dev/checks/design.mjs'

const check = (markup: string, css = '') => inspectDesign('src/views/Example.vue', `<template>\n${markup}\n</template>\n<style scoped>${css}</style>`)

describe('design contract checks for new pages', () => {
  it('accepts semantic controls and leaves application logic alone', () => {
    expect(check(`<details><summary>{{ title }}</summary><label><input v-model="enabled" type="checkbox" />{{ name }}</label></details>
      <input type="checkbox" id="notice" /><label for="notice">Notify me</label>
      <select class="input" v-model="region"><option>North</option></select>
      <Toggle v-model="enabled" /><StatusBadge :status="state" :label="title" />
      <button class="btn"><Icon name="refresh" />{{ retry }}</button><RefreshButton @click="load" /><input class="range-input" type="range" />
      <AppLayout><template #actions><RefreshButton /></template><NewFeatureBadge notice-id="x" /></AppLayout>
      <button class="chip" :aria-pressed="on" /><label><input type="radio" /><span class="chip">A</span></label>`,
    '.menu { box-shadow: var(--ritel-lift) } .error-summary { display: grid }')).toEqual([])
  })
  it.each([
    ['<AppLayout><section><h1>Title</h1></section></AppLayout>', 'layout-heading'],
    ['<AppLayout><main /></AppLayout>', 'layout-heading'],
    ['<details><summary>▶ Next</summary></details>', 'marker'],
    ['<summary><Icon name="chevronDown" /></summary>', 'marker'],
    ['<button>{{ open ? "▼" : "▶" }}</button>', 'marker'],
    ['<select\n :class="{ \'appearance-none\': compact }" />', 'select'],
    ['<select style="padding-right: 0" />', 'select'],
    ['<label><input class="h-3 w-3 rounded" type="checkbox" />A</label>', 'checkbox'],
    ['<input type="checkbox" />', 'label'],
    ['<input type="checkbox" id="orphan" />', 'label'],
    ['<summary>&#x25B6; More</summary>', 'marker'],
    ['<button role="switch" />', 'switch'],
    ['<th :aria-sort="sort"><span><svg fill="currentColor"><path d="M0 0h4L2 2Z" /></svg></span></th>', 'sort-marker'],
    ['<button role="checkbox"><svg><rect /></svg></button>', 'checkbox'],
    ['<section role="dialog" aria-modal="true" />', 'dialog'],
    ['<span :class="[\'chip\', tone]">OK</span>', 'badge'],
    ['<div class="card shadow-lg" />', 'elevation'],
    ['<button class="btn btn-secondary btn-icon"><Icon name="refresh" /></button>', 'refresh'],
    ['<AppLayout><template #actions><span><NewFeatureBadge notice-id="x" /></span></template></AppLayout>', 'notice'],
    ['<input type="range" aria-label="Volume" />', 'range'],
    ['<time>{{ new Date(row.at).toLocaleString() }}</time>', 'date'],
  ])('rejects %s with a source line', (source, rule) => {
    expect(check(source)).toContainEqual(expect.objectContaining({ rule, line: 2 }))
  })
  it.each([
    ['details > summary::after { content: "" }', 'marker'],
    ['.panel select { appearance: none }', 'select'],
    ['input[type="checkbox"] { width: 9px }', 'checkbox'],
    ['.panel { @apply shadow-sm; }', 'elevation'],
    ['.menu { box-shadow: 0 1px 6px black; }', 'elevation'],
    ['.panel .btn-danger { background: red }', 'danger'],
  ])('rejects local styles in %s', (style, rule) => {
    expect(check('<section />', style)).toContainEqual(expect.objectContaining({ rule, line: 4 }))
  })
})
