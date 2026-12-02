import {
  compressToEncodedURIComponent,
  decompressFromEncodedURIComponent,
} from 'lz-string';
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

/**
 * Ultra-compact payload for LZ-String compressed read-only share links.
 * Stores only the minimum fields required to render 賽程總覽, 隊友與對手紀錄, and 交手矩陣:
 * - p: ordered player names (array index + 1 = player #id; skill ratings & notes omitted)
 * - m: dot-separated rounds, each 4 base-36 chars (Court A) or 8 base-36 chars (Court A + B)
 * - t: [startMinutes, durationMinutes, matchMinutes, singleCourtFlag(0|1)]
 * - s: optional map of live match scores, omitted completely when no live scores exist
 */
interface CompactSharePayloadV2 {
  p: string[];
  m: string;
  t: [number, number, number, 0 | 1];
  s?: Record<string, string>;
}

// Legacy v1 format kept solely for backward-compatible decoding of older shared URLs
type LegacyMatchTuple =
  | [number, number, number, number]
  | [number, number, number, number, string, string, number];

type LegacyRoundTuple = [
  LegacyMatchTuple,
  LegacyMatchTuple | null,
  string?,
  string?,
];

interface LegacySharePayloadV1 {
  v: 1;
  c: [number, string, number, number, number];
  p: Array<[number, string] | [number, string, number]>;
  f?: Array<[number, number]>;
  r: LegacyRoundTuple[];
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

const NUM_TO_PRIORITY: OptimizationPriority[] = [
  'balanced',
  'score_first',
  'diversity_first',
];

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

function encodeLiveScore(match: Match): string | null {
  const s1 = (match.score1 ?? '').trim().slice(0, 6);
  const s2 = (match.score2 ?? '').trim().slice(0, 6);
  const done = Boolean(match.completed);
  if (!s1 && !s2 && !done) return null;
  return `${s1}:${s2}${done ? '!' : ''}`;
}

function decodeLiveScore(raw: unknown): {
  score1?: string;
  score2?: string;
  completed?: boolean;
} {
  if (typeof raw !== 'string' || !raw) return {};
  const completed = raw.endsWith('!');
  const body = completed ? raw.slice(0, -1) : raw;
  const colonIdx = body.indexOf(':');
  if (colonIdx === -1) {
    return completed ? { completed: true } : {};
  }
  const s1 = sanitizeScoreText(body.slice(0, colonIdx));
  const s2 = sanitizeScoreText(body.slice(colonIdx + 1));
  return {
    ...(s1 !== undefined ? { score1: s1 } : {}),
    ...(s2 !== undefined ? { score2: s2 } : {}),
    ...(completed ? { completed: true } : {}),
  };
}

function encodePlayerQuad(
  ids: [number, number, number, number],
  idToIdx: Map<number, number>
): string {
  return ids
    .map((id) => {
      const idx = idToIdx.get(id);
      if (idx === undefined || idx < 0 || idx >= 36) {
        throw new Error(`Invalid player id ${id}`);
      }
      return idx.toString(36);
    })
    .join('');
}

export function encodeScheduleShareParam(input: {
  players: Player[];
  config: ScheduleConfig;
  schedule: ScheduleResult;
}): string {
  const { players, config, schedule } = input;
  const idToIdx = new Map<number, number>();
  const playerNames = players.map((pl, idx) => {
    idToIdx.set(pl.id, idx);
    return pl.name.trim().slice(0, 40) || `選手 ${idx + 1}`;
  });

  const liveScores: Record<string, string> = {};
  const roundChunks = schedule.rounds.map((r, idx) => {
    const [a1, a2] = r.courtA.team1.playerIds;
    const [a3, a4] = r.courtA.team2.playerIds;
    let chunk = encodePlayerQuad([a1, a2, a3, a4], idToIdx);

    const scoreA = encodeLiveScore(r.courtA);
    if (scoreA) {
      liveScores[`${idx}a`] = scoreA;
    }

    if (r.courtB) {
      const [b1, b2] = r.courtB.team1.playerIds;
      const [b3, b4] = r.courtB.team2.playerIds;
      chunk += encodePlayerQuad([b1, b2, b3, b4], idToIdx);

      const scoreB = encodeLiveScore(r.courtB);
      if (scoreB) {
        liveScores[`${idx}b`] = scoreB;
      }
    }

    return chunk;
  });

  const startMin = parseTimeToMinutes(config.startTime);
  const durationMin = Math.max(20, Math.min(720, Math.round(config.durationMinutes)));
  const matchMin = Math.max(5, Math.min(60, Math.round(config.matchMinutes)));
  const modeFlag: 0 | 1 = config.courtMode === 'single_a' ? 1 : 0;

  const payload: CompactSharePayloadV2 = {
    p: playerNames,
    m: roundChunks.join('.'),
    t: [startMin, durationMin, matchMin, modeFlag],
  };

  if (Object.keys(liveScores).length > 0) {
    payload.s = liveScores;
  }

  return compressToEncodedURIComponent(JSON.stringify(payload));
}

export function buildReadOnlyShareUrl(input: {
  players: Player[];
  config: ScheduleConfig;
  schedule: ScheduleResult;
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

function buildTeamFromIds(
  idA: number,
  idB: number,
  playerById: Map<number, Player>
): Team | null {
  const pA = playerById.get(idA);
  const pB = playerById.get(idB);
  if (!pA || !pB || idA === idB) return null;
  return {
    playerIds: [idA, idB],
    totalScore: 0,
    isFixedPair: false,
  };
}

function decodeCompactPayloadV2(
  obj: Partial<CompactSharePayloadV2>
): DecodedShareResult {
  if (!Array.isArray(obj.p) || typeof obj.m !== 'string' || !Array.isArray(obj.t)) {
    return { status: 'error', message: '分享連結的精簡排程資料欄位不完整。' };
  }

  if (obj.p.length < MIN_PLAYERS || obj.p.length > MAX_PLAYERS) {
    return { status: 'error', message: '分享連結中的選手人數超出有效範圍。' };
  }

  const players: Player[] = obj.p.map((rawName, idx) => ({
    id: idx + 1,
    name:
      typeof rawName === 'string' && rawName.trim()
        ? rawName.trim().slice(0, 40)
        : `選手 ${idx + 1}`,
    score: 0,
  }));
  const playerById = new Map(players.map((pl) => [pl.id, pl]));

  const [rawStartMin, rawDuration, rawMatchMin, rawMode] = obj.t;
  const startMin =
    typeof rawStartMin === 'number' && Number.isFinite(rawStartMin)
      ? Math.max(0, Math.min(1439, Math.round(rawStartMin)))
      : parseTimeToMinutes(DEFAULT_CONFIG.startTime);
  const startTime = formatMinutesToTime(startMin);
  const durationMinutes =
    typeof rawDuration === 'number' && Number.isFinite(rawDuration)
      ? Math.max(20, Math.min(720, Math.round(rawDuration)))
      : DEFAULT_CONFIG.durationMinutes;
  const matchMinutes =
    typeof rawMatchMin === 'number' && Number.isFinite(rawMatchMin)
      ? Math.max(5, Math.min(60, Math.round(rawMatchMin)))
      : DEFAULT_CONFIG.matchMinutes;
  const courtMode: CourtMode =
    rawMode === 1 || players.length < 8 ? 'single_a' : 'dual';

  const config: ScheduleConfig = {
    courtMode,
    startTime,
    durationMinutes,
    matchMinutes,
    priority: 'balanced',
  };

  const segments = obj.m ? obj.m.split('.') : [];
  if (segments.length === 0 || segments.length > MAX_ROUNDS) {
    return { status: 'error', message: '分享連結中的場次輪數無效。' };
  }

  const scoreMap =
    obj.s && typeof obj.s === 'object' && !Array.isArray(obj.s)
      ? (obj.s as Record<string, unknown>)
      : undefined;

  const parseQuadMatch = (
    quad: string,
    roundNum: number,
    court: 'A' | 'B',
    scoreKey: string
  ): Match | null => {
    if (quad.length !== 4) return null;
    const ids: number[] = [];
    for (let i = 0; i < 4; i++) {
      const idx = parseInt(quad[i], 36);
      if (Number.isNaN(idx) || idx < 0 || idx >= players.length) {
        return null;
      }
      ids.push(idx + 1);
    }
    if (new Set(ids).size !== 4) return null;

    const team1 = buildTeamFromIds(ids[0], ids[1], playerById);
    const team2 = buildTeamFromIds(ids[2], ids[3], playerById);
    if (!team1 || !team2) return null;

    const live = scoreMap ? decodeLiveScore(scoreMap[scoreKey]) : {};
    return {
      id: `r${roundNum}-${court}`,
      round: roundNum,
      court,
      team1,
      team2,
      scoreDiff: 0,
      ...live,
    };
  };

  const rounds: RoundSchedule[] = [];
  for (let idx = 0; idx < segments.length; idx++) {
    const seg = segments[idx];
    if (seg.length !== 4 && seg.length !== 8) {
      return {
        status: 'error',
        message: `分享連結第 ${idx + 1} 輪對戰格式錯誤。`,
      };
    }

    const roundNum = idx + 1;
    const courtA = parseQuadMatch(seg.slice(0, 4), roundNum, 'A', `${idx}a`);
    if (!courtA) {
      return {
        status: 'error',
        message: `分享連結第 ${roundNum} 輪 A 場資料無效。`,
      };
    }

    let courtB: Match | null = null;
    if (seg.length === 8) {
      courtB = parseQuadMatch(seg.slice(4, 8), roundNum, 'B', `${idx}b`);
      if (!courtB) {
        return {
          status: 'error',
          message: `分享連結第 ${roundNum} 輪 B 場資料無效。`,
        };
      }
    }

    const activeIds = new Set<number>([
      ...courtA.team1.playerIds,
      ...courtA.team2.playerIds,
      ...(courtB ? [...courtB.team1.playerIds, ...courtB.team2.playerIds] : []),
    ]);

    const restingIds = players
      .filter((pl) => !activeIds.has(pl.id))
      .map((pl) => pl.id)
      .sort((x, y) => x - y);

    rounds.push({
      round: roundNum,
      startTime: formatMinutesToTime(startMin + idx * matchMinutes),
      endTime: formatMinutesToTime(startMin + (idx + 1) * matchMinutes),
      courtA,
      courtB,
      restingIds,
    });
  }

  const fixedPairs: FixedPair[] = [];
  const schedule = analyzeSchedule(players, fixedPairs, rounds, 0, config);

  return {
    status: 'ok',
    data: {
      players,
      fixedPairs,
      config,
      schedule,
    },
  };
}

function decodeLegacyPayloadV1(
  obj: Partial<LegacySharePayloadV1>
): DecodedShareResult {
  if (
    obj.v !== 1 ||
    !Array.isArray(obj.c) ||
    !Array.isArray(obj.p) ||
    !Array.isArray(obj.r)
  ) {
    return { status: 'error', message: '不支援的分享連結版本或資料欄位不完整。' };
  }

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

  if (obj.r.length === 0 || obj.r.length > MAX_ROUNDS) {
    return { status: 'error', message: '分享連結中的場次輪數無效。' };
  }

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
    if (new Set([a, b, c, d]).size !== 4) return null;
    const team1 = buildTeamFromIds(a, b, playerById);
    const team2 = buildTeamFromIds(c, d, playerById);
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
      scoreDiff: 0,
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

  const fixedPairs: FixedPair[] = [];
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

export function decodeScheduleShareParam(rawParam: string): DecodedShareResult {
  const trimmed = rawParam.trim();
  if (!trimmed) {
    return { status: 'error', message: '分享連結缺少排程資料參數。' };
  }
  if (trimmed.length > MAX_ENCODED_LENGTH) {
    return { status: 'error', message: '分享連結資料超過允許長度上限。' };
  }

  let parsed: unknown = null;

  // 1. Primary path: LZ-String decompressFromEncodedURIComponent
  try {
    const lzReady = trimmed.replace(/ /g, '+');
    const decompressed = decompressFromEncodedURIComponent(lzReady);
    if (decompressed) {
      parsed = JSON.parse(decompressed);
    }
  } catch {
    parsed = null;
  }

  // 2. Fallback path: Legacy Base64URL links so previously shared links keep working
  if (!parsed || typeof parsed !== 'object') {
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
  }

  if (!parsed || typeof parsed !== 'object') {
    return { status: 'error', message: '分享連結的排程格式無效。' };
  }

  const record = parsed as Record<string, unknown>;
  if (Array.isArray(record.p) && typeof record.m === 'string' && Array.isArray(record.t)) {
    return decodeCompactPayloadV2(record as Partial<CompactSharePayloadV2>);
  }

  if (record.v === 1) {
    return decodeLegacyPayloadV1(record as Partial<LegacySharePayloadV1>);
  }

  return { status: 'error', message: '不支援的分享連結版本或資料欄位不完整。' };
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
