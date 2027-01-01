import type { LibraryGroove } from '../format'
import { BACKBEAT, COUNT_HATS, EIGHTHS, LAST_HIT, LAST_HIT_3, QUARTERS, TWO_HITS } from './shared'

/** Rock, punk, surf and post-rock. `rock-eighths` is also the Jam's Rock style. */
export const ROCK_GROOVES: readonly LibraryGroove[] = [
  {
    id: 'rock-eighths',
    name: 'Rock eighths',
    genre: 'Rock',
    feel: 'straight',
    energy: 2,
    tempo: 112,
    about: 'Hi-hat in eighths, backbeat on 2 and 4, a few ghost notes',
    patterns: {
      '4/4': {
        main: { kick: 'x... .... x.x. ....', snare: '.... X..g .g.. X...', hat: EIGHTHS },
        variation: {
          kick: 'x... ..x. x... ..x.',
          openHat: '.... .... .... ..x.',
          hat: 'x.x. x.x. x.x. x...',
        },
        fills: [
          { snare: '.... X..g .g.. X.xx', hat: 'x.x. x.x. x.x. x...' },
          {
            snare: '.... X... xxxX ....',
            hat: 'x.x. x.x. .... ....',
            tomHigh: '.... .... .... xx..',
            tomLow: '.... .... .... ..xX',
            kick: 'x... ..x. x... x...',
          },
        ],
        intro: { hat: 'x... x... x.x. ....', snare: '.... .... .... X.xX', kick: '.... .... .... x...' },
        ending: LAST_HIT,
      },
      '3/4': {
        main: { kick: 'x... .... x...', snare: '.... X... ..g.', hat: 'x.x. x.x. x.x.' },
        variation: { kick: 'x... ..x. x...' },
        fills: [
          { snare: '.... X... X.xx', hat: 'x.x. x.x. ....' },
          {
            snare: '.... XxXx ....',
            hat: 'x.x. .... ....',
            tomHigh: '.... .... xx..',
            tomLow: '.... .... ..xX',
            kick: 'x... x... x...',
          },
        ],
        intro: { hat: 'x... x... ....', snare: '.... .... X.xX', kick: '.... .... x...' },
        ending: LAST_HIT_3,
      },
    },
  },
  {
    id: 'rock-ride',
    name: 'Big chorus',
    genre: 'Rock',
    feel: 'straight',
    energy: 3,
    tempo: 124,
    about: 'Ride eighths and a kick that pushes into the third beat',
    patterns: {
      '4/4': {
        main: { ride: EIGHTHS, snare: '.... X... .... X...', kick: 'x.x. ..x. x.x. ....' },
        variation: { snare: '.... X... .... X..g', kick: 'x... ..x. x.x. ..x.' },
        fills: [
          { ride: 'x.x. x.x. x.x. ....', snare: '.... X... .... XxXx', kick: 'x.x. ..x. x.x. x...' },
          {
            ride: '.',
            snare: 'X.xx .... X.xx ....',
            tomHigh: '.... xxxx .... ....',
            floor: '.... .... .... xxXX',
            kick: QUARTERS,
          },
        ],
        intro: { snare: 'x.x. x.x. xxxx XXXX', kick: QUARTERS },
        ending: TWO_HITS,
      },
    },
  },
  {
    id: 'rock-open-hat',
    name: 'Open-hat drive',
    genre: 'Rock',
    feel: 'straight',
    energy: 3,
    tempo: 118,
    about: 'Washy open hats and a syncopated kick, for loud guitars',
    patterns: {
      '4/4': {
        main: { openHat: EIGHTHS, snare: BACKBEAT, kick: 'x..x ..x. x.x. ....' },
        variation: { kick: 'x..x ..x. ..x. ..x.' },
        fills: [
          { openHat: 'x.x. x.x. x.x. ....', snare: '.... X... .... X.XX', kick: 'x..x ..x. x.x. x...' },
          {
            openHat: '.',
            snare: 'X.xx X.xx .... XXXX',
            floor: '.... .... XxXx ....',
            kick: QUARTERS,
          },
        ],
        intro: { hat: QUARTERS, snare: '.... .... ..xx xxXX', kick: '.... .... .... x.x.' },
        ending: TWO_HITS,
      },
    },
  },
  {
    id: 'rock-half-time',
    name: 'Half-time stomp',
    genre: 'Rock',
    feel: 'half-time',
    energy: 2,
    tempo: 140,
    about: 'One big snare on the third beat, lots of air',
    patterns: {
      '4/4': {
        main: { hat: EIGHTHS, snare: '.... .... X... ....', kick: 'x... ..x. .... ..x.' },
        variation: { kick: 'x... ..xx .... ....', snare: '.... .... X... ...g' },
        fills: [
          { hat: 'x.x. x.x. x.x. ....', snare: '.... .... X... x.xX' },
          {
            hat: 'x.x. x.x. .... ....',
            snare: '.... .... X.xx ....',
            tomMid: '.... .... .... X.x.',
            floor: '.... .... .... .x.X',
            kick: 'x... ..x. x... x...',
          },
        ],
        intro: { hat: EIGHTHS, kick: 'x... .... .... ..x.' },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'rock-toms',
    name: 'Tom-tom psych',
    genre: 'Rock',
    feel: 'straight',
    energy: 2,
    tempo: 104,
    about: 'A drone on the floor tom instead of the hi-hat',
    patterns: {
      '4/4': {
        main: { floor: 'x... ..x. x... ....', tomMid: '.... x... .... x.x.', kick: 'x... .... x... ....' },
        variation: { floor: 'x... ..x. x.x. ....', tomMid: '.... x... .... x..x' },
        fills: [
          { snare: '.... .... .... X.xX', tomMid: '.... x... .... ....' },
          {
            floor: '.... .... .... xxXX',
            snare: 'X.xx .... .... ....',
            tomHigh: '.... xxx. .... ....',
            tomMid: '.',
            tomLow: '.... .... xxx. ....',
            kick: QUARTERS,
          },
        ],
        intro: { floor: 'x... ..x. x... ..x.', kick: 'x... .... x... ....' },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'rock-odd',
    name: 'Odd-time push',
    genre: 'Rock',
    feel: 'straight',
    energy: 2,
    tempo: 120,
    about: 'A backbeat that still walks straight through 5/4 and 7/8',
    patterns: {
      '5/4': {
        main: {
          hat: 'x.x. x.x. x.x. x.x. x.x.',
          snare: '.... X... .... X... ....',
          kick: 'x... ..x. x... .... x.x.',
        },
        variation: { kick: 'x... .... x.x. .... x...', snare: '.... X... .... X... ..g.' },
        fills: [
          { hat: 'x.x. x.x. x.x. x.x. ....', snare: '.... X... .... X... X.xX' },
          {
            hat: 'x.x. x.x. x.x. .... ....',
            snare: '.... X... .... XxXx ....',
            tomHigh: '.... .... .... .... xx..',
            tomLow: '.... .... .... .... ..xX',
            kick: 'x... ..x. x... x... x...',
          },
        ],
        intro: { hat: 'x... x... x... x... x.x.' },
        ending: { crash: 'X... .... .... .... ....', kick: 'x... .... .... .... ....' },
      },
      '7/8': {
        main: { hat: 'x.x. x.x. x.x.x.', snare: '.... X... ....X.', kick: 'x... ..x. x.....' },
        variation: { kick: 'x... .... x.x...' },
        fills: [
          { hat: 'x.x. x.x. x.x...', snare: '.... X... ....XX' },
          {
            hat: 'x.x. x.x. ......',
            snare: '.... X... Xx....',
            tomHigh: '.... .... ..xx..',
            tomLow: '.... .... ....xX',
            kick: 'x... ..x. x...x.',
          },
        ],
        intro: { hat: 'x... x... x...x.' },
        ending: { crash: 'X... .... ......', kick: 'x... .... ......' },
      },
    },
  },
  {
    id: 'punk-fast',
    name: 'Skate punk',
    genre: 'Punk',
    feel: 'straight',
    energy: 3,
    tempo: 184,
    about: 'Straight and fast, the kick a little ahead of the third beat',
    patterns: {
      '4/4': {
        main: { hat: EIGHTHS, snare: BACKBEAT, kick: 'x... ..x. x.x. ....' },
        variation: { kick: 'x... ..x. ..x. ..x.' },
        fills: [
          { hat: 'x.x. x.x. x.x. ....', snare: '.... X... .... XXXX' },
          {
            hat: '.',
            snare: 'XxXx .... xx.. XXXX',
            tomHigh: '.... XxXx .... ....',
            floor: '.... .... ..xx ....',
            kick: QUARTERS,
          },
        ],
        intro: { snare: 'xxxx xxxx xxxx XXXX', kick: QUARTERS },
        ending: TWO_HITS,
      },
    },
  },
  {
    id: 'punk-d-beat',
    name: 'D-beat',
    genre: 'Punk',
    feel: 'double-time',
    energy: 3,
    tempo: 168,
    about: 'The rolling kick of hardcore under a hard backbeat',
    patterns: {
      '4/4': {
        main: { hat: EIGHTHS, snare: BACKBEAT, kick: 'x..x ..x. x..x ..x.' },
        variation: { openHat: EIGHTHS, hat: '.' },
        fills: [
          { hat: 'x.x. x.x. .... ....', snare: '.... X... XxXx XXXX', kick: 'x..x ..x. x... x...' },
          {
            hat: '.',
            snare: 'XXXX .... .... XXXX',
            tomHigh: '.... XxXx .... ....',
            floor: '.... .... XxXx ....',
            kick: QUARTERS,
          },
        ],
        intro: { floor: EIGHTHS, kick: 'x... x... x... x.x.' },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'punk-polka',
    name: 'Double-time polka',
    genre: 'Punk',
    feel: 'double-time',
    energy: 3,
    tempo: 170,
    about: 'Kick on the eighth, snare right after it, all the way',
    patterns: {
      '4/4': {
        main: { hat: EIGHTHS, kick: 'x... x... x... x...', snare: '..X. ..X. ..X. ..X.' },
        variation: { kick: 'x... x... x..x x...' },
        fills: [
          { hat: 'x.x. x.x. x.x. ....', snare: '..X. ..X. ..X. XXXX' },
          {
            hat: 'x.x. x.x. .... ....',
            snare: '..X. ..X. XXxx ....',
            tomHigh: '.... .... .... XX..',
            floor: '.... .... .... ..XX',
          },
        ],
        intro: { hat: QUARTERS, snare: '.... .... .... XXXX' },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'surf-ride',
    name: 'Surf beat',
    genre: 'Surf',
    feel: 'straight',
    energy: 3,
    tempo: 160,
    about: 'Ride eighths and the double snare hit of the early sixties',
    patterns: {
      '4/4': {
        main: { ride: EIGHTHS, snare: '.... X.x. .... X...', kick: 'x... .... x.x. ....' },
        variation: { snare: '.... X.x. .... X..x' },
        fills: [
          { ride: 'x.x. x.x. x.x. ....', snare: '.... X.x. .... XxXx' },
          {
            ride: 'x.x. x.x. .... ....',
            snare: '.... X.x. xxxx ....',
            floor: '.... .... .... XxXx',
            kick: 'x... .... x... x...',
          },
        ],
        intro: { floor: 'X.x. xxx. X.x. XxXx', kick: QUARTERS },
        ending: { snare: 'X... X... .... ....', crash: '.... .... X... ....', kick: 'x... x... x... ....' },
      },
    },
  },
  {
    id: 'surf-toms',
    name: 'Jungle toms',
    genre: 'Surf',
    feel: 'straight',
    energy: 2,
    tempo: 156,
    about: 'The whole beat on the toms, for a dark guitar tune',
    patterns: {
      '4/4': {
        main: { floor: 'X.x. xxx. X.x. X...', tomHigh: '.... ...x .... ..x.', kick: QUARTERS },
        variation: { floor: 'X.x. xxx. X.x. ....', tomHigh: '.... ...x .... X.x.' },
        fills: [
          { floor: 'X.x. xxx. X.x. ....', tomHigh: '.... ...x .... ....', snare: '.... .... .... XxXx' },
          {
            floor: '.... .... .... XxXX',
            tomHigh: '.... XxXx .... ....',
            tomLow: '.... .... XxXx ....',
            snare: 'XxXx .... .... ....',
          },
        ],
        intro: { floor: 'X... x... X... x.x.', kick: QUARTERS },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'post-rock-quiet',
    name: 'Night sky',
    genre: 'Post-rock',
    feel: 'half-time',
    energy: 1,
    tempo: 108,
    about: 'Ride quarters and a side stick far apart: room for delays',
    patterns: {
      '4/4': {
        main: { ride: QUARTERS, stick: '.... .... x... ....', kick: 'x... ..x. .... ....' },
        variation: { kick: 'x... .... ..x. ....' },
        fills: [
          { snare: '.... .... .... g.gx' },
          {
            ride: 'x... x... .... ....',
            stick: '.',
            snare: '.... .... ggxx xxxX',
            kick: 'x... .... x... ....',
          },
        ],
        intro: { ride: QUARTERS },
        ending: { ride: 'x... .... .... ....', kick: 'x... .... .... ....' },
      },
      '6/8': {
        main: { ride: 'x.x.x. x.x.x.', stick: '...... x.....', kick: 'x..... ....x.' },
        variation: { kick: 'x...x. ......' },
        fills: [
          { ride: 'x.x.x. x.x...', snare: '...... ....gx' },
          { ride: 'x.x.x. ......', stick: '.', snare: '...... gxxxxX', kick: 'x..... x.....' },
        ],
        intro: { ride: 'x..... x.....' },
        ending: { ride: 'x..... ......', kick: 'x..... ......' },
      },
    },
  },
  {
    id: 'post-rock-growing',
    name: 'Slow build',
    genre: 'Post-rock',
    feel: 'half-time',
    energy: 2,
    tempo: 108,
    about: 'Ride eighths and a snare on three, on the way up',
    patterns: {
      '4/4': {
        main: { ride: EIGHTHS, snare: '.... .... X... ...g', kick: 'x... ..x. ..x. ....' },
        variation: { kick: 'x... ..x. ..x. ..x.', snare: '.... .... X... .g..' },
        fills: [
          { ride: 'x.x. x.x. x.x. ....', snare: '.... .... X... xxxX' },
          { ride: '.', snare: 'gggg gxxx xxxx XXXX', kick: QUARTERS },
        ],
        intro: { ride: EIGHTHS, kick: 'x... .... .... ....' },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'post-rock-wall',
    name: 'Wall of sound',
    genre: 'Post-rock',
    feel: 'straight',
    energy: 3,
    tempo: 112,
    about: 'Crash cymbals in half notes, everything ringing',
    patterns: {
      '4/4': {
        main: {
          crash: 'X... .... x... ....',
          openHat: '..x. x.x. ..x. x.x.',
          snare: BACKBEAT,
          kick: 'x..x ..x. x..x ..x.',
        },
        variation: { crash: 'x... .... x... ....', kick: 'x..x ..x. x.x. ..xx' },
        fills: [
          { openHat: '..x. x.x. ..x. ....', snare: '.... X... .... XxXx', kick: 'x..x ..x. x..x x...' },
          {
            crash: '.',
            openHat: '.',
            snare: 'XxXx .... XxXx ....',
            tomHigh: '.... XxXx .... ....',
            floor: '.... .... .... XxXX',
            kick: QUARTERS,
          },
        ],
        intro: { snare: 'xxxx xxxx xxxx XXXX', kick: QUARTERS },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'rock-plain',
    name: 'Plain rock',
    genre: 'Rock',
    feel: 'straight',
    energy: 1,
    tempo: 116,
    about: 'Nothing but kick, snare and hi-hat: stays out of the way',
    patterns: {
      '4/4': {
        main: { kick: 'x... .... x... ....', snare: '.... x... .... x...', hat: EIGHTHS },
        variation: { kick: 'x... .... x.x. ....' },
        fills: [
          { snare: '.... x... .... x.x.', hat: 'x.x. x.x. x.x. x...' },
          {
            snare: '.... x... x.x. ....',
            tomHigh: '.... .... .... x...',
            tomLow: '.... .... .... ..x.',
            hat: 'x.x. x.x. .... ....',
          },
        ],
        intro: COUNT_HATS,
        ending: LAST_HIT,
      },
    },
  },
]
