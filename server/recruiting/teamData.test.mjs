import { describe, it, expect } from 'vitest';
import { rosterBreakdown, gamesMatchRecord, seasonResults, conferenceTable } from './teamData.mjs';
import { coachRole } from './core.mjs';
import { normClass, posGroup, heightInches } from '../scripts/athleticsParse.mjs';

const g = (date, result, gf, ga, extra = {}) => ({ date, opponent: 'X', result, gf, ga, exhibition: false, tournament: '', ...extra });

describe('team data', () => {
  it('only accepts games that add up to the official record (in full, or up to the day it was read)', () => {
    const games = [g('2026-09-01', 'W', 2, 0), g('2026-09-05', 'L', 0, 1), g('2026-11-15', 'W', 1, 0, { tournament: 'NCAA Tournament' }), g('2026-08-01', '', null, null, { exhibition: true })];
    expect(gamesMatchRecord(games, { wins: 2, losses: 1, ties: 0 })).toBe('full');
    expect(gamesMatchRecord(games, { wins: 1, losses: 1, ties: 0 }, '2026-11-01')).toBe('through_record_date');
    expect(gamesMatchRecord(games, { wins: 5, losses: 1, ties: 0 }, '2026-11-01')).toBe(false);
  });

  it('projects holdovers from class years and labels signature wins', () => {
    const p = (name, pos_group, class_year) => ({ name, pos_group, class_year, height_in: 66 });
    const r = rosterBreakdown({ season: 2026, players: [p('A A', 'GK', 'Sr'), p('B B', 'GK', 'Fr'), p('C C', 'D', 'Gr'), p('D D', 'D', 'Jr'), p('E E', 'M', 'So')] });
    expect(r.estimate.leaving_after_season).toBe(2);
    expect(r.estimate.projections[0]).toMatchObject({ fall: 2027, total: 3 });
    expect(r.estimate.projections[2].by_position).toEqual({ GK: 1, D: 0, M: 0, F: 0 });
    const res = seasonResults({ season: 2025, games: [g('2025-09-01', 'W', 1, 0, { opponent: 'Duke', opp_rank: 5 }), g('2025-09-04', 'W', 3, 0, { opponent: 'Tiny' })] }, () => null);
    expect(res.signature_wins.map((x) => x.opponent)).toEqual(['Duke']);
    const t = conferenceTable([{ school_name: 'A', conference_wins: 5, conference_losses: 1, conference_ties: 0 }, { school_name: 'B', conference_wins: 4, conference_losses: 0, conference_ties: 3 }]);
    expect(t.map((x) => [x.school_name, x.place])).toEqual([['A', 1], ['B', 1]]);
  });

  it('reads class, position, height and coach titles as printed', () => {
    expect(['Fr.', 'R-So.', 'Junior', '4th', '5th', 'Gr.'].map((c) => normClass(c).year)).toEqual(['Fr', 'So', 'Jr', 'Sr', 'Gr', 'Gr']);
    expect(['Goalkeeper', 'D/M', 'MF', 'F'].map(posGroup)).toEqual(['GK', 'D', 'M', 'F']);
    expect([heightInches("5' 11''"), heightInches('5-6'), heightInches('-')]).toEqual([71, 66, null]);
    expect(['Former Head Coach (1979-2024)', 'Assosicate Head Coach', 'Co-Head Coach'].map(coachRole)).toEqual(['other', 'associate_head', 'head']);
  });
});
