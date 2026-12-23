import { parse } from 'postcss'
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const css = readFileSync('src/styles/native-select.css', 'utf8')
const sheet = parse(css)
const arrow = sheet.nodes.flatMap(node => node.type === 'atrule' ? node.nodes : [])
  .find(node => node.type === 'rule' && node.some(child => child.type === 'decl' && child.prop === 'background-image'))

describe('原生 select 适配层', () => {
  it('只装饰单行下拉框，保留多选、列表和强制颜色模式的系统外观', () => {
    if (arrow?.type !== 'rule') throw new Error('缺少下拉箭头')
    expect(arrow.parent).toMatchObject({ name: 'media', params: 'not (forced-colors: active)' })
    const select = document.createElement('select')
    expect(select.matches(arrow.selector)).toBe(true)
    for (const size of [0, 1, 2, 10]) {
      select.size = size
      expect(select.matches(arrow.selector)).toBe(size <= 1)
      select.multiple = true
      expect(select.matches(arrow.selector)).toBe(false)
      select.multiple = false
    }
    expect(document.createElement('button').matches(arrow.selector)).toBe(false)
  })

  it('箭头内缩并为文字留出间距，不改动焦点样式或背景色', () => {
    if (arrow?.type !== 'rule') throw new Error('缺少下拉箭头')
    const props = Object.fromEntries(arrow.nodes.flatMap(node => node.type === 'decl' ? [[node.prop, node.value]] : []))
    expect(props).toMatchObject({
      appearance: 'none',
      'background-image': 'var(--ritel-chevron-down)',
      'background-position': 'right 14px center',
      'background-repeat': 'no-repeat',
      'background-size': '20px 20px',
      'padding-inline-end': '40px'
    })
    expect(css).toContain('M19.5 8.25l-7.5 7.5-7.5-7.5')
    sheet.walkDecls(decl => {
      expect(decl.prop).not.toMatch(/^(background|background-color|outline|box-shadow)$/)
    })
  })
})
