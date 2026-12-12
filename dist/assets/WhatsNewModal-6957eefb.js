import{B as y}from"./dialog-shell-a71206ba.js";import{fr as f,ee as b,L as _,fs as k}from"./editor-core-7bc33e9f.js";import{d as p,e as t,z as v,A as u,y as x,g as n,f as o,F as d,v as h,u as a,l as T,x as m,U as w}from"./vendor-5414b4d5.js";import{a as A}from"./framework-76366aa9.js";import"./focusable-12131836.js";import"./shortcuts-2785e7cc.js";import"./serialization-20433395.js";const W=`# Changelog

What changed for people who use SereneTab, newest first. The app shows the newest entry once
after an update (File → What's new). Write for players, not developers: one line per change,
\`##\` headings, \`-\` points; \`**bold**\` and \`\` \`code\` \`\` work inside a line. The heading is what
"seen" remembers, so give every release a new one.

## December 2026: arranged for your hands

- **Another tuning, same sound:** switch a part to drop D, half a step down, open G, DADGAD or a capo (⋯ track menu → Arrange for my hands…), or change its strings in the track settings with "Keep the sound" on, and the notes move to the frets and strings that keep every pitch, chosen to be easy to play.
- **Same sound, other position:** move the selection or the whole part up the neck (say, a riff to 7th position) or to the easiest place to play it.
- **Easy version:** adds a simpler copy of a part as a new track: the bass note and the top note of each chord, rhythms rounded to eighths or quarters, fast fills left out. The original stays as it was.
- **The song in another key:** move every part up or down to fit your voice, with a capo suggestion that keeps the open chord shapes. Chord names and diagrams follow.

## December 2026: the app listens

- **Play along and get scored:** play with your guitar into the microphone, or with a MIDI guitar or keyboard, and every note on the tab turns green (on time), amber (early or late, with how many milliseconds) or red (wrong or missed), with a score for each pass and section. In the practice options, or the ⋯ menu on phones. Works for piano and keys parts too.
- **Wait for me:** the tab waits on each beat until you play its notes, the classic way to learn a new riff.
- **A speed trainer that listens:** it speeds up only after a pass that reached your target, and slows down after two that didn't.

## December 2026: a band to jam with

- **Jam:** pick a key and click its chords, or type a progression (\`Am F C G\`, or bars like \`| C G | Am | F |\`) with chord suggestions as you type; pick a style (rock, pop ballad, shuffle, funk, bossa nova, metal or a 12-bar blues) and a tempo, and drums, bass, guitar and keys play it round and round. They are normal tracks: change any note, mute one and play it yourself, or add the band to the song you are writing. Under File → Example songs → Jam, or the ⋯ menu on phones.

## November 2026: SereneTab is online

SereneTab is now a public website. Everything still runs in your browser: no account, no
cookies, and your songs stay on your device.

- **Sound in seconds:** the instruments now load piece by piece, the ones your song needs first, instead of one 32 MB download before the first note.
- **Fretboard or keyboard under the tab** (practice options): see where your fingers go now and on the next beats.
- **Loop handles:** drag the A and B flags on the tab to move the loop's start and end, or type the bars in the practice options. With the speed trainer, each section starts slow and remembers how far it got.
- **On phones**, the ⋯ menu has the practice options, the tuner and Print.
- **Export audio** (File menu): the song or the loop as WAV or Opus, with metronome and count-in if you like: a backing track to play along with.
- **Getting started guide** with the full shortcut list, in the File menu.
- **What's new** (this window) tells you once after an update what changed.
- **Example songs:** classical guitar pieces to listen to and play along with, under File → Example songs.
- **Score view** shows several tracks under each other; **two voices** per track, the second in its own colour.
- **Drum tracks** with drum letters on the keyboard and a step grid.
- **Lyrics** under the tab (Shift+L), read from and saved to Guitar Pro and MusicXML.
- **Practice:** loop a selection or a marked section, slow it down, and let the speed trainer bring it up to tempo; speed and loop are remembered per song.
- **About, credits and legal** under File, with the licences of the sounds and libraries.
`,D={class:"modal-stack whats-new"},S={class:"whats-new__entries",tabindex:"0",role:"region","aria-label":"Changes"},F={class:"whats-new__title"},E={class:"whats-new__items"},G={class:"whats-new__links"},N=["href"],B=p({__name:"WhatsNewModal",setup(C){const g=f(W).slice(0,5),l=p({props:{text:{type:String,required:!0}},setup(c){return()=>k(c.text).map(e=>e.strong?w("strong",e.text):e.code?w("code",e.text):e.text)}});return(c,e)=>(t(),v(y,{"modal-id":a(_).WHATS_NEW.id},{title:u(()=>[...e[0]||(e[0]=[x("What's new",-1)])]),default:u(()=>[n("div",D,[n("div",S,[(t(!0),o(d,null,h(a(g),s=>(t(),o("section",{key:s.title,class:"whats-new__entry"},[n("h3",F,T(s.title),1),(t(!0),o(d,null,h(s.intro,(r,i)=>(t(),o("p",{key:i,class:"modal-body-text"},[m(a(l),{text:r},null,8,["text"])]))),128)),n("ul",E,[(t(!0),o(d,null,h(s.items,(r,i)=>(t(),o("li",{key:i},[m(a(l),{text:r},null,8,["text"])]))),128))])]))),128))]),n("p",G,[n("a",{href:a(b),target:"_blank",rel:"noopener"},"Getting started guide",8,N)])])]),_:1},8,["modal-id"]))}});const q=A(B,[["__scopeId","data-v-53be88aa"]]);export{q as default};
