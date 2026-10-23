// Deterministic, simulated program guide. Schedules are derived from the clock,
// so "now / next" is always correct without any network or backend.

const MIN = 60_000;
const HOUR = 60 * MIN;

const POOLS = {
  General: ['Morning Brew', 'Daily Digest', 'The Big Question', 'Home Truths', 'Evening Round-Up', 'Quiz Night', 'Weekend Mix'],
  News:    ['Headline Hour', 'The Briefing', 'World Desk', 'Market Watch', 'Late Edition', 'Newsroom Live'],
  Sports:  ['Match Day Preview', 'Sports Centre', 'Classic Replay', 'Season Review', 'The Pundit Panel', 'Training Ground'],
  Movies:  ['Gold Cut: The Lighthouse Keeper', 'Matinee: Paper Kites', 'Late Feature: Dust Road', 'Classic: Harvest Moon', 'Premiere: The Long Way Round'],
  Kids:    ['Pebble & Pip', 'Garden Squad', 'Build It Big', 'Story Cove', 'Tiny Explorers'],
  Music:   ['Wave Top 20', 'Unplugged Hour', 'Retro Rewind', 'Studio Live', 'Chill Lounge'],
  Nature:  ['Savanna Dawn', 'Ocean Floor', 'Mountain Kingdom', 'Night Forest', 'Migration'],
  Food:    ['Quick Suppers', 'Bake Along', 'Market Table', 'Spice Route', 'One-Pot Wonders'],
  Comedy:  ['Giggle Hour', 'Sketch Lab', 'Stand-up Sessions', 'Sitcom Double Bill', 'Laugh Track'],
};

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Live events keep a continuous, always-"live-now" block: each 4h cycle runs
// from (anchor - 40min) to (anchor + 200min), and the next cycle starts exactly
// where the previous ends.
const EVENTS = {
  107: { title: 'Harbor XI vs Highland XI', sub: 'Live · T20 league decider', contentId: 'live-cricket' },
  106: { title: 'Riverside FC vs Northgate United', sub: 'Live · League football', contentId: 'live-football', hours: 2, alt: { title: 'Match Highlights Show', sub: 'Highlights' } },
};

export function getSchedule(channel, nowMs, { beforeMin = 90, afterMin = 300 } = {}) {
  const from = nowMs - beforeMin * MIN;
  const to = nowMs + afterMin * MIN;
  const ev = EVENTS[channel.number];
  const dayStart = new Date(nowMs); dayStart.setHours(0, 0, 0, 0);
  const pool = POOLS[channel.genre] ?? POOLS.General;
  const programs = [];

  if (ev) {
    const cycle = (ev.hours ?? 4) * HOUR;
    const lead = 40 * MIN;
    let start = Math.floor(nowMs / cycle) * cycle - lead;
    while (start > from - cycle) start -= cycle;
    for (; start < to; start += cycle) {
      const odd = ev.alt && Math.floor((start + lead) / cycle) % 2 === 1;
      programs.push(odd
        ? { id: `${channel.number}-${start}`, channelNumber: channel.number, title: ev.alt.title, sub: ev.alt.sub, start, end: start + cycle, live: false, genre: channel.genre }
        : { id: `${channel.number}-${start}`, channelNumber: channel.number, title: ev.title, sub: ev.sub, start, end: start + cycle, live: true, contentId: ev.contentId, genre: channel.genre });
    }
    return programs;
  }

  // Walk the day from local midnight in seeded slots so slots align with the guide grid.
  const rand = rng(channel.number * 7919 + Math.floor(dayStart.getTime() / 86400000));
  const slots = [30, 60, 60, 90, 120];
  let t = dayStart.getTime() - 24 * HOUR; // yesterday midnight so the window is always covered
  let i = Math.floor(rand() * pool.length);
  while (t < to) {
    const len = slots[Math.floor(rand() * slots.length)] * MIN;
    const end = t + len;
    if (end > from) {
      programs.push({ id: `${channel.number}-${t}`, channelNumber: channel.number, title: pool[i % pool.length], sub: channel.genre, start: t, end, live: false, genre: channel.genre });
    }
    t = end; i++;
  }
  return programs;
}

export function nowNext(channel, nowMs) {
  const list = getSchedule(channel, nowMs);
  const now = list.find((p) => p.start <= nowMs && nowMs < p.end) ?? null;
  const next = list.find((p) => p.start >= (now?.end ?? nowMs)) ?? null;
  return { now, next };
}

export const fmtTime = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
