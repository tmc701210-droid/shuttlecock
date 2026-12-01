export interface DatabasePlayer {
  dbId: string;
  name: string;
  score: number;
  note?: string;
}

export interface Player {
  id: number; // 1-based display number (1..18)
  name: string;
  score: number; // Skill rating for balanced pairing
  dbId?: string; // Optional link to DatabasePlayer
}

export interface FixedPair {
  id: string;
  player1Id: number;
  player2Id: number;
}

export type OptimizationPriority = 'balanced' | 'score_first' | 'diversity_first';

export type CourtMode = 'dual' | 'single_a';

export interface ScheduleConfig {
  courtMode: CourtMode;
  startTime: string; // "HH:MM", e.g. "19:00"
  durationMinutes: number; // Total booked session minutes, e.g. 120 (2 hours)
  matchMinutes: number; // Minutes per match/round, e.g. 20
  priority: OptimizationPriority;
}

export interface Team {
  playerIds: [number, number];
  totalScore: number;
  isFixedPair: boolean;
}

export interface Match {
  id: string;
  round: number;
  court: 'A' | 'B';
  team1: Team;
  team2: Team;
  scoreDiff: number;
  // Optional live score recording by organizer
  score1?: string;
  score2?: string;
  completed?: boolean;
}

export interface RoundSchedule {
  round: number;
  startTime: string;
  endTime: string;
  courtA: Match;
  courtB: Match | null; // Null in single_a mode or final closing match when totalMatches is odd
  restingIds: number[];
}

export interface PlayerMatchEntry {
  round: number;
  startTime: string;
  endTime: string;
  court: 'A' | 'B' | 'REST';
  partnerId: number | null;
  opponentIds: [number, number] | null;
  teamScore: number | null;
  opponentScore: number | null;
  scoreDiff: number | null;
  isFixedPair: boolean;
}

export interface PlayerRecord {
  player: Player;
  fixedPartnerId: number | null;
  gamesPlayed: number;
  courtACount: number;
  courtBCount: number;
  restCount: number;
  maxConsecutiveRests: number;
  teammates: Array<{ playerId: number; count: number; isFixed: boolean }>;
  opponents: Array<{ playerId: number; count: number }>;
  uniqueTeammatesCount: number;
  duplicateTeammateEvents: number; // Excluding fixed pairs
  uniqueOpponentsCount: number;
  maxOpponentRepeat: number;
  avgMatchDiff: number;
  timeline: PlayerMatchEntry[];
}

export interface ScheduleMetrics {
  totalRounds: number;
  totalMatches: number;
  minGames: number;
  maxGames: number;
  startTime: string;
  endTime: string;
  bookedEndTime: string;
  bookedMinutes: number;
  scheduledMinutes: number;
  remainingMinutes: number;
  matchMinutes: number;
  avgScoreDiff: number;
  maxScoreDiff: number;
  courtConflicts: number; // Always 0 by construction
  fixedPairViolations: number; // Always 0 by construction
  nonFixedTeammateRepeats: number;
  opponentRepeatPairsOver2: number; // Pairs who faced each other >= 3 times
  avgUniqueOpponentsRatio: number; // 0..1
  consecutiveRestViolations: number;
  maxConsecutiveRest: number;
  backToBackPlayCount: number;
  idleCourtRounds: number;
}

export interface ScheduleResult {
  courtMode: CourtMode;
  rounds: RoundSchedule[];
  records: PlayerRecord[];
  metrics: ScheduleMetrics;
  // Matrix[p1Id][p2Id] = { teammate: number, opponent: number }
  matrix: Record<number, Record<number, { teammate: number; opponent: number }>>;
  seed: number;
  generatedAt: number;
}

export interface SavedScheduleRecord {
  id: string;
  title: string;
  sessionDate: string; // "YYYY-MM-DD"
  note?: string;
  savedAt: number;
  players: Player[];
  fixedPairs: FixedPair[];
  config: ScheduleConfig;
  schedule: ScheduleResult;
}

export type ActiveTab = 'schedule' | 'records' | 'matrix' | 'roster' | 'history';
