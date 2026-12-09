/**
 * Roster and results analysis for a program page. Pure functions over records read from official athletics sites.
 *
 * Two kinds of output, always labelled:
 *   - roster facts (who is listed, position, class, height, hometown) -- straight from the official roster page;
 *   - estimates (who is likely to leave, projected openings) -- arithmetic on class years only. They ignore redshirts,
 *     extra eligibility years, transfers in or out, and incoming signees, which rosters do not publish in advance.
 */
import { slugify } from './core.mjs';

export const CLASS_ORDER = ['Fr', 'So', 'Jr', 'Sr', 'Gr'];
export const CLASS_LABEL = { Fr: 'Freshman', So: 'Sophomore', Jr: 'Junior', Sr: 'Senior', Gr: 'Graduate / 5th year' };
export const POSITIONS = [['GK', 'Goalkeepers'], ['D', 'Defenders'], ['M', 'Midfielders'], ['F', 'Forwards']];
/** Seasons of eligibility left after the roster season, by class (standard four-year path; Gr = final year). */
const YEARS_LEFT = { Fr: 3, So: 2, Jr: 1, Sr: 0, Gr: 0 };

const avg = (xs) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
export const fmtHeight = (inches) => (inches == null ? '' : `${Math.floor(inches / 12)}'${Math.round(inches % 12)}"`);

/** Where a player is from: a U.S. state abbreviation/name or a country, from "City, State" text. */
function homeRegion(hometown) {
  const parts = String(hometown || '').split(',').map((s) => s.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1].replace(/\.$/, '') : '';
}

export function rosterBreakdown(roster) {
  if (!roster?.players?.length) return null;
  const season = roster.season;
  const players = roster.players.map((p) => ({ ...p, years_left: p.class_year in YEARS_LEFT ? YEARS_LEFT[p.class_year] : null }));
  const byPos = POSITIONS.map(([group, label]) => {
    const list = players.filter((p) => p.pos_group === group).sort((a, b) => CLASS_ORDER.indexOf(b.class_year) - CLASS_ORDER.indexOf(a.class_year) || a.name.localeCompare(b.name));
    return {
      group, label, count: list.length, players: list,
      by_class: Object.fromEntries(CLASS_ORDER.map((c) => [c, list.filter((p) => p.class_year === c).length])),
      avg_height_in: avg(list.map((p) => p.height_in).filter((h) => h != null)),
    };
  });
  const unplaced = players.filter((p) => !p.pos_group);
  const byClass = Object.fromEntries(CLASS_ORDER.map((c) => [c, players.filter((p) => p.class_year === c).length]));
  const leaving = players.filter((p) => p.years_left === 0);
  const regions = new Map();
  for (const p of players) { const r = homeRegion(p.hometown); if (r) regions.set(r, (regions.get(r) || 0) + 1); }

  // Projected holdovers for an athlete arriving in fall (season + k): players whose standard eligibility reaches that season.
  const projections = [1, 2, 3].map((k) => ({
    fall: season + k,
    by_position: Object.fromEntries(POSITIONS.map(([g]) => [g, players.filter((p) => p.pos_group === g && p.years_left != null && p.years_left >= k).length])),
    total: players.filter((p) => p.years_left != null && p.years_left >= k).length,
  }));
  const turnover = CLASS_ORDER.map((c) => ({
    class_year: c, label: CLASS_LABEL[c], count: byClass[c],
    // the last fall season they would play under the standard path, and the projected opening that follows
    last_season: season + YEARS_LEFT[c],
    by_position: Object.fromEntries(POSITIONS.map(([g]) => [g, players.filter((p) => p.class_year === c && p.pos_group === g).length])),
  }));
  return {
    season, total: players.length, source_url: roster.source_url, read_at: roster.read_at, season_on_page: roster.season_on_page !== false,
    by_position: byPos, unplaced, by_class: byClass,
    unknown_class: players.filter((p) => !p.class_year).length,
    transfers: players.filter((p) => p.previous_school).length,
    heights_listed: players.filter((p) => p.height_in != null).length,
    home_regions: [...regions.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([region, count]) => ({ region, count })),
    estimate: {
      leaving_after_season: leaving.length,
      leaving_by_position: Object.fromEntries(POSITIONS.map(([g]) => [g, leaving.filter((p) => p.pos_group === g).length])),
      returning: players.length - leaving.length,
      projections, turnover,
    },
  };
}

/* ------------------------------------ results ------------------------------------ */
/** W-L-T of the played, non-exhibition games (optionally only those on or before a day). */
export function tally(games, throughDay = '') {
  const r = { wins: 0, losses: 0, ties: 0 };
  for (const g of games || []) {
    if (!g.result || g.exhibition || (throughDay && g.date && g.date > throughDay)) continue;
    r[g.result === 'W' ? 'wins' : g.result === 'L' ? 'losses' : 'ties']++;
  }
  return r;
}
const same = (a, b) => a && b && a.wins === b.wins && a.losses === b.losses && (a.ties ?? 0) === (b.ties ?? 0);
/**
 * Do these games belong to the season whose official record is `official` (read on `officialDay`)?
 * Yes when they add up to it -- in full, or up to the day the record was read (games played after that, e.g. the NCAA
 * tournament, are newer than the record, not a contradiction).
 */
export function gamesMatchRecord(games, official, officialDay = '') {
  if (!official || official.wins == null) return null;
  if (same(tally(games), official)) return 'full';
  if (officialDay && same(tally(games, officialDay), official)) return 'through_record_date';
  return false;
}
const isNcaa = (g) => /ncaa/i.test(g.tournament);
const isConfTourney = (g) => !isNcaa(g) && /tournament|championship|tourney/i.test(g.tournament);

/**
 * One season's games -> notable results.
 * opponentInfo(name, season) -> { program, ncaa } | null   (our matched program record and whether it made that NCAA field)
 */
export function seasonResults(schedule, opponentInfo) {
  const games = (schedule.games || []).filter((g) => !g.exhibition);
  const played = games.filter((g) => g.result);
  const signature = [];
  for (const g of played) {
    if (g.result !== 'W') continue;
    const info = opponentInfo(g.opponent, schedule.season);
    const reasons = [];
    if (g.opp_rank) reasons.push(`ranked #${g.opp_rank} at the time`);
    if (info?.ncaa) reasons.push(`${schedule.season} NCAA tournament team`);
    if (reasons.length) signature.push({ ...g, reasons, opponent_slug: info?.program?.slug || '' });
  }
  signature.sort((a, b) => (a.opp_rank ?? 99) - (b.opp_rank ?? 99));
  return {
    season: schedule.season, source_url: schedule.source_url, read_at: schedule.read_at, record_check: schedule.record_check,
    games: games.length, played: played.length,
    signature_wins: signature.slice(0, 6),
    ranked_record: (() => { const r = played.filter((g) => g.opp_rank); return { wins: r.filter((g) => g.result === 'W').length, losses: r.filter((g) => g.result === 'L').length, ties: r.filter((g) => g.result === 'T').length }; })(),
    conference_tournament: played.filter(isConfTourney).map(({ date, opponent, opp_rank, result, gf, ga, note, tournament }) => ({ date, opponent, opp_rank, result, gf, ga, note, tournament })),
    ncaa_tournament: played.filter(isNcaa).map(({ date, opponent, opp_rank, result, gf, ga, note }) => ({ date, opponent, opp_rank, result, gf, ga, note })),
    recent: played.slice(-5).reverse().map(({ date, opponent, opp_rank, result, gf, ga, note, site }) => ({ date, opponent, opp_rank, result, gf, ga, note, site })),
  };
}

/** A schedule's opponent text -> lookup keys ("Miami (Fla.)" -> "miami-fla", "miami"). */
export function opponentKeys(name) {
  const base = String(name || '').replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  return [...new Set([slugify(name), slugify(base), slugify(base.replace(/^the\s+/i, '')), slugify(base.replace(/\bst\.?\b/gi, 'state')), slugify(base.replace(/\bstate\b/gi, 'st'))].filter(Boolean))];
}

/**
 * Conference table for one season, built from each member's official conference record (3 points a win, 1 a tie).
 * Tiebreakers are not applied, so teams level on points share a place.
 */
export function conferenceTable(entries) {
  const rowsWith = entries.filter((e) => e.conference_wins != null && e.conference_losses != null)
    .map((e) => ({ ...e, points: e.conference_wins * 3 + (e.conference_ties || 0), games: e.conference_wins + e.conference_losses + (e.conference_ties || 0) }));
  rowsWith.sort((a, b) => b.points - a.points || b.conference_wins - a.conference_wins || a.school_name.localeCompare(b.school_name));
  let place = 0; let prev = null;
  rowsWith.forEach((r, i) => { if (r.points !== prev) { place = i + 1; prev = r.points; } r.place = place; });
  return rowsWith;
}
