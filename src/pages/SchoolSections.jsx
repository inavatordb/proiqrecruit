import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import { ExternalLink, GraduationCap, MapPin, Trophy, Users, Home, Wallet, BookOpen, TrendingUp, TrendingDown, Minus, Info, Search } from 'lucide-react';
import { fmtDateLong } from '../api';
import { C, Chip, Section, Stat, ExtLink, Empty } from '../ui';

const POS = [['GK', 'Goalkeepers'], ['D', 'Defenders'], ['M', 'Midfielders'], ['F', 'Forwards']];
const CLASSES = ['Fr', 'So', 'Jr', 'Sr', 'Gr'];
const CLASS_LABEL = { Fr: 'Freshmen', So: 'Sophomores', Jr: 'Juniors', Sr: 'Seniors', Gr: 'Graduate / 5th yr' };
const fmtIn = (n) => (n == null ? '' : `${Math.floor(n / 12)}'${Math.round(n % 12)}"`);
const money = (n) => (n == null ? '—' : `$${Math.round(n).toLocaleString()}`);
const pct = (n) => (n == null ? '—' : `${n}%`);
const day = (d) => (d ? fmtDateLong(d) : '');

/** Clearly separates roster facts from arithmetic projections. */
function EstimateBox({ children }) {
  return (
    <div className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-4 space-y-3">
      <div className="flex items-center gap-2"><Chip tone="amber"><Info className="w-3 h-3" />Estimate — not official</Chip><span className="text-xs text-amber-100/80">Projected from class years only. Redshirts, extra eligibility years, transfers and incoming signees change these numbers, and rosters do not publish them in advance.</span></div>
      {children}
    </div>
  );
}

const FromSource = ({ url, read, label = 'Official roster page' }) => (
  <span className="text-xs text-slate-400 inline-flex items-center gap-1.5"><Chip tone="lime">Verified roster</Chip>{url ? <ExtLink href={url} className="inline-flex items-center gap-1">{label} <ExternalLink className="w-3 h-3" /></ExtLink> : label}{read ? `, read ${day(read)}` : ''}</span>
);

/* ------------------------------------------------ roster ------------------------------------------------ */
export function RosterSection({ roster, program }) {
  const [pos, setPos] = useState('all');
  const [sort, setSort] = useState('pos');
  const players = useMemo(() => {
    if (!roster) return [];
    const all = roster.by_position.flatMap((g) => g.players).concat(roster.unplaced || []);
    const list = pos === 'all' ? all : all.filter((p) => p.pos_group === pos);
    const by = {
      pos: (a, b) => POS.findIndex(([g]) => g === a.pos_group) - POS.findIndex(([g]) => g === b.pos_group) || (Number(a.number) || 999) - (Number(b.number) || 999),
      num: (a, b) => (Number(a.number) || 999) - (Number(b.number) || 999),
      class: (a, b) => CLASSES.indexOf(b.class_year) - CLASSES.indexOf(a.class_year) || a.name.localeCompare(b.name),
      height: (a, b) => (b.height_in ?? 0) - (a.height_in ?? 0),
    }[sort];
    return [...list].sort(by);
  }, [roster, pos, sort]);

  if (!roster) {
    return (
      <Section title="Roster & competition" id="roster">
        <Empty title="Roster not on file yet">We couldn't read this team's roster from its official site. {program.roster_url || program.team_website ? <>See the <ExtLink href={program.roster_url || program.team_website}>official team page</ExtLink>.</> : ''}</Empty>
      </Section>
    );
  }
  const est = roster.estimate;
  const maxPos = Math.max(...roster.by_position.map((g) => g.count), 1);
  // Where the room may be: positions losing the largest share of their players after this season.
  const openings = roster.by_position.filter((g) => g.count).map((g) => ({ ...g, leaving: est.leaving_by_position[g.group] || 0, left: est.projections[0].by_position[g.group] || 0 }))
    .sort((a, b) => b.leaving / b.count - a.leaving / a.count || a.left - b.left);

  return (
    <Section title="Roster & competition" id="roster">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm text-slate-300"><b className="text-white">{roster.season}{roster.season_on_page ? '' : '*'} roster</b> · {roster.total} players{roster.transfers ? ` · ${roster.transfers} list a previous college` : ''}</div>
        <FromSource url={roster.source_url} read={roster.read_at} />
      </div>
      {!roster.season_on_page && <div className="text-xs text-slate-500">* The page doesn't print a season; this is the roster it showed on {day(roster.read_at)}.</div>}

      {/* Depth by position */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {roster.by_position.map((g) => (
          <div key={g.group} className={`${C.card} p-4 space-y-2`}>
            <div className="flex items-baseline justify-between"><div className="font-black text-white">{g.label}</div><div className="text-2xl font-black italic">{g.count}</div></div>
            <div className="h-1.5 rounded bg-white/10 overflow-hidden"><div className="h-full bg-red-500" style={{ width: `${(g.count / maxPos) * 100}%` }} /></div>
            <div className="flex flex-wrap gap-1">{CLASSES.map((c) => g.by_class[c] ? <Chip key={c} tone={c === 'Sr' || c === 'Gr' ? 'amber' : 'slate'} className="!py-0 text-[10px]">{c} {g.by_class[c]}</Chip> : null)}</div>
            {g.avg_height_in && <div className="text-xs text-slate-400">Avg. listed height {fmtIn(g.avg_height_in)}</div>}
          </div>
        ))}
      </div>

      {/* By class */}
      <div className={`${C.card} p-4`}>
        <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Class years</div>
        <div className="grid grid-cols-5 gap-2 text-center">
          {CLASSES.map((c) => <div key={c} className={`${C.inset} py-2`}><div className="text-xl font-black">{roster.by_class[c] || 0}</div><div className="text-[11px] text-slate-400">{CLASS_LABEL[c]}</div></div>)}
        </div>
        {roster.home_regions.length > 0 && <div className="flex flex-wrap items-center gap-1.5 mt-3 text-xs"><span className="text-slate-400 font-semibold mr-1">From:</span>{roster.home_regions.map((r) => <Chip key={r.region}>{r.region} · {r.count}</Chip>)}</div>}
      </div>

      {/* Estimates */}
      <EstimateBox>
        <div className="grid sm:grid-cols-2 gap-3">
          <div className={`${C.inset} p-3`}>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Returning vs. final year</div>
            <div className="text-lg font-black text-white mt-1">{est.returning} with eligibility left · {est.leaving_after_season} in their final year</div>
            <div className="text-xs text-slate-400">Seniors and graduate/5th-year players are counted as final-year. Some seniors return for an extra year.</div>
          </div>
          <div className={`${C.inset} p-3`}>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Where room may open up</div>
            <div className="text-sm text-white mt-1 space-y-0.5">
              {openings.slice(0, 4).map((g) => <div key={g.group}><b>{g.label}</b>: {g.leaving} of {g.count} in their final year</div>)}
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-400"><th className="py-1.5 pr-3 font-semibold">Players still on the roster in fall…</th>{POS.map(([g, l]) => <th key={g} className="py-1.5 px-2 font-semibold text-center">{l}</th>)}<th className="py-1.5 px-2 font-semibold text-center">Total</th></tr></thead>
            <tbody>
              <tr className="border-t border-white/10"><td className="py-1.5 pr-3 text-slate-300">{roster.season} (now)</td>{POS.map(([g]) => <td key={g} className="text-center">{roster.by_position.find((x) => x.group === g)?.count || 0}</td>)}<td className="text-center font-bold">{roster.total}</td></tr>
              {est.projections.map((pr) => (
                <tr key={pr.fall} className="border-t border-white/10"><td className="py-1.5 pr-3 text-slate-300">{pr.fall} <span className="text-slate-500">(if you enroll then)</span></td>{POS.map(([g]) => <td key={g} className="text-center">{pr.by_position[g]}</td>)}<td className="text-center font-bold">{pr.total}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="overflow-x-auto">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Turnover by class</div>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-400"><th className="py-1.5 pr-3 font-semibold">Class now</th><th className="py-1.5 px-2 font-semibold text-center">Players</th><th className="py-1.5 px-2 font-semibold text-center">Last season (standard path)</th>{POS.map(([g]) => <th key={g} className="py-1.5 px-2 font-semibold text-center">{g}</th>)}</tr></thead>
            <tbody>{est.turnover.filter((t) => t.count).map((t) => (
              <tr key={t.class_year} className="border-t border-white/10"><td className="py-1.5 pr-3">{CLASS_LABEL[t.class_year]}</td><td className="text-center">{t.count}</td><td className="text-center">{t.last_season}</td>{POS.map(([g]) => <td key={g} className="text-center text-slate-300">{t.by_position[g] || '·'}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      </EstimateBox>

      {/* Full roster */}
      <div className={`${C.card} p-3 space-y-2`}>
        <div className="flex flex-wrap items-center gap-1.5">
          {[['all', 'All'], ...POS].map(([g, l]) => (
            <button key={g} type="button" onClick={() => setPos(g)} className={`rounded-full px-3 py-1 text-xs font-bold border ${pos === g ? 'bg-red-600 border-red-500 text-white' : 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10 hover:text-white'}`}>{l}</button>
          ))}
          <label className="ml-auto text-xs text-slate-400 flex items-center gap-1.5">Sort
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="bg-black/40 border border-white/15 rounded px-2 py-1 text-xs text-white">
              <option value="pos">Position</option><option value="num">Number</option><option value="class">Class</option><option value="height">Height</option>
            </select>
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead><tr className="text-left text-xs text-slate-400 border-b border-white/10"><th className="py-2 pr-2">#</th><th className="py-2 pr-2">Name</th><th className="py-2 pr-2">Pos</th><th className="py-2 pr-2">Class</th><th className="py-2 pr-2">Ht</th><th className="py-2 pr-2">Hometown</th><th className="py-2">High school / previous school</th></tr></thead>
            <tbody>{players.map((p, i) => (
              <tr key={`${p.name}-${i}`} className="border-b border-white/5">
                <td className="py-1.5 pr-2 text-slate-400">{p.number}</td>
                <td className="py-1.5 pr-2 font-semibold text-white">{p.name}</td>
                <td className="py-1.5 pr-2">{p.position}</td>
                <td className="py-1.5 pr-2">{p.class_raw || p.class_year}{(p.class_year === 'Sr' || p.class_year === 'Gr') && <Chip tone="amber" className="!py-0 ml-1 text-[10px]">final yr*</Chip>}</td>
                <td className="py-1.5 pr-2">{p.height}</td>
                <td className="py-1.5 pr-2 text-slate-300">{p.hometown}</td>
                <td className="py-1.5 text-slate-400">{[p.high_school, p.previous_school].filter(Boolean).join(' · ')}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="text-[11px] text-slate-500">Names, positions, classes, heights and hometowns are as printed on the official roster. *“final yr” is an estimate from class year.</div>
      </div>
    </Section>
  );
}

/* ------------------------------------------- performance & history ------------------------------------------- */
const wp = (s) => { const g = (s.wins ?? 0) + (s.losses ?? 0) + (s.ties ?? 0); return g ? Math.round(((s.wins + 0.5 * (s.ties ?? 0)) / g) * 1000) / 10 : null; };
const score = (g) => `${g.result} ${g.gf}-${g.ga}${g.note ? ` (${g.note})` : ''}`;
const opp = (g) => `${g.opp_rank ? `#${g.opp_rank} ` : ''}${g.opponent}`;

export function PerformanceSection({ data, Trust, admin, ncaaLine }) {
  const { program: p, seasons, results = [], standings } = data;
  const done = seasons.filter((s) => s.completed && s.wins != null).slice(0, 5);
  const chart = [...done].reverse().map((s) => ({ season: String(s.season), Wins: s.wins ?? 0, Ties: s.ties ?? 0, Losses: s.losses ?? 0, 'Win %': wp(s) }));
  const trend = (() => {
    if (done.length < 3) return null;
    const recent = wp(done[0]); const earlier = done.slice(1).map(wp).filter((x) => x != null);
    const avgE = earlier.reduce((a, b) => a + b, 0) / earlier.length;
    const d = recent - avgE;
    return { d: Math.round(d * 10) / 10, dir: d > 5 ? 'up' : d < -5 ? 'down' : 'steady', avg: Math.round(avgE * 10) / 10, recent, n: earlier.length };
  })();
  const resBy = new Map(results.map((r) => [r.season, r]));
  const sigAll = results.flatMap((r) => r.signature_wins.map((g) => ({ ...g, season: r.season, source_url: r.source_url })));
  const latest = done[0];
  const myRow = standings?.rows.find((r) => r.is_this);

  return (
    <Section title="Performance & history" id="performance">
      {data.current_season && (
        <div className={`${C.card} p-4 border-sky-300/30 flex items-center justify-between gap-4`}>
          <div><div className="text-sm font-bold text-sky-200 flex items-center gap-2">{data.current_season.season}<Chip tone="sky">Current season · in progress</Chip></div><div className="text-2xl font-black">{data.current_season.record || '—'}</div></div>
          <div className="text-sm text-slate-300 text-right">{data.current_season.conference_record && <div>Conference: {data.current_season.conference_record}</div>}</div>
        </div>
      )}
      {latest && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat label={`${latest.season} record`} value={latest.record} sub={latest.conference_record ? `Conference ${latest.conference_record}` : ''} />
          <Stat label="Conference place" value={myRow ? `${myRow.place}${['th', 'st', 'nd', 'rd'][(myRow.place % 100 > 10 && myRow.place % 100 < 14) ? 0 : Math.min(myRow.place % 10, 4) % 4] || 'th'}` : null} sub={myRow ? `of ${standings.rows.length} · ${myRow.points} pts` : 'Not on file'} />
          <Stat label="NCAA tournament" value={latest.ncaa_tournament_appearance === true ? (latest.ncaa_tournament_round || 'Qualified') : latest.ncaa_tournament_appearance === false ? 'Did not qualify' : null} sub={String(latest.season)} />
          <Stat label="Direction" value={trend ? <span className="inline-flex items-center gap-1.5">{trend.dir === 'up' ? <TrendingUp className="w-6 h-6 text-emerald-300" /> : trend.dir === 'down' ? <TrendingDown className="w-6 h-6 text-red-400" /> : <Minus className="w-6 h-6 text-slate-300" />}{trend.dir === 'up' ? 'Rising' : trend.dir === 'down' ? 'Falling' : 'Steady'}</span> : null} sub={trend ? `${trend.recent}% wins vs ${trend.avg}% over the ${trend.n} seasons before` : 'Needs 3+ seasons'} />
        </div>
      )}

      {chart.length >= 2 && (
        <div className={`${C.card} p-3`}>
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1 px-1">{chart[0].season}–{chart[chart.length - 1].season} trend</div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chart} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
                <XAxis dataKey="season" stroke="#94a3b8" fontSize={12} />
                <YAxis yAxisId="g" stroke="#94a3b8" fontSize={12} allowDecimals={false} />
                <YAxis yAxisId="p" orientation="right" stroke="#94a3b8" fontSize={12} domain={[0, 100]} unit="%" width={44} />
                <Tooltip contentStyle={{ background: '#0b1426', border: '1px solid rgba(255,255,255,.15)', borderRadius: 12, color: '#fff' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="g" dataKey="Wins" stackId="a" fill="#bef264" />
                <Bar yAxisId="g" dataKey="Ties" stackId="a" fill="#7dd3fc" />
                <Bar yAxisId="g" dataKey="Losses" stackId="a" fill="#f87171" radius={[4, 4, 0, 0]} />
                <Line yAxisId="p" dataKey="Win %" type="monotone" stroke="#fbbf24" strokeWidth={3} dot={{ r: 4 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="text-[11px] text-slate-500 px-1">Bars: wins, ties, losses. Line: win percentage (ties count as half a win).</div>
        </div>
      )}

      {sigAll.length > 0 && (
        <div className={`${C.card} p-4 space-y-2`}>
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2"><Trophy className="w-4 h-4 text-amber-300" />Signature wins</div>
          <div className="grid md:grid-cols-2 gap-2">
            {sigAll.sort((a, b) => b.season - a.season || (a.opp_rank ?? 99) - (b.opp_rank ?? 99)).slice(0, 10).map((g, i) => (
              <div key={i} className={`${C.inset} px-3 py-2 text-sm`}>
                <div className="flex items-center justify-between gap-2"><span className="font-bold text-white">{g.season} · {score(g)} vs {g.opponent_slug ? <Link to={`/schools/${g.opponent_slug}`} className="underline decoration-white/30 hover:decoration-white">{opp(g)}</Link> : opp(g)}</span><span className="text-xs text-slate-400">{g.date}</span></div>
                <div className="text-xs text-amber-200/90">{g.reasons.join(' · ')}{g.tournament ? ` · ${g.tournament}` : ''}</div>
              </div>
            ))}
          </div>
          <div className="text-[11px] text-slate-500">A win over an opponent the official schedule shows as nationally ranked at kickoff, or one that made that year's NCAA tournament.</div>
        </div>
      )}

      {standings && (
        <div className={`${C.card} p-4 space-y-2`}>
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">{standings.season} {standings.conference} standings</div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[420px]">
              <thead><tr className="text-left text-xs text-slate-400 border-b border-white/10"><th className="py-1.5 pr-2 w-10">#</th><th className="py-1.5 pr-2">Team</th><th className="py-1.5 pr-2 text-center">Conf.</th><th className="py-1.5 pr-2 text-center">Pts</th><th className="py-1.5 text-center">Overall</th></tr></thead>
              <tbody>{standings.rows.map((r) => (
                <tr key={r.program_id} className={`border-b border-white/5 ${r.is_this ? 'bg-red-600/15' : ''}`}>
                  <td className="py-1.5 pr-2 text-slate-400">{r.place}</td>
                  <td className="py-1.5 pr-2 font-semibold">{r.is_this ? r.school_name : <Link to={`/schools/${r.slug}`} className="hover:underline">{r.school_name}</Link>}</td>
                  <td className="py-1.5 pr-2 text-center">{r.conference_wins}-{r.conference_losses}-{r.conference_ties || 0}</td>
                  <td className="py-1.5 pr-2 text-center font-bold">{r.points}</td>
                  <td className="py-1.5 text-center text-slate-300">{r.record}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="text-[11px] text-slate-500">Built from each team's official conference record (3 points a win, 1 a tie). The conference's own tiebreakers aren't applied{standings.rows.length < standings.members ? `; ${standings.members - standings.rows.length} member${standings.members - standings.rows.length === 1 ? '' : 's'} without a conference record on file aren't shown` : ''}.</div>
        </div>
      )}

      {done.length ? (
        <div className="grid gap-3">
          {done.map((s) => {
            const r = resBy.get(s.season);
            return (
              <div key={s.id} className={`${C.card} p-4 space-y-2`}>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-sm font-bold text-red-400 flex items-center gap-2">{s.season}<Trust status={s.verification_status} admin={admin} /></div>
                    <div className="text-3xl font-black">{s.record || '—'}</div>
                  </div>
                  <div className="text-sm text-slate-300 space-y-1 text-right">
                    {s.conference_that_season && s.conference_that_season !== p.conference && <div className="text-slate-400">Then in the {s.conference_that_season}</div>}
                    {s.conference_record && <div>Conference: {s.conference_record}</div>}
                    {s.conference_champion && <div className="text-red-400 font-semibold">Conference Champion</div>}
                    {ncaaLine(s) && <div className={s.ncaa_tournament_appearance ? 'text-red-300 font-semibold' : 'text-slate-500'}>{ncaaLine(s)}</div>}
                    {r && <div className="text-slate-400">vs. ranked teams: {r.ranked_record.wins}-{r.ranked_record.losses}-{r.ranked_record.ties}</div>}
                    {s.source_url && <ExtLink href={s.source_url} className="text-xs inline-flex items-center gap-1">Source <ExternalLink className="w-3 h-3" /></ExtLink>}
                  </div>
                </div>
                {r && (r.conference_tournament.length > 0 || r.ncaa_tournament.length > 0) && (
                  <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
                    {r.conference_tournament.length > 0 && <div><span className="text-slate-400 font-semibold">{r.conference_tournament[0].tournament || 'Conference tournament'}:</span> {r.conference_tournament.map((g) => `${score(g)} ${opp(g)}`).join(' · ')}</div>}
                    {r.ncaa_tournament.length > 0 && <div><span className="text-slate-400 font-semibold">NCAA tournament:</span> {r.ncaa_tournament.map((g) => `${score(g)} ${opp(g)}`).join(' · ')}</div>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : <Empty title="Season records not on file yet">We're still adding results for this program. Check the {p.team_website || p.athletics_website ? <ExtLink href={p.team_website || p.athletics_website}>official site</ExtLink> : 'program website'} for current results.</Empty>}
    </Section>
  );
}

/* ------------------------------------------------ rankings ------------------------------------------------ */
const shortDate = (d) => { const [, m, dd] = d.split('-').map(Number); return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${dd}`; };

export function RankingsSection({ seasons, older = [], currentYear }) {
  return (
    <Section title="National rankings" id="rankings">
      <div className="text-xs text-slate-400">IWSOC Coaches Poll, in partnership with United Soccer Coaches (Top 25), as published on unitedsoccercoaches.org. Earlier seasons come from the Internet Archive's copies of that official page.</div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {seasons.map(({ season, history, polls_on_file: n, first_poll: first, last_poll: last, poll_source: src, final_poll_on_file: finalOnFile }) => {
          const o = history?.organizations.find((x) => x.organization === 'United Soccer Coaches') || history?.organizations[0];
          const series = (o?.series || []).filter((x) => x.type !== 'final' || !o.series.some((y) => y.date === x.date && y !== x));
          const chart = series.map((x) => ({ label: x.type === 'preseason' ? 'Pre' : x.type === 'final' ? 'Final' : x.week ? `Wk ${x.week}` : shortDate(x.date), date: x.date, rank: x.rank }));
          const ongoing = season >= currentYear && !finalOnFile;
          const finalTxt = o?.final != null ? `#${o.final}` : finalOnFile ? 'NR' : ongoing && o?.latest != null ? `#${o.latest}` : '—';
          const finalLbl = o?.final != null || finalOnFile ? 'Final' : ongoing ? `Latest${o?.latest_date ? ` (${shortDate(o.latest_date)})` : ''}` : 'Final (not on file)';
          return (
            <div key={season} className={`${C.card} p-4 space-y-3`}>
              <div className="flex items-center justify-between"><div className="text-lg font-black text-red-400">{season}</div>{ongoing && <Chip tone="sky">Final poll pending</Chip>}</div>
              {o ? (
                <>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className={`${C.inset} py-2`}><div className="text-2xl font-black">#{o.highest}</div><div className="text-[11px] text-slate-400">Highest</div></div>
                    <div className={`${C.inset} py-2`}><div className="text-2xl font-black">{finalTxt}</div><div className="text-[11px] text-slate-400">{finalLbl}</div></div>
                    <div className={`${C.inset} py-2`}><div className="text-2xl font-black">{o.preseason != null ? `#${o.preseason}` : 'NR'}</div><div className="text-[11px] text-slate-400">Preseason</div></div>
                  </div>
                  {chart.length >= 2 && (
                    <div className="h-32">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={chart} margin={{ top: 6, right: 6, left: -26, bottom: 0 }}>
                          <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                          <XAxis dataKey="label" stroke="#94a3b8" fontSize={10} interval="preserveStartEnd" />
                          <YAxis reversed domain={[1, 25]} ticks={[1, 10, 25]} stroke="#94a3b8" fontSize={10} />
                          <Tooltip contentStyle={{ background: '#0b1426', border: '1px solid rgba(255,255,255,.15)', borderRadius: 12, color: '#fff' }} formatter={(v) => [`#${v}`, 'Rank']} labelFormatter={(l, pl) => `${l}${pl?.[0]?.payload?.date ? ` · ${pl[0].payload.date}` : ''}`} />
                          <Line dataKey="rank" type="monotone" stroke="#f87171" strokeWidth={2.5} dot={{ r: 3 }} connectNulls={false} />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                  <div className="text-xs text-slate-400">Ranked in {series.filter((x) => x.type !== 'final').length} of {n || '?'} polls on file{first ? ` (${shortDate(first)}–${shortDate(last)})` : ''}.</div>
                </>
              ) : n ? (
                <><div className="text-slate-200 font-semibold">Not in the Top 25</div><div className="text-xs text-slate-500">Not ranked in any of the {n} {season} polls on file ({shortDate(first)}–{shortDate(last)}).</div></>
              ) : (
                <><div className="text-slate-200 font-semibold">No polls on file</div><div className="text-xs text-slate-500">We don't have the {season} polls for this division yet.</div></>
              )}
              {(o?.source_urls?.[0] || src) && <ExtLink href={o?.source_urls?.[0] || src} className="text-xs inline-flex items-center gap-1">Official poll page <ExternalLink className="w-3 h-3" /></ExtLink>}
            </div>
          );
        })}
      </div>
      {older.length > 0 && <div className="text-sm text-slate-300 space-y-1">{older.map((row) => (
        <div key={row.season}>{row.season}: {row.organizations.map((o) => `${o.organization} highest #${o.highest}${o.final != null ? `, final #${o.final}` : ''}`).join(' · ')}</div>
      ))}</div>}
      <div className="text-[11px] text-slate-500">“Final” is the last poll of the season, published after the NCAA tournament. Where the archived page stops before the end of a season, the final shown comes from the separately listed final poll{' '}and may be marked unverified.</div>
    </Section>
  );
}

/* ------------------------------------------- academics & campus ------------------------------------------- */
const SETTING_NOTE = {
  'highly residential': 'At least half of degree-seeking undergraduates live on campus and at least 80% attend full time (Carnegie definition).',
  'primarily residential': '25–49% of degree-seeking undergraduates live on campus and at least half attend full time (Carnegie definition).',
  'primarily nonresidential': 'Fewer than a quarter of undergraduates live on campus, or half or more attend part time (Carnegie definition).',
};

export function CampusSection({ program: p, places }) {
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const majors = p.academic_programs || [];
  const shown = majors.filter((m) => !q || m.toLowerCase().includes(q.toLowerCase()));
  const fields = (p.top_fields || []).map((s) => { const m = s.match(/^(.*)\s([\d.]+)%$/); return m ? { label: m[1], pct: Number(m[2]) } : null; }).filter(Boolean);
  const setting = String(p.campus_setting || '');
  const settingKey = Object.keys(SETTING_NOTE).find((k) => setting.toLowerCase().includes(k));
  const isPublic = p.public_private === 'Public';
  const hasCost = [p.tuition_in_state, p.cost_of_attendance, p.avg_net_price].some((x) => x != null);

  return (
    <Section title="Academic & campus fit" id="academics">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Acceptance rate" value={p.acceptance_rate != null ? `${p.acceptance_rate}%` : null} />
        <Stat label="Undergraduates" value={p.enrollment ? p.enrollment.toLocaleString() : null} />
        <Stat label="Graduation rate" value={p.graduation_rate != null ? pct(p.graduation_rate) : null} sub="Within 6 years, all students" />
        <Stat label="Student–faculty ratio" value={p.student_faculty_ratio != null ? `${p.student_faculty_ratio}:1` : null} sub={p.retention_rate != null ? `${p.retention_rate}% of freshmen return` : ''} />
      </div>

      <div className="grid md:grid-cols-2 gap-3">
        <div className={`${C.card} p-4 space-y-2`}>
          <div className="flex items-center gap-2 font-black"><Wallet className="w-5 h-5 text-red-400" />Cost (per year)</div>
          {hasCost ? (
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
              {isPublic ? <><div className="text-slate-400">Tuition, in-state</div><div className="font-semibold">{money(p.tuition_in_state)}</div><div className="text-slate-400">Tuition, out-of-state</div><div className="font-semibold">{money(p.tuition_out_of_state)}</div></>
                : <><div className="text-slate-400">Tuition & fees</div><div className="font-semibold">{money(p.tuition_out_of_state ?? p.tuition_in_state)}</div></>}
              <div className="text-slate-400">Room & board (on campus)</div><div className="font-semibold">{money(p.room_board_on_campus)}</div>
              <div className="text-slate-400">Books & supplies</div><div className="font-semibold">{money(p.books_supplies)}</div>
              <div className="text-slate-400">Total cost of attendance</div><div className="font-semibold">{money(p.cost_of_attendance)}</div>
              <div className="text-slate-400">Average net price after aid</div><div className="font-semibold">{money(p.avg_net_price)}</div>
            </div>
          ) : <div className="text-sm text-slate-400">Cost figures aren't on file for this school.</div>}
          <div className="text-[11px] text-slate-500">U.S. Dept. of Education College Scorecard. Cost of attendance is the published sticker price{isPublic ? ' (in-state)' : ''}; athletic and academic aid can lower what a family pays.</div>
        </div>

        <div className={`${C.card} p-4 space-y-2`}>
          <div className="flex items-center gap-2 font-black"><Home className="w-5 h-5 text-red-400" />Campus & student life</div>
          <div className="text-lg font-bold">{places || '—'}</div>
          <div className="flex flex-wrap gap-1.5">
            {p.locale && <Chip tone="sky"><MapPin className="w-3 h-3" />{p.locale}</Chip>}
            {p.public_private && <Chip>{p.public_private}</Chip>}
            {setting && <Chip>{setting}</Chip>}
            {p.religious_affiliated === true && <Chip tone="violet">Religiously affiliated</Chip>}
            {p.hbcu === true && <Chip tone="violet">HBCU</Chip>}
          </div>
          {settingKey && <div className="text-sm text-slate-300"><b>Housing:</b> {SETTING_NOTE[settingKey]}{p.room_board_on_campus != null ? ` On-campus room & board runs about ${money(p.room_board_on_campus)} a year.` : ''}</div>}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <a className="text-red-400 font-semibold" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/${encodeURIComponent(`${p.official_school_name} ${places}`)}`}>Open in Maps →</a>
            {p.school_website && <ExtLink href={p.school_website}>School website</ExtLink>}
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-3">
        <div className={`${C.card} p-4 space-y-2`}>
          <div className="flex items-center gap-2 font-black"><GraduationCap className="w-5 h-5 text-red-400" />Academic support for athletes</div>
          {p.athletics_academics_url ? (
            <div className="text-sm text-slate-300">The athletics department's academic support page (advising, tutoring, study hall): <ExtLink href={p.athletics_academics_url} className="font-semibold">open it →</ExtLink></div>
          ) : <div className="text-sm text-slate-400">We didn't find an academic-support page on the athletics site. Ask the coaching staff about advising, tutoring and study hall for athletes.</div>}
          {p.academic_info && <div className="text-sm text-slate-300">{p.academic_info}</div>}
          {p.gpa_expectation && <div className="text-sm text-slate-300">Typical GPA: {p.gpa_expectation}</div>}
          {p.admissions_url && <ExtLink href={p.admissions_url} className="text-sm">Admissions information →</ExtLink>}
        </div>
        <div className={`${C.card} p-4 space-y-2`}>
          <div className="flex items-center gap-2 font-black"><BookOpen className="w-5 h-5 text-red-400" />Most popular fields of study</div>
          {fields.length ? fields.slice(0, 6).map((f) => (
            <div key={f.label} className="text-sm">
              <div className="flex justify-between"><span>{f.label}</span><span className="text-slate-400">{f.pct}%</span></div>
              <div className="h-1.5 rounded bg-white/10 overflow-hidden"><div className="h-full bg-sky-400" style={{ width: `${Math.min(100, (f.pct / fields[0].pct) * 100)}%` }} /></div>
            </div>
          )) : <div className="text-sm text-slate-400">Not on file.</div>}
          {fields.length > 0 && <div className="text-[11px] text-slate-500">Share of bachelor's degrees awarded, by field (College Scorecard).</div>}
        </div>
      </div>

      {majors.length > 0 && (
        <div className={`${C.card} p-4 space-y-2`}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="font-black">Bachelor's degree programs <span className="text-slate-400 font-semibold">({majors.length})</span></div>
            <div className="relative ml-auto"><Search className="w-4 h-4 text-slate-500 absolute left-2.5 top-2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a major" className="bg-black/40 border border-white/15 rounded-lg pl-8 pr-3 py-1.5 text-sm text-white placeholder:text-slate-500" /></div>
          </div>
          <div className="flex flex-wrap gap-1.5">{(all || q ? shown : shown.slice(0, 30)).map((m) => <Chip key={m}>{m}</Chip>)}</div>
          {!q && majors.length > 30 && <button type="button" onClick={() => setAll(!all)} className="text-sm font-semibold text-red-400 bg-transparent hover:text-red-300">{all ? 'Show fewer' : `Show all ${majors.length}`}</button>}
          <div className="text-[11px] text-slate-500">Program areas the school reports to the U.S. Dept. of Education. Check the school's catalog for exact major names.</div>
        </div>
      )}
    </Section>
  );
}
