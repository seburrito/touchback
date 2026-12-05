// The stats step: raw Sleeper data + static NFL data in, one manager's
// Wrap out. See PLAN.md, "Tech approach".

import { buildSeason } from './season.js';
import { computeWrap } from './wrap.js';

export { buildSeason, computeWrap };

export function findRosterId(season, { userId, username } = {}) {
  for (const t of season.teams.values()) {
    if (userId && t.userId === userId) return t.rosterId;
    if (username && t.username.toLowerCase() === username.toLowerCase()) return t.rosterId;
  }
  return null;
}
