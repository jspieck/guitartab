import type { LibraryGroove } from '../format'
import { BACKBEAT, COUNT_HATS, EIGHTHS, LAST_HIT, LAST_HIT_3, QUARTERS, TWO_HITS } from './shared'

/** Pop, disco, funk, hip-hop, reggae and Latin. `pop-ballad`, `funk-scratch` and `bossa` are also the Jam's. */
export const DANCE_GROOVES: readonly LibraryGroove[] = [
  {
    id: 'pop-ballad',
    name: 'Pop ballad',
    genre: 'Pop',
    feel: 'straight',
    energy: 1,
    tempo: 72,
    about: 'Side stick and a soft hi-hat under picked chords',
    patterns: {
      '4/4': {
        main: { kick: 'x... ..x. x... ....', stick: '.... x... .... x...', hat: EIGHTHS },
        variation: { kick: 'x... .... x.x. ....' },
        fills: [
          { stick: '.... x... .... ....', snare: '.... .... .... g.xX', hat: 'x.x. x.x. x.x. ....' },
          {
            stick: '.... x... .... ....',
            snare: '.... .... x.xx ....',
            tomMid: '.... .... .... x.x.',
            floor: '.... .... .... ...X',
            hat: 'x.x. x.x. .... ....',
          },
        ],
        intro: { hat: EIGHTHS },
        ending: LAST_HIT,
      },
      '3/4': {
        main: { kick: 'x... .... ....', stick: '.... x... x...', hat: 'x.x. x.x. x.x.' },
        variation: { kick: 'x... .... ..x.' },
        fills: [
          { stick: '.... x... ....', snare: '.... .... x.xX', hat: 'x.x. x.x. ....' },
          { stick: '.', snare: '.... x.xx ....', tomMid: '.... .... x.x.', hat: 'x.x. .... ....' },
        ],
        intro: { hat: 'x.x. x.x. x.x.' },
        ending: LAST_HIT_3,
      },
      '6/8': {
        main: { kick: 'x..... ......', stick: '...... x.....', hat: 'x.x.x. x.x.x.' },
        variation: { kick: 'x..... ....x.' },
        fills: [
          { stick: '...... x.....', snare: '...... ..x.xX', hat: 'x.x.x. x.....' },
          { stick: '.', snare: '...... X.x...', tomMid: '...... ....x.', hat: 'x.x.x. ......' },
        ],
        intro: { hat: 'x.x.x. x.x.x.' },
        ending: { crash: 'X..... ......', kick: 'x..... ......' },
      },
    },
  },
  {
    id: 'pop-straight',
    name: 'Radio pop',
    genre: 'Pop',
    feel: 'straight',
    energy: 2,
    tempo: 110,
    about: 'Four kicks to the bar with a clap on the backbeat',
    patterns: {
      '4/4': {
        main: { kick: QUARTERS, snare: BACKBEAT, clap: '.... x... .... x...', hat: '..x. ..x. ..x. ..x.' },
        variation: { hat: '..x. ..x. ..x. .xx.' },
        fills: [
          { kick: 'x... x... x... ....', snare: '.... X... .... X.XX', hat: '..x. ..x. ..x. ....' },
          {
            snare: '.... X... x.xx XXXX',
            clap: '.... x... .... ....',
            hat: '..x. ..x. .... ....',
            kick: 'x... x... .... ....',
          },
        ],
        intro: { kick: QUARTERS },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'pop-sixteen',
    name: 'Light sixteenths',
    genre: 'Pop',
    feel: 'straight',
    energy: 2,
    tempo: 96,
    about: 'A light hand on the hi-hat and a kick that breathes',
    patterns: {
      '4/4': {
        main: { hat: 'xgxg xgxg xgxg xgxg', snare: BACKBEAT, kick: 'x... ..x. ..x. ....' },
        variation: { kick: 'x... ..xx ..x. ....' },
        fills: [
          { hat: 'xgxg xgxg xgxg ....', snare: '.... X... .... X.xX' },
          {
            hat: 'xgxg xgxg .... ....',
            snare: '.... X... Xxx. ....',
            tomHigh: '.... .... .... xx..',
            floor: '.... .... .... ..xX',
            kick: 'x... ..x. x... x...',
          },
        ],
        intro: { hat: 'xgxg xgxg xgxg xgxg' },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'disco-dance',
    name: 'Disco',
    genre: 'Disco',
    feel: 'straight',
    energy: 3,
    tempo: 118,
    about: 'Four on the floor, the hi-hat opens on every off-beat',
    patterns: {
      '4/4': {
        main: { kick: QUARTERS, snare: BACKBEAT, hat: 'x..x x..x x..x x..x', openHat: '..x. ..x. ..x. ..x.' },
        variation: { snare: '.... X... .... X..x', hat: 'x..x x..x x..x x...' },
        fills: [
          { hat: 'x..x x..x x..x ....', openHat: '..x. ..x. ..x. ....', snare: '.... X... .... XxXx' },
          {
            snare: '.... X... x.xx ....',
            hat: 'x.x. x.x. .... ....',
            openHat: '.',
            tomHigh: '.... .... .... xx..',
            floor: '.... .... .... ..XX',
          },
        ],
        intro: { kick: QUARTERS, openHat: '..x. ..x. ..x. ..x.' },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'disco-sixteen',
    name: 'Nu-disco',
    genre: 'Disco',
    feel: 'straight',
    energy: 2,
    tempo: 112,
    about: 'Claps, closed sixteenths with the off-beat in front',
    patterns: {
      '4/4': {
        main: { kick: QUARTERS, clap: '.... x... .... x...', hat: 'gxXx gxXx gxXx gxXx' },
        variation: { hat: 'gxXx gxXx gxXx gx..', openHat: '.... .... .... ..x.' },
        fills: [
          { hat: 'gxXx gxXx gxXx ....', snare: '.... .... .... x.xX' },
          {
            hat: 'gxXx gxXx .... ....',
            clap: '.... x... .... ....',
            snare: '.... .... xxxx ....',
            tomHigh: '.... .... .... XX..',
            tomLow: '.... .... .... ..XX',
          },
        ],
        intro: { kick: QUARTERS, clap: '.... x... .... x...' },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'funk-scratch',
    name: 'Scratch funk',
    genre: 'Funk',
    feel: 'straight',
    energy: 2,
    tempo: 100,
    about: 'Syncopated kick, ghost notes between the backbeats',
    patterns: {
      '4/4': {
        main: {
          kick: 'x..x .... ..x. .x..',
          snare: '.... X..g .g.. X..g',
          hat: 'x.x. x.x. x.x. x...',
          openHat: '.... .... .... ..x.',
        },
        variation: { kick: 'x..x ..x. ..x. ....', snare: '.g.. X..g .g.g X...' },
        fills: [
          { snare: '.... X..g .g.. XxxX', hat: 'x.x. x.x. x.x. ....', openHat: '.' },
          {
            snare: '.... X..g X.xX ....',
            hat: 'x.x. x.x. .... ....',
            openHat: '.',
            tomHigh: '.... .... .... Xx..',
            floor: '.... .... .... ..xX',
            kick: 'x..x .... .x.. x...',
          },
        ],
        intro: { snare: '.... .... .... X.xX', hat: 'x.x. x.x. x.x. ....', kick: '.... .... .... .x..' },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'funk-pocket',
    name: 'Deep pocket',
    genre: 'Funk',
    feel: 'straight',
    energy: 2,
    tempo: 104,
    about: 'A ghosted sixteenth in the hi-hat, laid right behind the bass',
    patterns: {
      '4/4': {
        main: { hat: 'x.xg x.x. x.xg x.x.', snare: '.... X..g .g.. X...', kick: 'x... ..x. x.x. ....' },
        variation: { kick: 'x.x. ..x. .xx. ....', snare: '.... X..g .g.. X..g' },
        fills: [
          { hat: 'x.xg x.x. x.xg x...', snare: '.... X..g .g.. X.xx' },
          {
            hat: 'x.xg x.x. .... ....',
            snare: '.... X..g xX.x ....',
            tomMid: '.... .... .... X.x.',
            floor: '.... .... .... .x.X',
            kick: 'x... ..x. ..x. x...',
          },
        ],
        intro: { hat: 'x.xg x.x. x.xg x.x.' },
        ending: TWO_HITS,
      },
    },
  },
  {
    id: 'funk-half',
    name: 'Half-time shuffle',
    genre: 'Funk',
    feel: 'half-time',
    energy: 2,
    tempo: 168,
    about: 'Ghosted triplets around one fat snare on three',
    patterns: {
      '4/4': {
        main: { hat: 'x.x x.x x.x x.x', snare: '.g. .g. Xg. .g.', kick: 'x.. ..x ... ..x' },
        variation: { kick: 'x.. ... ..x x..' },
        fills: [
          { hat: 'x.x x.x x.. ...', snare: '.g. .g. Xg. xxX' },
          {
            hat: 'x.x x.x ... ...',
            snare: '.g. .g. Xxx ...',
            tomHigh: '... ... ... Xx.',
            floor: '... ... ... ..X',
            kick: 'x.. ..x ... x..',
          },
        ],
        intro: { hat: 'x.x x.x x.x x.x' },
        ending: { crash: 'X.. ... ... ...', kick: 'x.. ... ... ...' },
      },
    },
  },
  {
    id: 'hiphop-boom-bap',
    name: 'Boom bap',
    genre: 'Hip-hop',
    feel: 'straight',
    energy: 2,
    tempo: 90,
    about: 'Dusty kick and snare with a late extra kick',
    patterns: {
      '4/4': {
        main: { hat: EIGHTHS, snare: BACKBEAT, kick: 'x..x .... ..x. ....' },
        variation: { kick: 'x..x ...x ..x. ....', snare: '.... X... .... X..g' },
        fills: [
          { snare: '.... X... .... X.Xx', hat: 'x.x. x.x. x.x. ....' },
          { snare: '.... X..x .xX. X.XX', hat: 'x.x. x.x. .... ....', kick: 'x..x .... x... .x..' },
        ],
        intro: COUNT_HATS,
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'hiphop-trap',
    name: 'Trap hats',
    genre: 'Hip-hop',
    feel: 'half-time',
    energy: 2,
    tempo: 140,
    about: 'Snare on three and hi-hat rolls in thirty-seconds',
    patterns: {
      '4/4': {
        main: {
          hat: 'x...x...x...x... x...x...x...xxxx',
          snare: '................ X...............',
          kick: 'x...........x... ........x.......',
        },
        variation: { hat: 'x...x...x.x.x... x...x.x.x...x...', kick: 'x.....x......... ....x...x.......' },
        fills: [
          {
            hat: 'x...x...x...x... x...x...xxxxxxxx',
            snare: '................ X...........X.X.',
          },
          {
            hat: 'x...x...x...x... x...............',
            snare: '................ X...x.x.x.x.XxXx',
            kick: 'x...........x... ........x...x...',
          },
        ],
        intro: { hat: 'x...x...x...x... x...x...x...xxxx' },
        ending: {
          kick: 'x............... ................',
          crash: 'X............... ................',
        },
      },
    },
  },
  {
    id: 'hiphop-lazy',
    name: 'Lazy swing',
    genre: 'Hip-hop',
    feel: 'shuffle',
    energy: 1,
    tempo: 84,
    about: 'Triplets behind the beat and a side stick',
    patterns: {
      '4/4': {
        main: { hat: 'x.x x.x x.x x.x', stick: '... x.. ... x..', kick: 'x.. ..x ..x ...' },
        variation: { kick: 'x.. ... x.x ...' },
        fills: [
          { hat: 'x.x x.x x.x ...', stick: '... x.. ... ...', snare: '... ... ... g.X' },
          {
            hat: 'x.x x.x ... ...',
            stick: '... x.. ... ...',
            snare: '... ... x.x g.X',
            kick: 'x.. ..x x.. ...',
          },
        ],
        intro: { hat: 'x.. x.. x.. x.x' },
        ending: { kick: 'x.. ... ... ...', hat: 'x.. ... ... ...' },
      },
    },
  },
  {
    id: 'reggae-one-drop',
    name: 'One drop',
    genre: 'Reggae',
    feel: 'half-time',
    energy: 1,
    tempo: 76,
    about: 'Nothing on one: kick and stick meet on the third beat',
    patterns: {
      '4/4': {
        main: { hat: 'x.xg x.x. x.xg x.x.', stick: '.... .... X... ....', kick: '.... .... X... ....' },
        variation: { openHat: '.... .... .... ..x.', hat: 'x.xg x.x. x.xg x...' },
        fills: [
          { stick: '.... .... X... ....', snare: '.... .... .... x.xX', hat: 'x.xg x.x. x.xg ....' },
          {
            stick: '.',
            snare: '.... .... X.xx ....',
            tomHigh: '.... .... .... x.x.',
            floor: '.... .... .... .x.X',
            hat: 'x.x. x.x. .... ....',
            kick: 'x... .... x... ....',
          },
        ],
        intro: { tomHigh: 'x.xx .... .... ....', floor: '.... x.X. .... ....' },
        ending: { kick: 'x... .... .... ....', stick: 'x... .... .... ....' },
      },
    },
  },
  {
    id: 'reggae-steppers',
    name: 'Steppers',
    genre: 'Reggae',
    feel: 'straight',
    energy: 2,
    tempo: 84,
    about: 'Four steady kicks, the snare stays on three',
    patterns: {
      '4/4': {
        main: { hat: EIGHTHS, snare: '.... .... X... ....', kick: QUARTERS },
        variation: { hat: 'x.xg x.x. x.xg x.x.', snare: '.... .... X... ...g' },
        fills: [
          { hat: 'x.x. x.x. x.x. ....', snare: '.... .... X... .xxX' },
          {
            hat: 'x.x. x.x. .... ....',
            snare: '.... .... X.x. ....',
            tomHigh: '.... .... .x.x ....',
            floor: '.... .... .... X.xX',
          },
        ],
        intro: { snare: 'x.xx .... .... ....', tomMid: '.... x.x. X... ....' },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'bossa',
    name: 'Bossa nova',
    genre: 'Latin',
    feel: 'straight',
    energy: 1,
    tempo: 128,
    about: 'Side-stick clave over a heartbeat kick',
    patterns: {
      '4/4': {
        main: { kick: 'x..x x..x x..x x..x', stick: 'x..x ..x. ..x. .x..', hat: EIGHTHS },
        variation: { stick: '..x. .x.. x..x ..x.' },
        fills: [
          { stick: 'x..x ..x. ..x. ....', snare: '.... .... .... g.xx' },
          {
            stick: 'x..x ..x. .... ....',
            snare: '.... .... x.xx ....',
            tomHigh: '.... .... .... x.x.',
            hat: 'x.x. x.x. .... ....',
          },
        ],
        intro: { hat: EIGHTHS, kick: 'x..x x..x x..x x..x' },
        ending: { kick: 'x... .... .... ....', stick: 'x... .... .... ....' },
      },
    },
  },
  {
    id: 'latin-rumba',
    name: 'Box and claps',
    genre: 'Latin',
    feel: 'straight',
    energy: 2,
    tempo: 112,
    about: 'A cajón pattern with hand claps, for nylon strings',
    patterns: {
      '4/4': {
        main: { kick: 'x..x .... x... ....', stick: '.... x..x .x.. x...', clap: '..x. ..x. ..x. ..x.' },
        variation: { kick: 'x..x .... x..x ....', clap: '..x. ..x. ..x. ..xx' },
        fills: [
          { stick: '.... x..x .x.. xxxx', clap: '..x. ..x. ..x. ....' },
          {
            stick: '.... x... .... ....',
            clap: '.',
            floor: '.... .... xxxx XxXx',
            kick: 'x..x .... .... ....',
          },
        ],
        intro: { clap: '..x. ..x. ..x. ..x.' },
        ending: { kick: 'X... .... .... ....', clap: 'X... .... .... ....' },
      },
    },
  },
  {
    id: 'latin-samba',
    name: 'Samba',
    genre: 'Latin',
    feel: 'double-time',
    energy: 3,
    tempo: 104,
    about: 'Shaker sixteenths and a rolling snare over the surdo',
    patterns: {
      '4/4': {
        main: { shaker: 'XxxX XxxX XxxX XxxX', kick: 'x..x x..x x..x x..x', snare: 'X.gX .g.X .gX. gX.g' },
        variation: { snare: '.gX. gX.g X.gX .g.X' },
        fills: [
          { snare: 'X.gX .g.X .gX. XxXx' },
          { snare: 'X.gX .g.X xxxx ....', tomHigh: '.... .... .... XxX.', floor: '.... .... .... ...X' },
        ],
        intro: { shaker: 'XxxX XxxX XxxX XxxX' },
        ending: { kick: 'x... .... .... ....', snare: 'X... .... .... ....' },
      },
    },
  },
]
