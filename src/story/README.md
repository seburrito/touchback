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
  "track": { "title": "…", "artist": "…" },  // or a list of { "if", "title", "artist" }
  "screens": [ … ]
}
```

The progress bar has one segment per chapter that plays.

## Screens

| Field | Meaning |
| --- | --- |
| `type` | `teaser`, `stat`, `player`, `list`, `countdown`, `card`, `bracket`, `carousel`, `compare`, `pack`, `guess`, `end` |
| `if` | Show the screen only if this holds |
| `each` | Path to a list: one screen per entry (`reverse: true` flips the order) |
| `share` | `true` or a condition: shows the Share button. Teasers never get one |
| `gate` | `"tap"`: waits for a tap (the first screen, which also unlocks sound) |
| `duration` | Milliseconds before the screen moves on by itself; `0` waits. Defaults come from `timing` |
| `variants` + `variantBy` | Field overrides picked by a value (default path: `variant`, e.g. `top`/`middle`/`bottom`) |
| `items` + `item` | A list: a path plus a template per entry, or a literal list of template objects. Lists show 5 unless `limit` says otherwise |
| `fullList` | `{ "title", "items", "item" }` for the Full list button |
| `lists` | Several titled lists side by side (`compare`) |
| anything else | Text: `headline`, `subline`, `kicker`, `big`, `label`, `body`, `meta`, `note`, `hint`, `image`, `lines`, `stats`, `back`… |

Teasers show the league logo in the top bar; other screens show the chapter's track.

## Text

`{path|formatter|formatter:arg}` reads a value and formats it. Paths look in the current list entry first, then the chapter's data, then the Wrap (`me`, `league`, `chapters`). In `each` screens and list entries, `$index`, `$number`, `$first`, `$last` and `$count` are also set.

Formatters: `pts` (1,585.2), `int` (1,585), `num:1`, `ordinal` (6th), `record` (5–9), `pct` (0.72 → 72%), `money` ($85), `abs`, `signed` (+32 / −175), `vs` (32 above / 12 below), `count:game` (1 game / 25 games; irregular `count:injury/injuries`), `place` ([13, 14] → 13th place), `list` (a, b and c), `upper`, `lower`, `headshot` (player ID → image), `avatar`, `or:fallback`.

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
