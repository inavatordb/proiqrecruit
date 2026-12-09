/**
 * Parsers for official athletics sites (Sidearm "Nuxt" sites and WMT Digital sites). Pure functions: HTML in, data out.
 * A parser returns nothing/ok:false when a page does not look right -- it never fills gaps.
 */
const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&nbsp;': ' ', '&rsquo;': '’', '&lsquo;': '‘', '&ndash;': '–', '&mdash;': '—' };
export const decode = (s) => String(s).replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e) => {
  if (ENT[m]) return ENT[m];
  if (e[0] === '#') { const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
  return m;
});
export const strip = (h) => decode(String(h).replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** Every <table> as { before, headers, rows:[[{th,text,mail}]] }. */
export function tables(html) {
  const out = [];
  const re = /<table[\s\S]*?<\/table>/gi; let m;
  while ((m = re.exec(html))) {
    const t = m[0];
    const before = strip(html.slice(Math.max(0, m.index - 600), m.index)).slice(-120);
    const rows = [...t.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((r) => [...r[0].matchAll(/<t([dh])[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => ({ th: c[1] === 'h', text: strip(c[2]), mail: (c[2].match(/mailto:([^"'?\s>]+)/i) || [])[1] || '' })));
    const head = rows.find((r) => r.some((c) => c.th)) || rows[0] || [];
    out.push({ before, headers: head.map((c) => c.text.toLowerCase()), rows: rows.filter((r) => r !== head && r.length) });
  }
  return out;
}

const COACH_TITLE = /coach|director of (soccer )?operations|recruiting|operations|volunteer|player development|analyst/i;
const NOT_COACH = /trainer|athletic communications|sports information|strength|performance coach|nutrition|academic|compliance|equipment|video|marketing|ticket|sport psychology|mental|physician|doctor|\bSWA\b|athletics director/i;
const okPerson = (name, title) => name && title && !/\d/.test(name) && name.split(' ').length >= 2 && name.length <= 50 && COACH_TITLE.test(title) && !NOT_COACH.test(title);

/** WMT Digital layouts: cards/list items inside "...roster-staff-members-(card|list)-item". */
function wmtStaff(html) {
  const start = html.indexOf('roster-staff-members');
  if (start < 0) return [];
  const chunks = html.slice(start).split(/(?=<(?:div|li)[^>]*class="[^"]*roster-staff-members-(?:card|list)-item)/).slice(1);
  const found = [];
  for (const c of chunks) {
    const body = c.slice(0, 2500);
    const pos = (body.match(/class="[^"]*position[^"]*"[^>]*>([^<]+)</) || [])[1];
    const link = (body.match(/<a\b[^>]*href="[^"]*\/staff\/[^"]*"[^>]*>\s*([^<>]{3,50}?)\s*<\/a>/) || [])[1];
    const alt = (body.match(/<img[^>]*alt="([^"]{3,50})"/) || [])[1];
    const heading = (body.match(/class="[^"]*(?:card|item)__title[^"]*"[^>]*>(?:<!--\[-->)*\s*(?:<a[^>]*>)?\s*([^<>]{3,50}?)\s*</) || [])[1];
    const name = decode(link || heading || alt || '').replace(/\s+/g, ' ').trim();
    const title = decode(pos || '').replace(/\s+/g, ' ').trim();
    if (okPerson(name, title)) found.push({ name, title, email: '', phone: '' });
  }
  return found;
}

/** Staff table (Sidearm) -> [{name,title,email,phone}]. Only the "Coaching Staff" table, never "Support Staff". */
export function parseCoaches(html) {
  const wmt = wmtStaff(html);
  if (wmt.length) return wmt;
  const found = [];
  for (const t of tables(html)) {
    let ni = t.headers.findIndex((h) => /^name/.test(h)); let ti = t.headers.findIndex((h) => /title|position/.test(h));
    if ((ni < 0 || ti < 0) && /coach/i.test(t.before) && t.rows.length) { // some sites leave the header cells empty: infer the columns from the content
      ni = 0; ti = (t.rows[0] || []).findIndex((_, c) => t.rows.some((r) => /coach/i.test(r[c]?.text || '')));
    }
    if (ni < 0 || ti < 0 || ni === ti) continue;
    if (/support|administrat|medical|athletic training/i.test(t.before)) continue;
    const ei = t.headers.findIndex((h) => /e-?mail/.test(h)); const pi = t.headers.findIndex((h) => /phone/.test(h));
    for (const r of t.rows) {
      const name = (r[ni]?.text || '').replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
      const title = (r[ti]?.text || '').trim();
      if (!okPerson(name, title)) continue;
      let email = r.map((c) => c.mail).find(Boolean) || ''; if (!email && ei >= 0) email = ((r[ei]?.text || '').match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i) || [])[0] || '';
      const phone = pi >= 0 ? ((r[pi]?.text || '').match(/\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/) || [])[0] || '' : '';
      found.push({ name, title, email: email.toLowerCase(), phone });
    }
    if (found.length) break;
  }
  return found;
}

const triple = (w, l, t) => ({ wins: +w, losses: +l, ties: t === undefined || t === '' ? 0 : +t });
/** Season summary from a schedule page. Rejects a page that does not demonstrably show the requested season. */
export function parseSeason(html, year) {
  const text = strip(html);
  // ISO game times, with or without milliseconds and a UTC offset ("2026-08-16T18:00:00" / "2026-08-16T18:00:00.000-07:00")
  const dates = [...html.matchAll(/"(\d{4})-(\d{2})-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?"/g)].map((d) => [+d[1], +d[2]]);
  const inSeason = dates.filter(([y, mo]) => y === year && mo >= 8 && mo <= 12).length;
  const textYears = (text.match(new RegExp(`(Aug|Sep|Oct|Nov|Dec)[a-z]* \\d{1,2},? ${year}`, 'g')) || []).length;
  const selected = (html.match(/<option value="(\d{4})"[^>]*selected/) || [])[1];
  if (selected && Number(selected) !== year) return { ok: false, reason: `page shows season ${selected}` };
  if (!selected && inSeason < 5 && textYears < 3) return { ok: false, reason: `page does not show ${year} games` };
  let o = text.match(/Overall Wins (\d+) Losses (\d+)(?: Ties (\d+))?/i);
  let c = text.match(/Conf(?:erence)? Wins (\d+) Losses (\d+)(?: Ties (\d+))?/i);
  if (!o) { o = text.match(/Overall:?\s*(\d+)-(\d+)(?:-(\d+))?/i); c = c || text.match(/Conf(?:erence|\.)?:?\s*(\d+)-(\d+)(?:-(\d+))?/i); }
  if (!o) return { ok: false, reason: 'no overall record on page' };
  const overall = triple(o[1], o[2], o[3]);
  const g = overall.wins + overall.losses + overall.ties;
  if (g < 1 || g > 40) return { ok: false, reason: `implausible record ${o[0]}` };
  return { ok: true, overall, conf: c ? triple(c[1], c[2], c[3]) : null, games: g };
}

/** An official camps link from site navigation. */
export function findCampsLink(html, base) {
  const cands = [];
  for (const a of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const text = strip(a[2]); const href = decode(a[1]);
    if (/^(youth )?(sports )?camps?( (&|and) clinics?)?$/i.test(text) || (/camp/i.test(text) && text.length < 30)) cands.push(href);
    else if (/\/camps?(\/|$|\.aspx)|camps_home|sportscamps|\bcamps?\./i.test(href) && !/campus|campaign/i.test(href)) cands.push(href);
  }
  for (const href of cands) { try { return new URL(href, base).toString(); } catch { /* next */ } }
  return '';
}

/** The "Women's Soccer" link on an athletics home page. */
export function findSoccerLink(html, base) {
  for (const a of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    if (/^women'?s soccer$/i.test(strip(a[2])) && /\/sports\//.test(a[1])) { try { return new URL(decode(a[1]), base).toString(); } catch { /* next */ } }
  }
  return '';
}

/* ------------------------------ roster ------------------------------ */
const col = (headers, re) => headers.findIndex((h) => re.test(h.replace(/\s+/g, ' ').trim()));

/** "Sr." / "Senior" / "4th" / "R-So." / "Gr." -> { year: 'Fr'|'So'|'Jr'|'Sr'|'Gr', redshirt } ; '' when unreadable. */
export function normClass(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/\./g, '');
  if (!s) return { year: '', redshirt: false };
  const RS = /^(redshirt|rs-?|r-?)\s*/; // longest first: "redshirt freshman" must not match as "r" + "edshirt"
  const redshirt = RS.test(s);
  const t = s.replace(RS, '');
  const year = /^(fr|freshman|first|1st|1)\b/.test(t) ? 'Fr'
    : /^(so|soph|sophomore|second|2nd|2)\b/.test(t) ? 'So'
      : /^(jr|junior|third|3rd|3)\b/.test(t) ? 'Jr'
        : /^(sr|senior|fourth|4th|4)\b/.test(t) ? 'Sr'
          : /^(gr|grad|graduate|gs|5th|6th|fifth|sixth|5|6)\b/.test(t) ? 'Gr' : '';
  return { year, redshirt };
}

/** "Goalkeeper" / "GK" / "D/M" / "MF" -> primary group GK|D|M|F ('' when unreadable). */
export function posGroup(raw) {
  const s = String(raw || '').trim().toLowerCase();
  const first = s.split(/[\/,&-]| or /)[0].trim();
  if (/coach|director|trainer|manager|operations|staff|coordinator|analyst/.test(s)) return '';
  if (/^(gk|g|goal|goalie|keeper|goalkeeper)s?\b/.test(first)) return 'GK';
  if (/^(d|def|defender|defense|b|back|cb|fb|wb|outside back|center back)s?\b/.test(first)) return 'D';
  if (/^(m|mf|mid|midfield|midfielder|cm|cdm|cam|am|dm)s?\b/.test(first)) return 'M';
  if (/^(f|fw|fwd|forward|striker|st|w|wing|winger|a|att|attack|attacker)s?\b/.test(first)) return 'F';
  return '';
}

/** 5-11, 5' 11'', 5'11", 5-11 1/2 -> inches (null when not a plausible height). */
export function heightInches(raw) {
  const m = String(raw || '').match(/^\s*([4-6])\s*(?:'|’|-|ft\.?)\s*(\d{1,2})/);
  if (!m) return null;
  const n = +m[1] * 12 + +m[2];
  return n >= 56 && n <= 80 && +m[2] < 12 ? n : null;
}

/** Roster table -> { ok, season, players:[...] }. Rejects pages without a real player table. */
/** Card-layout rosters (e.g. Clemson): name, #, position, then info items for height, hometown and class. */
function rosterCards(html) {
  const out = [];
  for (const raw of html.split(/class="roster-card(?=[ "])/).slice(1)) {
    const p = raw.split(/roster-card__footer/)[0];
    const name = strip((p.match(/roster-card__title-link[^>]*>([\s\S]*?)<\/a>/) || [])[1] || '');
    if (!name || name.split(' ').length < 2) continue;
    const position = strip((p.match(/roster-card__position[^>]*>([\s\S]*?)<\/span>/) || [])[1] || '');
    if (!posGroup(position)) continue; // staff cards share the layout but carry a title, not a playing position
    const items = [...p.matchAll(/info-item[^>]*>([\s\S]*?)<\/span>/g)]
      .map((m) => strip(m[1]).replace(/&prime;|[′’]/g, "'").replace(/&Prime;|[″”]/g, '"'));
    const htRaw = items.find((x) => /^\d['-]\s*\d{1,2}"?$/.test(x.replace(/\s+/g, '')) && heightInches(x)) || '';
    const clsRaw = items.find((x) => x !== htRaw && !/\d['"]/.test(x) && normClass(x).year) || '';
    const hometown = items.find((x) => x !== clsRaw && x !== htRaw) || '';
    const cls = normClass(clsRaw);
    out.push({
      number: ((p.match(/jersey-number[^>]*>([\s\S]*?)<\//) || [])[1] || '').replace(/[^0-9]/g, '').slice(0, 3),
      name: name.slice(0, 60), position: position.slice(0, 40), pos_group: posGroup(position),
      class_raw: clsRaw.slice(0, 20), class_year: cls.year, redshirt: cls.redshirt,
      height: htRaw ? htRaw.replace(/\s+/g, '') : '', height_in: heightInches(htRaw),
      hometown: hometown.slice(0, 80), high_school: '', previous_school: '', club: '',
    });
  }
  return out;
}

export function parseRoster(html) {
  const title = strip((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  let best = null;
  for (const t of tables(html)) {
    const h = t.headers;
    const ni = col(h, /^(full )?name$|^player$/); const pi = col(h, /^pos(ition)?\.?$/); const ci = col(h, /^(cl|class|yr|year|academic year|elig(ibility)?)\.?$/);
    if (ni < 0 || pi < 0 || ci < 0) continue;
    const idx = {
      no: col(h, /^(#|no\.?|number|num)$/), ht: col(h, /^(ht|height)\.?$/), home: col(h, /hometown/), hs: col(h, /^high school$/),
      prev: col(h, /previous|last school|former school|transfer/), club: col(h, /club/), major: col(h, /^major$/),
    };
    const players = [];
    for (const r of t.rows) {
      const name = (r[ni]?.text || '').replace(/\s+/g, ' ').trim();
      if (!name || name.length > 60 || /\d{2,}/.test(name) || name.split(' ').length < 2) continue;
      const cls = normClass(r[ci]?.text);
      let hometown = idx.home >= 0 ? (r[idx.home]?.text || '').trim() : '';
      let hs = idx.hs >= 0 ? (r[idx.hs]?.text || '').trim() : '';
      if (hometown.includes(' / ')) { const [a, ...b] = hometown.split(' / '); hometown = a.trim(); hs = hs || b.join(' / ').trim(); }
      hometown = hometown.replace(/\s*\/\s*$/, '');
      const rawHt = idx.ht >= 0 ? (r[idx.ht]?.text || '').trim() : '';
      players.push({
        number: idx.no >= 0 ? (r[idx.no]?.text || '').replace(/[^0-9]/g, '').slice(0, 3) : '',
        name, position: (r[pi]?.text || '').trim().slice(0, 40), pos_group: posGroup(r[pi]?.text),
        class_raw: (r[ci]?.text || '').trim().slice(0, 20), class_year: cls.year, redshirt: cls.redshirt,
        height: heightInches(rawHt) ? rawHt.replace(/\s+/g, '').replace(/''/g, '"') : '', height_in: heightInches(rawHt),
        hometown: hometown.slice(0, 80), high_school: hs.slice(0, 100),
        previous_school: idx.prev >= 0 ? (r[idx.prev]?.text || '').trim().slice(0, 80) : '',
        club: idx.club >= 0 ? (r[idx.club]?.text || '').trim().slice(0, 80) : '',
      });
    }
    if (!best || players.length > best.length) best = players;
  }
  const cards = rosterCards(html);
  if (cards.length > (best?.length || 0)) best = cards;
  if (!best || best.length < 10) return { ok: false, reason: best ? `only ${best.length} players found` : 'no roster table on page' };
  if (best.filter((p) => p.class_year).length < best.length * 0.7) return { ok: false, reason: 'class years not readable' };
  const ys = title.match(/\b(20\d\d)(?:[-–](?:20)?\d\d)?\b/);
  return { ok: true, season: ys ? +ys[1] : null, title: title.slice(0, 120), players: best };
}

/* ------------------------------ schedule / results ------------------------------ */
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** Game results table (Sidearm grid/text views, WMT season tables) -> { ok, games:[...] }. */
export function parseGames(html, year) {
  let best = null;
  for (const t of tables(html)) {
    const h = t.headers;
    const oi = col(h, /^opponent/); const ri = col(h, /^(results?|score|w\/l|outcome)$/);
    if (oi < 0 || ri < 0) continue;
    const di = col(h, /^date/); const ai = col(h, /^(at|prefix|home\/away|site|h\/a|location type)$/); const ti = col(h, /^tournament|^event$/);
    const games = [];
    for (const r of t.rows) {
      const oppRaw = (r[oi]?.text || '').replace(/\s+/g, ' ').trim();
      if (!oppRaw) continue;
      const res = (r[ri]?.text || '').replace(/\s+/g, ' ').trim();
      const m = res.match(/^(W|L|T|D)\b[,\s]*(\d{1,2})\s*-\s*(\d{1,2})(.*)$/i);
      const tour = ti >= 0 ? (r[ti]?.text || '').trim() : '';
      const exhibition = /\b(exh|exhibition|scrimmage|spring)\b/i.test(`${oppRaw} ${tour}`);
      const rank = (oppRaw.match(/^(?:#|No\.\s*)(\d{1,2})\s+/) || [])[1];
      let opponent = oppRaw.replace(/^(?:#|No\.\s*)\d{1,2}\s+/, '').replace(/\s*\((?:exh|exhibition)\)\s*/i, ' ').replace(/^(at|vs\.?)\s+/i, '').replace(/\s*\*$/, '').trim();
      const prefix = ai >= 0 ? (r[ai]?.text || '').trim().toLowerCase() : '';
      const site = /^(away|at|@)$/.test(prefix) || /^at\s/i.test(oppRaw) ? 'away' : /^(neutral|vs\.?|n)$/.test(prefix) || /^vs\.?\s/i.test(oppRaw) ? 'neutral' : prefix ? 'home' : '';
      const dRaw = di >= 0 ? (r[di]?.text || '').trim() : '';
      const dm = dRaw.match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})/);
      const mo = dm ? MONTHS[dm[1].toLowerCase()] : 0;
      const date = mo ? `${mo <= 6 ? year + 1 : year}-${String(mo).padStart(2, '0')}-${String(+dm[2]).padStart(2, '0')}` : '';
      if (dRaw && /\b20\d\d\b/.test(dRaw) && !dRaw.includes(String(year)) && !dRaw.includes(String(year + 1))) return { ok: false, reason: `table shows another season (${dRaw})` };
      opponent = opponent.replace(/\s{2,}/g, ' ').slice(0, 80);
      games.push({
        date, opponent, opp_rank: rank ? +rank : null, site, tournament: tour.slice(0, 80), exhibition,
        result: m ? m[1].toUpperCase().replace('D', 'T') : '', gf: m ? +m[2] : null, ga: m ? +m[3] : null, note: m ? m[4].replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30) : '',
      });
    }
    if (!best || games.length > best.length) best = games;
  }
  if (!best) return parseGameCards(html, year);
  const played = best.filter((g) => g.result && !g.exhibition);
  if (played.length < 3) return { ok: false, reason: `only ${played.length} results on page` };
  if (best.some((g) => g.date) && best.filter((g) => g.date && g.date.startsWith(String(year))).length < played.length * 0.6) return { ok: false, reason: 'dates do not match the season' };
  const rec = { wins: 0, losses: 0, ties: 0 };
  for (const g of played) rec[g.result === 'W' ? 'wins' : g.result === 'L' ? 'losses' : 'ties']++;
  return { ok: true, games: best, record: rec };
}

/**
 * Sidearm "Nuxt" schedule pages render one game card per game with tagged fields (opponent link, score, date).
 * Same checks as parseGames, plus the page's own game timestamps must fall in the requested season.
 */
export function parseGameCards(html, year) {
  const parts = html.split(/class="s-game-card s-game-card--standard/).slice(1);
  if (!parts.length) return { ok: false, reason: 'no results table or game cards on page' };
  const iso = [...html.matchAll(/"(\d{4})-(\d{2})-\d{2}T\d{2}:\d{2}:\d{2}/g)].map((d) => [+d[1], +d[2]]);
  if (iso.length && iso.filter(([y, mo]) => (y === year && mo >= 7) || (y === year + 1 && mo <= 1)).length < iso.length * 0.6) return { ok: false, reason: `page does not show ${year} games` };
  const field = (p, id) => { const m = p.match(new RegExp(`data-test-id="[^"]*${id}[^"]*"[^>]*>([\\s\\S]*?)</(?:a|span|p|div)>`)); return m ? strip(m[1]) : ''; };
  const games = [];
  for (const raw of parts) {
    const p = raw.split(/s-game-card__header__expand-icon/)[0];
    const oppRaw = field(p, 'header-team-opponent');
    if (!oppRaw) continue;
    const res = field(p, 'header-game-team-score');
    const m = res.match(/^(W|L|T|D)\b[,\s]*(\d{1,2})\s*-\s*(\d{1,2})(.*)$/i);
    const dRaw = field(p, 'header-game-date-details');
    const dm = dRaw.match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})/);
    const mo = dm ? MONTHS[dm[1].toLowerCase()] : 0;
    const lead = strip(`<x ${p.slice(0, 4000)}`).replace(/^x\s*/, '');
    const tour = (p.match(/tournament-and-game-promotion[^>]*>([\s\S]{0,600}?)<\/div>/) || [])[1];
    const rank = (oppRaw.match(/^(?:#|No\.\s*)(\d{1,2})\s+/) || [])[1];
    games.push({
      date: mo ? `${mo <= 6 ? year + 1 : year}-${String(mo).padStart(2, '0')}-${String(+dm[2]).padStart(2, '0')}` : '',
      opponent: oppRaw.replace(/^(?:#|No\.\s*)\d{1,2}\s+/, '').replace(/\s*\((?:exh\.?|exhibition)\)\s*/i, ' ').trim().slice(0, 80),
      opp_rank: rank ? +rank : null,
      site: /\bat\s/.test(lead.slice(0, 40)) && !/\bvs\.?\s/.test(lead.slice(0, 15)) ? 'away' : '',
      tournament: tour ? strip(tour).slice(0, 80) : '',
      exhibition: /\b(exh|exhibition|scrimmage)\b/i.test(oppRaw),
      result: m ? m[1].toUpperCase().replace('D', 'T') : '', gf: m ? +m[2] : null, ga: m ? +m[3] : null, note: m ? m[4].replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30) : '',
    });
  }
  const played = games.filter((g) => g.result && !g.exhibition);
  if (played.length < 3) return { ok: false, reason: `only ${played.length} results on page` };
  const rec = { wins: 0, losses: 0, ties: 0 };
  for (const g of played) rec[g.result === 'W' ? 'wins' : g.result === 'L' ? 'losses' : 'ties']++;
  return { ok: true, games, record: rec, layout: 'cards' };
}

/** The athletics site's academic support / student-athlete development page (link text decides). */
export function findAcademicsLink(html, base) {
  for (const a of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const text = strip(a[2]);
    if (text.length < 60 && /^(academics?|academic (services|support|center|success)|student[- ]athlete (development|services|success|academic)|academic support services|sad|student-athlete academic)/i.test(text)) {
      try { const u = new URL(decode(a[1]), base); if (/^https?:$/.test(u.protocol)) return u.toString(); } catch { /* next */ }
    }
  }
  return '';
}
