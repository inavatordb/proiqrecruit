/**
 * Cost, campus and field-of-study facts from the U.S. Department of Education College Scorecard (public federal data) for the
 * schools already matched in server/seeds/recruiting/programs-scorecard.csv (by Scorecard id), into data/import/scorecard/details/.
 *
 *   node server/scripts/fetch-scorecard-details.mjs            # SCORECARD_API_KEY if set, else the public DEMO_KEY (10 requests/hour)
 *   node server/scripts/fetch-scorecard-details.mjs --majors   # the bachelor's degree programs each school reports (titles only)
 *
 * Resumable: one file per batch; a rate limit waits and retries. Nothing is guessed -- a field Scorecard leaves blank stays blank.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from '../recruiting/core.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = path.join(root, 'data', 'import', 'scorecard', 'details');
fs.mkdirSync(DIR, { recursive: true });
const KEY = process.env.SCORECARD_API_KEY || 'DEMO_KEY';
const MAJORS = process.argv.includes('--majors');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const csv = fs.readFileSync(path.join(root, 'server', 'seeds', 'recruiting', 'programs-scorecard.csv'), 'utf8');
const ids = [...new Set(parseCsv(csv).map((r) => (String(r.source_url || '').match(/\?(\d{6,})/) || [])[1]).filter(Boolean))].sort();
console.log(`${ids.length} Scorecard schools`);

const FIELDS = ['id', 'school.name', 'school.locale', 'school.carnegie_size_setting', 'school.religious_affiliation', 'school.minority_serving.historically_black',
  'latest.cost.tuition.in_state', 'latest.cost.tuition.out_of_state', 'latest.cost.attendance.academic_year', 'latest.cost.roomboard.oncampus',
  'latest.cost.roomboard.offcampus', 'latest.cost.booksupply', 'latest.cost.avg_net_price.overall', 'latest.completion.rate_suppressed.overall',
  'latest.student.retention_rate.four_year.full_time', 'latest.student.demographics.student_faculty_ratio', 'latest.academics.program_percentage'];

const size = 100;
for (let i = 0; i < ids.length; i += size) {
  const batch = ids.slice(i, i + size);
  const file = path.join(DIR, `${MAJORS ? 'majors' : 'facts'}-${String(i / size).padStart(3, '0')}.json`);
  if (fs.existsSync(file)) continue;
  const fields = MAJORS ? 'id,latest.programs.cip_4_digit.code,latest.programs.cip_4_digit.title,latest.programs.cip_4_digit.credential.level' : FIELDS.join(',');
  const url = `https://api.data.gov/ed/collegescorecard/v1/schools?api_key=${KEY}&id=${batch.join(',')}&per_page=${size}&fields=${fields}`;
  for (;;) {
    const res = await fetch(url, { signal: AbortSignal.timeout(180000) }).catch((e) => ({ ok: false, status: e.message }));
    if (res.status === 429) { console.log(`batch ${i / size}: rate limited, waiting 10 minutes`); await sleep(10 * 60 * 1000); continue; }
    if (!res.ok) { console.log(`batch ${i / size}: ${res.status}, retrying in 1 minute`); await sleep(60000); continue; }
    const body = await res.json();
    // Majors: keep only bachelor's programs (credential level 3) and their titles -- the rest of each record is large and unused.
    const results = MAJORS ? body.results.map((r) => ({ id: r.id, majors: (r['latest.programs.cip_4_digit'] || []).filter((p) => p.credential?.level === 3).map((p) => ({ code: p.code, title: String(p.title || '').replace(/\.$/, '') })) })) : body.results;
    fs.writeFileSync(file, JSON.stringify({ fetched_at: new Date().toISOString(), ids: batch, results }));
    console.log(`batch ${i / size} saved (${results.length} schools)`);
    break;
  }
  await sleep(1500);
}
console.log('done');
