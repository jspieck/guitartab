import type { LibraryGroove } from '../format'
import { EIGHTHS, LAST_HIT, LAST_HIT_12, LAST_HIT_3, QUARTERS } from './shared'

/** Blues, country, folk and jazz. `shuffle` and `slow-blues` are also the Jam's styles of that name. */

const SWUNG = 'x.x x.x x.x x.x'
const SPANG = 'x.. x.x x.. x.x'

export const ROOTS_GROOVES: readonly LibraryGroove[] = [
  {
    id: 'shuffle',
    name: 'Blues shuffle',
    genre: 'Blues',
    feel: 'shuffle',
    energy: 2,
    tempo: 120,
    about: 'Long–short hi-hat, ghost notes leading into the backbeat',
    patterns: {
      '4/4': {
        main: { kick: 'x.. ... x.. ...', snare: '..g X.. ..g X..', hat: SWUNG },
        variation: { kick: 'x.. ... x.. ..x' },
        fills: [
          { snare: '..g X.. ..g XxX', hat: 'x.x x.x x.x ...' },
          {
            snare: '..g X.. XxX ...',
            tomHigh: '... ... ... Xx.',
            tomLow: '... ... ... ..X',
            hat: 'x.x x.x ... ...',
            kick: 'x.. ... x.. x..',
          },
        ],
        intro: { hat: 'x.x x.x x.x ...', snare: '... ... ... X.x' },
        ending: LAST_HIT_12,
      },
      '12/8': {
        main: { kick: 'x.. ... x.. ...', snare: '..g X.. ..g X..', hat: SWUNG },
        variation: { kick: 'x.. ... x.. ..x' },
        fills: [
          { snare: '..g X.. ..g XxX', hat: 'x.x x.x x.x ...' },
          {
            snare: '..g X.. XxX ...',
            tomHigh: '... ... ... Xx.',
            tomLow: '... ... ... ..X',
            hat: 'x.x x.x ... ...',
            kick: 'x.. ... x.. x..',
          },
        ],
        intro: { hat: 'x.x x.x x.x ...', snare: '... ... ... X.x' },
        ending: LAST_HIT_12,
      },
    },
  },
  {
    id: 'slow-blues',
    name: 'Slow blues',
    genre: 'Blues',
    feel: 'shuffle',
    energy: 1,
    tempo: 66,
    about: 'All three triplets on the ride, for a long last chorus',
    patterns: {
      '12/8': {
        main: { kick: 'x.. ... x.. ...', snare: '..g X.. .gg X..', ride: 'xxx xxx xxx xxx' },
        variation: { kick: 'x.. ..x x.. ...', snare: '..g X.. ..g X..' },
        fills: [
          { snare: '..g X.. .gg XxX', ride: 'xxx xxx xxx ...' },
          {
            snare: '..g X.. XxX ...',
            tomMid: '... ... ... Xx.',
            floor: '... ... ... ..X',
            ride: 'xxx xxx ... ...',
            kick: 'x.. ... x.. x..',
          },
        ],
        intro: { snare: '... ... ... XxX', hat: 'x.. x.. x.. ...' },
        ending: LAST_HIT_12,
      },
      '4/4': {
        main: { kick: 'x.. ... x.. ...', snare: '..g X.. .gg X..', ride: 'xxx xxx xxx xxx' },
        variation: { kick: 'x.. ..x x.. ...', snare: '..g X.. ..g X..' },
        fills: [
          { snare: '..g X.. .gg XxX', ride: 'xxx xxx xxx ...' },
          {
            snare: '..g X.. XxX ...',
            tomMid: '... ... ... Xx.',
            floor: '... ... ... ..X',
            ride: 'xxx xxx ... ...',
            kick: 'x.. ... x.. x..',
          },
        ],
        intro: { snare: '... ... ... XxX', hat: 'x.. x.. x.. ...' },
        ending: LAST_HIT_12,
      },
    },
  },
  {
    id: 'train-shuffle',
    name: 'Steam train',
    genre: 'Blues',
    feel: 'shuffle',
    energy: 2,
    tempo: 144,
    about: 'A rolling shuffle on the snare alone, brushes if you like',
    patterns: {
      '4/4': {
        main: { snare: 'g.g X.g g.g X.g', kick: 'x.. ... x.. ...', pedal: '... x.. ... x..' },
        variation: { snare: 'g.g X.g g.g Xgg' },
        fills: [{ snare: 'g.g X.g g.g XxX' }, { snare: 'g.g X.g XxX XXX', kick: 'x.. x.. x.. x..' }],
        intro: { snare: 'g.. g.. g.g g.g', pedal: '... x.. ... x..' },
        ending: LAST_HIT_12,
      },
    },
  },
  {
    id: 'country-train',
    name: 'Train beat',
    genre: 'Country',
    feel: 'double-time',
    energy: 2,
    tempo: 112,
    about: 'Sixteenths on the snare, every off-beat accented',
    patterns: {
      '4/4': {
        main: { snare: 'ggXg ggXg ggXg ggXg', kick: QUARTERS },
        variation: { snare: 'ggXg ggXg ggXg gXXg' },
        fills: [
          { snare: 'ggXg ggXg ggXg xXXX' },
          {
            snare: 'ggXg ggXg xxXx ....',
            tomHigh: '.... .... .... Xx..',
            floor: '.... .... .... ..XX',
          },
        ],
        intro: { snare: 'gggg gggg ggXg ggXg', kick: '.... .... x... x...' },
        ending: {
          snare: '.... .... X... ....',
          kick: 'x... x... x... ....',
          crash: '.... .... X... ....',
        },
      },
      '2/4': {
        main: { snare: 'ggXg ggXg', kick: 'x... x...' },
        variation: { snare: 'ggXg gXXg' },
        fills: [{ snare: 'ggXg xXXX' }, { snare: 'XxXx ....', tomHigh: '.... Xx..', floor: '.... ..XX' }],
        intro: { snare: 'gggg ggXg' },
        ending: { crash: 'X... ....', kick: 'x... ....' },
      },
    },
  },
  {
    id: 'country-two-step',
    name: 'Two-step',
    genre: 'Country',
    feel: 'straight',
    energy: 1,
    tempo: 104,
    about: 'Kick on one and three, side stick answers: boom-chick',
    patterns: {
      '4/4': {
        main: { hat: EIGHTHS, stick: '.... x... .... x...', kick: 'x... .... x... ....' },
        variation: { kick: 'x... .... x... ..x.' },
        fills: [
          { stick: '.... x... .... ....', snare: '.... .... .... x.xX', hat: 'x.x. x.x. x.x. ....' },
          {
            stick: '.... x... .... ....',
            snare: '.... .... x.xx X...',
            tomLow: '.... .... .... ..x.',
            hat: 'x.x. x.x. .... ....',
          },
        ],
        intro: { stick: 'x... x... x.x. x...' },
        ending: LAST_HIT,
      },
      '3/4': {
        main: { hat: 'x... x... x...', stick: '.... x... x...', kick: 'x... .... ....' },
        variation: { stick: '.... x... x.x.' },
        fills: [
          { stick: '.... x... ....', snare: '.... .... x.xX' },
          { stick: '.', snare: '.... x.xx ....', tomLow: '.... .... X.x.', hat: 'x... .... ....' },
        ],
        intro: { stick: 'x... x... x...' },
        ending: LAST_HIT_3,
      },
    },
  },
  {
    id: 'folk-waltz',
    name: 'Folk waltz',
    genre: 'Folk',
    feel: 'straight',
    energy: 1,
    tempo: 132,
    about: 'Kick on one, tambourine on two and three',
    patterns: {
      '3/4': {
        main: { kick: 'x... .... ....', tambourine: '.... x... x...' },
        variation: { kick: 'x... .... ..x.', tambourine: '.... x... x.x.' },
        fills: [
          { tambourine: '.... x... ....', floor: '.... .... x.x.' },
          { tambourine: '.', floor: '.... x.x. xxx.' },
        ],
        intro: { tambourine: 'x... x... x...' },
        ending: { kick: 'x... .... ....', tambourine: 'x... .... ....' },
      },
    },
  },
  {
    id: 'folk-stomp',
    name: 'Stomp and tambourine',
    genre: 'Folk',
    feel: 'straight',
    energy: 2,
    tempo: 116,
    about: 'A foot on the floor and a tambourine, like a room full of people',
    patterns: {
      '4/4': {
        main: {
          kick: 'X... .... X... ....',
          floor: '..g. ..x. ..g. ..x.',
          tambourine: '.... X... .... X...',
        },
        variation: { kick: 'X... .... X.x. ....', clap: '.... x... .... x...' },
        fills: [
          { floor: '..g. ..x. ..g. x.xX', tambourine: '.... X... .... ....' },
          { floor: '..g. ..x. xxx. ....', tomLow: '.... .... .... XxXx', tambourine: '.... X... .... ....' },
        ],
        intro: { kick: 'X... .... X... ....' },
        ending: { kick: 'X... .... .... ....', tambourine: 'X... .... .... ....' },
      },
    },
  },
  {
    id: 'folk-jig',
    name: 'Jig',
    genre: 'Folk',
    feel: 'straight',
    energy: 2,
    tempo: 170,
    about: 'A frame drum in six: strong on one and four',
    patterns: {
      '6/8': {
        main: { floor: 'X.g.x. ......', tomLow: '...... X.g.x.' },
        variation: { floor: 'X.g.x. ....x.', tomLow: '...... X.g...' },
        fills: [
          { floor: 'X.g.x. ......', tomLow: '...... X.xxX.' },
          { floor: 'X.xxX. ......', tomLow: '...... XxxxX.', kick: 'x..... x.....' },
        ],
        intro: { floor: 'X..... X.....' },
        ending: { floor: 'X..... ......', kick: 'x..... ......' },
      },
    },
  },
  {
    id: 'jazz-swing',
    name: 'Medium swing',
    genre: 'Jazz',
    feel: 'shuffle',
    energy: 1,
    tempo: 138,
    about: 'Spang-a-lang on the ride, hi-hat foot on 2 and 4, feathered kick',
    patterns: {
      '4/4': {
        main: { ride: SPANG, pedal: '... x.. ... x..', kick: 'g.. g.. g.. g..' },
        variation: { snare: '..g ... ... ..g' },
        fills: [
          { snare: '... ... ..x x.x', ride: 'x.. x.x x.. ...' },
          {
            ride: 'x.. x.x ... ...',
            snare: '... ... x.g xg.',
            tomHigh: '... ... .x. ...',
            floor: '... ... ... ..X',
          },
        ],
        intro: { ride: SPANG, pedal: '... x.. ... x..' },
        ending: { ride: 'x.. ... ... ...', kick: 'x.. ... ... ...' },
      },
    },
  },
  {
    id: 'jazz-waltz',
    name: 'Jazz waltz',
    genre: 'Jazz',
    feel: 'shuffle',
    energy: 1,
    tempo: 150,
    about: 'Three in a bar, swung, the hi-hat foot on two and three',
    patterns: {
      '3/4': {
        main: { ride: 'x.. x.x x..', pedal: '... x.. x..', kick: 'x.. ... ...' },
        variation: { snare: '..g ... ..g', kick: 'x.. ..x ...' },
        fills: [
          { ride: 'x.. x.x ...', snare: '... ... xgx' },
          { ride: 'x.. ... ...', snare: '... xgx ...', tomHigh: '... ... xx.', floor: '... ... ..X' },
        ],
        intro: { ride: 'x.. x.. x..' },
        ending: { ride: 'x.. ... ...', kick: 'x.. ... ...' },
      },
    },
  },
]
