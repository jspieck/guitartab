import{B as y}from"./dialog-shell-1aff77c4.js";import{fS as f,eH as b,N as k,fT as v}from"./editor-core-fcba3c33.js";import{d as p,e as t,y as _,C as u,v as x,g as o,f as n,F as h,q as d,u as a,l as S,x as w,V as g}from"./vendor-bc687987.js";import{a as T}from"./framework-63849dcb.js";import"./focusable-12131836.js";import"./shortcuts-3e49bedb.js";import"./serialization-20433395.js";const D=`# Changelog

What changed for people who use SereneTab, newest first. The app shows the newest entry once
after an update (File → What's new). Write for players, not developers: one line per change,
\`##\` headings, \`-\` points; \`**bold**\` and \`\` \`code\` \`\` work inside a line. The heading is what
"seen" remembers, so give every release a new one.

## December 2026: song sheets for strummers

- **Song sheets:** File → **Song sheet** shows the song as lyrics with chords above them and chord diagrams on top. Transpose it, put on a capo (or let "Easiest" pick the capo with the simplest shapes), make the text bigger, let it scroll by itself while you play, print it or save it as a PDF.
- **Paste a chord sheet:** paste chords-over-lyrics text or ChordPro into the song sheet's second tab and open it as a song: strummed chords with the words under the tab, ready to play along. ChordPro files (\`.cho\`) and plain text files open from File → Open too.
- **Save as ChordPro:** Save as → **ChordPro (.cho)** for chord sheet apps.

## December 2026: works offline

- **Works offline:** after one visit SereneTab opens and plays without an internet connection, instruments included. The footer says "Offline ready" once it's stored. In Chrome and Edge you can install it as an app (the install icon in the address bar), and the installed app opens Guitar Pro, MusicXML, MIDI and \`.gt\` files from your computer.
- **Send a song as a link, no account needed:** Save as → **Link** (or File → Copy link to this song) puts the whole song into a link. Whoever opens it sees the song read-only and can make their own copy; nothing is uploaded.
- **Two tabs, one song:** if a song is already being edited in another tab, the second tab shows it read-only, so the two can't overwrite each other's changes. "Edit here" moves the editing over, with the latest changes.
- **Your drafts are safer:** SereneTab asks the browser to keep its storage, warns you in a private window (where drafts vanish when it closes), and Recover drafts can download all drafts at once as a zip.

## December 2026: play along with a recording

- **Play along with a recording:** Practice options → **Play along with a recording…** loads an MP3, WAV, Ogg, FLAC or M4A of the song. Line up its bars once (tap along on the beats, or drag bar lines on the waveform), and the recording plays with the tab: it sets the tempo, follows your loops and slows down without changing pitch. Mix it with the song's own tracks or play it alone. The file stays in your browser; nothing is uploaded, and the song remembers it.

## December 2026: lesson videos

- **Export a video:** Save as → **Video…** turns the song (or just the loop) into an MP4 or WebM: the tab scrolling with the playhead, the fretboard showing what to play and what comes next, and the sound. Landscape for YouTube or portrait for phones, with an optional title card and a small "Made with SereneTab" you can switch off. It's made in your browser; nothing is uploaded.

## December 2026: SereneTab 1.0

SereneTab is out of its test phase. Thanks to everyone who tried it early and sent feedback.

- **Version 1.0:** writing tabs, playback, the practice tools, the jam, arranging and your library with share links are all part of it. The version number is at the bottom of the page.
- **One name:** example songs, jams and exported files (MusicXML, Opus, \`.gt\`) now say SereneTab.

## December 2026: share a song with a link

- **Share links:** in My library, "Share…" makes a short link to a song, optionally opening at your loop and practice speed. Anyone with the link can listen and play along; the link shows your newest version, can expire, and you can turn it off any time.
- **Looks good in chats:** a shared link shows the song's title and a picture of its first row in WhatsApp, Discord and forums.
- **Save a copy:** signed-in visitors can save a shared song to their own library. Every shared page has a "Report" link.

## December 2026: help with writing

- **Scales on the neck:** the fretboard under the tab and the guitar window can show the key's scale, its pentatonic or blues scale, or the notes of the chord at the cursor, with the root marked. It follows the song while it plays, so you see what fits when you jam. Click a dot to put that note into the tab.
- **Harmonize:** select a melody (or take the whole part) and add a second voice a third, sixth or octave above or below, in the key, into voice 2 or as a new track (⋯ track menu or right-click → Harmony and bass line…).
- **Bass line from the chords:** a new bass track that follows the chord names of your song: roots, root and fifth, or a walking line.
- **What comes next:** the chord window and the jam suggest the chords that commonly follow the last one in the key.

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
`,M={class:"modal-stack whats-new"},W={class:"whats-new__entries",tabindex:"0",role:"region","aria-label":"Changes"},A={class:"whats-new__title"},C={class:"whats-new__items"},P={class:"whats-new__links"},F=["href"],E=p({__name:"WhatsNewModal",setup(L){const m=f(D).slice(0,5),l=p({props:{text:{type:String,required:!0}},setup(c){return()=>v(c.text).map(e=>e.strong?g("strong",e.text):e.code?g("code",e.text):e.text)}});return(c,e)=>(t(),_(y,{"modal-id":a(k).WHATS_NEW.id},{title:u(()=>[...e[0]||(e[0]=[x("What's new",-1)])]),default:u(()=>[o("div",M,[o("div",W,[(t(!0),n(h,null,d(a(m),s=>(t(),n("section",{key:s.title,class:"whats-new__entry"},[o("h3",A,S(s.title),1),(t(!0),n(h,null,d(s.intro,(r,i)=>(t(),n("p",{key:i,class:"modal-body-text"},[w(a(l),{text:r},null,8,["text"])]))),128)),o("ul",C,[(t(!0),n(h,null,d(s.items,(r,i)=>(t(),n("li",{key:i},[w(a(l),{text:r},null,8,["text"])]))),128))])]))),128))]),o("p",P,[o("a",{href:a(b),target:"_blank",rel:"noopener"},"Getting started guide",8,F)])])]),_:1},8,["modal-id"]))}});const H=T(E,[["__scopeId","data-v-53be88aa"]]);export{H as default};
