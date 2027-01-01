import type { LibraryGroove } from '../format'
import { BACKBEAT, EIGHTHS, LAST_HIT, QUARTERS, SIXTEENTHS, TWO_HITS } from './shared'

/** Metal and metalcore. `metal-double-kick` is also the Jam's Metal style. */
export const HEAVY_GROOVES: readonly LibraryGroove[] = [
  {
    id: 'metal-double-kick',
    name: 'Double kick',
    genre: 'Metal',
    feel: 'straight',
    energy: 3,
    tempo: 140,
    about: 'Sixteenths on two kick drums, galloping in every second bar',
    patterns: {
      '4/4': {
        main: { kick: SIXTEENTHS, snare: '.... x... .... x...', ride: QUARTERS },
        // the double kick gallops with the guitar in between
        variation: { kick: 'x.xx x.xx x.xx x...', crash: '.... .... .... x...', ride: 'x... x... x... ....' },
        fills: [
          { ride: 'x... x... x... ....', snare: '.... x... .... XXXX' },
          {
            ride: '.',
            snare: 'XxxX .... .... XX..',
            tomHigh: '.... XxxX .... ....',
            tomLow: '.... .... XxxX ....',
            floor: '.... .... .... ..XX',
            kick: QUARTERS,
          },
        ],
        intro: { snare: '.... .... xxxx XXXX', hat: 'x... x... .... ....', kick: '.... .... x... x...' },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'metal-thrash',
    name: 'Thrash gallop',
    genre: 'Metal',
    feel: 'straight',
    energy: 3,
    tempo: 160,
    about: 'The kick gallops with the palm-muted guitars',
    patterns: {
      '4/4': {
        main: { hat: EIGHTHS, snare: BACKBEAT, kick: 'x.xx x.xx x.xx x.xx' },
        variation: { kick: 'x.xx x.xx x.xx xxxx' },
        fills: [
          { hat: 'x.x. x.x. x.x. ....', snare: '.... X... .... XxXX' },
          {
            hat: '.',
            snare: 'XXxx .... XXxx ....',
            tomHigh: '.... XXxx .... ....',
            floor: '.... .... .... XXXX',
            kick: QUARTERS,
          },
        ],
        intro: { hat: QUARTERS, kick: '.... .... x.xx x.xx' },
        ending: TWO_HITS,
      },
    },
  },
  {
    id: 'metal-skank',
    name: 'Thrash skank',
    genre: 'Metal',
    feel: 'double-time',
    energy: 3,
    tempo: 176,
    about: 'Snare on every off-beat eighth: twice as fast at the same tempo',
    patterns: {
      '4/4': {
        main: { hat: QUARTERS, kick: QUARTERS, snare: '..X. ..X. ..X. ..X.' },
        variation: { kick: 'x... x... x... x..x' },
        fills: [
          { hat: 'x... x... x... ....', snare: '..X. ..X. ..X. XXXX' },
          {
            hat: 'x... x... .... ....',
            snare: '..X. ..X. XxXx ....',
            tomHigh: '.... .... .... XX..',
            floor: '.... .... .... ..XX',
          },
        ],
        intro: { snare: 'x... x... xxxx XXXX', kick: QUARTERS },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'metal-blast',
    name: 'Blast beat',
    genre: 'Metal',
    feel: 'double-time',
    energy: 3,
    tempo: 180,
    about: 'Kick and snare trade sixteenths under the ride',
    patterns: {
      '4/4': {
        main: { ride: EIGHTHS, kick: EIGHTHS, snare: '.x.x .x.x .x.x .x.x' },
        variation: { ride: '.', china: 'x... x... x... x...' },
        fills: [
          { ride: 'x.x. x.x. x.x. ....', snare: '.x.x .x.x .x.x XXXX', kick: 'x.x. x.x. x.x. x...' },
          {
            ride: '.',
            snare: 'XXXX .... XXXX ....',
            tomHigh: '.... XXXX .... ....',
            floor: '.... .... .... XXXX',
            kick: SIXTEENTHS,
          },
        ],
        intro: { china: QUARTERS, kick: SIXTEENTHS },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'metal-doom',
    name: 'Doom crawl',
    genre: 'Metal',
    feel: 'half-time',
    energy: 2,
    tempo: 72,
    about: 'Open hats in quarters, heavy and slow',
    patterns: {
      '4/4': {
        main: { openHat: QUARTERS, snare: '.... X... .... X..g', kick: 'x..x .... x.x. ..x.' },
        variation: { kick: 'x..x ..x. x... ..xx', snare: '.... X... .... X...' },
        fills: [
          { openHat: 'x... x... x... ....', snare: '.... X... .... X.xX' },
          {
            openHat: '.',
            snare: 'X.xX .... X.xx ....',
            tomHigh: '.... X.xX .... ....',
            floor: '.... .... .... XXXX',
            kick: QUARTERS,
          },
        ],
        intro: { openHat: QUARTERS, kick: 'x... .... .... ....' },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'metalcore-punch',
    name: 'Metalcore verse',
    genre: 'Metalcore',
    feel: 'straight',
    energy: 3,
    tempo: 152,
    about: 'Kicks in groups of three against a straight backbeat',
    patterns: {
      '4/4': {
        main: { hat: EIGHTHS, snare: BACKBEAT, kick: 'xxx. xxx. xxx. x...' },
        variation: { kick: 'xxx. xxx. x.xx xxxx' },
        fills: [
          { hat: 'x.x. x.x. x.x. ....', snare: '.... X... .... XxXX' },
          {
            hat: '.',
            snare: 'XxxX .... xx.. XX..',
            tomHigh: '.... XxxX .... ....',
            floor: '.... .... ..xx ..XX',
            kick: QUARTERS,
          },
        ],
        intro: { snare: '.... .... xxxx XXXX', china: 'x... x... .... ....', kick: 'x... x... x... x...' },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'metalcore-chorus',
    name: 'Metalcore chorus',
    genre: 'Metalcore',
    feel: 'straight',
    energy: 3,
    tempo: 150,
    about: 'Ride quarters over bursts of double kick',
    patterns: {
      '4/4': {
        main: { ride: QUARTERS, snare: BACKBEAT, kick: 'x..x ..x. x..x xxxx' },
        variation: { kick: 'x..x ..xx x.xx ..x.' },
        fills: [
          { ride: 'x... x... x... ....', snare: '.... X... .... XXXX' },
          {
            ride: '.',
            snare: 'XXXX .... XX.. XX..',
            tomHigh: '.... XXXX .... ....',
            floor: '.... .... ..XX ..XX',
            kick: QUARTERS,
          },
        ],
        intro: { snare: 'x.x. x.x. xxxx XXXX', kick: QUARTERS },
        ending: TWO_HITS,
      },
    },
  },
  {
    id: 'metalcore-breakdown',
    name: 'Breakdown',
    genre: 'Metalcore',
    feel: 'half-time',
    energy: 3,
    tempo: 140,
    about: 'China quarters, a snare on three, kicks where the guitars chug',
    patterns: {
      '4/4': {
        main: { china: 'X... x... x... x...', snare: '.... .... X... ....', kick: 'x... xx.. x... x...' },
        variation: { kick: 'x..x .xx. x... ..xx' },
        fills: [
          { china: 'X... x... x... ....', snare: '.... .... X... .XXX' },
          {
            china: 'X... .... .... ....',
            snare: '.... .... X.xx ....',
            floor: '.... .... .... XxXX',
            kick: 'x... xx.. xx.x x...',
          },
        ],
        intro: { china: 'X... .... .... ....', kick: 'x... .... ..xx xxxx' },
        ending: LAST_HIT,
      },
    },
  },
  {
    id: 'metalcore-djent',
    name: 'Polymetric half-time',
    genre: 'Metalcore',
    feel: 'half-time',
    energy: 3,
    tempo: 120,
    about: 'The kick shifts in threes under steady quarters',
    patterns: {
      '4/4': {
        main: { hat: QUARTERS, snare: '.... .... X... ....', kick: 'x.xx .xx. xx.x x...' },
        variation: { kick: 'xx.x x.xx .xx. ....', snare: '.... .... X... ..g.' },
        fills: [
          { hat: 'x... x... x... ....', snare: '.... .... X... .xXX' },
          {
            hat: '.',
            snare: 'X..x ..x. .... XX..',
            tomHigh: '.... x..x .... ....',
            floor: '.... .... x.xx ..XX',
            kick: '.xx. .x.. .x.. x...',
          },
        ],
        intro: { hat: QUARTERS, kick: 'x.xx .xx. .... ....' },
        ending: LAST_HIT,
      },
    },
  },
]
