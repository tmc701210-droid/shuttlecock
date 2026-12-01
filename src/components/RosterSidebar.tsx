import { useState } from 'react';
import { Lock, Plus, Trash2, AlertCircle, Clock } from 'lucide-react';
import {
  CourtMode,
  DatabasePlayer,
  FixedPair,
  OptimizationPriority,
  Player,
  ScheduleConfig,
} from '../types/scheduler';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  computeDurationBetween,
  formatMinutesToTime,
  getPlannedScheduleSummary,
  parseTimeToMinutes,
  validateFixedPairs,
} from '../utils/scheduler';

interface RosterSidebarProps {
  players: Player[];
  database: DatabasePlayer[];
  fixedPairs: FixedPair[];
  config: ScheduleConfig;
  validationError: string | null;
  hasPendingChanges: boolean;
  onChangePlayerCount: (count: number) => void;
  onUpdatePlayer: (
    id: number,
    patch: Partial<Pick<Player, 'name' | 'score' | 'dbId'>>
  ) => void;
  onSelectPlayerFromDb: (slotId: number, member: DatabasePlayer) => void;
  onAddFixedPair: (p1Id: number, p2Id: number) => void;
  onRemoveFixedPair: (pairId: string) => void;
  onUpdateConfig: (patch: Partial<ScheduleConfig>) => void;
  onApplyAndGenerate: () => void;
  onOpenFullRoster: () => void;
  onOpenDbImportModal: () => void;
  isReadOnly?: boolean;
}

const PLAYER_COUNTS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
const DURATION_PRESETS = [
  { minutes: 120, label: '2 小時' },
  { minutes: 150, label: '2.5 小時' },
  { minutes: 180, label: '3 小時' },
  { minutes: 240, label: '4 小時' },
];
const MATCH_MINUTE_PRESETS = [15, 20, 25, 30];

export function RosterSidebar({
  players,
  database,
  fixedPairs,
  config,
  validationError,
  hasPendingChanges,
  onChangePlayerCount,
  onUpdatePlayer,
  onSelectPlayerFromDb,
  onAddFixedPair,
  onRemoveFixedPair,
  onUpdateConfig,
  onApplyAndGenerate,
  onOpenFullRoster,
  onOpenDbImportModal,
  isReadOnly = false,
}: RosterSidebarProps) {
  const lockedIds = new Set<number>();
  fixedPairs.forEach((fp) => {
    lockedIds.add(fp.player1Id);
    lockedIds.add(fp.player2Id);
  });

  const availablePlayers = players.filter((p) => !lockedIds.has(p.id));
  const [selectedP1, setSelectedP1] = useState<string>('');
  const [selectedP2, setSelectedP2] = useState<string>('');
  const [pairFeedback, setPairFeedback] = useState<string | null>(null);
  const [rosterInputMode, setRosterInputMode] = useState<'dropdown' | 'manual'>(
    'dropdown'
  );
  const [matchMinutesDraft, setMatchMinutesDraft] = useState<string | null>(null);

  const commitMatchMinutesDraft = () => {
    if (matchMinutesDraft === null) return;
    const parsed = parseInt(matchMinutesDraft, 10);
    if (!Number.isNaN(parsed)) {
      const clamped = Math.max(5, Math.min(60, parsed));
      if (clamped !== config.matchMinutes) {
        onUpdateConfig({ matchMinutes: clamped });
      }
    }
    setMatchMinutesDraft(null);
  };

  const p1Id = selectedP1 ? Number(selectedP1) : availablePlayers[0]?.id ?? 0;
  const p2Options = availablePlayers.filter((p) => p.id !== p1Id);
  const p2Id =
    selectedP2 && Number(selectedP2) !== p1Id && !lockedIds.has(Number(selectedP2))
      ? Number(selectedP2)
      : p2Options[0]?.id ?? 0;

  const canAttemptAddPair = availablePlayers.length >= 2 && p1Id > 0 && p2Id > 0;

  const handleAddPair = () => {
    if (!canAttemptAddPair) return;
    const nextPairs: FixedPair[] = [
      ...fixedPairs,
      { id: `fp-${p1Id}-${p2Id}-${Date.now()}`, player1Id: p1Id, player2Id: p2Id },
    ];
    const check = validateFixedPairs(players, nextPairs, config.courtMode);
    if (!check.valid) {
      setPairFeedback(check.error);
      return;
    }
    setPairFeedback(null);
    onAddFixedPair(p1Id, p2Id);
    setSelectedP1('');
    setSelectedP2('');
  };

  const planned = getPlannedScheduleSummary(players.length, config);
  const byId = new Map(players.map((p) => [p.id, p]));
  const dbById = new Map(database.map((d) => [d.dbId, d]));
  const dbIdToSlot = new Map<string, number>();
  players.forEach((p) => {
    if (p.dbId) dbIdToSlot.set(p.dbId, p.id);
  });

  const bookedEndTime = formatMinutesToTime(
    parseTimeToMinutes(config.startTime) + config.durationMinutes
  );
  const gamesRangeLabel =
    planned.minGames === planned.maxGames
      ? `每人 ${planned.minGames} 場`
      : `每人 ${planned.minGames}–${planned.maxGames} 場`;

  return (
    <aside className="no-print w-full lg:w-[360px] shrink-0 tech-panel rounded-xl divide-y divide-ch-border self-start">
      {/* Section 1: Court Mode, Roster Size & Time Rules */}
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h2 className="text-sm font-semibold text-ch-navy">排程時間與規則</h2>
            {isReadOnly && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800">
                <Lock className="w-3 h-3" aria-hidden="true" />
                <span>已鎖定</span>
              </span>
            )}
          </div>
          <span className="text-xs text-ch-teal-dark font-semibold font-mono-num">
            {gamesRangeLabel}
          </span>
        </div>

        {/* Court Mode Selector: Dual A/B vs Single Court A */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>開打場地模式</span>
            <span className="font-mono-num text-slate-500">
              {config.courtMode === 'single_a' ? '每輪 4 人上場' : '每輪 8 人同步'}
            </span>
          </div>
          <div
            role="group"
            aria-label="選擇場地模式"
            className={`grid grid-cols-2 gap-1 p-1 bg-ch-well rounded-lg ${
              isReadOnly ? 'opacity-85' : ''
            }`}
          >
            {(
              [
                { id: 'dual', label: 'A / B 雙場' },
                { id: 'single_a', label: '僅開 A 場' },
              ] as Array<{ id: CourtMode; label: string }>
            ).map((mode) => {
              const active = config.courtMode === mode.id;
              const isDualBlocked = mode.id === 'dual' && players.length < 8;
              const locked = isReadOnly || isDualBlocked;
              return (
                <button
                  key={mode.id}
                  type="button"
                  disabled={locked}
                  title={
                    isReadOnly
                      ? '唯讀檢視模式不可修改'
                      : isDualBlocked
                      ? 'A / B 雙場至少需要 8 位參賽者'
                      : undefined
                  }
                  onClick={() => {
                    if (!locked) onUpdateConfig({ courtMode: mode.id });
                  }}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-ch-navy text-white font-semibold shadow-xs disabled:cursor-not-allowed'
                      : locked
                      ? 'text-slate-400 cursor-not-allowed'
                      : 'text-slate-600 hover:text-ch-navy'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
          {players.length < 8 && (
            <p className="text-[11px] text-slate-500">
              7 人場次僅支援「僅開 A 場」單場輪替（雙場需 8 人以上）。
            </p>
          )}
        </div>

        {/* Player count selector 7..18 */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>參賽人數（{MIN_PLAYERS}–{MAX_PLAYERS} 人）</span>
            <span className="font-mono-num text-slate-500">
              每輪輪休{' '}
              {Math.max(
                0,
                players.length - (config.courtMode === 'single_a' ? 4 : 8)
              )}{' '}
              人
            </span>
          </div>
          <div
            role="group"
            aria-label="選擇參賽人數"
            className={`grid grid-cols-6 gap-1 p-1 bg-ch-well rounded-lg ${
              isReadOnly ? 'opacity-85' : ''
            }`}
          >
            {PLAYER_COUNTS.map((cnt) => {
              const active = players.length === cnt;
              return (
                <button
                  key={cnt}
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => {
                    if (isReadOnly) return;
                    setPairFeedback(null);
                    onChangePlayerCount(cnt);
                  }}
                  className={`py-1.5 text-xs font-mono-num font-medium rounded-md transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-ch-navy text-white font-semibold shadow-xs disabled:cursor-not-allowed'
                      : isReadOnly
                      ? 'text-slate-400 cursor-not-allowed'
                      : 'text-slate-600 hover:text-ch-navy hover:bg-white/60'
                  }`}
                >
                  {cnt}
                </button>
              );
            })}
          </div>
        </div>

        {/* Session Start & End Time */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>開場與租場時段</span>
            <span className="font-mono-num text-slate-500">
              共 {config.durationMinutes} 分鐘
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[11px] text-slate-500 block mb-1">開場時間</span>
              <input
                type="time"
                value={config.startTime}
                disabled={isReadOnly}
                readOnly={isReadOnly}
                onChange={(e) => {
                  if (!isReadOnly && e.target.value) {
                    onUpdateConfig({ startTime: e.target.value });
                  }
                }}
                className="w-full text-xs font-mono-num bg-[#F7FAFC] border border-ch-border focus:border-ch-teal focus:bg-white rounded-lg px-2.5 py-1.5 text-ch-ink focus:outline-none disabled:opacity-75 disabled:cursor-not-allowed"
              />
            </label>

            <label className="block">
              <span className="text-[11px] text-slate-500 block mb-1">預計結束</span>
              <input
                type="time"
                value={bookedEndTime}
                disabled={isReadOnly}
                readOnly={isReadOnly}
                onChange={(e) => {
                  if (!isReadOnly && e.target.value) {
                    const nextDuration = computeDurationBetween(
                      config.startTime,
                      e.target.value
                    );
                    onUpdateConfig({ durationMinutes: nextDuration });
                  }
                }}
                className="w-full text-xs font-mono-num bg-[#F7FAFC] border border-ch-border focus:border-ch-teal focus:bg-white rounded-lg px-2.5 py-1.5 text-ch-ink focus:outline-none disabled:opacity-75 disabled:cursor-not-allowed"
              />
            </label>
          </div>

          <div
            className={`grid grid-cols-4 gap-1 p-1 bg-ch-well rounded-lg ${
              isReadOnly ? 'opacity-85' : ''
            }`}
          >
            {DURATION_PRESETS.map((preset) => {
              const active = config.durationMinutes === preset.minutes;
              return (
                <button
                  key={preset.minutes}
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => {
                    if (!isReadOnly) onUpdateConfig({ durationMinutes: preset.minutes });
                  }}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-ch-navy font-semibold shadow-xs disabled:cursor-not-allowed'
                      : isReadOnly
                      ? 'text-slate-400 cursor-not-allowed'
                      : 'text-slate-600 hover:text-ch-navy'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Minutes per Match */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>每場時間（含換場）</span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                inputMode="numeric"
                maxLength={2}
                aria-label="每場分鐘數"
                placeholder="5–60"
                disabled={isReadOnly}
                readOnly={isReadOnly}
                value={matchMinutesDraft ?? String(config.matchMinutes)}
                onFocus={(e) => {
                  if (isReadOnly) return;
                  setMatchMinutesDraft(String(config.matchMinutes));
                  e.currentTarget.select();
                }}
                onChange={(e) => {
                  if (isReadOnly) return;
                  const digits = e.target.value.replace(/[^\d]/g, '');
                  setMatchMinutesDraft(digits);
                  if (digits !== '') {
                    const val = parseInt(digits, 10);
                    if (!Number.isNaN(val) && val >= 5 && val <= 60) {
                      onUpdateConfig({ matchMinutes: val });
                    }
                  }
                }}
                onBlur={commitMatchMinutesDraft}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  } else if (e.key === 'Escape') {
                    setMatchMinutesDraft(null);
                    e.currentTarget.blur();
                  }
                }}
                className="w-14 text-center text-xs font-mono-num bg-[#F7FAFC] border border-ch-border focus:border-ch-teal focus:bg-white rounded px-2 py-1 text-ch-ink focus:outline-none disabled:opacity-75 disabled:cursor-not-allowed"
              />
              <span className="text-xs text-slate-500">分鐘</span>
            </div>
          </div>

          <div
            className={`grid grid-cols-4 gap-1 p-1 bg-ch-well rounded-lg ${
              isReadOnly ? 'opacity-85' : ''
            }`}
          >
            {MATCH_MINUTE_PRESETS.map((mins) => {
              const active = config.matchMinutes === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => {
                    if (isReadOnly) return;
                    setMatchMinutesDraft(null);
                    onUpdateConfig({ matchMinutes: mins });
                  }}
                  className={`py-1.5 text-xs font-mono-num font-medium rounded-md transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-ch-navy font-semibold shadow-xs disabled:cursor-not-allowed'
                      : isReadOnly
                      ? 'text-slate-400 cursor-not-allowed'
                      : 'text-slate-600 hover:text-ch-navy'
                  }`}
                >
                  {mins} 分
                </button>
              );
            })}
          </div>
        </div>

        {/* Full-Court Time Calculation Summary */}
        <div className="rounded-lg border p-3 text-xs leading-relaxed bg-[#F4F9FB] border-ch-teal-border/80 text-slate-700">
          <div className="flex items-center justify-between font-mono-num font-semibold text-ch-navy">
            <span className="inline-flex items-center gap-1.5 font-sans">
              <Clock className="w-3.5 h-3.5 text-ch-teal" aria-hidden="true" />
              <span>
                排定 {planned.startTime}–{planned.endTime}
              </span>
            </span>
            <span className="text-ch-teal-dark">
              {planned.totalRounds} 輪 · {planned.totalMatches} 場
            </span>
          </div>
          <p className="mt-1 text-slate-600">
            {planned.minGames === planned.maxGames ? (
              <>
                場次全開，全員上場{' '}
                <strong className="font-mono-num text-ch-navy">
                  {planned.minGames}
                </strong>{' '}
                場
              </>
            ) : (
              <>
                場次全開，預計{' '}
                <strong className="font-mono-num text-ch-navy">
                  {planned.maxGamesPlayerCount}
                </strong>{' '}
                人打{' '}
                <strong className="font-mono-num text-ch-navy">
                  {planned.maxGames}
                </strong>{' '}
                場、
                <strong className="font-mono-num text-ch-navy">
                  {planned.minGamesPlayerCount}
                </strong>{' '}
                人打{' '}
                <strong className="font-mono-num text-ch-navy">
                  {planned.minGames}
                </strong>{' '}
                場
              </>
            )}
            {planned.remainingMinutes > 0
              ? `（餘 ${planned.remainingMinutes} 分鐘緩衝）。`
              : `，剛好於 ${planned.endTime} 結束。`}
          </p>
        </div>

        {/* Optimization Priority (hidden in read-only mode to avoid exposing score-diff settings) */}
        {!isReadOnly && (
          <div className="space-y-1.5">
            <span className="text-xs text-slate-600 block">配對最佳化傾向</span>
            <div className="grid grid-cols-3 gap-1 p-1 bg-ch-well rounded-lg">
              {(
                [
                  { id: 'balanced', label: '綜合均衡' },
                  { id: 'score_first', label: '分差優先' },
                  { id: 'diversity_first', label: '多樣優先' },
                ] as Array<{ id: OptimizationPriority; label: string }>
              ).map((opt) => {
                const active = config.priority === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateConfig({ priority: opt.id })}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-ch-navy font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-ch-navy'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {!isReadOnly && hasPendingChanges && (
          <button
            type="button"
            onClick={onApplyAndGenerate}
            disabled={Boolean(validationError)}
            className="w-full py-2 px-4 text-xs font-semibold text-white bg-ch-teal hover:bg-ch-teal-dark disabled:bg-slate-300 rounded-lg transition-colors"
          >
            套用變更並重新排程
          </button>
        )}
      </div>

      {/* Section 2: Fixed Pairs (completely hidden in read-only mode) */}
      {!isReadOnly && (
        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ch-navy">固定搭檔組合</h3>
            <span className="text-xs text-slate-500 font-mono-num">
              已鎖定 {fixedPairs.length} 組
            </span>
          </div>

          {fixedPairs.length === 0 ? (
            <p className="text-xs text-slate-500">
              目前無固定搭檔，全員皆依評分動態配對。
            </p>
          ) : (
            <ul className="divide-y divide-[#E8F0F4] border-y border-[#E8F0F4]">
              {fixedPairs.map((fp) => {
                const p1 = byId.get(fp.player1Id);
                const p2 = byId.get(fp.player2Id);
                if (!p1 || !p2) return null;
                const sum = Number((p1.score + p2.score).toFixed(1));
                return (
                  <li
                    key={fp.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-ch-ink truncate">
                        <span className="font-mono-num text-slate-400">#{p1.id}</span>{' '}
                        {p1.name}
                        <span className="mx-1.5 text-slate-400">+</span>
                        <span className="font-mono-num text-slate-400">#{p2.id}</span>{' '}
                        {p2.name}
                      </div>
                      <div className="text-slate-500 font-mono-num mt-0.5">
                        合分 {sum} · 固定同組上場
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPairFeedback(null);
                        onRemoveFixedPair(fp.id);
                      }}
                      aria-label={`移除 ${p1.name} 與 ${p2.name} 的固定組合`}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {availablePlayers.length >= 2 && (
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="選擇第一位固定搭檔"
                  value={p1Id}
                  onChange={(e) => {
                    setSelectedP1(e.target.value);
                    setPairFeedback(null);
                  }}
                  className="w-full text-xs bg-[#F7FAFC] border border-ch-border rounded-lg px-2.5 py-2 text-ch-ink focus:outline-none focus:border-ch-teal"
                >
                  {availablePlayers.map((p) => (
                    <option key={p.id} value={p.id}>
                      #{p.id} {p.name} ({p.score})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="選擇第二位固定搭檔"
                  value={p2Id}
                  onChange={(e) => {
                    setSelectedP2(e.target.value);
                    setPairFeedback(null);
                  }}
                  className="w-full text-xs bg-[#F7FAFC] border border-ch-border rounded-lg px-2.5 py-2 text-ch-ink focus:outline-none focus:border-ch-teal"
                >
                  {p2Options.map((p) => (
                    <option key={p.id} value={p.id}>
                      #{p.id} {p.name} ({p.score})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={handleAddPair}
                disabled={!canAttemptAddPair}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-ch-navy bg-ch-well hover:bg-[#DDE9F0] disabled:opacity-50 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>加入固定組合</span>
              </button>
            </div>
          )}

          {(pairFeedback || validationError) && (
            <div
              role="alert"
              className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{pairFeedback || validationError}</span>
            </div>
          )}
        </div>
      )}

      {/* Section 3: Active Player List with Database Dropdown Picker (Locked in Read-Only Mode) */}
      <div className="p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-ch-navy">
            選手名單（{players.length} 人）
          </h3>
          {!isReadOnly && (
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={onOpenDbImportModal}
                className="font-medium text-ch-teal-dark hover:text-ch-navy underline-offset-2 hover:underline whitespace-nowrap"
              >
                從資料庫匯入
              </button>
              <span className="text-ch-border" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={onOpenFullRoster}
                className="text-slate-500 hover:text-ch-navy underline-offset-2 hover:underline whitespace-nowrap"
              >
                管理資料庫
              </button>
            </div>
          )}
        </div>

        {/* Toggle between Dropdown Selection from Database vs Manual Text Input */}
        {!isReadOnly && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-ch-well rounded-lg">
            <button
              type="button"
              onClick={() => setRosterInputMode('dropdown')}
              className={`py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                rosterInputMode === 'dropdown'
                  ? 'bg-white text-ch-navy font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-ch-navy'
              }`}
            >
              資料庫拉選（{database.length}人）
            </button>
            <button
              type="button"
              onClick={() => setRosterInputMode('manual')}
              className={`py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                rosterInputMode === 'manual'
                  ? 'bg-white text-ch-navy font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-ch-navy'
              }`}
            >
              手動輸入姓名
            </button>
          </div>
        )}

        <div className="grid grid-cols-[24px_1fr] gap-2 pb-1.5 border-b border-[#E8F0F4] text-[11px] font-medium text-slate-400">
          <span>號</span>
          <span>
            {isReadOnly
              ? '參賽選手'
              : rosterInputMode === 'dropdown'
              ? '從資料庫選擇'
              : '姓名'}
          </span>
        </div>

        <div className="divide-y divide-[#E8F0F4] max-h-[420px] overflow-y-auto pr-1">
          {players.map((p) => {
            const isLocked = lockedIds.has(p.id);
            const matchedDb = p.dbId ? dbById.get(p.dbId) : undefined;
            const selectValue = matchedDb ? matchedDb.dbId : '__custom__';

            return (
              <div
                key={p.id}
                className="grid grid-cols-[24px_1fr] items-center gap-2 py-1.5"
              >
                <span className="text-xs font-mono-num text-slate-400">
                  {String(p.id).padStart(2, '0')}
                </span>
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  {isReadOnly ? (
                    <span className="text-xs font-medium text-ch-ink truncate py-1">
                      {p.name}
                    </span>
                  ) : rosterInputMode === 'dropdown' ? (
                    <select
                      aria-label={`${p.id} 號從選手資料庫選擇`}
                      value={selectValue}
                      onChange={(e) => {
                        const chosenId = e.target.value;
                        const member = dbById.get(chosenId);
                        if (member) {
                          onSelectPlayerFromDb(p.id, member);
                        }
                      }}
                      className="w-full min-w-0 text-xs text-ch-ink bg-[#F7FAFC] border border-ch-border hover:border-ch-teal-border focus:border-ch-teal focus:bg-white rounded px-2 py-1.5 focus:outline-none transition-colors truncate"
                    >
                      {!matchedDb && (
                        <option value="__custom__">{p.name}（自訂）</option>
                      )}
                      {database.map((member) => {
                        const usedBySlot = dbIdToSlot.get(member.dbId);
                        const isUsedElsewhere =
                          usedBySlot !== undefined && usedBySlot !== p.id;
                        return (
                          <option
                            key={member.dbId}
                            value={member.dbId}
                            disabled={isUsedElsewhere}
                          >
                            {member.name} ({member.score})
                            {isUsedElsewhere ? ` · 已在 #${usedBySlot}` : ''}
                          </option>
                        );
                      })}
                    </select>
                  ) : (
                    <input
                      type="text"
                      aria-label={`${p.id} 號選手姓名`}
                      value={p.name}
                      onChange={(e) =>
                        onUpdatePlayer(p.id, { name: e.target.value, dbId: undefined })
                      }
                      className="w-full min-w-0 text-xs text-ch-ink bg-[#F7FAFC] border border-ch-border hover:border-ch-teal-border focus:border-ch-teal focus:bg-white rounded px-2 py-1.5 focus:outline-none transition-colors"
                    />
                  )}
                  {!isReadOnly && isLocked && (
                    <Lock
                      className="w-3 h-3 text-ch-gold-ink shrink-0"
                      aria-label="固定搭檔成員"
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
