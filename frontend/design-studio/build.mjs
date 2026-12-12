// node design-studio/build.mjs /absolute/path/to/materials.html, from frontend.
import { build } from 'vite'
import vue from '@vitejs/plugin-vue'
import { embeddedBrandFonts } from './brand-fonts.mjs'
import tailwindcss from 'tailwindcss'
import tailwindConfig from '../tailwind.config.js'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const target = process.argv[2]
const spectrum = process.argv.includes('--spectrum')
const comparison = spectrum || process.argv.includes('--compare')
const title = spectrum ? 'Ritel.SI 光谱工作台' : comparison ? 'Ritel 工作台对照' : 'Ritel Prism Studio'
if (!target)
  throw new Error('Pass the destination HTML file as the first argument.')

const buildResult = await build({
  root,
  configFile: false,
  publicDir: false,
  plugins: [vue()],
  css: {
    postcss: {
      plugins: [
        tailwindcss({
          ...tailwindConfig,
          content: [
            resolve(root, '../src/design/console/*.vue'),
            resolve(root, '../src/components/keys/KeyWorkbench.vue'),
            resolve(root, '../src/components/icons/Icon.vue'),
          ],
        }),
      ],
    },
  },
  resolve: {
    alias: {
      '@': resolve(root, '../src'),
      'vue-i18n': 'vue-i18n/dist/vue-i18n.runtime.esm-bundler.js',
    },
  },
  define: {
    __SPECTRUM_ONLY__: spectrum,
    'process.env.NODE_ENV': JSON.stringify('production'),
    __VUE_OPTIONS_API__: true,
    __VUE_PROD_DEVTOOLS__: false,
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false,
    __INTLIFY_PROD_DEVTOOLS__: false,
    __VUE_I18N_FULL_INSTALL__: true,
    __VUE_I18N_LEGACY_API__: false,
    __INTLIFY_JIT_COMPILATION__: true,
  },
  build: {
    write: false,
    cssCodeSplit: false,
    modulePreload: false,
    assetsInlineLimit: () => true,
    rollupOptions: {
      input: resolve(root, comparison ? 'compare/entry.ts' : 'entry.ts'),
      output: { format: 'iife', inlineDynamicImports: true },
    },
  },
})
const built = Array.isArray(buildResult) ? buildResult[0] : buildResult
const script = built.output.find(
  (file) => file.type === 'chunk' && file.isEntry
)
const css = built.output
  .filter((file) => file.type === 'asset' && file.fileName.endsWith('.css'))
  .map((asset) => String(asset.source))
  .join('\n')
if (
  !script ||
  !css ||
  built.output.some(
    (file) => file.type === 'asset' && !file.fileName.endsWith('.css')
  )
) {
  throw new Error(
    'The preview must contain its JS, styles and assets in one file.'
  )
}
const fonts = await embeddedBrandFonts(root, resolve(root, '../public/brand'))
const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="color-scheme" content="light dark"><title>${title}</title><link rel="prism-source" href="./prism-studio-source.zip"><script type="application/json" id="brand-font-licenses">${fonts.notices}</script><style>${fonts.css}${css.replace(/<\/style/gi, '<\\/style')}</style></head><body><div id="studio"></div><script>${script.code.replace(/<\/script/gi, '<\\/script')}</script></body></html>\n`
await mkdir(dirname(resolve(target)), { recursive: true })
await writeFile(resolve(target), html)
console.log(`${resolve(target)} (${Buffer.byteLength(html)} bytes)`)
