# SereneTab

A guitar tab editor and player that runs in the browser. Write tabs with the keyboard or a touch
pad, hear them played back with SoundFont instruments, and read them as tab or standard
notation.

It opens Guitar Pro 3–8, MusicXML and MIDI files, and saves its own `.gt` format. It exports
GP5, GPX, MusicXML, MIDI, WAV/Opus audio, PDF and SVG.

![The editor: a four-track song as tab with standard notation](public/site/editor.jpg)

| Practice tools | Phone layout |
| --- | --- |
| ![A loop with the speed trainer options](public/site/practice.jpg) | ![The phone layout with the touch note pad](public/site/phone.jpg) |

## What it does

- Tab editing with multiple tracks and two voices per track, plus undo for every edit.
- Effects: bends, slides, hammer-ons, vibrato, harmonics, tremolo bar, grace notes, ties,
  tuplets.
- Bar structure: time and key signatures, repeats, voltas, D.C./D.S./Coda, lyrics, chord
  diagrams.
- Standard notation drawn under the tab (VexFlow), and a score view with several tracks at
  once.
- Playback for guitar, bass, piano and drums, with a mixer, per-track EQ, compressor and amp
  simulation.
- Practice tools: loops, a speed trainer, count-in, metronome, tuner, a fretboard/keyboard dock,
  and play-along scoring from the microphone or a MIDI device.
- Backing tracks generated from a chord progression.
- A phone layout with a touch note pad.
- Light and dark mode.

## Running it locally

You need Node.js 20 or newer.

```bash
npm install
npm run dev:local        # http://127.0.0.1:4173
```

The instrument samples (GeneralUser GS SoundFont) are not in the repository. Without them the
app loads but stays silent. You can put the files into `public/audio/` (see
`public/audio/README.txt`), or generate a small stand-in:

```bash
node scripts/make-test-soundfont.mjs
```

## Checks

```bash
npm run verify           # typecheck, lint, unit tests, build, bundle size budgets
npx playwright test      # end-to-end tests, desktop and phone
npm run test:smoke       # the production build in Chromium, Firefox and WebKit (build first)
```

CI runs only the fast checks. Run the Playwright suites before pushing to `main`, because every
push deploys.

## Deploying

A push to `main` builds the app on GitHub and publishes it to the `deploy` (production) and
`deploy-staging` branches. Plesk pulls them from there. The hosting setup is described in
`../DEPLOYMENT.md`, and the backend in `server/README.md`.

## Further reading

- `ARCHITECTURE.md`: how the code is organised (rendering, editing, playback, file formats).
- `HANDOVER.md`: what was built, how it was verified, and what is still open.
- `CHANGELOG.md`: user-facing release notes (also shown in the app).

## Licence

MIT, see [LICENSE](LICENSE). Third-party code and sample credits are in
`THIRD_PARTY_NOTICES.md` and `public/examples/CREDITS.md`.
