import { useState } from 'react';
import { Check, Copy, Download, Printer, Save, X } from 'lucide-react';
import {
  Match,
  Player,
  SavedScheduleRecord,
  ScheduleResult,
  Team,
} from '../types/scheduler';

interface ScheduleBoardProps {
  players: Player[];
  result: ScheduleResult;
  linkedRecord: SavedScheduleRecord | null;
  savedCount: number;
  onUpdateMatchScore: (
    matchId: string,
    patch: Partial<Pick<Match, 'score1' | 'score2' | 'completed'>>
  ) => void;
  onCopyLineText: () => void;
  onExportCsv: () => void;
  onInspectPlayerRecord: (playerId: number) => void;
  onOpenSaveModal: () => void;
  onOpenHistory: () => void;
  isReadOnly?: boolean;
}

export function ScheduleBoard({
  players,
  result,
  linkedRecord,
  savedCount,
  onUpdateMatchScore,
  onCopyLineText,
  onExportCsv,
  onInspectPlayerRecord,
  onOpenSaveModal,
  onOpenHistory,
  isReadOnly = false,
}: ScheduleBoardProps) {
  const [highlightedPlayerId, setHighlightedPlayerId] = useState<number | null>(null);
  const [showLiveScores, setShowLiveScores] = useState(false);
  const liveScoreEditing = !isReadOnly && showLiveScores;

  const byId = new Map(players.map((p) => [p.id, p]));
  const { metrics } = result;

  const toggleHighlight = (pid: number) => {
    setHighlightedPlayerId((prev) => (prev === pid ? null : pid));
  };

  const renderTeamBlock = (team: Team, align: 'left' | 'right', matchHasFocus: boolean) => {
    const p1 = byId.get(team.playerIds[0]);
    const p2 = byId.get(team.playerIds[1]);

    return (
      <div
        className={`flex-1 min-w-0 ${
          align === 'right' ? 'text-right' : 'text-left'
        }`}
      >
        <div className="space-y-1">
          {[p1, p2].map((p) => {
            if (!p) return null;
            const isSelected = highlightedPlayerId === p.id;
            return (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 ${
                  align === 'right' ? 'justify-end' : 'justify-start'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleHighlight(p.id)}
                  className={`inline-flex items-baseline gap-1.5 text-sm rounded px-1.5 -mx-1.5 py-0.5 transition-colors max-w-full ${
                    isSelected
                      ? 'bg-ch-navy text-white font-semibold'
                      : matchHasFocus
                      ? 'text-ch-ink hover:bg-ch-well font-medium'
                      : 'text-ch-ink hover:bg-ch-well font-medium'
                  }`}
                >
                  <span
                    className={`text-xs font-mono-num ${
                      isSelected ? 'text-ch-gold' : 'text-slate-400'
                    }`}
                  >
                    #{p.id}
                  </span>
                  <span className="truncate">{p.name}</span>
                  {!isReadOnly && (
                    <span
                      className={`text-xs font-mono-num ${
                        isSelected ? 'text-sky-200' : 'text-slate-500'
                      }`}
                    >
                      {p.score}
                    </span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
        {!isReadOnly && (
          <div
            className={`mt-1.5 text-xs font-mono-num text-slate-500 flex items-center gap-1.5 ${
              align === 'right' ? 'justify-end' : 'justify-start'
            }`}
          >
            <span>總分 {team.totalScore}</span>
            {team.isFixedPair && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-ch-gold-ink font-sans font-medium">固定組</span>
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderMatchCell = (match: Match | null, courtLabel: 'A' | 'B') => {
    if (!match) {
      return (
        <div className="p-4 sm:p-5 flex items-center justify-center text-xs text-slate-400">
          本輪僅開 A 場（確保全員上場場數一致）
        </div>
      );
    }

    const matchPlayerIds = [...match.team1.playerIds, ...match.team2.playerIds];
    const hasFocus =
      highlightedPlayerId !== null && matchPlayerIds.includes(highlightedPlayerId);
    const dimmed = highlightedPlayerId !== null && !hasFocus;

    const courtTitleColor =
      courtLabel === 'A' ? 'text-ch-teal-dark' : 'text-ch-navy-mid';

    return (
      <div
        className={`p-4 sm:p-5 transition-opacity ${
          hasFocus ? 'bg-ch-teal-soft/55' : ''
        } ${dimmed ? 'opacity-40' : 'opacity-100'}`}
      >
        {/* Clean unboxed match metadata line */}
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-xs">
            <span className={`font-semibold tracking-tight ${courtTitleColor}`}>
              {courtLabel} 場
            </span>
            {!isReadOnly && (
              <>
                <span aria-hidden="true" className="text-ch-border">
                  ·
                </span>
                <span className="font-mono-num text-slate-500">
                  分差 {match.scoreDiff}
                </span>
              </>
            )}
            {match.completed && (
              <>
                <span aria-hidden="true" className="text-ch-border">
                  ·
                </span>
                <span className="text-ch-teal-dark font-medium">已完成</span>
              </>
            )}
          </div>

          {liveScoreEditing && (
            <button
              type="button"
              onClick={() =>
                onUpdateMatchScore(match.id, { completed: !match.completed })
              }
              className={`no-print inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded transition-colors ${
                match.completed
                  ? 'text-ch-teal-dark bg-ch-teal-soft'
                  : 'text-slate-500 hover:text-ch-ink hover:bg-ch-well'
              }`}
            >
              <Check className="w-3 h-3" aria-hidden="true" />
              <span>{match.completed ? '已完賽' : '標記完賽'}</span>
            </button>
          )}
        </div>

        {/* 2v2 Matchup */}
        <div className="flex items-center gap-3">
          {renderTeamBlock(match.team1, 'left', hasFocus)}

          <div className="shrink-0 flex flex-col items-center justify-center px-1">
            {liveScoreEditing ? (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label={`第 ${match.round} 輪 ${courtLabel} 場 隊伍一得分`}
                  placeholder="0"
                  value={match.score1 ?? ''}
                  onChange={(e) =>
                    onUpdateMatchScore(match.id, { score1: e.target.value })
                  }
                  className="w-9 text-center text-xs font-mono-num py-1 border border-ch-border rounded bg-white focus:outline-none focus:border-ch-teal"
                />
                <span className="text-xs text-slate-400 font-mono-num">:</span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label={`第 ${match.round} 輪 ${courtLabel} 場 隊伍二得分`}
                  placeholder="0"
                  value={match.score2 ?? ''}
                  onChange={(e) =>
                    onUpdateMatchScore(match.id, { score2: e.target.value })
                  }
                  className="w-9 text-center text-xs font-mono-num py-1 border border-ch-border rounded bg-white focus:outline-none focus:border-ch-teal"
                />
              </div>
            ) : match.score1 || match.score2 ? (
              <span className="text-xs font-mono-num font-bold text-ch-navy bg-ch-well px-2 py-0.5 rounded">
                {match.score1 || '0'} : {match.score2 || '0'}
              </span>
            ) : (
              <span className="text-[11px] font-mono-num font-semibold text-slate-400 tracking-widest">
                VS
              </span>
            )}
          </div>

          {renderTeamBlock(match.team2, 'right', hasFocus)}
        </div>
      </div>
    );
  };

  const focusedPlayer = highlightedPlayerId ? byId.get(highlightedPlayerId) : null;

  return (
    <div className="flex-1 min-w-0 space-y-5">
      {/* Executive Royal Cobalt KPI Metrics Banner */}
      <section
        aria-label="排程品質摘要"
        className={`bg-gradient-to-r from-[#001A82] via-ch-navy to-[#0024A8] border border-[#001670] rounded-xl grid ${
          isReadOnly
            ? 'grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x'
            : 'grid-cols-2 xl:grid-cols-4 divide-y xl:divide-y-0 xl:divide-x'
        } divide-white/15 shadow-[0_2px_8px_rgba(0,28,140,0.14)]`}
      >
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#B6CCF7]">賽程時段與場數</div>
          <div className="mt-1 text-xl font-bold text-white font-mono-num">
            {metrics.startTime}–{metrics.endTime}
          </div>
          <div className="mt-1 text-xs font-mono-num text-[#C9DAFB]">
            {metrics.totalRounds} 輪 · 每人{' '}
            {metrics.minGames === metrics.maxGames
              ? `${metrics.minGames}`
              : `${metrics.minGames}–${metrics.maxGames}`}{' '}
            場
          </div>
        </div>

        <div
          className={`p-4 sm:p-5 ${
            isReadOnly
              ? 'sm:border-l sm:border-l-[#E8632B]/70'
              : 'border-l xl:border-l-[#E8632B]/70 border-white/15'
          }`}
        >
          {result.courtMode === 'single_a' ? (
            <>
              <div className="text-xs text-[#B6CCF7]">單場輪替檢核</div>
              <div className="mt-1 text-xl font-bold font-mono-num text-ch-gold">
                僅開 A 場
              </div>
              <div className="mt-1 text-xs text-[#C9DAFB] font-mono-num">
                連打 {metrics.backToBackPlayCount} 次 · 最長連休 {metrics.maxConsecutiveRest} 輪
              </div>
            </>
          ) : (
            <>
              <div className="text-xs text-[#B6CCF7]">A / B 場同步檢核</div>
              <div
                className={`mt-1 text-xl font-bold font-mono-num ${
                  metrics.courtConflicts === 0 ? 'text-ch-gold' : 'text-red-300'
                }`}
              >
                {metrics.courtConflicts === 0 ? '零撞場' : `${metrics.courtConflicts} 衝突`}
              </div>
              <div className="mt-1 text-xs text-[#C9DAFB] font-mono-num">
                {metrics.idleCourtRounds === 0
                  ? '雙場零空窗 · 連休 '
                  : `末輪單場 · 連休 `}
                {metrics.consecutiveRestViolations} 人
              </div>
            </>
          )}
        </div>

        {!isReadOnly && (
          <div className="p-4 sm:p-5">
            <div className="text-xs text-[#B6CCF7]">對戰實力均衡</div>
            <div className="mt-1 text-xl font-bold text-white font-mono-num">
              平均差 {metrics.avgScoreDiff}
            </div>
            <div className="mt-1 text-xs text-[#C9DAFB] font-mono-num">
              最大單場分差 {metrics.maxScoreDiff}
            </div>
          </div>
        )}

        <div
          className={`p-4 sm:p-5 ${
            isReadOnly
              ? 'sm:border-l sm:border-l-[#E8632B]/70'
              : 'border-l xl:border-l-[#E8632B]/70 border-white/15'
          }`}
        >
          <div className="text-xs text-[#B6CCF7]">隊友與對手多元度</div>
          <div className="mt-1 text-xl font-bold text-white font-mono-num">
            {isReadOnly
              ? `對手覆蓋 ${Math.round(metrics.avgUniqueOpponentsRatio * 100)}%`
              : `隊友重複 ${metrics.nonFixedTeammateRepeats} 次`}
          </div>
          <div className="mt-1 text-xs text-[#C9DAFB] font-mono-num">
            {isReadOnly
              ? `共 ${metrics.totalMatches} 場雙打對戰`
              : `對手覆蓋 ${Math.round(metrics.avgUniqueOpponentsRatio * 100)}%`}
          </div>
        </div>
      </section>

      {/* Subtle Linked Record Bar when viewing/editing a saved schedule */}
      {linkedRecord && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 bg-ch-teal-soft/80 border border-ch-teal-border rounded-lg px-3.5 py-2 text-xs text-ch-navy">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-semibold text-ch-teal-dark">已存檔紀錄</span>
            <span className="text-ch-teal-border" aria-hidden="true">
              ·
            </span>
            <span className="font-mono-num">{linkedRecord.sessionDate}</span>
            <span className="font-medium">{linkedRecord.title}</span>
          </div>
          <button
            type="button"
            onClick={onOpenHistory}
            className="font-medium text-ch-teal-dark hover:text-ch-navy underline underline-offset-2 whitespace-nowrap"
          >
            查看全部歷史（{savedCount}）
          </button>
        </div>
      )}

      {/* Action & Filter Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="focus-player-select" className="text-xs text-slate-600 whitespace-nowrap">
              追蹤選手
            </label>
            <select
              id="focus-player-select"
              value={highlightedPlayerId ?? ''}
              onChange={(e) =>
                setHighlightedPlayerId(e.target.value ? Number(e.target.value) : null)
              }
              className="text-xs bg-white border border-ch-border rounded-lg px-2.5 py-1.5 text-ch-ink focus:outline-none focus:border-ch-teal"
            >
              <option value="">全部顯示（點擊名單可標示）</option>
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {isReadOnly ? `#${p.id} ${p.name}` : `#${p.id} ${p.name} (${p.score})`}
                </option>
              ))}
            </select>
          </div>

          {focusedPlayer && (
            <div className="flex items-center gap-2 text-xs text-ch-teal-dark">
              <button
                type="button"
                onClick={() => onInspectPlayerRecord(focusedPlayer.id)}
                className="font-medium underline underline-offset-2 hover:text-ch-navy whitespace-nowrap"
              >
                查看 {focusedPlayer.name} 完整交手紀錄
              </button>
              <button
                type="button"
                onClick={() => setHighlightedPlayerId(null)}
                aria-label="清除選手標示"
                className="p-1 text-slate-400 hover:text-ch-ink"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isReadOnly && (
            <>
              <button
                type="button"
                onClick={onOpenSaveModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-ch-teal hover:bg-ch-teal-dark rounded-lg transition-colors whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{linkedRecord ? '更新存檔' : '儲存排程'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowLiveScores((v) => !v)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  showLiveScores
                    ? 'bg-ch-navy text-white border-ch-navy'
                    : 'bg-white text-slate-700 border-ch-border hover:bg-ch-well'
                }`}
              >
                {showLiveScores ? '隱藏比分登記' : '登記現場比分'}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onCopyLineText}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-ch-border hover:bg-ch-well rounded-lg transition-colors whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>複製文字賽程</span>
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-ch-border hover:bg-ch-well rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>匯出 CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-ch-border hover:bg-ch-well rounded-lg transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>列印</span>
          </button>
        </div>
      </div>

      {/* Round-by-Round Court Schedule Table */}
      <section
        aria-label={
          result.courtMode === 'single_a'
            ? 'A 場對戰輪次表'
            : 'A 場與 B 場對戰輪次表'
        }
        className="tech-panel rounded-xl overflow-hidden divide-y divide-ch-border"
      >
        {/* Table Header Row (Desktop — signature Steel-Navy #163A70 header bar) */}
        <div
          className={`hidden xl:grid bg-ch-navy-mid text-xs font-semibold text-white divide-x divide-white/15 ${
            result.courtMode === 'single_a'
              ? 'xl:grid-cols-[240px_1fr]'
              : 'xl:grid-cols-[152px_1fr_1fr]'
          }`}
        >
          <div className="px-4 py-2.5">輪次與輪休</div>
          <div className="px-5 py-2.5 flex items-center gap-2">
            <span>{result.courtMode === 'single_a' ? 'A 場（單場輪替）' : 'A 場（同步開打）'}</span>
          </div>
          {result.courtMode === 'dual' && (
            <div className="px-5 py-2.5 bg-[#0F2C63]">B 場（同步開打）</div>
          )}
        </div>

        {result.rounds.map((r) => {
          const isRestFocused =
            highlightedPlayerId !== null && r.restingIds.includes(highlightedPlayerId);

          return (
            <div
              key={r.round}
              className={`print-break-avoid grid grid-cols-1 divide-y xl:divide-y-0 xl:divide-x divide-ch-border ${
                result.courtMode === 'single_a'
                  ? 'xl:grid-cols-[240px_1fr]'
                  : 'xl:grid-cols-[152px_1fr_1fr]'
              }`}
            >
              {/* Round number & resting roster (signature cool #F2F6FC column wash) */}
              <div
                className={`p-4 flex xl:flex-col justify-between xl:justify-start gap-2 bg-[#F2F6FC] ${
                  isRestFocused ? 'bg-ch-amber-soft' : ''
                }`}
              >
                <div className="flex flex-col gap-0.5">
                  <span className="font-mono-num text-sm font-bold text-ch-gold-ink">
                    第 {String(r.round).padStart(2, '0')} 輪
                  </span>
                  <span className="font-mono-num text-xs text-ch-navy font-medium">
                    {r.startTime}–{r.endTime}
                  </span>
                </div>

                <div className="text-xs text-slate-500">
                  <span className="text-slate-400 block mb-1">
                    輪休（{r.restingIds.length} 人）
                  </span>
                  <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                    {r.restingIds.map((rid) => {
                      const rp = byId.get(rid);
                      if (!rp) return null;
                      const isSel = highlightedPlayerId === rid;
                      return (
                        <button
                          key={rid}
                          type="button"
                          onClick={() => toggleHighlight(rid)}
                          className={`text-left transition-colors rounded px-1 -mx-1 ${
                            isSel
                              ? 'bg-ch-gold text-ch-navy-deep font-semibold'
                              : 'text-slate-600 hover:text-ch-ink hover:bg-ch-well'
                          }`}
                        >
                          <span className="font-mono-num">#{rp.id}</span> {rp.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Court A */}
              {renderMatchCell(r.courtA, 'A')}

              {/* Court B (dual mode only) */}
              {result.courtMode === 'dual' && renderMatchCell(r.courtB, 'B')}
            </div>
          );
        })}
      </section>
    </div>
  );
}
