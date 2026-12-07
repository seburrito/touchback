# The story file

`story.json` describes every chapter and screen. The engine (`engine.js`) turns it plus one manager's Wrap (from `src/stats/wrap.js`) into the list of screens the player shows. Reorder, cut or reword chapters here without touching code.

## Chapters

```json
{
  "id": "bench", "n": 9, "act": 3, "title": "Bench points",
  "priority": "core",          // "core" or "nice" (PLAN.md's Priority column)
  "enabled": true,              // false cuts the chapter
  "data": "bench",              // which wrap.chapters entry the screens read
  "if": "gamesMissed > 0",      // play the screens only if this holds…
  "fallback": [ … ],            // …otherwise these (or skip the chapter)
  "track": { "title": "…", "artist": "…", "spotify": "…" },  // or a list of { "if", "title", "artist", "spotify" }
  "accent": "green",            // the chapter's color, see below
  "screens": [ … ]
}
```

`accent` picks the chapter's color from five roles, so each screen stays single-colored and neighboring chapters change color: `blue` for the frame and the season's shape (kickoff, manager job, waiver wire, final standing), `red` for drama and pain (draft day, big games, injuries, rivals), `green` for turf and points (points scored, bench, roster evolution, recap), `gold` for prizes and deals (player cards, trades, awards) and `chalk` for the neutral ones (draft class, luck). The colors themselves are in `src/app/app.css`; a chapter without `accent` gets `chalk`.

`spotify` is the track's ID in its open.spotify.com link; without one the top bar shows the title dimmed and nothing plays.

The progress bar has one segment per chapter that plays. Screens never move on by themselves: every screen waits for a tap, swipe or key.

## Screens

| Field | Meaning |
| --- | --- |
| `type` | One of the screen types below |
| `if` | Show the screen only if this holds |
| `each` | Path to a list: one screen per entry (`reverse: true` flips the order) |
| `share` | `true` or a condition: shows the Share button. Teasers never get one |
| `gate` | `"tap"`: waits for a tap (the first screen, which also unlocks sound) |
| `sfx` | A sound effect when the screen comes in going forward: `whistle`, `roar`, `hit`, `rustle`, `flick` or `whoosh` (may be a list of alternatives) |
| `clip` | A player ID: his highlight clip from `data/highlights.json` (the current NFL season's footage) plays muted in place of the picture (`feature`, `countdown`, `reel`) |
| `variants` + `variantBy` | Field overrides picked by a value (default path: `variant`, e.g. `top`/`middle`/`bottom`) |
| `items` + `item` | A list: a path plus a template per entry, or a literal list of template objects. Every entry gets `n`, its place in the full list. Lists show 5 unless `limit` says otherwise |
| `highlight` | In an `item`: a condition that marks your own row |
| `pin` | `true`: when your highlighted row falls below the `limit`, it shows anyway, last, after a gap |
| `fullList` | `{ "title", "items", "item" }` for the Full list button |
| `lists` | Several titled lists (`compare` pages, recap card columns), each `{ "title", "items", "item", "limit", "if" }` |
| `collage` | `{ "items", "item" }` with an `image` per entry: the overlapping pictures above a list or on a card. A `list` uses its own items' images when it has none |
| anything else | Text, rendered by the screen type: `headline`, `subline`, `kicker`, `big`, `label`, `body`, `meta`, `note`, `hint`, `image`, `face`, `lines`, `stats`, `grid`, `bar`, `pairs`… |

Teasers show the league logo in the top bar; other screens show the chapter's track. Wrap key numbers in body copy in `**double stars**` to set them in bold (the share image drops the stars).

## Screen types

Each type borrows its structure from a Spotify Wrapped screen (in brackets; see `img/spotify-wrapped-example`).

| Type | Shows | Fields |
| --- | --- | --- |
| `teaser` | A headline and a cheeky subline (Opening) | `big` above the headline (Opening's big number), `peek`: a card pack peeking in from the bottom edge, `frame`: `bowl` draws a glowing stadium outline around the text (Listening Place's ticket), `hint` |
| `stat` | One big number or word with its context (Minutes, Sound Status) | `kicker`, `big`, `label`, `body`, `grid`, `bar`, `stats`, `lines`, `note` |
| `player` | One player's stat around his round headshot | `kicker`, `image`, `headline`, `meta`, `big`, `label`, `body` |
| `feature` | A big square picture, then who and why (Intro Track, Top podcast) | `image`, `kicker`, `headline`, `meta`, `body` |
| `countdown` | A player filling the top of the screen, rank and story below (Top songs #3 → #1) | `intro`, `kicker` (the rank), `image`, `headline`, `meta`, `big`, `label`, `body` |
| `list` | "Your top X", a collage, then numbered rows (Top songs list, rule 4) | `heading`, `subline`, `items` with `title`, `meta`, `value`, `image`, `highlight` |
| `crate` | A stack of cards to dig through: swipe, tap or arrow keys (Top albums) | `hint`, `headline`, `subline`, `items` with `kicker`, `image`, `title`, `meta`, `lines` |
| `pack` | A card pack: swipe up, tap or Next tears it open and the cards follow (Top artists) | `headline`, `side`, `meta`, `hint` |
| `card` | A trading card with the rest of the pack behind it; tap to flip (Top artists) | `kicker` (the rank), `rank` (cards left behind it = rank − 1), `heading` and `subline` above it, `image`, `headline`, `meta`, `grid`, `spineTitle`, `spineLabel`, `spineNo`, `back.lines`, `rare`, `hint` |
| `carousel` | Cards side by side; swipe or arrow keys (Recap, Wrapped Party) | `hint`, `items` with `kicker`, `collage`, `face`, `image`, `title`, `meta`, `body`, `grid`, `lists`, `lines`, `you`, `brand`, `share` |
| `compare` | Two lists, one page each, with tabs | `hint`, `lists`, `note` |
| `bracket` | Your bracket path, one round per tap; rounds still to come show as empty slots | `kicker`, `heading`, `items` with `title`, `meta`, `value`, `label`, `result`, `body`; `body` shows once every round is out |
| `reel` | One player's highlight clip, full screen, his name low (Top artists video) | `clip`, `image` (shown until the clip plays), `kicker`, `headline`, `meta` |
| `stadium` | A looping video wider than the phone; drag or tilt to look around (Listening Place) | `video`, `poster` (the still, also shown with reduced motion), `weather` (`rain` or `snow`), `kicker`, `headline`, `body`, `hint` |
| `profile` | A face in a ring, a name and four facts (Audio Twin) | `face`, `kicker`, `headline`, `meta`, `grid`, `body` |
| `versus` | Two sides joined by a line (Audio Twin, "How you're connected") | `kicker`, `heading`, `pairs` of `{ caption, left, right, winner, note }`, each side `{ face or image, title, value, label }`; `body` |
| `guess` | A slider to guess before the reveal (Listening Age) | `headline`, `answer`, `hint` |
| `end` | Send it to your league, watch again, pick another league (Wrapped Party) | `headline`, `subline` |

`grid` is a list of `{ label, value }` cells, two per row; `bar` is a list of `{ label, fraction, value }` parts of one bar. Either may carry an `if`.

Field names to avoid inside such objects: `text` (an array whose entries all have `text` is read as a list of alternatives) and the reserved keys above, such as `share`, `id` or `items`, which are never copied as text.

## Text

`{path|formatter|formatter:arg}` reads a value and formats it. Paths look in the current list entry first, then the chapter's data, then the Wrap (`me`, `league`, `chapters`). In `each` screens and list entries, `$item` (the entry itself), `$index`, `$number`, `$first`, `$last` and `$count` are also set.

Formatters: `pts` (1,585.2), `int` (1,585), `num:1`, `ordinal` (6th), `record` (5–9), `pct` (0.72 → 72%), `money` ($85), `abs`, `signed` (+32 / −175), `vs` (32 above / 12 below), `count:game` (1 game / 25 games; irregular `count:injury/injuries`), `place` ([13, 14] → 13th place), `list` (a, b and c), `upper`, `lower`, `headshot` (player ID or team code → image; empty for no player), `avatar`, `teamAvatar` (a team from the Wrap, such as `me` or `nemesis.opponent` → its picture, or empty so the screen shows the initial), `or:fallback` (`or` alone: empty).

A text field can also be a list of alternatives; the first whose `if` holds wins:

```json
"body": [
  { "if": "fact == 'decided'", "text": "Without him you'd have lost by {wouldHaveLostBy|pts}." },
  { "text": "{shareOfTeam|pct} of your points that week." }
]
```

`lines` and `stats` work differently: they keep every entry whose `if` holds.

Conditions: a path (true if set and not 0 or empty), `!path`, comparisons (`==`, `!=`, `<`, `>`, `<=`, `>=`) against numbers, `'text'`, `true`, `false` or `null`, joined with `&&`, `||` and parentheses.

A value the Wrap doesn't have shows as `–` and is reported in `missing`; the tests fail on any.
