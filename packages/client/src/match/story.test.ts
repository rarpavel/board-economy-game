// @vitest-environment jsdom
/** Spec §25 З640: which moments explain a result, and the chart's numbers. */
import { describe, expect, it } from 'vitest';
import { parseStory, type Story, type StorySeat } from '../net/story.ts';
import { lastRoundOf, leadRound, scaleTop, spread, storyMoments } from './story.ts';

const seat = (n: number, place: number, capital: number[], more: Partial<StorySeat> = {}) => ({
  seat: n,
  place,
  exit: 'finished',
  capital,
  rentGot: null,
  rentPaid: null,
  group: null,
  outRound: null,
  ...more,
});

const story: Story = {
  seats: [
    seat(0, 2, [1500, 1700, 1600, 900], {
      rentPaid: { round: 3, cell: 9, amount: 700, other: 1 },
      group: { group: 'A', round: 1, rent: 90 },
    }),
    seat(1, 1, [1500, 1400, 1650, 2600], {
      rentGot: { round: 3, cell: 9, amount: 700, other: 0 },
      group: { group: 'B', round: 2, rent: 940 },
    }),
    seat(2, 3, [1500, 1200, 0, 0], {
      exit: 'bankrupt',
      outRound: 2,
      rentPaid: { round: 1, cell: 9, amount: 300, other: 1 },
    }),
  ],
};

describe('storyMoments', () => {
  it('the winner sees the own group, the lead and the largest rent received', () => {
    expect(storyMoments(story, 1)).toEqual([
      { kind: 'group', round: 2, seat: 1, group: 'B', amount: 940 },
      { kind: 'lead', round: 2, seat: 1 },
      { kind: 'got', round: 3, seat: 0, cell: 9, amount: 700 },
    ]);
  });

  it('a loser sees the largest rent paid and what the winner had, not the own group', () => {
    expect(storyMoments(story, 0).map((m) => m.kind)).toEqual(['group', 'lead', 'paid']);
    expect(storyMoments(story, 0)[0]).toMatchObject({ seat: 1, group: 'B' });
  });

  it('a bankrupt player sees the bankruptcy, in order, three moments at most', () => {
    expect(storyMoments(story, 2).map((m) => `${m.kind} ${m.round}`)).toEqual([
      'paid 1',
      'bankrupt 2',
      'group 2',
    ]);
  });

  it('says nothing for a seat that is not in the story', () => {
    expect(storyMoments(story, 7)).toEqual([]);
  });
});

describe('leadRound', () => {
  it('counts from the last time the seat came ahead, and never for one that ends behind or level', () => {
    expect(leadRound(story, 1)).toBe(2);
    expect(leadRound(story, 0)).toBeNull();
    const level = { seats: [seat(0, 1, [5, 9, 9]), seat(1, 2, [5, 1, 9])] };
    expect(leadRound(level, 0)).toBeNull();
  });

  it('a seat that surrendered with more money is no rival any more', () => {
    const quit = {
      seats: [
        seat(0, 1, [5, 3, 6, 7]),
        seat(1, 2, [5, 9, 9, 9], { exit: 'surrender', outRound: 2 }),
      ],
    };
    expect(leadRound(quit, 0)).toBe(2);
  });

  it('who left with «Вийти» is not told of the bankruptcy the substitute had', () => {
    const left = { seats: story.seats.map((s) => (s.seat === 2 ? { ...s, exit: 'leave' } : s)) };
    expect(storyMoments(left, 2).map((m) => m.kind)).not.toContain('bankrupt');
  });
});

describe('the chart', () => {
  it('has a round top not below the largest capital', () => {
    expect([1500, 2000, 2100, 2600, 7300, 0].map(scaleTop)).toEqual([
      2000, 2000, 2500, 5000, 10000, 1,
    ]);
  });

  it('ends the line of a seat that went out at that round', () => {
    expect(story.seats.map(lastRoundOf)).toEqual([3, 3, 2]);
  });

  it('moves marks apart inside the plot and keeps their order', () => {
    expect(spread([50, 52, 10], 16)).toEqual([50, 66, 10]);
    expect(spread([98, 99, 97], 16)).toEqual([84, 100, 68]);
  });
});

describe('parseStory', () => {
  it('reads the server answer and refuses what cannot be drawn', () => {
    expect(parseStory({ story })).toEqual(story);
    expect(parseStory({ story: null })).toBeNull();
    expect(parseStory({ story: { seats: [story.seats[0]] } })).toBeNull();
    expect(parseStory({ story: { seats: [story.seats[0], seat(1, 1, [1500, 1])] } })).toBeNull();
    expect(
      parseStory({ story: { seats: [story.seats[0], seat(1, 1, [1, 2, 3, -4])] } }),
    ).toBeNull();
  });
});
