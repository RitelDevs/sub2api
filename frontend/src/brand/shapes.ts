export const brandShapes = ['circle', 'square', 'pill', 'cookie4', 'cookie6', 'cookie9', 'cookie12', 'sunny', 'clover', 'clover8', 'burst', 'gem', 'penta', 'tri', 'arch', 'heart'] as const
export type BrandShapeName = typeof brandShapes[number]

export const brandTones = ['primary', 'orange', 'blue', 'violet', 'leaf', 'gold', 'teal', 'rose', 'indigo', 'neutral'] as const
export type BrandTone = typeof brandTones[number]

const markShapes: BrandShapeName[] = ['cookie9', 'clover8', 'cookie4', 'sunny', 'gem', 'clover', 'cookie6', 'burst', 'cookie12', 'penta']
const markTones: BrandTone[] = ['orange', 'blue', 'primary', 'violet', 'leaf', 'gold', 'teal', 'indigo', 'rose']

function hash(value: string) {
  let result = 2166136261
  for (const character of value) result = Math.imul(result ^ character.codePointAt(0)!, 16777619)
  return result >>> 0
}

/** 同一个名字（模型、密钥、用户）在所有页面得到同一个形状和颜色。 */
export function markFor(name: string): { shape: BrandShapeName; tone: BrandTone } {
  const value = hash(name)
  return { shape: markShapes[value % markShapes.length]!, tone: markTones[(value >>> 8) % markTones.length]! }
}
