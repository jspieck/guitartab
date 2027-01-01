// @vitest-environment jsdom
import { vi } from 'vitest'
import { testSectionsOfExampleSongs } from './helpers/sectionSongs'

vi.mock('../src/utils/frameTasks', () => ({
  default: { mutate: (fn: () => void) => fn(), measure: (fn: () => void) => fn() },
}))
vi.mock('../src/services/audio/audioGraph', () =>
  import('./helpers/legacyMocks').then((m) => m.audioGraphModule),
)
vi.mock('../src/services/playback', () => import('./helpers/legacyMocks').then((m) => m.playbackModule))
vi.mock('../src/services/midi/liveInput', () =>
  import('./helpers/legacyMocks').then((m) => m.liveInputModule),
)
vi.mock('../src/services/userNotifications', () => ({ showUserMessage: vi.fn(), showUserError: vi.fn() }))

testSectionsOfExampleSongs(0, 4)
