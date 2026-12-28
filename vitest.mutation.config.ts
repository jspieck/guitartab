import { mergeConfig } from 'vitest/config'
import base from './vite.config'

/**
 * The unit tests as Stryker runs them (stryker.config.mjs). Left out: tests that read the
 * source as text (they would judge Stryker's instrumented copy) and those that don't touch
 * the mutated modules but take seconds.
 */
export default mergeConfig(base, {
  test: {
    // The random-edit test covers nearly every line of the editor: a few runs per mutant are enough.
    env: { GT_PROPERTY_RUNS: '8' },
    exclude: [
      'tests/designTokens.test.ts',
      'tests/layering.test.ts',
      'tests/tokenContrast.test.ts',
      'tests/deployScripts.test.ts',
      'tests/sitePages.test.ts',
      'tests/changelog.test.ts',
    ],
  },
})
