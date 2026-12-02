import {
  CourtMode,
  DatabasePlayer,
  FixedPair,
  Match,
  OptimizationPriority,
  Player,
  PlayerMatchEntry,
  PlayerRecord,
  RoundSchedule,
  ScheduleConfig,
  ScheduleMetrics,
  ScheduleResult,
  Team,
} from '../types/scheduler';

export const MIN_PLAYERS = 7;
export const MAX_PLAYERS = 18;
export const MAX_DATABASE_PLAYERS = 100;
export const MIN_SKILL_LEVEL = 1;
export const MAX_SKILL_LEVEL = 18;
export const DEFAULT_SKILL_LEVEL = 8;
export const SKILL_LEVELS: number[] = Array.from(
  { length: MAX_SKILL_LEVEL - MIN_SKILL_LEVEL + 1 },
  (_, idx) => MIN_SKILL_LEVEL + idx
);

/**
 * Normalizes a skill rating to the 1..18 level scale.
 * Smoothly migrates legacy 40..100 point ratings into 1..18 while preserving relative order.
 */
export function normalizeSkillLevel(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
    return DEFAULT_SKILL_LEVEL;
  }
  if (raw <= MAX_SKILL_LEVEL) {
    return Math.max(MIN_SKILL_LEVEL, Math.min(MAX_SKILL_LEVEL, Math.round(raw)));
  }
  const clampedLegacy = Math.max(40, Math.min(100, raw));
  const mapped = Math.round(1 + ((clampedLegacy - 40) / 60) * 17);
  return Math.max(MIN_SKILL_LEVEL, Math.min(MAX_SKILL_LEVEL, mapped));
}

export const DEFAULT_ROSTER_POOL: Array<{ name: string; score: number }> = [
  { name: '0任鴻', score: 8 },
  { name: '蔡0哲', score: 8 },
  { name: '吳美0', score: 4 },
  { name: '0昭0', score: 9 },
  { name: '阿呆', score: 7 },
  { name: '王朝', score: 10 },
  { name: '馬漢', score: 6 },
];

const LEGACY_SAMPLE_NAMES = [
  '林宇軒',
  '陳思涵',
  '張家豪',
  '王怡君',
  '黃柏翰',
  '吳雅婷',
  '劉冠廷',
  '蔡宜蓁',
  '許承恩',
  '鄭佩珊',
  '謝宗翰',
  '郭佳穎',
  '楊智翔',
  '周欣怡',
  '徐偉哲',
  '賴品妍',
  '曾柏鈞',
  '何孟潔',
];

export function isUntouchedLegacySample(names: string[]): boolean {
  if (names.length < MIN_PLAYERS || names.length > LEGACY_SAMPLE_NAMES.length) {
    return false;
  }
  return names.every((name, idx) => name.trim() === LEGACY_SAMPLE_NAMES[idx]);
}

export function createDefaultDatabasePlayers(): DatabasePlayer[] {
  return DEFAULT_ROSTER_POOL.map((p, idx) => ({
    dbId: `db-${idx + 1}`,
    name: p.name,
    score: p.score,
    note: '',
  }));
}

export function createDefaultPlayers(count = DEFAULT_ROSTER_POOL.length): Player[] {
  const clamped = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, count));
  return Array.from({ length: clamped }, (_, idx) => {
    const preset = DEFAULT_ROSTER_POOL[idx];
    return preset
      ? {
          id: idx + 1,
          name: preset.name,
          score: preset.score,
          dbId: `db-${idx + 1}`,
        }
      : {
          id: idx + 1,
          name: `選手 ${idx + 1}`,
          score: DEFAULT_SKILL_LEVEL,
        };
  });
}

export function createDefaultFixedPairs(): FixedPair[] {
  return [];
}

export const DEFAULT_CONFIG: ScheduleConfig = {
  courtMode: 'single_a',
  startTime: '19:00',
  durationMinutes: 120,
  matchMinutes: 20,
  priority: 'balanced',
};

// Time utilities
export function parseTimeToMinutes(hhmm: string): number {
  const parts = hhmm.split(':');
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 19 * 60;
  return ((h % 24) + 24) % 24 * 60 + Math.max(0, Math.min(59, m));
}

export function formatMinutesToTime(totalMinutes: number): string {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function computeDurationBetween(startHHMM: string, endHHMM: string): number {
  const start = parseTimeToMinutes(startHHMM);
  const end = parseTimeToMinutes(endHHMM);
  const diff = end > start ? end - start : end + 1440 - start;
  return Math.max(20, Math.min(720, diff));
}

// Mulberry32 deterministic PRNG
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface FixedPairValidation {
  valid: boolean;
  error: string | null;
}

export function validateFixedPairs(
  players: Player[],
  fixedPairs: FixedPair[],
  courtMode: CourtMode = 'dual'
): FixedPairValidation {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    return {
      valid: false,
      error: `參賽人數須介於 ${MIN_PLAYERS} 至 ${MAX_PLAYERS} 人之間。`,
    };
  }

  if (courtMode === 'dual' && players.length < 8) {
    return {
      valid: false,
      error: 'A / B 雙場同步模式至少需要 8 位參賽者，7 人請使用「僅開 A 場」模式。',
    };
  }

  const playerIds = new Set(players.map((p) => p.id));
  const usedIds = new Set<number>();

  for (const fp of fixedPairs) {
    if (fp.player1Id === fp.player2Id) {
      return { valid: false, error: '固定組合不能選擇同一位選手。' };
    }
    if (!playerIds.has(fp.player1Id) || !playerIds.has(fp.player2Id)) {
      return { valid: false, error: '固定組合包含已不在名單中的選手。' };
    }
    if (usedIds.has(fp.player1Id) || usedIds.has(fp.player2Id)) {
      return { valid: false, error: '每位選手最多只能加入一組固定搭檔。' };
    }
    usedIds.add(fp.player1Id);
    usedIds.add(fp.player2Id);
  }

  const soloCount = players.length - fixedPairs.length * 2;
  if (soloCount === 1) {
    return {
      valid: false,
      error:
        '目前僅剩 1 位未配對選手，雙打賽制無法單獨成組。請減少一組固定搭檔，或調整參賽人數。',
    };
  }

  return { valid: true, error: null };
}

export interface ScheduleTimePlan {
  fullDualRounds: number;
  singleARounds: number;
  totalRounds: number;
  totalMatches: number;
  minGames: number;
  maxGames: number;
  maxGamesPlayerCount: number;
  minGamesPlayerCount: number;
  startTime: string;
  endTime: string;
  bookedEndTime: string;
  bookedMinutes: number;
  scheduledMinutes: number;
  remainingMinutes: number;
}

export function getPlannedScheduleSummary(
  playerCount: number,
  config: ScheduleConfig
): ScheduleTimePlan {
  const startMin = parseTimeToMinutes(config.startTime);
  const bookedMinutes = Math.max(20, Math.min(720, Math.round(config.durationMinutes)));
  const matchMinutes = Math.max(5, Math.min(60, Math.round(config.matchMinutes)));
  const totalRounds = Math.max(1, Math.floor(bookedMinutes / matchMinutes));

  const fullDualRounds = config.courtMode === 'single_a' ? 0 : totalRounds;
  const singleARounds = config.courtMode === 'single_a' ? totalRounds : 0;
  const totalMatches = fullDualRounds * 2 + singleARounds;
  const totalSlots = totalMatches * 4;

  const minGames = Math.floor(totalSlots / playerCount);
  const maxGames = Math.ceil(totalSlots / playerCount);
  const remainder = totalSlots % playerCount;
  const maxGamesPlayerCount = remainder === 0 ? playerCount : remainder;
  const minGamesPlayerCount = remainder === 0 ? 0 : playerCount - remainder;

  const scheduledMinutes = totalRounds * matchMinutes;
  const remainingMinutes = bookedMinutes - scheduledMinutes;

  return {
    fullDualRounds,
    singleARounds,
    totalRounds,
    totalMatches,
    minGames,
    maxGames,
    maxGamesPlayerCount,
    minGamesPlayerCount,
    startTime: formatMinutesToTime(startMin),
    endTime: formatMinutesToTime(startMin + scheduledMinutes),
    bookedEndTime: formatMinutesToTime(startMin + bookedMinutes),
    bookedMinutes,
    scheduledMinutes,
    remainingMinutes,
  };
}

interface AtomicUnit {
  unitId: number;
  memberIndices: number[]; // indices in players array (length 1 or 2)
  size: 1 | 2;
  isFixed: boolean;
}

interface InternalMatch {
  t1: [number, number]; // player indices
  t2: [number, number];
  t1Fixed: boolean;
  t2Fixed: boolean;
  scoreDiff: number;
}

interface InternalRound {
  courtA: InternalMatch;
  courtB: InternalMatch | null;
  activeUnitIds: number[];
  restingIndices: number[];
}

interface Weights {
  tmRepeat: number;
  opp1: number;
  opp2: number;
  scoreLinear: number;
  scoreQuad: number;
  courtBalance: number;
  adjacentRepeat: number;
}

function getWeights(priority: OptimizationPriority): Weights {
  if (priority === 'score_first') {
    return {
      tmRepeat: 150,
      opp1: 14,
      opp2: 85,
      scoreLinear: 50,
      scoreQuad: 95,
      courtBalance: 3,
      adjacentRepeat: 16,
    };
  }
  if (priority === 'diversity_first') {
    return {
      tmRepeat: 420,
      opp1: 42,
      opp2: 220,
      scoreLinear: 12,
      scoreQuad: 22,
      courtBalance: 5,
      adjacentRepeat: 32,
    };
  }
  // balanced (default)
  return {
    tmRepeat: 320,
    opp1: 30,
    opp2: 165,
    scoreLinear: 24,
    scoreQuad: 52,
    courtBalance: 4,
    adjacentRepeat: 24,
  };
}

// Generate all unordered partitions of an even-length array into pairs
function generatePairPartitions(arr: number[]): Array<Array<[number, number]>> {
  if (arr.length === 0) return [[]];
  const first = arr[0];
  const results: Array<Array<[number, number]>> = [];
  for (let i = 1; i < arr.length; i++) {
    const pair: [number, number] = [first, arr[i]];
    const rest = arr.slice(1, i).concat(arr.slice(i + 1));
    const subPartitions = generatePairPartitions(rest);
    for (const sub of subPartitions) {
      results.push([pair, ...sub]);
    }
  }
  return results;
}

function computeScoreUnit(scores: number[]): number {
  if (scores.length <= 1) return 1;
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const variance =
    scores.reduce((acc, s) => acc + (s - mean) * (s - mean), 0) / scores.length;
  const std = Math.sqrt(variance);
  if (std < 0.5) {
    const range = Math.max(...scores) - Math.min(...scores);
    return Math.max(1, range / 2);
  }
  return std;
}

function teammateCost(count: number, isFixed: boolean, w: Weights): number {
  if (isFixed || count <= 0) return 0;
  if (count === 1) return w.tmRepeat;
  return w.tmRepeat * (count * 3.0);
}

function opponentCost(count: number, w: Weights): number {
  if (count <= 0) return 0;
  if (count === 1) return w.opp1;
  if (count === 2) return w.opp2;
  return w.opp2 * (count * 2.6);
}

function matchScoreCost(diff: number, scoreUnit: number, w: Weights): number {
  const norm = diff / scoreUnit;
  const tail = norm > 1.2 ? (norm - 1.2) * (norm - 1.2) * w.scoreQuad * 1.8 : 0;
  return w.scoreLinear * norm + w.scoreQuad * norm * norm + tail;
}

function pairKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

function evaluateSingleMatchIncremental(
  t1: [number, number],
  t2: [number, number],
  t1Fixed: boolean,
  t2Fixed: boolean,
  scores: number[],
  scoreUnit: number,
  tm: number[][],
  opp: number[][],
  prevOppSet: Set<string> | null,
  prevTmSet: Set<string> | null,
  w: Weights
): { cost: number; scoreDiff: number } {
  const [a, b] = t1;
  const [c, d] = t2;
  const scoreDiff = Math.abs(scores[a] + scores[b] - (scores[c] + scores[d]));

  let cost = matchScoreCost(scoreDiff, scoreUnit, w);
  cost += teammateCost(tm[a][b], t1Fixed, w);
  cost += teammateCost(tm[c][d], t2Fixed, w);

  cost += opponentCost(opp[a][c], w);
  cost += opponentCost(opp[a][d], w);
  cost += opponentCost(opp[b][c], w);
  cost += opponentCost(opp[b][d], w);

  if (prevTmSet) {
    if (!t1Fixed && prevTmSet.has(pairKey(a, b))) cost += w.adjacentRepeat * 1.5;
    if (!t2Fixed && prevTmSet.has(pairKey(c, d))) cost += w.adjacentRepeat * 1.5;
  }
  if (prevOppSet) {
    if (prevOppSet.has(pairKey(a, c))) cost += w.adjacentRepeat * 0.6;
    if (prevOppSet.has(pairKey(a, d))) cost += w.adjacentRepeat * 0.6;
    if (prevOppSet.has(pairKey(b, c))) cost += w.adjacentRepeat * 0.6;
    if (prevOppSet.has(pairKey(b, d))) cost += w.adjacentRepeat * 0.6;
  }

  return { cost, scoreDiff };
}

function getRoundPairSets(round: InternalRound | null): {
  tmSet: Set<string>;
  oppSet: Set<string>;
} {
  const tmSet = new Set<string>();
  const oppSet = new Set<string>();
  if (!round) return { tmSet, oppSet };
  const matches = round.courtB ? [round.courtA, round.courtB] : [round.courtA];
  for (const m of matches) {
    tmSet.add(pairKey(m.t1[0], m.t1[1]));
    tmSet.add(pairKey(m.t2[0], m.t2[1]));
    oppSet.add(pairKey(m.t1[0], m.t2[0]));
    oppSet.add(pairKey(m.t1[0], m.t2[1]));
    oppSet.add(pairKey(m.t1[1], m.t2[0]));
    oppSet.add(pairKey(m.t1[1], m.t2[1]));
  }
  return { tmSet, oppSet };
}

function findBestRoundConfig(
  activeUnits: AtomicUnit[],
  isDualCourt: boolean,
  scores: number[],
  scoreUnit: number,
  tm: number[][],
  opp: number[][],
  courtDiff: number[],
  prevRound: InternalRound | null,
  nextRound: InternalRound | null,
  w: Weights,
  rng: () => number,
  noise = 0
): { courtA: InternalMatch; courtB: InternalMatch | null; cost: number } {
  const fixedTeams: Array<{ pair: [number, number]; isFixed: boolean }> = [];
  const soloPlayers: number[] = [];

  for (const u of activeUnits) {
    if (u.size === 2) {
      fixedTeams.push({
        pair: [u.memberIndices[0], u.memberIndices[1]],
        isFixed: true,
      });
    } else {
      soloPlayers.push(u.memberIndices[0]);
    }
  }

  const adjTmSet = new Set<string>();
  const adjOppSet = new Set<string>();
  if (prevRound) {
    const s = getRoundPairSets(prevRound);
    s.tmSet.forEach((k) => adjTmSet.add(k));
    s.oppSet.forEach((k) => adjOppSet.add(k));
  }
  if (nextRound) {
    const s = getRoundPairSets(nextRound);
    s.tmSet.forEach((k) => adjTmSet.add(k));
    s.oppSet.forEach((k) => adjOppSet.add(k));
  }

  const soloPartitions = generatePairPartitions(soloPlayers);

  let bestCost = Number.POSITIVE_INFINITY;
  let bestCourtA: InternalMatch | null = null;
  let bestCourtB: InternalMatch | null = null;

  if (!isDualCourt) {
    for (const sp of soloPartitions) {
      const teams: Array<{ pair: [number, number]; isFixed: boolean }> = [
        ...fixedTeams,
        ...sp.map((pair) => ({ pair, isFixed: false })),
      ];
      const [t1, t2] = teams;
      const ev = evaluateSingleMatchIncremental(
        t1.pair,
        t2.pair,
        t1.isFixed,
        t2.isFixed,
        scores,
        scoreUnit,
        tm,
        opp,
        adjOppSet,
        adjTmSet,
        w
      );
      const total = ev.cost + (noise > 0 ? rng() * noise : 0);
      if (total < bestCost) {
        bestCost = total;
        bestCourtA = {
          t1: t1.pair,
          t2: t2.pair,
          t1Fixed: t1.isFixed,
          t2Fixed: t2.isFixed,
          scoreDiff: ev.scoreDiff,
        };
      }
    }
    return { courtA: bestCourtA!, courtB: null, cost: bestCost };
  }

  const pairings: Array<[number, number, number, number]> = [
    [0, 1, 2, 3],
    [0, 2, 1, 3],
    [0, 3, 1, 2],
  ];

  for (const sp of soloPartitions) {
    const teams: Array<{ pair: [number, number]; isFixed: boolean }> = [
      ...fixedTeams,
      ...sp.map((pair) => ({ pair, isFixed: false })),
    ];

    for (const [i1, i2, i3, i4] of pairings) {
      const m1Ev = evaluateSingleMatchIncremental(
        teams[i1].pair,
        teams[i2].pair,
        teams[i1].isFixed,
        teams[i2].isFixed,
        scores,
        scoreUnit,
        tm,
        opp,
        adjOppSet,
        adjTmSet,
        w
      );
      const m2Ev = evaluateSingleMatchIncremental(
        teams[i3].pair,
        teams[i4].pair,
        teams[i3].isFixed,
        teams[i4].isFixed,
        scores,
        scoreUnit,
        tm,
        opp,
        adjOppSet,
        adjTmSet,
        w
      );

      const m1Players = [
        teams[i1].pair[0],
        teams[i1].pair[1],
        teams[i2].pair[0],
        teams[i2].pair[1],
      ];
      const m2Players = [
        teams[i3].pair[0],
        teams[i3].pair[1],
        teams[i4].pair[0],
        teams[i4].pair[1],
      ];

      let courtCost1 = 0;
      let courtCost2 = 0;
      for (const p of m1Players) {
        courtCost1 += Math.abs(courtDiff[p] + 1) - Math.abs(courtDiff[p]);
        courtCost2 += Math.abs(courtDiff[p] - 1) - Math.abs(courtDiff[p]);
      }
      for (const p of m2Players) {
        courtCost1 += Math.abs(courtDiff[p] - 1) - Math.abs(courtDiff[p]);
        courtCost2 += Math.abs(courtDiff[p] + 1) - Math.abs(courtDiff[p]);
      }

      const flip = courtCost2 < courtCost1;
      const bestCourtPenalty = Math.min(courtCost1, courtCost2) * w.courtBalance;
      const total =
        m1Ev.cost + m2Ev.cost + bestCourtPenalty + (noise > 0 ? rng() * noise : 0);

      if (total < bestCost) {
        bestCost = total;
        const match1: InternalMatch = {
          t1: teams[i1].pair,
          t2: teams[i2].pair,
          t1Fixed: teams[i1].isFixed,
          t2Fixed: teams[i2].isFixed,
          scoreDiff: m1Ev.scoreDiff,
        };
        const match2: InternalMatch = {
          t1: teams[i3].pair,
          t2: teams[i4].pair,
          t1Fixed: teams[i3].isFixed,
          t2Fixed: teams[i4].isFixed,
          scoreDiff: m2Ev.scoreDiff,
        };
        bestCourtA = flip ? match2 : match1;
        bestCourtB = flip ? match1 : match2;
      }
    }
  }

  return { courtA: bestCourtA!, courtB: bestCourtB!, cost: bestCost };
}

function applyRoundDelta(
  round: InternalRound,
  delta: 1 | -1,
  tm: number[][],
  opp: number[][],
  courtDiff: number[]
): void {
  const applyMatch = (m: InternalMatch, courtSign: 1 | -1) => {
    const [a, b] = m.t1;
    const [c, d] = m.t2;
    tm[a][b] += delta;
    tm[b][a] += delta;
    tm[c][d] += delta;
    tm[d][c] += delta;

    opp[a][c] += delta;
    opp[c][a] += delta;
    opp[a][d] += delta;
    opp[d][a] += delta;
    opp[b][c] += delta;
    opp[c][b] += delta;
    opp[b][d] += delta;
    opp[d][b] += delta;

    courtDiff[a] += delta * courtSign;
    courtDiff[b] += delta * courtSign;
    courtDiff[c] += delta * courtSign;
    courtDiff[d] += delta * courtSign;
  };

  applyMatch(round.courtA, 1);
  if (round.courtB) {
    applyMatch(round.courtB, -1);
  }
}

function pickActiveUnitsForRound(
  units: AtomicUnit[],
  slotsNeeded: 4 | 8,
  gamesPlayedByUnit: number[],
  restStreakByUnit: number[],
  rng: () => number
): AtomicUnit[] {
  const pairUnits = units.filter((u) => u.size === 2);
  const soloUnits = units.filter((u) => u.size === 1);

  const unitPriority = (u: AtomicUnit) => {
    const streak = restStreakByUnit[u.unitId];
    const backToBackPenalty = slotsNeeded === 4 && streak === 0 ? 55 : 0;
    const restBonus = streak > 0 ? Math.min(streak, 4) * 38 + 18 : 0;
    return gamesPlayedByUnit[u.unitId] * 160 - restBonus + backToBackPenalty + rng() * 14;
  };

  const scoredPairs = pairUnits
    .map((u) => ({ u, prio: unitPriority(u) }))
    .sort((a, b) => a.prio - b.prio);

  const scoredSolos = soloUnits
    .map((u) => ({ u, prio: unitPriority(u) }))
    .sort((a, b) => a.prio - b.prio);

  const maxPairs = Math.min(scoredPairs.length, slotsNeeded / 2);
  let bestPrio = Number.POSITIVE_INFINITY;
  let bestChoice: AtomicUnit[] = [];

  for (let p = 0; p <= maxPairs; p++) {
    const s = slotsNeeded - p * 2;
    if (s < 0 || s > scoredSolos.length) continue;

    let sumPrio = 0;
    for (let i = 0; i < p; i++) sumPrio += scoredPairs[i].prio * 2;
    for (let i = 0; i < s; i++) sumPrio += scoredSolos[i].prio;

    if (sumPrio < bestPrio) {
      bestPrio = sumPrio;
      bestChoice = [
        ...scoredPairs.slice(0, p).map((x) => x.u),
        ...scoredSolos.slice(0, s).map((x) => x.u),
      ];
    }
  }

  return bestChoice;
}

function evaluateFullScheduleCost(
  rounds: InternalRound[],
  n: number,
  scores: number[],
  scoreUnit: number,
  fixedSet: Set<string>,
  w: Weights,
  courtMode: CourtMode
): number {
  const tm: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const opp: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const courtDiff = Array(n).fill(0);
  const gamesPlayed = Array(n).fill(0);

  let totalCost = 0;
  const restStreak = Array(n).fill(0);
  const activePerRound = courtMode === 'single_a' ? 4 : 8;
  const allowedConsecRest = Math.max(1, Math.ceil((n - activePerRound) / activePerRound));
  let prevActive = new Set<number>();
  let prevSets: { tmSet: Set<string>; oppSet: Set<string> } | null = null;

  for (const r of rounds) {
    const curRest = new Set(r.restingIndices);
    const curActive = new Set<number>();
    for (let p = 0; p < n; p++) {
      if (curRest.has(p)) {
        restStreak[p]++;
        if (restStreak[p] > allowedConsecRest) {
          totalCost +=
            courtMode === 'dual' ? 450 : 180 * (restStreak[p] - allowedConsecRest);
        }
      } else {
        restStreak[p] = 0;
        curActive.add(p);
        if (courtMode === 'single_a' && prevActive.has(p)) {
          totalCost += 220;
        }
      }
    }
    prevActive = curActive;

    const curSets = getRoundPairSets(r);
    if (prevSets) {
      curSets.tmSet.forEach((k) => {
        if (!fixedSet.has(k) && prevSets!.tmSet.has(k)) {
          totalCost += w.adjacentRepeat * 1.5;
        }
      });
      curSets.oppSet.forEach((k) => {
        if (prevSets!.oppSet.has(k)) {
          totalCost += w.adjacentRepeat * 0.6;
        }
      });
    }
    prevSets = curSets;

    const matches = r.courtB
      ? [
          { m: r.courtA, sign: 1 },
          { m: r.courtB, sign: -1 },
        ]
      : [{ m: r.courtA, sign: 1 }];

    for (const { m, sign } of matches) {
      totalCost += matchScoreCost(m.scoreDiff, scoreUnit, w);
      const [a, b] = m.t1;
      const [c, d] = m.t2;

      tm[a][b]++;
      tm[b][a]++;
      tm[c][d]++;
      tm[d][c]++;

      opp[a][c]++;
      opp[c][a]++;
      opp[a][d]++;
      opp[d][a]++;
      opp[b][c]++;
      opp[c][b]++;
      opp[b][d]++;
      opp[d][b]++;

      courtDiff[a] += sign;
      courtDiff[b] += sign;
      courtDiff[c] += sign;
      courtDiff[d] += sign;

      gamesPlayed[a]++;
      gamesPlayed[b]++;
      gamesPlayed[c]++;
      gamesPlayed[d]++;
    }
  }

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const k = pairKey(i, j);
      const tc = tm[i][j];
      if (!fixedSet.has(k) && tc > 1) {
        for (let c = 1; c < tc; c++) {
          totalCost += teammateCost(c, false, w);
        }
      }
      const oc = opp[i][j];
      if (!fixedSet.has(k) && oc === 0) {
        totalCost += w.opp1 * 0.65;
      } else if (oc > 1) {
        for (let c = 1; c < oc; c++) {
          totalCost += opponentCost(c, w);
        }
      }
    }
  }

  // Keep games played as fair as possible (max - min <= 1)
  const minG = Math.min(...gamesPlayed);
  const maxG = Math.max(...gamesPlayed);
  if (maxG - minG > 1) {
    totalCost += (maxG - minG - 1) * 3000;
  }

  if (courtMode === 'dual') {
    for (let i = 0; i < n; i++) {
      if (Math.abs(courtDiff[i]) > 1) {
        totalCost += (Math.abs(courtDiff[i]) - 1) * w.courtBalance;
      }
    }
  }

  return totalCost;
}

function refineSchedule(
  initialRounds: InternalRound[],
  units: AtomicUnit[],
  n: number,
  scores: number[],
  scoreUnit: number,
  fixedSet: Set<string>,
  w: Weights,
  courtMode: CourtMode,
  rng: () => number
): { rounds: InternalRound[]; cost: number } {
  const rounds = initialRounds.map((r) => ({
    ...r,
    activeUnitIds: [...r.activeUnitIds],
    restingIndices: [...r.restingIndices],
  }));

  const tm: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const opp: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const courtDiff = Array(n).fill(0);

  for (const r of rounds) {
    applyRoundDelta(r, 1, tm, opp, courtDiff);
  }

  const unitById = new Map(units.map((u) => [u.unitId, u]));
  let currentCost = evaluateFullScheduleCost(
    rounds,
    n,
    scores,
    scoreUnit,
    fixedSet,
    w,
    courtMode
  );

  // Pass 1: Coordinate descent across all rounds
  for (let sweep = 0; sweep < 4; sweep++) {
    let improved = false;
    for (let idx = 0; idx < rounds.length; idx++) {
      const r = rounds[idx];
      applyRoundDelta(r, -1, tm, opp, courtDiff);

      const activeUnits = r.activeUnitIds.map((uid) => unitById.get(uid)!);
      const candidate = findBestRoundConfig(
        activeUnits,
        r.courtB !== null,
        scores,
        scoreUnit,
        tm,
        opp,
        courtDiff,
        idx > 0 ? rounds[idx - 1] : null,
        idx < rounds.length - 1 ? rounds[idx + 1] : null,
        w,
        rng,
        0
      );

      const updatedRound: InternalRound = {
        courtA: candidate.courtA,
        courtB: candidate.courtB,
        activeUnitIds: r.activeUnitIds,
        restingIndices: r.restingIndices,
      };
      rounds[idx] = updatedRound;
      applyRoundDelta(updatedRound, 1, tm, opp, courtDiff);

      const newCost = evaluateFullScheduleCost(
        rounds,
        n,
        scores,
        scoreUnit,
        fixedSet,
        w,
        courtMode
      );
      if (newCost < currentCost - 1e-6) {
        currentCost = newCost;
        improved = true;
      } else {
        applyRoundDelta(updatedRound, -1, tm, opp, courtDiff);
        rounds[idx] = r;
        applyRoundDelta(r, 1, tm, opp, courtDiff);
      }
    }
    if (!improved) break;
  }

  // Pass 2: Same-size unit swaps between rounds (preserves exact equal game counts for every player)
  const swapAttempts =
    courtMode === 'single_a'
      ? Math.min(900, rounds.length * 40)
      : Math.min(180, rounds.length * 16);

  for (let attempt = 0; attempt < swapAttempts; attempt++) {
    if (rounds.length < 2) break;
    const r1Idx = Math.floor(rng() * rounds.length);
    let r2Idx = Math.floor(rng() * rounds.length);
    if (r1Idx === r2Idx) r2Idx = (r1Idx + 1) % rounds.length;

    const r1 = rounds[r1Idx];
    const r2 = rounds[r2Idx];
    const r1ActiveSet = new Set(r1.activeUnitIds);
    const r2ActiveSet = new Set(r2.activeUnitIds);

    const onlyInR1 = units.filter(
      (u) => r1ActiveSet.has(u.unitId) && !r2ActiveSet.has(u.unitId)
    );
    const onlyInR2 = units.filter(
      (u) => r2ActiveSet.has(u.unitId) && !r1ActiveSet.has(u.unitId)
    );

    const sameSizePairs: Array<[AtomicUnit, AtomicUnit]> = [];
    for (const u1 of onlyInR1) {
      for (const u2 of onlyInR2) {
        if (u1.size === u2.size) {
          sameSizePairs.push([u1, u2]);
        }
      }
    }
    if (sameSizePairs.length === 0) continue;

    const [u1, u2] = sameSizePairs[Math.floor(rng() * sameSizePairs.length)];

    applyRoundDelta(r1, -1, tm, opp, courtDiff);
    applyRoundDelta(r2, -1, tm, opp, courtDiff);

    const newR1UnitIds = r1.activeUnitIds.map((id) =>
      id === u1.unitId ? u2.unitId : id
    );
    const newR2UnitIds = r2.activeUnitIds.map((id) =>
      id === u2.unitId ? u1.unitId : id
    );

    const newR1ActiveSet = new Set<number>();
    newR1UnitIds.forEach((uid) =>
      unitById.get(uid)!.memberIndices.forEach((m) => newR1ActiveSet.add(m))
    );
    const newR2ActiveSet = new Set<number>();
    newR2UnitIds.forEach((uid) =>
      unitById.get(uid)!.memberIndices.forEach((m) => newR2ActiveSet.add(m))
    );

    const newR1Resting = Array.from({ length: n }, (_, i) => i).filter(
      (i) => !newR1ActiveSet.has(i)
    );
    const newR2Resting = Array.from({ length: n }, (_, i) => i).filter(
      (i) => !newR2ActiveSet.has(i)
    );

    const newR1Units = newR1UnitIds.map((uid) => unitById.get(uid)!);
    const newR2Units = newR2UnitIds.map((uid) => unitById.get(uid)!);

    const cand1 = findBestRoundConfig(
      newR1Units,
      r1.courtB !== null,
      scores,
      scoreUnit,
      tm,
      opp,
      courtDiff,
      r1Idx > 0 ? rounds[r1Idx - 1] : null,
      r1Idx < rounds.length - 1 ? rounds[r1Idx + 1] : null,
      w,
      rng,
      0
    );
    const tempR1: InternalRound = {
      courtA: cand1.courtA,
      courtB: cand1.courtB,
      activeUnitIds: newR1UnitIds,
      restingIndices: newR1Resting,
    };
    applyRoundDelta(tempR1, 1, tm, opp, courtDiff);

    const cand2 = findBestRoundConfig(
      newR2Units,
      r2.courtB !== null,
      scores,
      scoreUnit,
      tm,
      opp,
      courtDiff,
      r2Idx > 0 ? (r2Idx - 1 === r1Idx ? tempR1 : rounds[r2Idx - 1]) : null,
      r2Idx < rounds.length - 1
        ? r2Idx + 1 === r1Idx
          ? tempR1
          : rounds[r2Idx + 1]
        : null,
      w,
      rng,
      0
    );
    const tempR2: InternalRound = {
      courtA: cand2.courtA,
      courtB: cand2.courtB,
      activeUnitIds: newR2UnitIds,
      restingIndices: newR2Resting,
    };
    applyRoundDelta(tempR2, 1, tm, opp, courtDiff);

    rounds[r1Idx] = tempR1;
    rounds[r2Idx] = tempR2;

    const newCost = evaluateFullScheduleCost(
      rounds,
      n,
      scores,
      scoreUnit,
      fixedSet,
      w,
      courtMode
    );
    if (newCost < currentCost - 1e-6) {
      currentCost = newCost;
    } else {
      applyRoundDelta(tempR2, -1, tm, opp, courtDiff);
      applyRoundDelta(tempR1, -1, tm, opp, courtDiff);
      rounds[r1Idx] = r1;
      rounds[r2Idx] = r2;
      applyRoundDelta(r1, 1, tm, opp, courtDiff);
      applyRoundDelta(r2, 1, tm, opp, courtDiff);
    }
  }

  return { rounds, cost: currentCost };
}

export function generateSchedule(
  players: Player[],
  fixedPairs: FixedPair[],
  config: ScheduleConfig,
  seedInput?: number
): ScheduleResult {
  const validation = validateFixedPairs(players, fixedPairs, config.courtMode);
  if (!validation.valid) {
    throw new Error(validation.error || '排程參數無效');
  }

  const seed = seedInput ?? Math.floor(Math.random() * 1_000_000_000);
  const rng = createRng(seed);
  const n = players.length;
  const scores = players.map((p) => p.score);
  const scoreUnit = computeScoreUnit(scores);
  const w = getWeights(config.priority);

  const idToIndex = new Map<number, number>();
  players.forEach((p, idx) => idToIndex.set(p.id, idx));

  const units: AtomicUnit[] = [];
  const pairedIndices = new Set<number>();
  const fixedSet = new Set<string>();

  for (const fp of fixedPairs) {
    const i1 = idToIndex.get(fp.player1Id)!;
    const i2 = idToIndex.get(fp.player2Id)!;
    pairedIndices.add(i1);
    pairedIndices.add(i2);
    fixedSet.add(pairKey(i1, i2));
    units.push({
      unitId: units.length,
      memberIndices: [i1, i2],
      size: 2,
      isFixed: true,
    });
  }

  for (let i = 0; i < n; i++) {
    if (!pairedIndices.has(i)) {
      units.push({
        unitId: units.length,
        memberIndices: [i],
        size: 1,
        isFixed: false,
      });
    }
  }

  const plan = getPlannedScheduleSummary(n, config);
  const { fullDualRounds, totalRounds } = plan;

  const numStarts = 32;
  const topCandidates: Array<{ rounds: InternalRound[]; cost: number }> = [];

  for (let s = 0; s < numStarts; s++) {
    const tm: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
    const opp: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
    const courtDiff = Array(n).fill(0);
    const gamesPlayedByUnit = Array(units.length).fill(0);
    const restStreakByUnit = Array(units.length).fill(1);

    const candidateRounds: InternalRound[] = [];

    for (let r = 0; r < totalRounds; r++) {
      const isDual = r < fullDualRounds;
      const slotsNeeded: 4 | 8 = isDual ? 8 : 4;

      const activeUnits = pickActiveUnitsForRound(
        units,
        slotsNeeded,
        gamesPlayedByUnit,
        restStreakByUnit,
        rng
      );

      const activeUnitIdSet = new Set(activeUnits.map((u) => u.unitId));
      const activePlayerSet = new Set<number>();
      activeUnits.forEach((u) =>
        u.memberIndices.forEach((m) => activePlayerSet.add(m))
      );

      const restingIndices: number[] = [];
      for (let i = 0; i < n; i++) {
        if (!activePlayerSet.has(i)) restingIndices.push(i);
      }

      const best = findBestRoundConfig(
        activeUnits,
        isDual,
        scores,
        scoreUnit,
        tm,
        opp,
        courtDiff,
        r > 0 ? candidateRounds[r - 1] : null,
        null,
        w,
        rng,
        s === 0 ? 0 : 8
      );

      const roundObj: InternalRound = {
        courtA: best.courtA,
        courtB: best.courtB,
        activeUnitIds: activeUnits.map((u) => u.unitId),
        restingIndices,
      };
      candidateRounds.push(roundObj);
      applyRoundDelta(roundObj, 1, tm, opp, courtDiff);

      for (const u of units) {
        if (activeUnitIdSet.has(u.unitId)) {
          gamesPlayedByUnit[u.unitId]++;
          restStreakByUnit[u.unitId] = 0;
        } else {
          restStreakByUnit[u.unitId]++;
        }
      }
    }

    const cost = evaluateFullScheduleCost(
      candidateRounds,
      n,
      scores,
      scoreUnit,
      fixedSet,
      w,
      config.courtMode
    );
    topCandidates.push({ rounds: candidateRounds, cost });
  }

  topCandidates.sort((a, b) => a.cost - b.cost);

  let bestFinal = topCandidates[0];
  for (let i = 0; i < Math.min(3, topCandidates.length); i++) {
    const refined = refineSchedule(
      topCandidates[i].rounds,
      units,
      n,
      scores,
      scoreUnit,
      fixedSet,
      w,
      config.courtMode,
      rng
    );
    if (refined.cost < bestFinal.cost) {
      bestFinal = refined;
    }
  }

  const startMin = parseTimeToMinutes(config.startTime);
  const matchMin = Math.max(5, Math.min(60, Math.round(config.matchMinutes)));

  const rounds: RoundSchedule[] = bestFinal.rounds.map((ir, idx) => {
    const roundNum = idx + 1;
    const roundStart = formatMinutesToTime(startMin + idx * matchMin);
    const roundEnd = formatMinutesToTime(startMin + (idx + 1) * matchMin);

    const toTeam = (pair: [number, number], isFixed: boolean): Team => {
      const p1 = players[pair[0]];
      const p2 = players[pair[1]];
      const sortedIds: [number, number] =
        p1.id < p2.id ? [p1.id, p2.id] : [p2.id, p1.id];
      return {
        playerIds: sortedIds,
        totalScore: Number((p1.score + p2.score).toFixed(1)),
        isFixedPair: isFixed,
      };
    };

    const toMatch = (im: InternalMatch, court: 'A' | 'B'): Match => {
      const team1 = toTeam(im.t1, im.t1Fixed);
      const team2 = toTeam(im.t2, im.t2Fixed);
      return {
        id: `r${roundNum}-${court}`,
        round: roundNum,
        court,
        team1,
        team2,
        scoreDiff: Number(Math.abs(team1.totalScore - team2.totalScore).toFixed(1)),
      };
    };

    return {
      round: roundNum,
      startTime: roundStart,
      endTime: roundEnd,
      courtA: toMatch(ir.courtA, 'A'),
      courtB: ir.courtB ? toMatch(ir.courtB, 'B') : null,
      restingIds: ir.restingIndices.map((i) => players[i].id).sort((a, b) => a - b),
    };
  });

  return analyzeSchedule(players, fixedPairs, rounds, seed, config, plan);
}

export function analyzeSchedule(
  players: Player[],
  fixedPairs: FixedPair[],
  rounds: RoundSchedule[],
  seed: number,
  config: ScheduleConfig,
  planInput?: ScheduleTimePlan
): ScheduleResult {
  const courtMode = config.courtMode;
  const plan = planInput ?? getPlannedScheduleSummary(players.length, config);

  const fixedPartnerMap = new Map<number, number>();
  for (const fp of fixedPairs) {
    fixedPartnerMap.set(fp.player1Id, fp.player2Id);
    fixedPartnerMap.set(fp.player2Id, fp.player1Id);
  }

  const matrix: Record<number, Record<number, { teammate: number; opponent: number }>> =
    {};
  for (const p1 of players) {
    matrix[p1.id] = {};
    for (const p2 of players) {
      matrix[p1.id][p2.id] = { teammate: 0, opponent: 0 };
    }
  }

  const timelineMap = new Map<number, PlayerMatchEntry[]>();
  const courtACountMap = new Map<number, number>();
  const courtBCountMap = new Map<number, number>();
  const matchDiffsMap = new Map<number, number[]>();

  for (const p of players) {
    timelineMap.set(p.id, []);
    courtACountMap.set(p.id, 0);
    courtBCountMap.set(p.id, 0);
    matchDiffsMap.set(p.id, []);
  }

  let courtConflicts = 0;
  let fixedPairViolations = 0;
  let totalMatches = 0;
  let sumScoreDiff = 0;
  let maxScoreDiff = 0;
  let idleCourtRounds = 0;

  for (const r of rounds) {
    const courtAIds = new Set<number>([
      ...r.courtA.team1.playerIds,
      ...r.courtA.team2.playerIds,
    ]);
    const courtBIds = new Set<number>(
      r.courtB ? [...r.courtB.team1.playerIds, ...r.courtB.team2.playerIds] : []
    );

    if (courtMode === 'dual' && !r.courtB) {
      idleCourtRounds++;
    }

    courtAIds.forEach((id) => {
      if (courtBIds.has(id)) courtConflicts++;
    });

    const matches = r.courtB ? [r.courtA, r.courtB] : [r.courtA];
    const activeSet = new Set<number>();

    for (const m of matches) {
      totalMatches++;
      sumScoreDiff += m.scoreDiff;
      if (m.scoreDiff > maxScoreDiff) maxScoreDiff = m.scoreDiff;

      const [a, b] = m.team1.playerIds;
      const [c, d] = m.team2.playerIds;
      [a, b, c, d].forEach((id) => activeSet.add(id));

      for (const [x, y] of [
        [a, b],
        [c, d],
      ] as Array<[number, number]>) {
        const fx = fixedPartnerMap.get(x);
        if (fx !== undefined && fx !== y) fixedPairViolations++;
        const fy = fixedPartnerMap.get(y);
        if (fy !== undefined && fy !== x) fixedPairViolations++;
      }

      matrix[a][b].teammate++;
      matrix[b][a].teammate++;
      matrix[c][d].teammate++;
      matrix[d][c].teammate++;

      for (const p1 of [a, b]) {
        for (const p2 of [c, d]) {
          matrix[p1][p2].opponent++;
          matrix[p2][p1].opponent++;
        }
      }

      const addEntry = (
        pid: number,
        partnerId: number,
        oppIds: [number, number],
        teamScore: number,
        oppScore: number,
        isFixed: boolean
      ) => {
        if (m.court === 'A') {
          courtACountMap.set(pid, (courtACountMap.get(pid) || 0) + 1);
        } else {
          courtBCountMap.set(pid, (courtBCountMap.get(pid) || 0) + 1);
        }
        matchDiffsMap.get(pid)!.push(m.scoreDiff);
        timelineMap.get(pid)!.push({
          round: r.round,
          startTime: r.startTime,
          endTime: r.endTime,
          court: m.court,
          partnerId,
          opponentIds: oppIds,
          teamScore,
          opponentScore: oppScore,
          scoreDiff: m.scoreDiff,
          isFixedPair: isFixed,
        });
      };

      addEntry(
        a,
        b,
        [c, d],
        m.team1.totalScore,
        m.team2.totalScore,
        m.team1.isFixedPair
      );
      addEntry(
        b,
        a,
        [c, d],
        m.team1.totalScore,
        m.team2.totalScore,
        m.team1.isFixedPair
      );
      addEntry(
        c,
        d,
        [a, b],
        m.team2.totalScore,
        m.team1.totalScore,
        m.team2.isFixedPair
      );
      addEntry(
        d,
        c,
        [a, b],
        m.team2.totalScore,
        m.team1.totalScore,
        m.team2.isFixedPair
      );
    }

    for (const p of players) {
      if (!activeSet.has(p.id)) {
        timelineMap.get(p.id)!.push({
          round: r.round,
          startTime: r.startTime,
          endTime: r.endTime,
          court: 'REST',
          partnerId: null,
          opponentIds: null,
          teamScore: null,
          opponentScore: null,
          scoreDiff: null,
          isFixedPair: false,
        });
      }
    }
  }

  let consecutiveRestViolations = 0;
  let overallMaxConsecRest = 0;
  let backToBackPlayCount = 0;
  let nonFixedTeammateRepeats = 0;
  let opponentRepeatPairsOver2 = 0;

  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const p1 = players[i].id;
      const p2 = players[j].id;
      const isFixed = fixedPartnerMap.get(p1) === p2;
      const tc = matrix[p1][p2].teammate;
      if (!isFixed && tc > 1) {
        nonFixedTeammateRepeats += tc - 1;
      }
      if (matrix[p1][p2].opponent >= 3) {
        opponentRepeatPairsOver2++;
      }
    }
  }

  const records: PlayerRecord[] = players.map((player) => {
    const pid = player.id;
    const fixedPartnerId = fixedPartnerMap.get(pid) ?? null;
    const timeline = timelineMap.get(pid)!;
    const courtACount = courtACountMap.get(pid) || 0;
    const courtBCount = courtBCountMap.get(pid) || 0;
    const gamesPlayed = courtACount + courtBCount;
    const restCount = rounds.length - gamesPlayed;

    let maxConsecRest = 0;
    let curRest = 0;
    let prevPlayed = false;
    for (const entry of timeline) {
      if (entry.court === 'REST') {
        curRest++;
        if (curRest > maxConsecRest) maxConsecRest = curRest;
        prevPlayed = false;
      } else {
        if (prevPlayed) backToBackPlayCount++;
        curRest = 0;
        prevPlayed = true;
      }
    }
    const activePerRound = courtMode === 'single_a' ? 4 : 8;
    const allowedConsecRest = Math.max(
      1,
      Math.ceil((players.length - activePerRound) / activePerRound)
    );
    if (maxConsecRest > allowedConsecRest) {
      consecutiveRestViolations++;
    }
    if (maxConsecRest > overallMaxConsecRest) {
      overallMaxConsecRest = maxConsecRest;
    }

    const teammates: Array<{ playerId: number; count: number; isFixed: boolean }> = [];
    const opponents: Array<{ playerId: number; count: number }> = [];

    for (const other of players) {
      if (other.id === pid) continue;
      const tc = matrix[pid][other.id].teammate;
      if (tc > 0) {
        teammates.push({
          playerId: other.id,
          count: tc,
          isFixed: fixedPartnerId === other.id,
        });
      }
      const oc = matrix[pid][other.id].opponent;
      if (oc > 0) {
        opponents.push({ playerId: other.id, count: oc });
      }
    }

    teammates.sort((a, b) => b.count - a.count || a.playerId - b.playerId);
    opponents.sort((a, b) => b.count - a.count || a.playerId - b.playerId);

    const duplicateTeammateEvents = teammates.reduce(
      (acc, t) => acc + (!t.isFixed && t.count > 1 ? t.count - 1 : 0),
      0
    );

    const diffs = matchDiffsMap.get(pid)!;
    const avgMatchDiff =
      diffs.length > 0
        ? Number((diffs.reduce((a, b) => a + b, 0) / diffs.length).toFixed(1))
        : 0;

    return {
      player,
      fixedPartnerId,
      gamesPlayed,
      courtACount,
      courtBCount,
      restCount,
      maxConsecutiveRests: maxConsecRest,
      teammates,
      opponents,
      uniqueTeammatesCount: teammates.length,
      duplicateTeammateEvents,
      uniqueOpponentsCount: opponents.length,
      maxOpponentRepeat: opponents.length > 0 ? opponents[0].count : 0,
      avgMatchDiff,
      timeline,
    };
  });

  const gamesCounts = records.map((r) => r.gamesPlayed);
  const possibleOtherPlayers = players.length - 1;
  const avgUniqueOpponentsRatio =
    records.reduce(
      (acc, r) =>
        acc +
        r.uniqueOpponentsCount /
          Math.max(
            1,
            Math.min(possibleOtherPlayers - (r.fixedPartnerId ? 1 : 0), r.gamesPlayed * 2)
          ),
      0
    ) / records.length;

  const metrics: ScheduleMetrics = {
    totalRounds: rounds.length,
    totalMatches,
    minGames: Math.min(...gamesCounts),
    maxGames: Math.max(...gamesCounts),
    startTime: plan.startTime,
    endTime: plan.endTime,
    bookedEndTime: plan.bookedEndTime,
    bookedMinutes: plan.bookedMinutes,
    scheduledMinutes: plan.scheduledMinutes,
    remainingMinutes: plan.remainingMinutes,
    matchMinutes: Math.max(5, Math.min(60, Math.round(config.matchMinutes))),
    avgScoreDiff:
      totalMatches > 0 ? Number((sumScoreDiff / totalMatches).toFixed(1)) : 0,
    maxScoreDiff: Number(maxScoreDiff.toFixed(1)),
    courtConflicts,
    fixedPairViolations,
    nonFixedTeammateRepeats,
    opponentRepeatPairsOver2,
    avgUniqueOpponentsRatio: Number(avgUniqueOpponentsRatio.toFixed(3)),
    consecutiveRestViolations,
    maxConsecutiveRest: overallMaxConsecRest,
    backToBackPlayCount,
    idleCourtRounds,
  };

  return {
    courtMode,
    rounds,
    records,
    metrics,
    matrix,
    seed,
    generatedAt: Date.now(),
  };
}

export function formatScheduleForLine(
  players: Player[],
  result: ScheduleResult,
  fixedPairs: FixedPair[],
  hideSensitive = false
): string {
  const byId = new Map(players.map((p) => [p.id, p]));
  const fmtPlayer = (id: number) => {
    const p = byId.get(id);
    return p ? `${p.id}.${p.name}` : `#${id}`;
  };
  const fmtTeam = (t: Team) =>
    hideSensitive
      ? `${fmtPlayer(t.playerIds[0])} + ${fmtPlayer(t.playerIds[1])}`
      : `${fmtPlayer(t.playerIds[0])} + ${fmtPlayer(t.playerIds[1])}${t.isFixedPair ? '[固]' : ''}(${t.totalScore})`;

  const modeLabel = result.courtMode === 'single_a' ? '僅開 A 場' : 'A / B 雙場';
  const gamesSpan =
    result.metrics.minGames === result.metrics.maxGames
      ? `${result.metrics.minGames} 場`
      : `${result.metrics.minGames}–${result.metrics.maxGames} 場`;
  const lines: string[] = [];
  lines.push(
    `【雙打對戰賽程表（${modeLabel}）】${result.metrics.startTime}–${result.metrics.endTime}（每場 ${result.metrics.matchMinutes} 分）`
  );
  lines.push(
    `共 ${players.length} 人 · ${result.metrics.totalRounds} 輪 · ${result.metrics.totalMatches} 場 · 每人 ${gamesSpan}`
  );
  if (!hideSensitive && fixedPairs.length > 0) {
    const fpStr = fixedPairs
      .map((fp) => `${fmtPlayer(fp.player1Id)} & ${fmtPlayer(fp.player2Id)}`)
      .join('、');
    lines.push(`固定搭檔：${fpStr}`);
  }
  if (!hideSensitive) {
    lines.push(
      result.courtMode === 'single_a'
        ? `平均分差：${result.metrics.avgScoreDiff} ｜ 連打次數：${result.metrics.backToBackPlayCount} ｜ 非固定隊友重複：${result.metrics.nonFixedTeammateRepeats}`
        : `平均分差：${result.metrics.avgScoreDiff} ｜ 撞場衝突：${result.metrics.courtConflicts} ｜ 非固定隊友重複：${result.metrics.nonFixedTeammateRepeats}`
    );
  }
  lines.push('');

  for (const r of result.rounds) {
    lines.push(`第 ${String(r.round).padStart(2, '0')} 輪 (${r.startTime}–${r.endTime})`);
    const scoreA =
      r.courtA.score1 || r.courtA.score2
        ? ` [${r.courtA.score1 || 0}:${r.courtA.score2 || 0}]`
        : '';
    const diffA = hideSensitive ? '' : ` (差${r.courtA.scoreDiff})`;
    lines.push(
      `  A場：${fmtTeam(r.courtA.team1)} vs ${fmtTeam(r.courtA.team2)}${diffA}${scoreA}`
    );
    if (r.courtB) {
      const scoreB =
        r.courtB.score1 || r.courtB.score2
          ? ` [${r.courtB.score1 || 0}:${r.courtB.score2 || 0}]`
          : '';
      const diffB = hideSensitive ? '' : ` (差${r.courtB.scoreDiff})`;
      lines.push(
        `  B場：${fmtTeam(r.courtB.team1)} vs ${fmtTeam(r.courtB.team2)}${diffB}${scoreB}`
      );
    }
    if (r.restingIds.length > 0) {
      lines.push(`  輪休：${r.restingIds.map(fmtPlayer).join('、')}`);
    }
  }

  lines.push('');
  lines.push('【選手場次與交手摘要】');
  for (const rec of result.records) {
    const tms = rec.teammates
      .map(
        (t) =>
          `${byId.get(t.playerId)?.name ?? `#${t.playerId}`}${
            t.count > 1 ? `×${t.count}` : ''
          }`
      )
      .join('、');
    const nameWithOptionalScore = hideSensitive
      ? `${rec.player.id}.${rec.player.name}`
      : `${rec.player.id}.${rec.player.name}(${rec.player.score})`;
    lines.push(
      `${nameWithOptionalScore}｜${rec.gamesPlayed}場｜不同對手${rec.uniqueOpponentsCount}位｜隊友：${tms}`
    );
  }

  return lines.join('\n');
}

export function buildScheduleCsv(
  players: Player[],
  result: ScheduleResult,
  hideSensitive = false
): string {
  const byId = new Map(players.map((p) => [p.id, p]));
  const nameOf = (id: number) => {
    const p = byId.get(id);
    return p ? `${p.id}號 ${p.name}` : `${id}號`;
  };

  const escapeCsv = (val: string | number) => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows: Array<Array<string | number>> = [
    hideSensitive
      ? ['輪次', '時段', '場地', '隊伍一選手', '隊伍二選手', '比分', '該輪輪休']
      : [
          '輪次',
          '時段',
          '場地',
          '隊伍一選手',
          '隊伍一總分',
          '隊伍二選手',
          '隊伍二總分',
          '實力分差',
          '比分',
          '該輪輪休',
        ],
  ];

  for (const r of result.rounds) {
    const restText = r.restingIds.map(nameOf).join(' / ');
    const slotText = `${r.startTime}-${r.endTime}`;
    const pushMatch = (m: Match) => {
      const liveScore = m.score1 || m.score2 ? `${m.score1 || 0} : ${m.score2 || 0}` : '';
      if (hideSensitive) {
        rows.push([
          `第 ${r.round} 輪`,
          slotText,
          `${m.court} 場`,
          `${nameOf(m.team1.playerIds[0])} & ${nameOf(m.team1.playerIds[1])}`,
          `${nameOf(m.team2.playerIds[0])} & ${nameOf(m.team2.playerIds[1])}`,
          liveScore,
          restText,
        ]);
      } else {
        rows.push([
          `第 ${r.round} 輪`,
          slotText,
          `${m.court} 場`,
          `${nameOf(m.team1.playerIds[0])} & ${nameOf(m.team1.playerIds[1])}`,
          m.team1.totalScore,
          `${nameOf(m.team2.playerIds[0])} & ${nameOf(m.team2.playerIds[1])}`,
          m.team2.totalScore,
          m.scoreDiff,
          liveScore,
          restText,
        ]);
      }
    };
    pushMatch(r.courtA);
    if (r.courtB) pushMatch(r.courtB);
  }

  rows.push([]);
  rows.push(
    hideSensitive
      ? ['編號', '姓名', '總場數', 'A場', 'B場', '不重複對手數', '隊友紀錄', '對手紀錄']
      : [
          '編號',
          '姓名',
          '評分',
          '總場數',
          'A場',
          'B場',
          '不重複對手數',
          '隊友紀錄',
          '對手紀錄',
        ]
  );
  for (const rec of result.records) {
    const tmStr = rec.teammates
      .map(
        (t) =>
          `${nameOf(t.playerId)}(${t.count}次${!hideSensitive && t.isFixed ? '/固定' : ''})`
      )
      .join(' ; ');
    const oppStr = rec.opponents
      .map((o) => `${nameOf(o.playerId)}(${o.count}次)`)
      .join(' ; ');
    if (hideSensitive) {
      rows.push([
        rec.player.id,
        rec.player.name,
        rec.gamesPlayed,
        rec.courtACount,
        rec.courtBCount,
        rec.uniqueOpponentsCount,
        tmStr,
        oppStr,
      ]);
    } else {
      rows.push([
        rec.player.id,
        rec.player.name,
        rec.player.score,
        rec.gamesPlayed,
        rec.courtACount,
        rec.courtBCount,
        rec.uniqueOpponentsCount,
        tmStr,
        oppStr,
      ]);
    }
  }

  return '\uFEFF' + rows.map((row) => row.map(escapeCsv).join(',')).join('\n');
}
