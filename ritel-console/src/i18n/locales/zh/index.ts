// Complete catalogue for tooling and explicitly requested full loads.
import consoleMessages from './console'
import adminMessages from './adminLazy'
import supplier from './supplier'

export default { ...consoleMessages, ...adminMessages, ...supplier }
