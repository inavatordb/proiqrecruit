/**
 * Turns the crawl cache (data/import/crawl/cache/*.json) into seed CSVs plus a per-conference coverage report.
 *
 *   node server/scripts/build-crawl-seeds.mjs [--no-probe]
 *
 * seasons-crawl.csv  completed seasons read from the team's own schedule page (Verified, source = that page)
 * coaches-crawl.csv  the staff page as printed (Verified, source = that page); emails/phones only if printed there
 * programs-crawl.csv official camps-page link (after a HEAD/GET check) and the athletics academic-support page; Needs Review
 * rosters-crawl.json the current official roster (players as printed) per program
 * schedules-crawl.json game results per season from the official schedule page, kept only when the games add up to the
 *                    official season record (or no record is on file and the page is not a copy of another season's page)
 * The season in progress (current calendar year) is skipped: a partial record is not a season result.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gamesMatchRecord } from '../recruiting/teamData.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CACHE = path.join(root, 'data', 'import', 'crawl', 'cache');
const SEEDS = path.join(root, 'server', 'seeds', 'recruiting');
const today = new Date().toISOString().slice(0, 10);
/** The day a page was actually read (not the day this script ran). */
const dayOf = (iso, c) => String(iso || c.fetched_at || today).slice(0, 10);
const di = process.argv.indexOf('--division'); const DIVISION = di >= 0 ? process.argv[di + 1] : 'D1';
const SUFFIX = DIVISION === 'D1' ? '' : '-' + DIVISION.toLowerCase();
const PROBE = !process.argv.includes('--no-probe');
const CURRENT_YEAR = new Date().getFullYear();

const csv = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const line = (a) => a.map(csv).join(',');

/** "Chugger Adair" / 'Matt "Chugger" Adair' -> first/last. Suffixes stay on the last name. */
function splitName(full) {
  let n = full.replace(/\s+/g, ' ').trim();
  const nick = n.match(/["â€œ'â€˜]([^"â€'â€™]{2,20})["â€'â€™]/);
  if (nick) n = n.replace(nick[0], ' ').replace(/\s+/g, ' ').trim();
  const parts = n.split(' ');
  const suffix = /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(parts[parts.length - 1]) ? parts.pop() : '';
  const last = parts.pop() + (suffix ? ` ${suffix}` : '');
  return { first: parts.join(' '), last };
}

const institutional = (e) => /^[\w.+-]+@[\w-]+(\.[\w-]+)*\.(edu|org)$/i.test(e);

async function alive(url) {
  try {
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ProIQRecruitBot/1.0)' } });
    return r.ok || [401, 403].includes(r.status) ? r.url : '';
  } catch { return ''; }
}

const files = fs.readdirSync(CACHE).filter((f) => f.endsWith('.json'));
const caches = files.map((f) => JSON.parse(fs.readFileSync(path.join(CACHE, f), 'utf8'))).filter((c) => (c.division || 'D1') === DIVISION);

const seasons = [['program_id', 'school_name', 'season', 'wins', 'losses', 'ties', 'conference_wins', 'conference_losses', 'conference_ties', 'conference', 'source_url', 'source_name', 'source_type', 'verified', 'last_verified_at', 'notes']];
const coaches = [['program_id', 'school_name', 'first_name', 'last_name', 'title', 'email', 'phone', 'profile_url', 'source_url', 'source_name', 'source_type', 'verified', 'last_verified_at', 'notes']];
const programs = [['program_id', 'school_name', 'sport', 'gender', 'division', 'camps_url', 'athletics_academics_url', 'source_url', 'source_name', 'source_type', 'verified', 'notes']];
const rosters = []; const schedules = []; const rosterStats = { ok: 0, failed: 0 }; const gameStats = { ok: 0, mismatch: 0, duplicate: 0, failed: 0 };
const stats = new Map();
const stat = (c) => { const k = c.conference || 'Unknown'; if (!stats.has(k)) stats.set(k, { n: 0, coaches: 0, seasons: 0, seasonsPossible: 0, camps: 0, failed: [] }); return stats.get(k); };

const probeQueue = [];
for (const c of caches.sort((a, b) => (a.conference || '').localeCompare(b.conference || '') || a.school_name.localeCompare(b.school_name))) {
  const st = stat(c); st.n++;
  const why = [];
  if (c.coaches?.ok) {
    st.coaches++;
    for (const r of c.coaches.rows) {
      const { first, last } = splitName(r.name);
      if (!first || !last) continue;
      const email = institutional(r.email || '') ? r.email : '';
      coaches.push([c.program_id, c.school_name, first, last, r.title, email, r.phone || '', '', c.coaches.url, `Official athletics staff page, read ${dayOf(c.coaches.read_at, c)}`, 'official_university', 'yes', dayOf(c.coaches.read_at, c), '']);
    }
  } else why.push(`coaches: ${c.coaches?.reason || 'not crawled'}`);
  let got = 0; let need = 0;
  for (const [y, s] of Object.entries(c.seasons || {})) {
    // The current season is included once its regular season is over (from November); the note says when the page was read,
    // since a team still in the postseason can add games after that.
    const live = Number(y) >= CURRENT_YEAR;
    if (live && new Date().getMonth() < 10) continue;
    need++;
    if (!s?.ok) { why.push(`${y}: ${s?.reason || 'not crawled'}`); continue; }
    // A current-season reading taken mid-season (before November) is a partial record: leave it out rather than show it as the season.
    if (live && dayOf(s.read_at, c) < `${CURRENT_YEAR}-11-01`) { why.push(`${y}: only a mid-season reading (${dayOf(s.read_at, c)}); re-read failed: ${s.refresh_failed || 'unknown'}`); continue; }
    got++;
    const o = s.overall; const k = s.conf;
    seasons.push([c.program_id, c.school_name, y, o.wins, o.losses, o.ties, k?.wins ?? '', k?.losses ?? '', k?.ties ?? '', '', s.url, `Official ${y} schedule/results page, read ${dayOf(s.read_at, c)}`, 'official_university', 'yes', dayOf(s.read_at, c), live ? `Record as of ${dayOf(s.read_at, c)}; postseason games after that date are not included.` : '']);
  }
  st.seasons += got; st.seasonsPossible += need;

  // Roster: the page's own season when printed, else the season being (or just) played when it was read.
  if (c.roster?.ok) {
    const readDay = dayOf(c.roster.read_at, c); const readYear = Number(readDay.slice(0, 4));
    const fallSeason = Number(readDay.slice(5, 7)) >= 7 ? readYear : readYear - 1;
    rosters.push({ program_id: c.program_id, school_name: c.school_name, season: c.roster.season || fallSeason, season_on_page: !!c.roster.season, source_url: c.roster.url, read_at: readDay, players: c.roster.players });
    rosterStats.ok++;
  } else if (c.roster) { rosterStats.failed++; why.push(`roster: ${c.roster.reason || 'not read'}`); }

  // Game results: only seasons whose games are demonstrably that season.
  const sig = (g) => (g.games || []).filter((x) => x.result).map((x) => `${x.date}|${x.opponent}|${x.gf}-${x.ga}`).join(';');
  const gameYears = Object.entries(c.games || {}).filter(([, g]) => g?.ok);
  for (const [y, g] of Object.entries(c.games || {})) {
    if (!g?.ok) { gameStats.failed++; continue; }
    // Sidearm's /schedule/text/ view has served other schools' and other seasons' games: never trust it.
    if (/\/schedule\/text\b/.test(g.url || '')) { gameStats.failed++; continue; }
    const official = c.seasons?.[y]?.ok ? c.seasons[y].overall : null;
    const r = g.record;
    const check = official ? gamesMatchRecord(g.games, official, dayOf(c.seasons[y].read_at, c)) : null;
    const same = !!check;
    if (official && !same) { gameStats.mismatch++; why.push(`${y} results: games add up to ${r.wins}-${r.losses}-${r.ties}, official record ${official.wins}-${official.losses}-${official.ties}`); continue; }
    // The season record was read before later games (e.g. the NCAA tournament): the newer results page has the fuller record.
    if (check === 'through_record_date') {
      const row = seasons.find((s) => s[0] === c.program_id && String(s[2]) === String(y));
      if (row) { row[3] = r.wins; row[4] = r.losses; row[5] = r.ties; row[10] = g.url; row[11] = `Official ${y} schedule/results page, read ${dayOf(g.read_at, c)}`; row[14] = dayOf(g.read_at, c); row[15] = `Record as of ${dayOf(g.read_at, c)}, from the game results on the official schedule page.`; }
    }
    if (!official && gameYears.some(([y2, g2]) => y2 !== y && sig(g2) === sig(g))) { gameStats.duplicate++; why.push(`${y} results: page repeats another season's games`); continue; }
    gameStats.ok++;
    schedules.push({ program_id: c.program_id, school_name: c.school_name, season: Number(y), source_url: g.url, read_at: dayOf(g.read_at, c), record_check: same ? 'matches_official_record' : 'no_official_record', record: r, games: g.games });
    // A season with no record on file gets one tallied from its official results page (completed seasons only).
    if (!official && Number(y) < CURRENT_YEAR) {
      seasons.push([c.program_id, c.school_name, y, r.wins, r.losses, r.ties, '', '', '', '', g.url, `Official ${y} schedule/results page, read ${dayOf(g.read_at, c)}`, 'official_university', 'yes', dayOf(g.read_at, c), 'Record tallied from the game results on the official schedule page.']);
    }
  }
  if (c.camps_url) probeQueue.push({ c, st });
  if (why.length) st.failed.push(`${c.school_name} â€” ${why.join('; ')}`);
  if (c.camps_url || c.academics_url) programs.push([c.program_id, c.school_name, 'soccer', 'women', DIVISION, '', c.academics_url || '', c.camps_url || c.academics_url, `Official ${c.camps_url ? 'camps link' : 'academics link'} found on team site, read ${today}`, 'official_university', 'no', '']);
}

// Camps: only an official camps page that actually loads; the individual camps (dates, prices) are not read.
const campsByProgram = new Map();
if (PROBE) {
  let i = 0;
  const worker = async () => {
    while (i < probeQueue.length) {
      const { c, st } = probeQueue[i++];
      const url = await alive(c.camps_url);
      if (url) { campsByProgram.set(c.program_id, url); st.camps++; }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}
// Seeds that already carry a camps link keep it (two files disagreeing would flip-flop at every boot).
const taken = new Set();
for (const f of fs.readdirSync(SEEDS).filter((x) => /^programs-.*\.csv$/.test(x) && !/crawl/.test(x))) {
  const [h, ...r] = fs.readFileSync(path.join(SEEDS, f), 'utf8').split(/\r?\n/); const cols = h.split(',');
  const ci = cols.indexOf('camps_url');
  if (ci >= 0) for (const l of r) { const m = l.match(/^([^,]+),/); if (m && l.split(',')[ci]) taken.add(m[1]); }
}
for (const row of programs.slice(1)) row[5] = campsByProgram.get(row[0]) || '';
for (let i = programs.length - 1; i > 0; i--) { if (taken.has(programs[i][0])) programs[i][5] = ''; if (!programs[i][5] && !programs[i][6]) programs.splice(i, 1); }
// A programs row that adds nothing (no camps link) would only rewrite the soccer page; keep it, the page is verified reachable.

fs.writeFileSync(path.join(SEEDS, `seasons-crawl${SUFFIX}.csv`), seasons.map(line).join('\n') + '\n');
fs.writeFileSync(path.join(SEEDS, `coaches-crawl${SUFFIX}.csv`), coaches.map(line).join('\n') + '\n');
fs.writeFileSync(path.join(SEEDS, `programs-crawl${SUFFIX}.csv`), programs.map(line).join('\n') + '\n');
// One record per line keeps the diffs readable.
const jsonLines = (a) => `[\n${a.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`;
if (rosters.length) fs.writeFileSync(path.join(SEEDS, `rosters-crawl${SUFFIX}.json`), jsonLines(rosters));
if (schedules.length) fs.writeFileSync(path.join(SEEDS, `schedules-crawl${SUFFIX}.json`), jsonLines(schedules));

const md = [`# Official-site crawl â€” coverage report (${today})`, '',
  `${caches.length} ${DIVISION} programs crawled. Coaches and season records were read from each team's own athletics site; nothing was guessed.`,
  `${new Date().getMonth() < 10 ? `Completed seasons only (${CURRENT_YEAR} is in progress).` : `${CURRENT_YEAR} records are as of the date each page was read.`} Camps: only a link to the official camps page was collected (checked to load); individual camp dates and prices are not imported.`, '',
  '| Conference | Programs | Staff found | Seasons found | Camps link |', '|---|---|---|---|---|'];
for (const [k, s] of [...stats].sort()) md.push(`| ${k} | ${s.n} | ${s.coaches}/${s.n} | ${s.seasons}/${s.seasonsPossible} | ${s.camps}/${s.n} |`);
md.push('', '## What could not be read', '');
for (const [k, s] of [...stats].sort()) { if (!s.failed.length) continue; md.push(`### ${k}`, ...s.failed.map((f) => `- ${f}`), ''); }
fs.mkdirSync(path.join(root, 'data', 'import', 'crawl'), { recursive: true });
fs.writeFileSync(path.join(root, 'data', 'import', 'crawl', `REPORT${SUFFIX}.md`), md.join('\n'));
console.log(`seasons ${seasons.length - 1}, coaches ${coaches.length - 1}, programs ${programs.length - 1}, camps links ${campsByProgram.size}, rosters ${JSON.stringify(rosterStats)}, game seasons ${JSON.stringify(gameStats)}`);
