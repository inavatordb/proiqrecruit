/**
 * Adds cost, campus and field-of-study columns to server/seeds/recruiting/programs-scorecard.csv from the College Scorecard
 * details downloaded by fetch-scorecard-details.mjs (matched by the Scorecard id already on each row). Existing columns are kept.
 *
 *   node server/scripts/build-scorecard-campus.mjs
 *
 * Every value is a published Scorecard figure or a fixed label for a published Scorecard code; blanks stay blank.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsvWithHeader } from '../recruiting/core.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = path.join(root, 'data', 'import', 'scorecard', 'details');
const FILE = path.join(root, 'server', 'seeds', 'recruiting', 'programs-scorecard.csv');

// U.S. Dept. of Education (IPEDS) degree-of-urbanization codes, as published in the Scorecard data dictionary.
const LOCALE = { 11: 'City: Large', 12: 'City: Midsize', 13: 'City: Small', 21: 'Suburb: Large', 22: 'Suburb: Midsize', 23: 'Suburb: Small', 31: 'Town: Fringe', 32: 'Town: Distant', 33: 'Town: Remote', 41: 'Rural: Fringe', 42: 'Rural: Distant', 43: 'Rural: Remote' };
// Carnegie size & setting classification (four-year codes).
const SETTING = {
  6: 'Very small, primarily nonresidential', 7: 'Very small, primarily residential', 8: 'Very small, highly residential',
  9: 'Small, primarily nonresidential', 10: 'Small, primarily residential', 11: 'Small, highly residential',
  12: 'Medium, primarily nonresidential', 13: 'Medium, primarily residential', 14: 'Medium, highly residential',
  15: 'Large, primarily nonresidential', 16: 'Large, primarily residential', 17: 'Large, highly residential',
};
// Scorecard "program_percentage" keys -> CIP family names.
const FIELD = {
  agriculture: 'Agriculture', resources: 'Natural Resources & Conservation', architecture: 'Architecture', ethnic_cultural_gender: 'Area, Ethnic & Gender Studies',
  communication: 'Communication & Journalism', communications_technology: 'Communications Technologies', computer: 'Computer & Information Sciences',
  personal_culinary: 'Personal & Culinary Services', education: 'Education', engineering: 'Engineering', engineering_technology: 'Engineering Technologies',
  language: 'Foreign Languages & Literatures', family_consumer_science: 'Family & Consumer Sciences', legal: 'Legal Professions', english: 'English',
  humanities: 'Liberal Arts & Humanities', library: 'Library Science', biological: 'Biological & Biomedical Sciences', mathematics: 'Mathematics & Statistics',
  military: 'Military Technologies', multidiscipline: 'Multi/Interdisciplinary Studies', parks_recreation_fitness: 'Parks, Recreation, Leisure & Fitness',
  philosophy_religious: 'Philosophy & Religious Studies', theology_religious_vocation: 'Theology & Religious Vocations', physical_science: 'Physical Sciences',
  science_technology: 'Science Technologies', psychology: 'Psychology', security_law_enforcement: 'Homeland Security & Law Enforcement',
  public_administration_social_service: 'Public Administration & Social Service', social_science: 'Social Sciences', construction: 'Construction Trades',
  mechanic_repair_technology: 'Mechanic & Repair Technologies', precision_production: 'Precision Production', transportation: 'Transportation',
  visual_performing: 'Visual & Performing Arts', health: 'Health Professions', business_marketing: 'Business, Management & Marketing', history: 'History',
};

const read = (prefix) => {
  const m = new Map();
  if (!fs.existsSync(DIR)) return m;
  for (const f of fs.readdirSync(DIR).filter((x) => x.startsWith(prefix))) for (const r of JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')).results) m.set(String(r.id), r);
  return m;
};
const facts = read('facts-'); const majors = read('majors-');
const day = (() => { const f = fs.readdirSync(DIR).filter((x) => x.startsWith('facts-')).sort()[0]; return f ? JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')).fetched_at.slice(0, 10) : ''; })();

const NEW = ['tuition_in_state', 'tuition_out_of_state', 'cost_of_attendance', 'room_board_on_campus', 'books_supplies', 'avg_net_price', 'graduation_rate', 'retention_rate',
  'student_faculty_ratio', 'locale', 'campus_setting', 'religious_affiliated', 'hbcu', 'top_fields', 'academic_programs'];
const csv = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const pct = (x) => (x == null ? '' : Math.round(x * 1000) / 10);
const money = (x) => (x == null ? '' : Math.round(x));

const raw = fs.readFileSync(FILE, 'utf8');
const { header, rows } = parseCsvWithHeader(raw);
const cols = [...header.filter((h) => !NEW.includes(h)), ...NEW];
let filled = 0; let withMajors = 0;
const out = [cols.join(',')];
for (const r of rows) {
  const id = (String(r.source_url || '').match(/\?(\d{6,})/) || [])[1];
  const s = id && facts.get(id);
  if (s) {
    filled++;
    const fields = Object.entries(FIELD).map(([k, label]) => [label, s[`latest.academics.program_percentage.${k}`]]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const mj = majors.get(id)?.majors || [];
    const titles = [...new Set(mj.map((x) => x.title))].sort();
    if (titles.length) withMajors++;
    Object.assign(r, {
      tuition_in_state: money(s['latest.cost.tuition.in_state']), tuition_out_of_state: money(s['latest.cost.tuition.out_of_state']),
      cost_of_attendance: money(s['latest.cost.attendance.academic_year']), room_board_on_campus: money(s['latest.cost.roomboard.oncampus']),
      books_supplies: money(s['latest.cost.booksupply']), avg_net_price: money(s['latest.cost.avg_net_price.overall']),
      graduation_rate: pct(s['latest.completion.rate_suppressed.overall']), retention_rate: pct(s['latest.student.retention_rate.four_year.full_time']),
      student_faculty_ratio: s['latest.student.demographics.student_faculty_ratio'] ?? '',
      locale: LOCALE[s['school.locale']] || '', campus_setting: SETTING[s['school.carnegie_size_setting']] || '',
      religious_affiliated: s['school.religious_affiliation'] > 0 ? 'yes' : (s['school.religious_affiliation'] === null ? 'no' : ''),
      hbcu: s['school.minority_serving.historically_black'] === 1 ? 'yes' : s['school.minority_serving.historically_black'] === 0 ? 'no' : '',
      top_fields: fields.slice(0, 8).map(([l, v]) => `${l} ${pct(v)}%`).join('; '),
      academic_programs: titles.join('; '),
    });
    if (day) r.source_name = `College Scorecard, read ${day}`;
  }
  out.push(cols.map((c) => csv(r[c])).join(','));
}
fs.writeFileSync(FILE, out.join('\n') + '\n');
console.log(`${rows.length} rows; ${filled} with cost/campus facts; ${withMajors} with a majors list (${majors.size} schools downloaded)`);
