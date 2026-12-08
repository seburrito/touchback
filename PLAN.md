# Touchback – Plan

Exported on 2026-12-05 from the Claude Doc "Touchback – Plan" (https://claude.ai/artifact/MG39xTYDpyV33W1vKJXN8F). The doc is the source of truth; re-export when it changes.

## Concept

Touchback turns one Sleeper league season into a personal tap-through story for every manager, ending in a shared league finale. It borrows Spotify Wrapped's storytelling, not its look.

- **Who it's for:** anyone in a Sleeper league. You enter your Sleeper username, pick a league and watch your own season. The league finale and awards are the same for everyone in that league.
- **Format:** a full-screen story in a phone-shaped frame, on phones and desktop alike, one idea per screen. English only.
- **Scope:** one league, one finished season per Wrapped. The first build uses Arschteigrennen 2025 (14 teams). Version 1 covers your own story plus the league finale.

Principles:

1. Every number gets context: league rank, league average, share of the maximum.
2. Tease first, reveal second.
3. Roast with love: the tone is trash talk among friends, about football only.
4. Every payoff screen can be shared as an image.
5. The core story runs on the public Sleeper API alone. Videos and music are optional extras.

## Data

The public Sleeper API needs no key, accepts calls straight from the browser and covers every chapter. The ID 1354731139238993920 is the running **2026** season (12 teams, 12 weeks scored so far). Its predecessor, 1215332909943107584, is the finished **2025** season (14 teams) and is the example used below. Each season points to the one before, so later Wraps can walk back through league history. Every season has its own ID, and 2025 is the first one we build.

Base URL: `https://api.sleeper.app/v1`

| Endpoint | What it gives us | Used for |
| --- | --- | --- |
| `/user/{username}` and `/user/{user_id}/leagues/nfl/{season}` | The user ID behind a username, and that user's leagues per season | Start screen |
| `/league/{id}` | Name, season, scoring, roster slots, playoff start, previous season's ID | Kickoff, time machine |
| `/league/{id}/users` | Display names, team names, avatars | Names everywhere |
| `/league/{id}/rosters` | Regular-season wins, losses, points for and against, max possible points, FAAB used, week-by-week W/L string | Record, luck, bench efficiency |
| `/league/{id}/matchups/{week}` (weeks 1–17) | Points per team, opponent, starters, points of every starter and bench player | Big games, best weeks, bench points, rivals, streaks |
| `/league/{id}/transactions/{week}` | Every waiver claim, free-agent add, drop and trade, with its week and FAAB bid, lost bids included | Waiver wire, trades, roster evolution, manager job |
| `/league/{id}/winners_bracket` and `losers_bracket` | Every playoff and toilet-bowl game | Final standing, league awards |
| `/draft/{id}/picks` | Every pick with round, slot and player | Draft day, draft class |
| `/players/nfl` (about 5 MB) | Player names, positions, NFL teams, birth dates | Names, ages, positions |
| `/stats/nfl/regular/{season}/{week}` (unofficial, not in Sleeper's docs) | Every NFL player's weekly stats, including games played (`gp`) and fantasy points | Injury report, points of dropped players |
| `sleepercdn.com` images | Manager avatars, player headshots | Visuals |

Computed from these: points by position, top players while started, bench points left, lineup efficiency, all-play record, closest loss, biggest blowout, streaks, FAAB return per player, value of waiver pickups and trades, draft steals and busts, average roster age.

Example, Braune Bestrafer (seborrito) in 2025 — use these as test values for the stats step:

- Final place: 13th of 14, after the toilet bowl
- 5–9 record, 10th after the regular season
- 1,585.2 points for, 6th of 14 (league average 1,552.7)
- 1,614.7 points against, the 2nd most in the league
- 1,793.0 max possible points, so 88.4% lineup efficiency (11th) and 207.9 points left on the bench
- $85 of $100 FAAB spent
- First pick: Justin Jefferson at 1.06
- Champion: GelbeRuam (11–3), who beat Klabusterbaereneater in the final

The final place always comes from the brackets, never from the regular-season table. Places 1–6 come from the winners bracket, places 7–14 from the losers bracket, which this league plays as a toilet bowl. The build checks its bracket reading against Sleeper's final standings for all 14 teams.

Not available from Sleeper: lineup-change history (only final lineups), league chat, real game footage, play-by-play or an injury log; missed games are inferred from the weekly stats. Videos and music come from outside sources.

## Story arc

The story moves from your season to the whole league in six acts:

1. **Act 1 · Kickoff:** 1 Kickoff screen, 2 Draft day, 3 Points scored
2. **Act 2 · Who you are:** 4 Roster age, 5 Points by position, 6 Manager job
3. **Act 3 · Your players:** 7 Big games (peak), 8 Draft class, 9 Bench points, 10 Injury report
4. **Act 4 · Front office:** 11 Waiver wire, 12 Trades, 13 Roster evolution
5. **Act 5 · The games:** 14 Best and worst weeks, 15 Luck, 16 Rivals, 17 Final standing
6. **Act 6 · Big finish:** 18 Your stadium, 19 Player cards (climax), 20 Season title, 21 Time machine (later), 22 Recap cards, 23 League awards

Each act opens with something easy and ends on something shareable. The big-games countdown (7) is the midpoint peak, the final standing (17) closes the games, and the player card pack (19) is the climax.

## Chapters

The story has 23 chapters in six acts; 16 are core for version 1. Each chapter keeps the teaser-then-payoff rhythm from Wrapped. The Spotify chapter it borrows from is in brackets. Example numbers are Braune Bestrafer's real 2025 values; values in {braces} come from the build.

| # | Chapter | Teaser → payoff | Data | Interaction | Priority |
| --- | --- | --- | --- | --- | --- |
| 1 | Kickoff (Opening) | "Get ready, seborrito" → "14 managers, 17 weeks, 21,737 regular-season points. Now it's your turn." | League, users, rosters | Tap to start (also unlocks sound) | Core |
| 2 | Draft day (Intro Track) | "Your season started at pick 1.06" → "You took Justin Jefferson. He scored {X} points for you." over his highlight clip | Draft picks, matchups | — | Core |
| 3 | Points scored (Minutes) | "You scored a lot this year. We counted." → "1,585 points: 6th of 14, 32 above the league average" | Rosters | Share | Core |
| 4 | Roster age (Listening Age) | "How old is your team? Guess first." → "Your starters averaged {age} years, {rank} in the league" | Players, matchups | Guess slider, then reveal | Nice to have |
| 5 | Points by position (Genres) | "{N} players scored for you" → your positions ranked by share of your points | Matchups, players | Tap a position to see your best player there | Nice to have |
| 6 | Manager job (Sound Status) | "Every manager has a day job. What's yours?" → e.g. "The Pickpocket: {X}% of your points came off the waiver wire" | Transactions, matchups | Share | Core |
| 7 | Big games (Top Songs countdown) | "{N} players started for you. Some of them had a day." → your three biggest single games, #3 → #2 → #1, over their highlight clips, one fact each → top 5 list | Matchups, players | Full-list button | Core |
| 8 | Draft class (Album crate) | "You drafted 16 players. Dig through them." → your steal and your bust | Draft picks, matchups | Swipe through draft cards | Core |
| 9 | Bench points (new) | "Some of your best points never counted." → "207.9 points left on the bench: 88.4% efficiency, 11th of 14" → the 5 players who cost you most from the bench → your worst start/sit call | Rosters, matchups | Full-list button | Core |
| 10 | Injury report (new) | "Your players missed {N} games." → your most costly injury: player, games missed, about {X} points lost at his average → full injury list | Weekly stats, matchups, players | Full-list button | Core |
| 11 | Waiver wire (Podcasts) | "{N} pickups, $85 of $100 FAAB spent" → best pickup by points after the pickup, top 5, lost bids | Transactions, matchups | Full-list button | Core |
| 12 | Trades (new) | "Let's talk about your trades." → verdict per trade: points each side got after it | Transactions, matchups | Swipe through trades | Nice to have |
| 13 | Roster evolution (new) | "Draft day vs. the final whistle" → drafted players still on the team, share of points from draft, waivers and trades, net effect of all your moves | Draft picks, transactions, matchups, weekly stats | Swipe between draft roster and final roster | Core |
| 14 | Best and worst weeks (Playlists) | "17 weeks. Some to frame, some to forget." → best week, worst week, top 3 weeks | Matchups | Share | Nice to have |
| 15 | Luck (new) | "Did the schedule hate you?" → "2nd most points against. All-play record {W}–{L} instead of 5–9." | Rosters, matchups | Share | Core |
| 16 | Rivals (Audio Twin) | "Every season has a villain." → your nemesis, your favorite victim, your narrowest win and narrowest loss | Matchups, users | Share | Core |
| 17 | Final standing (new) | "Then came December." → your playoff or toilet-bowl path, game by game → "Final place: 13th of 14" | Brackets, matchups weeks 15–17 | Bracket reveals round by round | Core |
| 18 | Your stadium (Listening Place) | "We booked you a seat. Cheap seats, sorry." → a setting that fits your season, in a looping panorama video | Results of chapters 6, 14, 15 and 17 | Look around: drag or tilt the phone | Nice to have |
| 19 | Player card pack (Top Artists) | "{N} players suited up. Your top 5 are in this pack." → cards #5 → #1 → overview → highlight reel of your #1 | Matchups, players, headshots | Swipe to open, tap to flip | Core |
| 20 | Season title (Year as a Book) | "Your season had many chapters." → W/L timeline → "Your season as a movie title: …" | Rosters, matchups | Share | Nice to have |
| 21 | Time machine (Time Machine) | "We built you a time machine." → your past seasons in this league | Previous-season chain | Year tabs | Later |
| 22 | Recap cards (Recap) | "What a season!" → 3 cards: your numbers, top moments, manager identity | Everything above | Swipe, share | Core |
| 23 | League awards (Wrapped Party) | "The whole league, one stage." → champion, toilet-bowl loser, highest week, biggest blowout, bench king, unluckiest, most injured | All managers, brackets | Swipe through the awards | Core |

Every chapter has a fallback for missing data. Many managers never trade, some make no waiver moves, a few have no injuries. They get one short joke screen instead ("0 trades. Commitment issues?"), or the chapter is skipped. The time machine needs at least two seasons of a league, so it waits for a league with history.

Manager jobs for chapter 6. Each manager gets the job where they stand out most in the league:

- **The Day Trader:** most adds and drops
- **The Museum Curator:** fewest moves; the draft roster stayed under glass
- **The Used-Car Salesman:** most trades
- **The Pickpocket:** highest share of points from waiver pickups
- **The Card Shark:** biggest single FAAB bid or the widest week-to-week swings
- **The Night Watchman:** most points left on the bench, asleep on duty
- **The Talent Scout:** most points from drafted players
- **The Getaway Driver:** most wins by fewer than 5 points

Stadium settings for chapter 18, picked from the season's shape. Each one is a wide looping video you can look around in:

- "Frozen Lambeau in December" for a season of close wins
- "Monday night under the lights" for a late-season surge
- "An empty stadium in the rain" for a long losing streak
- "A party at the Goat House, Blue Mountain State" for the wildest week-to-week swings
- "The owner's box" for the champion

The champion gets the owner's box. Everyone else gets the setting where they stand out most from the rest of the league, in standard deviations, among the ones they qualify for and are at least average at: 2 or more wins by fewer than 5 points (Lambeau), 2 or more extra wins in the second half of the regular season (Monday night), a losing streak of 3 or more (rain), or the league's top 3 for week-to-week swings (Goat House). Nobody qualifies: Monday night, for their best week. Each comes with one sentence of evidence, e.g. "Because you lost 6 in a row, weeks 11 to 16. Even the fans went home." In Arschteigrennen 2025 that gives 5 rainy stadiums, 4 Monday nights (2 of them for a best week), 2 Lambeaus, 2 Goat House parties and 1 owner's box.

## Storytelling rules

These are the patterns from Spotify's Wrapped, turned into rules for every chapter. Reference screenshots of Spotify Wrapped 2026 are in `img/spotify-wrapped-example` (IMG_0014 to IMG_0062, in order; each shows the end state of a screen).

1. **Teaser, then payoff.** Each chapter opens with a teaser: one headline, a cheeky subline, often a total. The payoff follows. Only payoff screens get a share button.
2. **Every number gets context.** Show the league rank ("6th of 14"), the gap to the league average, a share of the maximum or the all-play record.
3. **Rankings count down.** #3 → #2 → #1, each with one small story: best game, a streak, or how the player was acquired ("picked up in week 4 for $3").
4. **One layout for every top list.** "Your top X" → a collage of images → numbered 1–5 → share, plus a full-list button.
5. **Labels come with a reason.** Manager job, stadium and season title are each a short label plus one sentence of evidence.
6. **Something to do every 2–3 chapters.** Guess, tap, swipe, open, flip, look around.
7. **Highlights play wherever one player is the subject.** Your first pick, the big-games countdown, your best pickup and your #1 player card run over that player's highlight clip.
8. **Every chapter has a fallback.** No trades, no waiver moves or no injuries get a short joke screen or a skipped chapter, never an empty one.
9. **Bad seasons get the same love.** Each stat has copy for the top, the middle and the bottom of the league, so a toilet-bowl season reads as a story, not a failure.
10. **Copy voice.** English, informal, short lines, trash talk among friends. Roast the football, never the person.

## Screen frame

Every screen shares the same frame, so people learn the controls once.

- **Start:** enter your Sleeper username. The screen says that only completed seasons can be wrapped and lists your finished seasons with their leagues to pick from; a season still running shows as locked. The story then builds while a short loading screen plays. A link like `?user=seborrito&league=1215332909943107584` skips straight to it. The first tap also unlocks sound, which browsers require.
- **Layout:** always the phone-shaped frame; on desktop it sits centered on a dark background.
- **Top bar:** back on the left, mute on the right. The center shows the league logo on teaser screens and the "now playing" player on screens with music.
- **Progress:** a thin segmented bar at the very top, one segment per chapter.
- **Bottom bar:** next on the left, a "Share" pill in the center, and a "Full list" button on the right of list screens.
- **Navigation:** tap the right or left half, swipe, or use the arrow keys on desktop. Screens never move on by themselves: each one waits for a tap, swipe or key.
- **Share images:** every payoff screen exports as a 9:16 image for WhatsApp or Instagram stories. It shows the league name, season and site link.

## Look and feel

The site keeps Wrapped's modern ingredients but gets its own football identity: a night game under floodlights instead of contour maps and sound waves. The chosen direction is Prime time: the story looks like a night game on TV, with a navy base, light streaks, scorebug chips and lower-third bars.

Kept from Wrapped:

- A dark, grainy background with blurred glowing shapes at the edges
- One accent color per chapter, so each screen stays single-colored
- Huge, wide display type for the big numbers
- 3D or collectible objects and full-screen video moments

Our own:

- **Motifs:** hash marks down both edges, light streaks and fine scan lines like a broadcast picture, a slanted color slab like a lower-third wipe, slanted chips and buttons, and lower-third bars for list rows, in place of Spotify's ripples
- **Colors:** not Spotify's lilac, lime and coral. A deep navy base and one color per chapter: blue for the frame and the season's shape, red for drama and pain, green for turf and points, gold for prizes and deals, chalk white for the neutral chapters.
- **Type:** Barlow Condensed in black italic caps for headlines, names and big numbers (big numbers sit on a hard drop shadow, like a scorebug), Barlow for body text. Both are self-hosted under the SIL Open Font License.
- **Collectibles:** foil player cards, ticket stubs, playbook pages, a jersey with your number, the trophy
- **Motion:** a TV-broadcast wipe in the new chapter's color between chapters, screens that build up like broadcast graphics (chips wipe in, rows slide in like lower-thirds, lines draw themselves), scoreboard counters for the numbers, and a beam of light crossing the background now and then. A tap never waits for an animation, and the reduced-motion setting shows every screen in its end state.

## Video and music

Animated player cards run everywhere, and real highlight clips play wherever one player is the subject: chapters 2, 7, 11 and 19. This part is built after the core story works.

| Video option | How it looks | Effort | Watch out |
| --- | --- | --- | --- |
| YouTube embeds of official NFL and team uploads (Shorts are already vertical) | Real highlights, full screen, behind the countdown and player screens | Low to medium: one video ID per player, found by a script, then reviewed | YouTube's controls and logo stay visible, autoplay only works muted, videos can disappear |
| Animated player cards | Sleeper headshots with parallax, glow and motion | Medium, built once in code | No real footage; also the fallback when a player has no clip |
| Self-hosted clips cut from broadcasts | Best look, full control | High | NFL footage is copyrighted; not for a public site |

The highlight script (`scripts/find-highlights.mjs`) takes every player who gets a clip and searches YouTube for "{player} highlights" among videos uploaded during the current NFL season. Touchback wraps the season that just ended, so the clips come from that season, also while we test with 2025: the 2025 test league gets 2026 footage. It looks for YouTube Shorts first, because they are vertical and short like the phone-shaped screen, and for longer clips from the season only if no Short plays. The NFL blocks its own and the teams' uploads from playing on other websites, and fan uploads it has claimed, although YouTube calls them all embeddable: only about a third of the results play. So the script looks at 50 results, checks each on YouTube's embed page, and keeps the best one that plays: a vertical clip under a minute, of a play, official before broadcasters before fans. The title has to name the player, and a defense's clip has to show its own sacks and takeaways. It never takes video-game footage, a clip of the player on the wrong end of a play or on a bad day, a talk show or reaction channel, or a career reel; when nothing is good enough, the player keeps the animated card. No two players get the same video. The picks go to `data/highlights.json` for review; fan uploads are marked `"source": "fan"` (`--official-only` skips them). After review, `--swap` puts a pick on the player's rejected list and searches again. YouTube's free quota allows about 90 searches a day, so a league of 14 takes one or two days; a run stopped by the quota picks up where it left off.

The stadium scenes for chapter 18 are looping videos cut from free Pexels clips by `scripts/build-stadium-loops.mjs` (sources and credits in `media/stadium/CREDITS.md`): 720p, wider than the phone, about 2 MB each. Rain and snow are drawn in the browser on top; baked into the video they tripled its size. The Goat House scene is a look-alike party, not footage from the show. Dragging sideways pans the scene, and so does tilting the phone (iPhones ask for permission first, from a tap); taps and vertical swipes still move the story.

Music comes from official NFL themes and songs, played through Spotify's embed player rather than audio files we host:

- Each chapter loads its own track into Spotify's embedded player, which stays hidden: the top bar names the track, and tapping the name opens the player. Spotify's [iFrame API](https://developer.spotify.com/documentation/embeds/references/iframe-api) loads a track and starts or pauses it from code.
- Example: ["Heavy Action"](https://en.wikipedia.org/wiki/Heavy_Action), the Monday Night Football theme, is on Spotify. The first track list is in the table below.
- Visitors who are not logged in to Spotify hear previews. Developers [report](https://community.spotify.com/t5/Spotify-for-Developers/Spotify-iframe-API-play-resume-starts-preview-playback-while/td-p/7430703) that starting playback from code also plays previews, and that it has broken at times. Tested in stage 5: it works. Previews last about 30 seconds and start over; readers logged in to Spotify in that browser hear the full song. Some phones refuse playback started from code: then the track name pulses, and one tap on the player's own play button starts the music.
- Hosting the audio ourselves would need licenses; APM Music controls the rights to "Heavy Action" in North America. If Spotify playback fails, the fallback is YouTube embeds of official uploads.
- Sound effects (a whistle at kickoff, a crowd roar for the big reveals, a helmet hit for head-to-heads, a card pack's rustle, a card's flick, a whoosh under the chapter wipe) are made in the browser with the Web Audio API: no files to host and nothing to license.
- Browsers block sound until the first tap, so the start tap begins the soundtrack.

First track list, to refine later. Each track is checked on Spotify when the list is wired up, and more official NFL themes replace songs as we find them there.

| # | Chapter | Track |
| --- | --- | --- |
| 1 | Kickoff | "Heavy Action", Johnny Pearson (the Monday Night Football theme) |
| 2 | Draft day | "Lose Yourself", Eminem |
| 3 | Points scored | "Kernkraft 400", Zombie Nation |
| 4 | Roster age | "Forever Young", Alphaville |
| 5 | Points by position | "Jump Around", House of Pain |
| 6 | Manager job | "9 to 5", Dolly Parton |
| 7 | Big games | "Remember the Name", Fort Minor |
| 8 | Draft class | "Welcome to the Jungle", Guns N' Roses |
| 9 | Bench points | "Sitting, Waiting, Wishing", Jack Johnson |
| 10 | Injury report | "Hurt", Johnny Cash |
| 11 | Waiver wire | "Smooth Criminal", Michael Jackson |
| 12 | Trades | "Money", Pink Floyd |
| 13 | Roster evolution | "Changes", David Bowie |
| 14 | Best and worst weeks | "Bad Day", Daniel Powter |
| 15 | Luck | "Ironic", Alanis Morissette |
| 16 | Rivals | "Seven Nation Army", The White Stripes |
| 17 | Final standing | "The Best", Tina Turner (playoff teams) or "Mad World", Gary Jules (toilet bowl) |
| 18 | Your stadium | One per setting: "Eye of the Tiger", Survivor (Lambeau); "In the Air Tonight", Phil Collins (Monday night); "Everybody Hurts", R.E.M. (rain); "Party Rock Anthem", LMFAO (Goat House); "Hall of Fame", The Script (owner's box) |
| 19 | Player card pack | "Thunderstruck", AC/DC |
| 20 | Season title | "Chariots of Fire", Vangelis |
| 21 | Time machine | "Back in Time", Huey Lewis and the News |
| 22 | Recap cards | "Don't Stop Me Now", Queen |
| 23 | League awards | "We Are the Champions", Queen |

## Tech approach

A static site does the work in the browser: it fetches the chosen league live from Sleeper and computes the story on the spot. Only NFL-wide data is prebuilt.

1. **Start:** the username goes to `/user/{username}`, then the site loads the user's leagues season by season, newest first, and offers only those whose status is complete.
2. **Fetch:** about 45 calls per league (rosters, 17 weeks of matchups, transactions, brackets, draft), far below Sleeper's limit of 1,000 per minute.
3. **Static NFL files,** built once per season by a script: a trimmed players list (names, positions, teams, birth dates) and every player's weekly games played and points from the unofficial stats endpoint. This keeps the 5 MB players list and about 0.5 MB of stats per week off visitors' phones.
4. **Stats step:** computes every chapter's numbers, ranks and copy variant for the user, plus the league awards, and caches the result in the browser.
5. **Story engine:** the front end plays a list of screens described in JSON (teaser, stat, list, card pack, video, share). Chapters can be reordered or cut without touching code.
6. **Hosting:** a static host such as GitHub Pages or Netlify, on a public link.

A user with no completed season yet sees a short note that Wraps unlock once a season is complete.

Folder layout in the `touchback` repo:

- `scripts/` for the scripts that build the static NFL files and find highlight clips
- `data/` for those files
- `src/` for screens, styles, the stats step and the story engine
- `img/` for images (the Spotify screenshots already live in `img/spotify-wrapped-example`)
- `media/` for the stadium loops (the sound effects are made in the browser)

## Decisions

- English only.
- The first build is Arschteigrennen 2025 (league 1215332909943107584), which has full playoff and toilet-bowl data.
- The Priority column in Chapters sets the scope of version 1.
- Version 1 covers your own story plus the league finale.
- Public link; the story starts from a Sleeper username, and only completed seasons can be picked.
- Phone-shaped layout only, desktop included.
- No recorded messages from league members; more player highlights instead, found by a script and then reviewed.
- The time machine waits for a league with more than one season.
- Music: official NFL themes and songs through Spotify's embed player, starting from the first track list in Video and music.
- Manager jobs and stadium settings stay as listed for the first draft.
- Screens never move on by themselves; each one waits for a tap, swipe or key.
- Chapter 7 counts down your three biggest single-game performances, so the player card pack (19) stays the only season-long ranking of your players.
- The story greets each manager by Sleeper username, not team name.
- The look is Prime time (a night game on TV), picked over six other directions (Floodlights, Chalk talk, Jersey, Game program, Color rush and Blackout). Motion is its own step after the look.
- Music plays through Spotify's embedded player, hidden behind the track name in the top bar; the speaker button mutes music and effects together.
- Sound effects are made in the browser, not taken from sound libraries.
- Highlight clips may come from broadcasters and fan uploads, marked as such, because the NFL blocks its own and the teams' uploads on other websites.
- Highlight clips come from the current NFL season, also while testing with 2025, and are YouTube Shorts wherever one plays.
- A player with no good clip from the season keeps the animated card: no clip is better than the wrong one.
- The player card pack ends with a full-screen highlight reel of your #1.
- Stadium loops come from Pexels; rain and snow are drawn in the browser.
