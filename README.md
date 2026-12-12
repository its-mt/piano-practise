# Pianosaur

Free sight-reading practice for piano, in the browser. Flip a flashcard, play the
note on a real piano, and the app hears it through the microphone.

- **Site:** https://pianosaur.app (the app is at `/play/`)
- **Key mode:** learn the notes (treble, bass, ledger lines, sharps and flats).
- **Timing mode:** learn note lengths with a metronome, and short rhythm patterns.
- **Songs mode:** play traditional melodies while a dinosaur escapes a volcano.

Progress is saved in the browser (local storage). It does not move between
devices. The sound is analyzed in the browser and is never uploaded. Results
depend on the microphone and the piano.

## Folders

| Path | Content |
| --- | --- |
| `index.html`, `site.css` | The marketing site |
| `play/` | The app. It has no dependencies and no build step. |
| `test/` | Unit tests |
| `tools/` | Developer tools |

## Run it

```bash
npm start     # serves the folder on http://localhost:5173 (the app is at /play/)
npm test      # runs the unit tests
```

## Not affiliated

Pianosaur is an independent project. It is not connected to, or endorsed by, any
publisher, teaching method, or Music Mind Games. The songs are traditional tunes
in the public domain, written new for this app.

## License

MIT. See `LICENSE`.
