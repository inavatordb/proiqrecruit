#!/usr/bin/env node
// National polls (IWSOC Coaches Poll in partnership with United Soccer Coaches) for D1 and D2 women,
// read from the official unitedsoccercoaches.org rankings pages. Past seasons come from the Internet
// Archive's copy of that same official page, taken after the season ended (the page only shows one season).
//
//   node server/scripts/fetch-polls.mjs            fetch (cached in data/import/polls) and write seeds/recruiting/rankings-polls.csv
//   node server/scripts/fetch-polls.mjs --refresh  re-download the current season's pages
//
// Every row keeps the official page (or archived copy) as its source. Schools we can't match to a program are
// listed in data/import/polls/UNMATCHED.md instead of being guessed.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRecruitingService } from '../recruiting/service.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..', '..');
const CACHE = path.join(ROOT, 'data', 'import', 'polls');
const SEEDS = path.join(here, '..', 'seeds', 'recruiting');
const REFRESH = process.argv.includes('--refresh');
const UA = 'Mozilla/5.0 (compatible; ProIQRecruitBot/1.0)';
const PAGE = { D1: 'https://unitedsoccercoaches.org/rankings/college-rankings/ncaa-di-women/', D2: 'https://unitedsoccercoaches.org/rankings/college-rankings/ncaa-dii-women/' };
const SEASONS = [2026, 2025, 2024, 2023];
const CURRENT = 2026;
const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };

fs.mkdirSync(CACHE, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  // web.archive.org answers Node's HTTP client with 429 but serves curl normally.
  if (/web\.archive\.org/.test(url)) {
    for (let i = 0; i < 3; i++) {
      try { const t = execFileSync('curl', ['-s', '-f', '-L', '--max-time', '90', '-A', UA, url], { maxBuffer: 64 * 1024 * 1024 }).toString('utf8'); if (t.length > 1000) return t; } catch { /* retry */ }
      await sleep(20000 * (i + 1));
    }
    return null;
  }
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) });
      if (res.ok) return await res.text();
      if (res.status === 404) return null;
      if (res.status === 429) { console.log(`  rate limited by ${new URL(url).host}; waiting ${i + 1} min`); await sleep(60000 * (i + 1)); continue; }
    } catch { /* retry */ }
    await sleep(5000 * (i + 1));
  }
  return null;
}
/** Archived copies of the official page saved during or just after the season, newest first. */
async function archivedUrls(page, season) {
  const t = await get(`https://web.archive.org/cdx/search/cdx?url=${page.replace(/^https:\/\//, '')}&from=${season}0801&to=${season + 1}0715&output=json&filter=statuscode:200&collapse=timestamp:8`);
  let rows = [];
  try { rows = JSON.parse(t || '[]').slice(1); } catch { /* none */ }
  return rows.map((r) => r[1]).sort().reverse().map((ts) => `https://web.archive.org/web/${ts}id_/${page}`);
}

const strip = (s) => String(s).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, "'").replace(/&#8211;|&ndash;/g, '-').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/** Every poll table on the page: { label, poll ('preseason'|'final'|week no.), date, rows:[{rank, school, record}] }. */
export function parsePolls(html) {
  const out = [];
  const re = /<table class="rankingsTable"[\s\S]*?<\/table>/g;
  let last = 0; let m;
  while ((m = re.exec(html))) {
    const h2s = [...html.slice(last, m.index).matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/g)];
    last = m.index + m[0].length;
    const before = h2s.length ? strip(h2s[h2s.length - 1][1]) : '';
    const head = before.match(/^(?:National\s*-\s*)?(.+?)\s*-\s*([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);
    if (!head) continue;
    const mo = MONTHS[head[2].toLowerCase()]; if (!mo) continue;
    const date = `${head[4]}-${String(mo).padStart(2, '0')}-${String(+head[3]).padStart(2, '0')}`;
    const label = head[1].trim();
    const wk = label.match(/Poll\s*(\d{1,2})/i);
    const poll = /pre-?season/i.test(label) ? 'preseason' : /final/i.test(label) ? 'final' : wk ? +wk[1] : null;
    if (poll == null) continue;
    const rows = [];
    for (const r of m[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
      const cell = (cls) => strip((r[1].match(new RegExp(`<td class="${cls}"[^>]*>([\\s\\S]*?)</td>`)) || [])[1] || '');
      const rank = parseInt(cell('tdRank'), 10); const school = cell('tdSchool');
      if (rank && school) rows.push({ rank, school, record: cell('tdRecord') });
    }
    if (rows.length >= 10) out.push({ label, poll, date, rows });
  }
  return out;
}

/** The season a set of polls belongs to: the fall year of their dates (Jan polls count to the fall before). */
const seasonOf = (date) => { const [y, mo] = date.split('-').map(Number); return mo <= 6 ? y - 1 : y; };

// Our programs, with every name we know them by.
const store = new Map();
const svc = createRecruitingService({ loadEntity: (n) => { if (!store.has(n)) store.set(n, new Map()); return store.get(n); }, persistEntity: () => {}, seedDir: SEEDS });
svc.bootstrap();
const programs = [...store.get('CollegeProgram').values()].filter((p) => p.sport === 'womens-soccer' && ['D1', 'D2'].includes(p.division));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/\bst\.?\s/g, 'saint ').replace(/['’.,()]/g, '').replace(/[-–—]/g, ' ')
  .replace(/^the /, '').replace(/\s+/g, ' ').trim();
const core = (s) => norm(s).replace(/\b(university|college|of|the|at)\b/g, ' ').replace(/\s+/g, ' ').trim();
const byName = { D1: new Map(), D2: new Map() };
const add = (div, key, p) => { if (!key) return; const m = byName[div]; m.set(key, m.has(key) && m.get(key) !== p ? 'AMBIGUOUS' : p); };
for (const p of programs) for (const n of [p.official_school_name, p.school_name, p.school_short_name, ...(p.aliases || [])]) { add(p.division, norm(n), p); add(p.division, `core:${core(n)}`, p); }
const MANUAL = {
  // Poll spellings that differ from the federal/official names we store. Each checked against the program's own site.
  'louisiana state university': 'LSU', 'texas christian university': 'TCU', 'brigham young university': 'BYU', 'university of california los angeles': 'UCLA',
  'southern methodist university': 'SMU', 'university of southern california': 'USC', 'university of central florida': 'UCF', 'virginia tech': 'Virginia Tech',
  'university of colorado': 'Colorado', 'kutztown university': 'Kutztown University of Pennsylvania', 'slippery rock university': 'Slippery Rock University of Pennsylvania',
  'cal poly pomona': 'California State Polytechnic University, Pomona (Cal Poly Pomona)', 'florida tech': 'Florida Institute of Technology',
  'embry riddle aeronautical university fla': 'Embry-Riddle Aeronautical University',
  'bloomsburg university': 'Commonwealth University-Bloomsburg', 'east stroudsburg university': 'East Stroudsburg University of Pennsylvania',
  'cal poly humboldt': 'California State Polytechnic University, Humboldt (Cal Poly Humboldt)', 'jefferson university': 'Thomas Jefferson University (Jefferson)',
  'maryville university of saint louis': 'Maryville University', 'westminster university utah': 'Westminster University',
  'university of connecticut': 'UConn', 'university of mississippi': 'Ole Miss', 'university of miami': 'Miami (FL)', 'university of miami fl': 'Miami (FL)',
};
const bySchoolName = { D1: new Map(), D2: new Map() };
for (const p of programs) bySchoolName[p.division].set(norm(p.school_name), p);
function match(div, name) {
  const n = norm(name.replace(/\s*-\s*\[d[i]+\]\s*$/i, ''));
  const ok = (h) => (h && h !== 'AMBIGUOUS' ? h : null);
  if (MANUAL[n]) return ok(bySchoolName[div].get(norm(MANUAL[n])));
  const hit = ok(byName[div].get(n)) || ok(byName[div].get(`core:${core(n)}`));
  if (hit) return hit;
  // A school that has since changed division (e.g. Mercyhurst, West Florida moved D2 -> D1) keeps its earlier polls.
  const other = div === 'D1' ? 'D2' : 'D1';
  return ok(byName[other].get(n)) || ok(byName[other].get(`core:${core(n)}`));
}

const rows = []; const unmatched = new Map(); const report = [];
for (const div of ['D1', 'D2']) {
  for (const season of SEASONS) {
    const file = path.join(CACHE, `${div}-${season}.html`);
    const seasonPolls = (h) => (h ? parsePolls(h).filter((p) => seasonOf(p.date) === season) : []);
    let html = fs.existsSync(file) && !(REFRESH && season === CURRENT) ? fs.readFileSync(file, 'utf8') : null;
    let src = fs.existsSync(`${file}.url`) ? fs.readFileSync(`${file}.url`, 'utf8').trim() : '';
    if (!seasonPolls(html).length) {
      // The live page for this season; for past seasons the newest archived copy that still shows them.
      const candidates = season === CURRENT ? [PAGE[div]] : (await archivedUrls(PAGE[div], season)).slice(0, 10);
      html = null;
      for (const c of candidates) {
        const h = await get(c);
        if (seasonPolls(h).length) { html = h; src = c; break; }
      }
      if (!html) { report.push(`${div} ${season}: none of ${candidates.length} official/archived copies shows ${season} polls`); continue; }
      fs.writeFileSync(file, html); fs.writeFileSync(`${file}.url`, src);
    }
    const polls = seasonPolls(html);
    const shown = src.replace(/\/web\/(\d+)id_\//, '/web/$1/');
    const last = polls.reduce((a, b) => (a.date > b.date ? a : b));
    report.push(`${div} ${season}: ${polls.length} polls (${polls.map((p) => p.poll).join(', ')}), last ${last.date}, from ${shown}`);
    for (const poll of polls) {
      for (const r of poll.rows) {
        const p = match(div, r.school);
        if (!p) { const k = `${div} | ${r.school}`; unmatched.set(k, (unmatched.get(k) || 0) + 1); continue; }
        // The last poll of a finished season (published in December or January, after the College Cup) is its final poll.
        const postSeason = /-(12|01)-/.test(last.date);
        const type = poll.poll === 'preseason' ? 'Preseason' : poll.poll === 'final' || (poll === last && season < CURRENT && postSeason) ? 'Final' : `Week ${poll.poll}`;
        rows.push([p.program_code || p.id, season, 'United Soccer Coaches', type, r.rank, poll.date, shown, 'united_soccer_coaches', 'yes', poll.date,
          `IWSOC Coaches Poll / United Soccer Coaches ${poll.label}${r.record ? `, record ${r.record}` : ''}${season < CURRENT ? ' (Internet Archive copy of the official page)' : ''}`]);
      }
    }
  }
}
const q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const header = 'program_id,season,ranking_organization,ranking_type,ranking,ranking_date,source_url,source_type,verified,last_verified_at,notes';
fs.writeFileSync(path.join(SEEDS, 'rankings-polls.csv'), [header, ...rows.map((r) => r.map(q).join(','))].join('\r\n') + '\r\n');
fs.writeFileSync(path.join(CACHE, 'UNMATCHED.md'), `# Poll schools not matched to a program\n\n${[...unmatched].sort().map(([k, n]) => `- ${k} (${n} polls)`).join('\n') || 'None.'}\n`);
console.log(report.join('\n'));
console.log(`${rows.length} ranking rows; ${unmatched.size} poll school names not matched (see data/import/polls/UNMATCHED.md)`);
