import {
  CourtMode,
  FixedPair,
  Match,
  OptimizationPriority,
  Player,
  RoundSchedule,
  ScheduleConfig,
  ScheduleResult,
  Team,
} from '../types/scheduler';
import {
  DEFAULT_CONFIG,
  MAX_PLAYERS,
  MIN_PLAYERS,
  analyzeSchedule,
  formatMinutesToTime,
  parseTimeToMinutes,
} from './scheduler';

const MAX_ENCODED_LENGTH = 32768;
const MAX_ROUNDS = 48;

type CompactMatchTuple =
  | [number, number, number, number]
  | [number, number, number, number, string, string, number];

type CompactRoundTuple = [
  CompactMatchTuple,
  CompactMatchTuple | null,
  string?,
  string?,
];

interface CompactSharePayloadV1 {
  v: 1;
  c: [number, string, number, number, number];
  p: Array<[number, string] | [number, string, number]>;
  f?: Array<[number, number]>;
  r: CompactRoundTuple[];
  s?: number;
  t?: string;
  d?: string;
}

export interface SharedScheduleData {
  players: Player[];
  fixedPairs: FixedPair[];
  config: ScheduleConfig;
  schedule: ScheduleResult;
  title?: string;
  sessionDate?: string;
}

export type DecodedShareResult =
  | { status: 'none' }
  | { status: 'ok'; data: SharedScheduleData }
  | { status: 'error'; message: string };

const PRIORITY_TO_NUM: Record<OptimizationPriority, number> = {
  balanced: 0,
  score_first: 1,
  diversity_first: 2,
};

const NUM_TO_PRIORITY: OptimizationPriority[] = [
  'balanced',
  'score_first',
  'diversity_first',
];

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(base64Url: string): Uint8Array {
  const normalized = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeMatchTuple(match: Match): CompactMatchTuple {
  const [a, b] = match.team1.playerIds;
  const [c, d] = match.team2.playerIds;
  const s1 = (match.score1 ?? '').trim();
  const s2 = (match.score2 ?? '').trim();
  const done = match.completed ? 1 : 0;
  if (s1 || s2 || done) {
    return [a, b, c, d, s1, s2, done];
  }
  return [a, b, c, d];
}

export function encodeScheduleShareParam(input: {
  players: Player[];
  fixedPairs: FixedPair[];
  config: ScheduleConfig;
  schedule: ScheduleResult;
  title?: string;
  sessionDate?: string;
}): string {
  const { players, config, schedule, title, sessionDate } = input;
  const startMin = parseTimeToMinutes(config.startTime);
  const matchMin = Math.max(5, Math.min(60, Math.round(config.matchMinutes)));

  const compactRounds: CompactRoundTuple[] = schedule.rounds.map((r, idx) => {
    const expectedStart = formatMinutesToTime(startMin + idx * matchMin);
    const expectedEnd = formatMinutesToTime(startMin + (idx + 1) * matchMin);
    const matchA = encodeMatchTuple(r.courtA);
    const matchB = r.courtB ? encodeMatchTuple(r.courtB) : null;
    if (r.startTime !== expectedStart || r.endTime !== expectedEnd) {
      return [matchA, matchB, r.startTime, r.endTime];
    }
    return [matchA, matchB];
  });

  // Intentionally omit private skill ratings and fixed-pair configurations in read-only share links
  const payload: CompactSharePayloadV1 = {
    v: 1,
    c: [
      config.courtMode === 'single_a' ? 1 : 0,
      config.startTime,
      Math.round(config.durationMinutes),
      matchMin,
      PRIORITY_TO_NUM[config.priority] ?? 0,
    ],
    p: players.map((pl) => [pl.id, pl.name.trim()]),
    r: compactRounds,
  };

  if (Number.isFinite(schedule.seed)) {
    payload.s = schedule.seed;
  }
  if (title && title.trim()) {
    payload.t = title.trim().slice(0, 80);
  }
  if (sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(sessionDate)) {
    payload.d = sessionDate;
  }

  const jsonStr = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(jsonStr);
  return bytesToBase64Url(bytes);
}

export function buildReadOnlyShareUrl(input: {
  players: Player[];
  fixedPairs: FixedPair[];
  config: ScheduleConfig;
  schedule: ScheduleResult;
  title?: string;
  sessionDate?: string;
}): string {
  const encoded = encodeScheduleShareParam(input);
  const url = new URL(window.location.href);
  url.searchParams.set('view', encoded);
  url.hash = '';
  return url.toString();
}

function isValidTimeStr(val: unknown): val is string {
  return typeof val === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(val);
}

function sanitizeScoreText(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim().slice(0, 6);
  return trimmed.length > 0 ? trimmed : undefined;
}

export function decodeScheduleShareParam(rawParam: string): DecodedShareResult {
  const trimmed = rawParam.trim();
  if (!trimmed) {
    return { status: 'error', message: '分享連結缺少排程資料參數。' };
  }
  if (trimmed.length > MAX_ENCODED_LENGTH) {
    return { status: 'error', message: '分享連結資料超過允許長度上限。' };
  }

  let parsed: unknown;
  try {
    const bytes = base64UrlToBytes(trimmed);
    const jsonStr = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    parsed = JSON.parse(jsonStr);
  } catch {
    return {
      status: 'error',
      message: '無法解析唯讀分享連結（連結可能不完整或已損毀），請向發起人重新索取。',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { status: 'error', message: '分享連結的排程格式無效。' };
  }

  const obj = parsed as Partial<CompactSharePayloadV1>;
  if (obj.v !== 1 || !Array.isArray(obj.c) || !Array.isArray(obj.p) || !Array.isArray(obj.r)) {
    return { status: 'error', message: '不支援的分享連結版本或資料欄位不完整。' };
  }

  // Validate players (strip skill ratings in read-only mode)
  if (obj.p.length < MIN_PLAYERS || obj.p.length > MAX_PLAYERS) {
    return { status: 'error', message: '分享連結中的選手人數超出有效範圍。' };
  }

  const seenPlayerIds = new Set<number>();
  const players: Player[] = [];
  for (let i = 0; i < obj.p.length; i++) {
    const entry = obj.p[i];
    if (!Array.isArray(entry) || entry.length < 2) {
      return { status: 'error', message: '分享連結中的選手資料格式錯誤。' };
    }
    const [rawId, rawName] = entry;
    if (
      typeof rawId !== 'number' ||
      !Number.isInteger(rawId) ||
      rawId < 1 ||
      rawId > 99 ||
      seenPlayerIds.has(rawId)
    ) {
      return { status: 'error', message: '分享連結中的選手編號無效或重複。' };
    }
    seenPlayerIds.add(rawId);

    const name =
      typeof rawName === 'string' && rawName.trim()
        ? rawName.trim().slice(0, 40)
        : `選手 ${rawId}`;

    players.push({ id: rawId, name, score: 0 });
  }

  const playerById = new Map(players.map((p) => [p.id, p]));

  // Validate config
  const [rawMode, rawStart, rawDuration, rawMatchMin, rawPriority] = obj.c;
  const courtMode: CourtMode =
    rawMode === 1 || players.length < 8 ? 'single_a' : 'dual';
  const startTime = isValidTimeStr(rawStart) ? rawStart : DEFAULT_CONFIG.startTime;
  const durationMinutes =
    typeof rawDuration === 'number' && Number.isFinite(rawDuration)
      ? Math.max(20, Math.min(720, Math.round(rawDuration)))
      : DEFAULT_CONFIG.durationMinutes;
  const matchMinutes =
    typeof rawMatchMin === 'number' && Number.isFinite(rawMatchMin)
      ? Math.max(5, Math.min(60, Math.round(rawMatchMin)))
      : DEFAULT_CONFIG.matchMinutes;
  const priority: OptimizationPriority =
    typeof rawPriority === 'number' && NUM_TO_PRIORITY[rawPriority]
      ? NUM_TO_PRIORITY[rawPriority]
      : 'balanced';

  const config: ScheduleConfig = {
    courtMode,
    startTime,
    durationMinutes,
    matchMinutes,
    priority,
  };

  // Fixed pairs are intentionally hidden/empty in read-only share views
  const fixedPairs: FixedPair[] = [];
  const fixedPartnerMap = new Map<number, number>();

  // Validate rounds
  if (obj.r.length === 0 || obj.r.length > MAX_ROUNDS) {
    return { status: 'error', message: '分享連結中的場次輪數無效。' };
  }

  const buildTeam = (idA: number, idB: number): Team | null => {
    const pA = playerById.get(idA);
    const pB = playerById.get(idB);
    if (!pA || !pB || idA === idB) return null;
    const isFixedPair = fixedPartnerMap.get(idA) === idB;
    return {
      playerIds: [idA, idB],
      totalScore: Number((pA.score + pB.score).toFixed(1)),
      isFixedPair,
    };
  };

  const buildMatch = (
    tuple: unknown,
    roundNum: number,
    court: 'A' | 'B'
  ): Match | null => {
    if (!Array.isArray(tuple) || tuple.length < 4) return null;
    const [a, b, c, d] = tuple;
    if (
      typeof a !== 'number' ||
      typeof b !== 'number' ||
      typeof c !== 'number' ||
      typeof d !== 'number'
    ) {
      return null;
    }
    const unique = new Set([a, b, c, d]);
    if (unique.size !== 4) return null;
    const team1 = buildTeam(a, b);
    const team2 = buildTeam(c, d);
    if (!team1 || !team2) return null;

    const score1 = sanitizeScoreText(tuple[4]);
    const score2 = sanitizeScoreText(tuple[5]);
    const completed = tuple[6] === 1;

    return {
      id: `r${roundNum}-${court}`,
      round: roundNum,
      court,
      team1,
      team2,
      scoreDiff: Number(Math.abs(team1.totalScore - team2.totalScore).toFixed(1)),
      ...(score1 !== undefined ? { score1 } : {}),
      ...(score2 !== undefined ? { score2 } : {}),
      ...(completed ? { completed: true } : {}),
    };
  };

  const startMin = parseTimeToMinutes(startTime);
  const rounds: RoundSchedule[] = [];

  for (let idx = 0; idx < obj.r.length; idx++) {
    const row = obj.r[idx];
    if (!Array.isArray(row) || row.length < 1) {
      return { status: 'error', message: '分享連結中的場次對戰格式錯誤。' };
    }
    const roundNum = idx + 1;
    const courtA = buildMatch(row[0], roundNum, 'A');
    if (!courtA) {
      return { status: 'error', message: `分享連結第 ${roundNum} 輪 A 場資料無效。` };
    }

    let courtB: Match | null = null;
    if (row[1] !== null && row[1] !== undefined) {
      courtB = buildMatch(row[1], roundNum, 'B');
      if (!courtB) {
        return { status: 'error', message: `分享連結第 ${roundNum} 輪 B 場資料無效。` };
      }
    }

    const rStart = isValidTimeStr(row[2])
      ? row[2]
      : formatMinutesToTime(startMin + idx * matchMinutes);
    const rEnd = isValidTimeStr(row[3])
      ? row[3]
      : formatMinutesToTime(startMin + (idx + 1) * matchMinutes);

    const activeIds = new Set<number>([
      ...courtA.team1.playerIds,
      ...courtA.team2.playerIds,
      ...(courtB ? [...courtB.team1.playerIds, ...courtB.team2.playerIds] : []),
    ]);

    const restingIds = players
      .filter((p) => !activeIds.has(p.id))
      .map((p) => p.id)
      .sort((x, y) => x - y);

    rounds.push({
      round: roundNum,
      startTime: rStart,
      endTime: rEnd,
      courtA,
      courtB,
      restingIds,
    });
  }

  const seed = typeof obj.s === 'number' && Number.isFinite(obj.s) ? obj.s : 0;
  const schedule = analyzeSchedule(players, fixedPairs, rounds, seed, config);

  const title =
    typeof obj.t === 'string' && obj.t.trim() ? obj.t.trim().slice(0, 80) : undefined;
  const sessionDate =
    typeof obj.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.d)
      ? obj.d
      : undefined;

  return {
    status: 'ok',
    data: {
      players,
      fixedPairs,
      config,
      schedule,
      title,
      sessionDate,
    },
  };
}

export function readShareStateFromLocation(): DecodedShareResult {
  try {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('view')) {
      return { status: 'none' };
    }
    return decodeScheduleShareParam(params.get('view') ?? '');
  } catch {
    return { status: 'error', message: '無法讀取分享網址參數。' };
  }
}

export async function copyTextReliably(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}
