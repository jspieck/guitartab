import process from 'node:process'

// A second run at the same time needs its own folder: STRYKER_REPORT_DIR.
const REPORT_DIR = process.env.STRYKER_REPORT_DIR ?? 'reports/mutation'

/**
 * Mutation tests: Stryker changes the code in small ways (a `<` to `<=`, a condition to `true`)
 * and runs the unit tests that cover the line; a change no test notices ("survived") marks
 * behaviour nobody checks. Slow, so not part of `npm run verify` or CI.
 *
 *   npm run test:mutation -- -m src/utils/lyrics.ts          one file
 *   npm run test:mutation -- -m "src/utils/lyrics.ts:20-80"  some lines
 *   npm run test:mutation                                    the list below
 *
 * Report: reports/mutation/index.html.
 *
 * @type {import('@stryker-mutator/api/core').PartialStrykerOptions}
 */
export default {
  testRunner: 'vitest',
  plugins: ['@stryker-mutator/vitest-runner'],
  vitest: { configFile: 'vitest.mutation.config.ts', related: true },
  coverageAnalysis: 'perTest',
  // Code where a wrong result damages the user's song or what they hear.
  mutate: [
    'src/services/editor/barFilling.ts',
    'src/services/editor/clipboard.ts',
    'src/services/editor/drumTracks.ts',
    'src/services/editor/durationEditing.ts',
    'src/services/editor/durationModifierCommands.ts',
    'src/services/editor/durationReplacerAdapter.ts',
    'src/services/editor/editCommands.ts',
    'src/services/editor/measureStructureCommands.ts',
    'src/services/editor/noteCommands.ts',
    'src/services/editor/noteEntry.ts',
    'src/services/editor/rangeSelection.ts',
    'src/services/editor/rhythmCommands.ts',
    'src/services/editor/timeSignatureCommands.ts',
    'src/services/playback/playOrder.ts',
    'src/services/playback/songCursor.ts',
    'src/services/songMigrations.ts',
    'src/utils/duration.ts',
    'src/utils/durationReplacer.ts',
    'src/utils/durationUtils.ts',
    'src/utils/gtDocument.ts',
    'src/utils/gtSerialization.ts',
    'src/utils/songInvariants.ts',
    'src/utils/tabStrings.ts',
    'src/utils/transpose.ts',
  ],
  // Changing the wording of labels and messages says nothing about behaviour.
  mutator: { excludedMutations: ['StringLiteral', 'ObjectLiteral'] },
  // Copied for every run: leave out what no unit test reads.
  ignorePatterns: [
    '/dist',
    '/server',
    '/coverage',
    '/test-results',
    '/public/audio/*.s*',
    '/logs',
    '/brand',
    '/*.gp5',
  ],
  reporters: ['clear-text', 'html', 'json'],
  htmlReporter: { fileName: `${REPORT_DIR}/index.html` },
  jsonReporter: { fileName: `${REPORT_DIR}/mutation.json` },
  clearTextReporter: { allowColor: false, reportTests: false, reportMutants: false, logTests: false },
  // Re-runs only retest what changed since the last one.
  incremental: true,
  incrementalFile: `${REPORT_DIR}/incremental.json`,
  // Extra wait for hanging mutants, on top of the test's own time.
  timeoutMS: 5000,
  // Changes to module constants need a full reload per mutant (65 % of the time for 20 % of them).
  ignoreStatic: true,
  concurrency: Number(process.env.STRYKER_CONCURRENCY ?? 10),
}
