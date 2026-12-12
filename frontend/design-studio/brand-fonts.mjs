import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function embeddedBrandFonts(studio, brand) {
  const catalog = JSON.parse(
    await readFile(join(brand, 'font-preloads.json'), 'utf8')
  )
  const subsets = JSON.parse(
    await readFile(join(studio, 'fonts/manifest.json'), 'utf8')
  )
  const roles = {
    'Cinzel-variable.ttf': ['Cinzel', '400 900'],
    'CormorantGaramond-variable.ttf': ['Cormorant Garamond', '300 700'],
    'IBMPlexSans-variable.ttf': ['IBM Plex Sans', '100 700'],
    'IBMPlexMono-Regular.ttf': ['IBM Plex Mono', '400'],
    'IBMPlexMono-Medium.ttf': ['IBM Plex Mono', '500'],
  }
  const faces = catalog.fonts.flatMap((font) => {
    const role = roles[font.source.split('/').pop()]
    if (!role) return []
    return [
      {
        path: join(brand, font.href.split('?')[0].replace('/brand/', '')),
        family: role[0],
        weight: role[1],
        range: 'U+0000-00FF,U+2000-206F',
      },
    ]
  })
  // The mask's U+2022 is in a separate original WOFF2. Without it these four glyphs fall through to Courier.
  for (const [name, weight] of [
    ['Regular', '400'],
    ['Medium', '500'],
  ])
    faces.push({
      path: join(
        brand,
        `fonts/ibmplexmono/woff2/IBMPlexMono-${name}-unicode-0040.woff2`
      ),
      family: 'IBM Plex Mono',
      weight,
      range: 'U+2022',
    })
  for (const font of subsets)
    faces.push({
      path: join(studio, 'fonts', font.file),
      family:
        font.face === 'Ritel Study Title' ? 'I.MingCP' : 'Noto Sans CJK HK',
      weight: font.face === 'Ritel Study Title' ? '400' : '100 900',
      range: font.ranges,
    })
  const sheets = await Promise.all(
    faces.map(async (face) => {
      const bytes = await readFile(face.path)
      return `@font-face{font-family:'${face.family}';src:url(data:font/woff2;base64,${bytes.toString('base64')}) format('woff2');font-weight:${face.weight};font-style:normal;font-display:swap;unicode-range:${face.range}}`
    })
  )
  const brandRules = await readFile(join(brand, 'brand.css'), 'utf8')
  const tokens = [
    ...brandRules.matchAll(/--ritel-(?:ui|body|display|heading|mono):[^;]+;/g),
  ]
    .map((x) => x[0])
    .join('')
  const licenses = {}
  for (const font of [
    'cinzel',
    'cormorantgaramond',
    'ibmplexsans',
    'ibmplexmono',
    'notosanscjkhk',
    'iming',
  ])
    licenses[font] = await readFile(
      join(brand, 'fonts', font, font === 'iming' ? 'LICENSE.md' : 'OFL.txt'),
      'utf8'
    )
  licenses.regeneration =
    'CJK title and UI subsets are embedded for this document. Original font files and regeneration source: https://github.com/RitelDevs/sub2api/tree/0f3c00c3a9681d2b53330be755244168917a8ffe/frontend/public/brand. Use the corresponding full original family to render additional characters in a larger build.'
  return {
    css: sheets.join('') + `:root{${tokens}}`,
    notices: JSON.stringify(licenses).replace(/</g, '\\u003c'),
  }
}
