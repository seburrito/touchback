# Touchback

Your fantasy football season as a tap-through story. Enter your Sleeper username, pick a finished league and relive your biggest games, bench blunders, waiver steals and playoff (or toilet-bowl) run, ending with the league awards.

**Status:** all five stages of version 1 are done: data and stats, the story engine and screen frame, the Core chapters with their layouts and interactions (crate, card pack, bracket reveal, compare, carousels), the look and motion (Prime time: a night-game TV broadcast, one color per chapter, broadcast wipes between chapters, screens that build up like TV graphics and numbers that count up like a scoreboard), and sound and video: a song per chapter through Spotify's player, sound effects, highlight clips of your players and chapter 18, "Your stadium", a looping video you can look around in. The full plan is in [PLAN.md](PLAN.md); reference screenshots of Spotify Wrapped 2026 (look at the images, not just the descriptions) are in [img/spotify-wrapped-example](img/spotify-wrapped-example).

Uses public data from the Sleeper API. Not affiliated with Sleeper, Spotify or the NFL.

## Running it

Needs Node 22 or newer; there are no dependencies to install.

```bash
npm run serve
```

Serves the app at http://localhost:8080 (`-- --port 9000` for another port). Enter a Sleeper username and pick a finished league. A story can be linked directly: `?user=seborrito&league=1215332909943107584`, and `&chapter=bench` jumps to a chapter. Finished leagues are kept in the browser's Cache Storage after the first load.

Screens wait for you: tap the right or left half, swipe, or use the arrow keys or Space. A tap during an animation moves on at once; with the system's reduced-motion setting, screens appear in their end state. Some screens use the input first: the bracket reveals one round per tap, the card pack opens, and the arrow keys browse the draft crate, the roster pages and the carousels. Escape closes a sheet. On the stadium screen, drag sideways (or tilt the phone) to look around.

Sound starts with the first tap. Each chapter's song plays through Spotify's embedded player: 30-second previews, or full songs for readers logged in to Spotify in that browser. The top bar names the song; tap it to open the player (some phones want one tap on its own play button first), and the speaker button or `m` mutes everything. Sound effects (a whistle, a crowd roar, a helmet hit, a card pack's rustle) are made in the browser. Wherever one player is the subject, his highlight clip plays muted from YouTube in place of his picture; the picture stays if the clip doesn't play.

The end screen's "Send it to your league" shares a link with just the league (`?league=1215332909943107584`): whoever opens it enters their own Sleeper username and their story starts.

```bash
npm run stats -- --user seborrito --league 1215332909943107584
```

Prints one manager's numbers chapter by chapter, checks the bracket reading behind the final standings and, for the PLAN.md example, compares every example value. Add `--json` for the raw Wrap object. Sleeper responses are cached in `.cache/` (a finished season never changes); add `--refresh` to fetch again.

```bash
npm test
```

Tests the stats, the story engine, the motion helpers and the highlight finder's ranking. The league tests load the PLAN.md league from Sleeper (cached in `.cache/`) and are skipped offline.

```bash
npm run build:nfl -- --season 2025
```

Rebuilds the static NFL files in `data/` (players list and weekly stats) from Sleeper and adds the season to `data/seasons.json`, which unlocks it on the start screen. Run it once per season.

```bash
node scripts/find-highlights.mjs
```

Finds a highlight clip on YouTube for every player who gets one in the league's stories and saves the picks to `data/highlights.json` for review. The clips come from the current NFL season (`--season` overrides it), whichever season the league wraps, and YouTube Shorts come first: vertical clips under a minute fill the phone-shaped screen. Needs a YouTube Data API key in `YOUTUBE_API_KEY` (in the environment or in `.env`, which git ignores; in a cloud environment that holds the key as a network secret for `www.googleapis.com`, any placeholder will do). The NFL blocks most of its footage from playing on other websites, fan uploads included, so it looks at 50 results per player and checks each pick on YouTube's embed page first. It never takes video-game footage, talk shows, career reels or a clip of the player on the wrong end of a play, and leaves a player without a clip (the animated card stays) when nothing is good enough. Fan uploads are marked `"source": "fan"`, and `--official-only` skips them. `--swap 6794,11564` turns down those players' picks for good and searches again. The free quota covers about 90 searches a day; run it again the next day and it picks up where it stopped.

```bash
node scripts/review-highlights.mjs
```

Builds a review page for those picks in `.cache/review/index.html`: a tile per clip with its thumbnail, the screens and managers that play it, a link to watch it on YouTube, Keep and Swap buttons, and a swap list to copy that ends with the `--swap` command. It's one self-contained file, so it can be opened locally or published as an artifact.

```bash
node scripts/build-stadium-loops.mjs
```

Rebuilds the five stadium loops in `media/stadium/` from free Pexels clips (needs ffmpeg). Sources and credits: [media/stadium/CREDITS.md](media/stadium/CREDITS.md).

Behind an HTTPS proxy, Node's built-in fetch needs `NODE_USE_ENV_PROXY=1`.

## Layout

- `src/data/` Sleeper client and the static NFL data
- `src/stats/` the stats step: `season.js` builds the season model (lineups, games, brackets, who got which player how), `team.js` and `league.js` analyze every team, `wrap.js` turns that into one manager's chapters
- `src/story/` the story: `story.json` holds every chapter's screens and copy, `engine.js` turns it and one Wrap into the list of screens. How to write it: [src/story/README.md](src/story/README.md)
- `src/app/` the browser app: `main.js` routes between the start screen (`start.js`), loading (`load.js`) and the story player (`player.js`: progress bar, gestures, sheets); `screens.js` renders each screen type, `share.js` draws the 9:16 share image, `app.css` holds the look (color tokens, chapter colors, the broadcast background, every screen type and its entrance), `motion.js` the wipe between chapters and the counters, `sound.js` the music and effects behind the top bar (`music.js` drives Spotify's embed, `sfx.js` makes the effects), `clips.js` the YouTube highlight clips, `weather.js` the stadium's rain and snow
- `assets/fonts/` Barlow and Barlow Condensed, self-hosted (SIL Open Font License)
- `src/format.js` number formats
- `index.html` the page
- `scripts/` the NFL data builder, the stats printer, the highlight finder, the stadium loop builder and a small static server
- `data/` the static NFL files, the list of seasons they cover and each season's highlight clips
- `media/stadium/` the stadium loops and their stills
- `test/` Node tests
