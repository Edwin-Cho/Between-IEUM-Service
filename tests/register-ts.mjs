// The app uses bundler-style relative imports. Supply only a ".ts" fallback
// inside src for Node's built-in type stripping; do not transform app code.
import { registerHooks } from 'node:module'

const source = new URL('../src/', import.meta.url).href
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context)
    } catch (error) {
      if (error.code === 'ERR_MODULE_NOT_FOUND'
        && context.parentURL?.startsWith(source)
        && /^\.\.?\//.test(specifier)
        && !/\.[^/]+$/.test(specifier)) {
        return nextResolve(specifier + '.ts', context)
      }
      throw error
    }
  },
})
