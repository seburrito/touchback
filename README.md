# Touchback

Your fantasy football season as a tap-through story. Enter your Sleeper username, pick a finished league and relive your biggest games, bench blunders, waiver steals and playoff (or toilet-bowl) run, ending with the league awards.

**Status:** stages 1 to 4 of version 1 are done: data and stats, the story engine and screen frame, the Core chapters with their layouts and interactions (crate, card pack, bracket reveal, compare, carousels), and the look and motion (Prime time: a night-game TV broadcast, one color per chapter, broadcast wipes between chapters, screens that build up like TV graphics and numbers that count up like a scoreboard). Music, highlight clips and stadium videos come next. The full plan is in [PLAN.md](PLAN.md); reference screenshots of Spotify Wrapped 2026 (look at the images, not just the descriptions) are in [img/spotify-wrapped-example](img/spotify-wrapped-example).

Uses public data from the Sleeper API. Not affiliated with Sleeper, Spotify or the NFL.

## Running it

Needs Node 22 or newer; there are no dependencies to install.

```bash
npm run serve
```

Serves the app at http://localhost:8080 (`-- --port 9000` for another port). Enter a Sleeper username and pick a finished league. A story can be linked directly: `?user=seborrito&league=1215332909943107584`, and `&chapter=bench` jumps to a chapter. Finished leagues are kept in the browser's Cache Storage after the first load.

Screens wait for you: tap the right or left half, swipe, or use the arrow keys or Space. A tap during an animation moves on at once; with the system's reduced-motion setting, screens appear in their end state. Some screens use the input first: the bracket reveals one round per tap, the card pack opens, and the arrow keys browse the draft crate, the roster pages and the carousels. Escape closes a sheet. Music isn't wired up yet, so the top bar shows each chapter's planned track, dimmed.

The end screen's "Send it to your league" shares a link with just the league (`?league=1215332909943107584`): whoever opens it enters their own Sleeper username and their story starts.

```bash
npm run stats -- --user seborrito --league 1215332909943107584
```

Prints one manager's numbers chapter by chapter, checks the bracket reading behind the final standings and, for the PLAN.md example, compares every example value. Add `--json` for the raw Wrap object. Sleeper responses are cached in `.cache/` (a finished season never changes); add `--refresh` to fetch again.

```bash
npm test
```

Tests the stats and the story engine. Two tests load the PLAN.md league from Sleeper (cached in `.cache/`) and are skipped offline.

```bash
npm run build:nfl -- --season 2025
```

Rebuilds the static NFL files in `data/` (players list and weekly stats) from Sleeper and adds the season to `data/seasons.json`, which unlocks it on the start screen. Run it once per season.

Behind an HTTPS proxy, Node's built-in fetch needs `NODE_USE_ENV_PROXY=1`.

## Layout

- `src/data/` Sleeper client and the static NFL data
- `src/stats/` the stats step: `season.js` builds the season model (lineups, games, brackets, who got which player how), `team.js` and `league.js` analyze every team, `wrap.js` turns that into one manager's chapters
- `src/story/` the story: `story.json` holds every chapter's screens and copy, `engine.js` turns it and one Wrap into the list of screens. How to write it: [src/story/README.md](src/story/README.md)
- `src/app/` the browser app: `main.js` routes between the start screen (`start.js`), loading (`load.js`) and the story player (`player.js`: progress bar, gestures, sheets); `screens.js` renders each screen type, `share.js` draws the 9:16 share image, `app.css` holds the look (color tokens, chapter colors, the broadcast background, every screen type and its entrance), `motion.js` the wipe between chapters and the counters
- `assets/fonts/` Barlow and Barlow Condensed, self-hosted (SIL Open Font License)
- `src/format.js` number formats
- `index.html` the page
- `scripts/` the NFL data builder, the stats printer and a small static server
- `data/` the static NFL files and the list of seasons they cover
- `test/` Node tests
