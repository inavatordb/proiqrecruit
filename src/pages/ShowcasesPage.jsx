import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarDays, MapPin, Mail, Copy, CheckCircle2, Info, Search, ExternalLink as ExtIcon } from 'lucide-react';
import { rc, fmtDateLong } from '../api';
import { C, Btn, Chip, DivisionChip, Loading, ErrorBox, Empty, ExtLink, Select, SchoolAvatar, useRequireAuth } from '../ui';
import ContactCoach from '../ContactCoach';
import { copyText } from '../lib/letters';

const dates = (s) => (s.end_date && s.end_date !== s.start_date ? `${fmtDateLong(s.start_date)} – ${fmtDateLong(s.end_date)}` : fmtDateLong(s.start_date));
const when = (s) => (s.live ? <Chip tone="red">Happening now</Chip> : s.upcoming ? <Chip tone="lime">Upcoming</Chip> : <Chip>Past</Chip>);

/** Every showcase we have a coach list for. Adding one is an ID Camp Appearances import (one row per coach). */
export default function ShowcasesPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ['rc', 'showcases'], queryFn: () => rc.get('/showcases') });
  if (isLoading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const list = data.showcases || [];
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-black italic tracking-tight">Showcases</h1>
        <p className="text-slate-400 mt-1">College coaches who are scouting each event, with their published emails. Write to them before, during or after.</p>
      </div>
      {!list.length ? <Empty title="No showcases yet">Coach lists for upcoming showcases will appear here.</Empty> : (
        <div className="grid gap-3">
          {list.map((s) => (
            <Link key={s.id} to={`/showcases/${s.id}`} className={`${C.card} ${C.cardHover} p-5 block space-y-2`}>
              <div className="flex items-start gap-3 flex-wrap">
                <div className="text-xl sm:text-2xl font-black text-white leading-tight flex-1 min-w-0">{s.event_name}</div>
                {when(s)}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300">
                <span className="inline-flex items-center gap-1.5"><CalendarDays className="w-4 h-4 text-red-400" />{dates(s)}</span>
                {s.location && <span className="inline-flex items-center gap-1.5"><MapPin className="w-4 h-4 text-red-400" />{s.location}</span>}
              </div>
              <div className="text-sm font-bold text-red-300">{s.school_count} schools · {s.coach_count} coaches scouting →</div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

const STATUS = { email_app_opened: 'Email opened', copied: 'Copied' };

export function ShowcasePage() {
  const { id } = useParams();
  const need = useRequireAuth();
  const { data, isLoading, error } = useQuery({ queryKey: ['rc', 'showcase', id], queryFn: () => rc.get(`/showcases/${id}`) });
  const [q, setQ] = useState('');
  const [div, setDiv] = useState('');
  const [todo, setTodo] = useState(false);
  const [open, setOpen] = useState(null); // { program, coachId }
  const s = data?.showcase;
  const [tpl, setTpl] = useState('');
  const template = tpl || (s && !s.upcoming ? 'showcase-follow-up' : 'showcase-attending');

  const schools = useMemo(() => {
    if (!data) return [];
    const needle = q.trim().toLowerCase();
    const map = new Map();
    for (const a of data.attendees) {
      if (div && a.program.division !== div) continue;
      if (needle && !`${a.program.school_name} ${a.advertised_school} ${a.coach?.first_name || ''} ${a.coach?.last_name || ''} ${a.advertised_coach}`.toLowerCase().includes(needle)) continue;
      if (todo && a.my_outreach) continue;
      if (!map.has(a.program.id)) map.set(a.program.id, { program: a.program, on_my_list: a.on_my_list, rows: [] });
      map.get(a.program.id).rows.push(a);
    }
    return [...map.values()];
  }, [data, q, div, todo]);

  if (isLoading) return <Loading />;
  if (error) return <ErrorBox error={error} />;

  const all = data.attendees;
  const reachable = all.filter((a) => a.coach?.email_verified);
  const done = all.filter((a) => a.my_outreach).length;
  const fields = { 'Tournament Name': s.event_name, 'Upcoming Tournament Dates and Location': [dates(s), s.location].filter(Boolean).join(', ') };
  const write = (program, coachId = '') => { if (!need()) return; setOpen({ program, coachId }); };
  const copyAll = async () => {
    const emails = [...new Set(reachable.map((a) => a.coach.email))];
    if (await copyText(emails.join(', '))) toast.success(`${emails.length} coach emails copied`); else toast.error('Could not copy.');
  };

  return (
    <div className="space-y-5">
      <Link to="/showcases" className="text-sm text-slate-400 hover:text-white">← All showcases</Link>
      <div className={`${C.card} ${C.cardAccent} p-5 sm:p-6 space-y-3`}>
        <div className="flex items-start gap-3 flex-wrap">
          <h1 className="text-2xl sm:text-3xl font-black italic tracking-tight flex-1 min-w-0">{s.event_name}</h1>
          {when(s)}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300">
          <span className="inline-flex items-center gap-1.5"><CalendarDays className="w-4 h-4 text-red-400" />{dates(s)}</span>
          {s.location && <span className="inline-flex items-center gap-1.5"><MapPin className="w-4 h-4 text-red-400" />{s.location}</span>}
          {s.event_type && <span>{s.event_type}</span>}
          {s.event_url && <ExtLink href={s.event_url}>Event schedule</ExtLink>}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1">
          <div className="text-lg font-black">{s.school_count} schools · {s.coach_count} coaches</div>
          <div className="text-sm text-slate-300">{reachable.length} with a published email</div>
          {data.signed_in && <div className="text-sm font-bold text-emerald-300 inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" />You've written to {done} of {all.length}</div>}
        </div>
        {data.sources.map((src) => (
          <div key={src.source_name} className="text-xs text-slate-400 inline-flex items-start gap-1.5"><Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />Coach list: {src.source_name}. Names were matched to each school's official staff page; emails come only from those pages.</div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 items-end">
        <label className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search school or coach" className={`${C.input} pl-9`} />
        </label>
        <Select value={div} onChange={(e) => setDiv(e.target.value)} className="!w-auto"><option value="">All divisions</option><option value="D1">D1</option><option value="D2">D2</option><option value="D3">D3</option></Select>
        <Select value={template} onChange={(e) => setTpl(e.target.value)} className="!w-auto" aria-label="Letter to start from">
          <option value="showcase-attending">Letter: coach is scouting my event</option>
          <option value="showcase-follow-up">Letter: follow-up after the event</option>
        </Select>
        {data.signed_in && <label className="inline-flex items-center gap-2 text-sm text-slate-200 px-2 py-2.5"><input type="checkbox" checked={todo} onChange={(e) => setTodo(e.target.checked)} />Not written to yet</label>}
        <Btn variant="secondary" size="sm" onClick={copyAll} className="!py-2.5"><Copy className="w-4 h-4" />Copy all emails</Btn>
      </div>

      {!schools.length ? <Empty title="No matches">Try a different search or filter.</Empty> : (
        <div className="grid gap-3">
          {schools.map(({ program: p, on_my_list: mine, rows }) => (
            <div key={p.id} className={`${C.card} p-4 sm:p-5 space-y-3`}>
              <div className="flex items-center gap-3">
                <Link to={`/schools/${p.slug}`} className="shrink-0"><SchoolAvatar school={p} size="w-12 h-12" /></Link>
                <div className="min-w-0 flex-1">
                  <Link to={`/schools/${p.slug}`} className="block text-lg sm:text-xl font-black text-white leading-tight hover:text-red-400">{p.school_name}</Link>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs text-slate-400"><DivisionChip division={p.division} />{p.conference && <span>{p.conference}</span>}{mine && <Chip tone="red">On My List</Chip>}</div>
                </div>
              </div>
              <div className="divide-y divide-white/10">
                {rows.map((a) => (
                  <div key={a.id} className="py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-0 flex-1">
                      {a.coach ? (
                        <>
                          <div className="font-bold text-white">{a.coach.first_name} {a.coach.last_name}<span className="font-normal text-slate-400"> · {a.coach.title}</span></div>
                          {a.coach.email_verified ? <div className="text-sm text-slate-300 break-all">{a.coach.email}</div> : <div className="text-sm text-amber-200/90">The school doesn't publish an email for this coach.</div>}
                        </>
                      ) : (
                        <>
                          <div className="font-bold text-white">Listed as “{a.advertised_coach}”</div>
                          {a.notes && <div className="text-sm text-amber-200/90">{a.notes}</div>}
                        </>
                      )}
                      {a.coach && a.notes && <div className="text-xs text-slate-500 mt-0.5">{a.notes}</div>}
                    </div>
                    <div className="flex items-center gap-2">
                      {a.my_outreach && <Chip tone="lime"><CheckCircle2 className="w-3.5 h-3.5" />{STATUS[a.my_outreach.status] || 'Written'} {fmtDateLong(a.my_outreach.at.slice(0, 10))}</Chip>}
                      {a.coach?.email_verified
                        ? <Btn size="sm" onClick={() => write(p, a.coach.id)}><Mail className="w-4 h-4" />{a.my_outreach ? 'Write again' : 'Email'}</Btn>
                        : <Btn variant="secondary" size="sm" onClick={() => write(p)}><Mail className="w-4 h-4" />Email a coach on staff</Btn>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500 inline-flex items-center gap-1.5"><ExtIcon className="w-3.5 h-3.5" />Each Email button opens your own Gmail, Outlook or Yahoo with the letter filled in. Nothing is sent until you press Send there.</p>
      {open && <ContactCoach program={open.program} startCoachId={open.coachId} startTemplate={template} extraFields={fields} onClose={() => setOpen(null)} />}
    </div>
  );
}
