# MetWith

A voice-driven web app (PWA) for recording people you meet. Plain HTML, CSS and
JavaScript: no build step, no dependencies, no server. `MetWith.md` is the user guide.

## Working with me
- I'm learning Claude Code by doing. Explain what you did and why in plain English.

## Where things are
- `index.html`: screens and buttons
- `js/app.js`: all the logic (voice, storage, search, export/import)
- `css/styles.css`: appearance
- `sw.js`: offline copy of the app. Add any new file the app needs to its `ASSETS` list.
- `README.md`: my GitHub profile page, not the app's documentation

## Rules for changes
- Records exist only in the browser's `localStorage`, under `metwith.records.v1`.
  Never change that key or the record format in a way that loses existing records.
- Pass anything the user typed or said through `esc()` before putting it in `innerHTML`.
- Keep the app usable by typing when voice isn't supported.

## Running and testing
- Run: `python3 -m http.server 8000`, then open `http://localhost:8000`
- There is no test suite. Check changes in a real browser at phone size, with
  simulated speech for voice features, and say what still needs testing on a phone.
