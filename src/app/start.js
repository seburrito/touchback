// Start screen: enter a Sleeper username, pick one of your finished
// seasons. Running seasons show as locked. PLAN.md, "Screen frame".
// A link shared from the end screen carries the league (?league=…): once
// you're found in it, the story starts.

import { sleeperAvatarUrl } from '../data/sleeper.js';
import { append, h, img } from './dom.js';
import { availableSeasons, sleeper } from './load.js';

export function showStart(phone, { username = '', leagueId = null, onPick }) {
  const input = h('input.field', {
    type: 'text',
    name: 'username',
    placeholder: 'Sleeper username',
    autocomplete: 'username',
    autocapitalize: 'none',
    spellcheck: 'false',
    required: true,
    value: username,
    'aria-label': 'Sleeper username',
  });
  const button = h('button.pill', { type: 'submit' }, 'Find my leagues');
  const results = h('div.start__results', { 'aria-live': 'polite' });
  const form = h('form.start__form', { onsubmit: (e) => (e.preventDefault(), lookup(input.value)) }, input, button);

  phone.replaceChildren(
    h(
      'section.start',
      {},
      h('div.start__head', {}, h('h1.start__title', {}, 'Touchback'), h('p.subline', {}, leagueId ? 'Someone in your league sent you this. Enter your Sleeper username to see your season.' : 'Your fantasy season, wrapped.')),
      form,
      results,
    ),
  );

  let run = 0;
  async function lookup(raw) {
    const name = raw.trim();
    if (!name) return;
    const mine = ++run;
    button.disabled = true;
    results.replaceChildren(h('p.muted', {}, 'Looking you up…'));
    try {
      const user = await sleeper.getUser(name);
      if (mine !== run) return;
      if (!user) {
        results.replaceChildren(h('p.error', {}, `There's no Sleeper user called "${name}".`));
        return;
      }
      try {
        localStorage.setItem('touchback.user', user.username);
      } catch {
        // not remembered
      }
      const [leagues, ready] = await Promise.all([sleeper.getUserSeasons(user.user_id), availableSeasons()]);
      if (mine !== run) return;
      const invited = leagueId && leagues.find((l) => l.leagueId === leagueId && l.wrappable && ready.has(l.season));
      if (invited) return onPick({ username: user.username, leagueId });
      results.replaceChildren();
      append(results, renderLeagues(user, leagues, ready));
    } catch (err) {
      console.error(err);
      if (mine === run) results.replaceChildren(h('p.error', {}, "Couldn't reach Sleeper. Check your connection and try again."));
    } finally {
      if (mine === run) button.disabled = false;
    }
  }

  function renderLeagues(user, leagues, ready) {
    if (!leagues.length) return [h('p.muted', {}, `${user.display_name} isn't in any Sleeper NFL leagues.`)];
    const bySeason = new Map();
    for (const l of leagues) {
      if (!bySeason.has(l.season)) bySeason.set(l.season, []);
      bySeason.get(l.season).push(l);
    }
    const anyWrappable = leagues.some((l) => l.wrappable && ready.has(l.season));
    return [
      h('p.muted', {}, `Hi ${user.display_name}. Only completed seasons can be wrapped.`),
      anyWrappable ? null : h('p.muted', {}, 'Wraps unlock once a season is complete.'),
      ...[...bySeason.entries()].map(([season, list]) =>
        h(
          'div.season',
          {},
          h('h2.season__year', {}, season),
          h(
            'ul.season__leagues',
            {},
            list.map((l) => {
              // Two leagues with the same name in one season: tell them apart by ID.
              const twin = list.filter((o) => o.name === l.name).length > 1 ? ` · ID …${l.leagueId.slice(-4)}` : '';
              const status = (!l.wrappable ? 'Season still running' : !ready.has(season) ? 'Not available yet' : `${l.totalRosters} teams`) + twin;
              const open = l.wrappable && ready.has(season);
              const body = [
                h('span.league__logo', {}, img(sleeperAvatarUrl(l.avatar, true)) ?? l.name.slice(0, 1)),
                h('span.league__text', {}, h('span.league__name', {}, l.name), h('span.league__status', {}, open ? status : `🔒 ${status}`)),
              ];
              return h(
                'li',
                {},
                open
                  ? h('button.league', { type: 'button', dataset: { league: l.leagueId }, onclick: () => onPick({ username: user.username, leagueId: l.leagueId }) }, body)
                  : h('div.league.league--locked', { 'aria-disabled': 'true' }, body),
              );
            }),
          ),
        ),
      ),
    ];
  }

  if (username) lookup(username);
  else input.focus({ preventScroll: true });
}
