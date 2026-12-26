// @vitest-environment node
import { expect, it } from 'vitest'
import postcss from 'postcss'
import tailwind from 'tailwindcss'
import config from '../../../tailwind.config.js'

it('compiles status and card colors without first processing the global stylesheet', async () => {
  // Vite may process route styles before style.css on a cold build.
  const input = '.failure { @apply badge-danger; } .selected { @apply card-tone-primary; }'
  const { css } = await postcss([tailwind({ ...config, content: [{ raw: '<div></div>' }] })]).process(input, { from: undefined })
  expect(css).toContain('var(--ritel-danger-container)')
  expect(css).toContain('var(--ritel-on-danger-container)')
  expect(css).toContain('var(--ritel-primary-container)')
  expect(css).toContain('var(--ritel-on-primary-container)')
})

it('applies the selected tone after the base card surface', async () => {
  const input = '@tailwind components; @layer components { .card { background: var(--ritel-surface-1) } } @tailwind utilities;'
  const content = [{ raw: '<section class="card card-tone-blue"></section>' }]
  const { css } = await postcss([tailwind({ ...config, content })]).process(input, { from: undefined })
  expect(css).toContain('var(--ritel-surface-1)')
  expect(css.indexOf('var(--ritel-blue-container)')).toBeGreaterThan(css.indexOf('var(--ritel-surface-1)'))
})
