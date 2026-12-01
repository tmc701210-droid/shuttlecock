import { useState } from 'react';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { Player, ScheduleResult } from '../types/scheduler';

interface PlayerRecordsViewProps {
  players: Player[];
  result: ScheduleResult;
  initialExpandedPlayerId: number | null;
  isReadOnly?: boolean;
}

type SortKey = 'id' | 'score' | 'games' | 'uniqueOpponents' | 'avgDiff';

export function PlayerRecordsView({
  players,
  result,
  initialExpandedPlayerId,
  isReadOnly = false,
}: PlayerRecordsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('id');
  const [expandedId, setExpandedId] = useState<number | null>(
    initialExpandedPlayerId
  );

  const effectiveSortBy: SortKey =
    isReadOnly && (sortBy === 'score' || sortBy === 'avgDiff') ? 'id' : sortBy;

  const byId = new Map(players.map((p) => [p.id, p]));
  const totalOtherPlayers = players.length - 1;

  const filtered = result.records
    .filter((rec) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      return (
        rec.player.name.toLowerCase().includes(q) ||
        String(rec.player.id) === q ||
        `#${rec.player.id}` === q
      );
    })
    .sort((a, b) => {
      switch (effectiveSortBy) {
        case 'score':
          return b.player.score - a.player.score || a.player.id - b.player.id;
        case 'games':
          return b.gamesPlayed - a.gamesPlayed || a.player.id - b.player.id;
        case 'uniqueOpponents':
          return (
            b.uniqueOpponentsCount - a.uniqueOpponentsCount ||
            a.player.id - b.player.id
          );
        case 'avgDiff':
          return a.avgMatchDiff - b.avgMatchDiff || a.player.id - b.player.id;
        default:
          return a.player.id - b.player.id;
      }
    });

  const formatPlayerShort = (id: number) => {
    const p = byId.get(id);
    return p ? `#${p.id} ${p.name}` : `#${id}`;
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-ch-navy">每員隊友與對抗對手紀錄</h1>
          <p className="mt-1 text-sm text-slate-500">
            檢視每位選手在全部 {result.metrics.totalRounds} 輪中的搭檔分配、對手覆蓋率、場地分布與逐輪出賽明細。點擊任一列可展開逐輪賽程。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋編號或姓名..."
              aria-label="搜尋選手"
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-ch-border rounded-lg text-ch-ink placeholder:text-slate-400 focus:outline-none focus:border-ch-teal w-44"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="records-sort" className="text-xs text-slate-500 whitespace-nowrap">
              排序
            </label>
            <select
              id="records-sort"
              value={effectiveSortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="text-xs bg-white border border-ch-border rounded-lg px-2.5 py-1.5 text-ch-ink focus:outline-none focus:border-ch-teal"
            >
              <option value="id">選手編號</option>
              {!isReadOnly && <option value="score">實力評分（高至低）</option>}
              <option value="uniqueOpponents">不同對手數（高至低）</option>
              {!isReadOnly && <option value="avgDiff">平均分差（低至高）</option>}
              <option value="games">出賽場數</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Records Table */}
      <div className="tech-panel rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-ch-navy-mid border-b border-ch-navy-mid text-xs font-semibold text-white">
                <th className="py-3 pl-4 pr-3 w-44">
                  {isReadOnly ? '選手' : '選手 / 評分'}
                </th>
                <th className="py-3 px-3 w-32 text-right">
                  {result.courtMode === 'single_a' ? '出賽場數' : '場數（A / B）'}
                </th>
                <th className="py-3 px-3 w-28 text-right">
                  {isReadOnly ? '輪休次數' : '平均分差'}
                </th>
                <th className="py-3 px-4 min-w-[240px]">隊友紀錄（同組搭檔）</th>
                <th className="py-3 px-4 min-w-[320px]">對抗對手紀錄（交手次數）</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ch-border text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                    找不到符合「{searchQuery}」的選手紀錄。
                  </td>
                </tr>
              ) : (
                filtered.map((rec) => {
                  const isExpanded = expandedId === rec.player.id;
                  const maxPossibleOpponents =
                    totalOtherPlayers - (!isReadOnly && rec.fixedPartnerId ? 1 : 0);

                  return (
                    <tr key={rec.player.id} className="group align-top">
                      <td colSpan={5} className="p-0">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedId(isExpanded ? null : rec.player.id)
                          }
                          aria-expanded={isExpanded}
                          className="w-full text-left hover:bg-[#F5F9FB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ch-teal"
                        >
                          <div className="grid grid-cols-[176px_128px_112px_minmax(240px,1fr)_minmax(320px,1.4fr)] items-start">
                            {/* Player & Score */}
                            <div className="py-3.5 pl-4 pr-3">
                              <div className="flex items-center gap-1.5">
                                {isExpanded ? (
                                  <ChevronDown
                                    className="w-3.5 h-3.5 text-ch-teal shrink-0"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <ChevronRight
                                    className="w-3.5 h-3.5 text-slate-400 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="font-mono-num text-xs text-slate-400">
                                  #{rec.player.id}
                                </span>
                                <span className="font-semibold text-ch-ink truncate">
                                  {rec.player.name}
                                </span>
                              </div>
                              {!isReadOnly && (
                                <div className="pl-5 mt-0.5 text-xs text-slate-500 font-mono-num">
                                  評分 {rec.player.score}
                                  {rec.fixedPartnerId && (
                                    <span className="font-sans text-ch-gold-ink font-medium">
                                      {' '}
                                      · 固定搭 #{rec.fixedPartnerId}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Games & A/B Split */}
                            <div className="py-3.5 px-3 text-right">
                              <div className="font-mono-num font-semibold text-ch-navy">
                                {rec.gamesPlayed} 場
                              </div>
                              <div className="mt-0.5 text-xs font-mono-num text-slate-500">
                                {result.courtMode === 'single_a'
                                  ? `僅開 A 場`
                                  : `A ${rec.courtACount} / B ${rec.courtBCount}`}
                              </div>
                            </div>

                            {/* Avg Match Diff (or Rest summary in read-only mode) */}
                            <div className="py-3.5 px-3 text-right">
                              {isReadOnly ? (
                                <>
                                  <div className="font-mono-num text-ch-ink">
                                    {rec.restCount} 次
                                  </div>
                                  <div className="mt-0.5 text-xs text-slate-500 font-mono-num">
                                    最長連休 {rec.maxConsecutiveRests} 輪
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="font-mono-num text-ch-ink">
                                    {rec.avgMatchDiff}
                                  </div>
                                  <div className="mt-0.5 text-xs text-slate-500 font-mono-num">
                                    輪休 {rec.restCount} 次
                                  </div>
                                </>
                              )}
                            </div>

                            {/* Teammates list */}
                            <div className="py-3.5 px-4">
                              <div className="text-xs text-slate-500 mb-1">
                                共 {rec.uniqueTeammatesCount} 位
                                {!isReadOnly && rec.duplicateTeammateEvents > 0 && (
                                  <span className="text-ch-gold-ink font-medium">
                                    {' '}
                                    · 非固定重複 {rec.duplicateTeammateEvents} 次
                                  </span>
                                )}
                              </div>
                              <div className="text-xs leading-relaxed text-ch-ink">
                                {rec.teammates.map((tm, idx) => {
                                  const showFixed = !isReadOnly && tm.isFixed;
                                  return (
                                    <span key={tm.playerId}>
                                      {idx > 0 && (
                                        <span className="text-ch-border mx-1.5">/</span>
                                      )}
                                      <span
                                        className={
                                          showFixed
                                            ? 'text-ch-teal-dark font-semibold'
                                            : tm.count > 1
                                            ? 'text-ch-gold-ink font-medium'
                                            : 'text-ch-ink'
                                        }
                                      >
                                        {formatPlayerShort(tm.playerId)}
                                        {showFixed
                                          ? `（固定×${tm.count}）`
                                          : tm.count > 1
                                          ? ` ×${tm.count}`
                                          : ''}
                                      </span>
                                    </span>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Opponents list */}
                            <div className="py-3.5 px-4">
                              <div className="text-xs text-slate-500 mb-1 font-mono-num">
                                遇過 {rec.uniqueOpponentsCount} / {maxPossibleOpponents} 位不同對手
                                {rec.maxOpponentRepeat >= 3 && (
                                  <span className="font-sans text-ch-gold-ink font-medium">
                                    {' '}
                                    · 最高交手 {rec.maxOpponentRepeat} 次
                                  </span>
                                )}
                              </div>
                              <div className="text-xs leading-relaxed text-slate-700">
                                {rec.opponents.map((op, idx) => (
                                  <span key={op.playerId}>
                                    {idx > 0 && (
                                      <span className="text-ch-border mx-1.5">·</span>
                                    )}
                                    <span
                                      className={
                                        op.count >= 3
                                          ? 'text-ch-gold-ink font-semibold'
                                          : 'text-slate-700'
                                      }
                                    >
                                      {formatPlayerShort(op.playerId)}
                                      <span className="font-mono-num text-slate-500">
                                        {' '}
                                        ×{op.count}
                                      </span>
                                    </span>
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                        </button>

                        {/* Expanded Round-by-Round Personal Timeline */}
                        {isExpanded && (
                          <div className="bg-[#F5F9FB] border-t border-ch-border px-6 py-4">
                            <div className="text-xs font-semibold text-ch-navy mb-3">
                              #{rec.player.id} {rec.player.name} — 逐輪賽程明細
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-2 text-xs">
                              {rec.timeline.map((entry) => (
                                <div
                                  key={entry.round}
                                  className="py-1.5 border-b border-ch-border/80 flex items-baseline justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <span className="font-mono-num font-semibold text-ch-navy mr-1.5">
                                      R{String(entry.round).padStart(2, '0')}
                                    </span>
                                    <span className="font-mono-num text-slate-400 mr-2">
                                      {entry.startTime}
                                    </span>
                                    {entry.court === 'REST' ? (
                                      <span className="text-slate-400">本輪輪休</span>
                                    ) : (
                                      <>
                                        <span
                                          className={`font-semibold mr-2 ${
                                            entry.court === 'A'
                                              ? 'text-ch-teal-dark'
                                              : 'text-ch-navy-mid'
                                          }`}
                                        >
                                          {entry.court}場
                                        </span>
                                        <span className="text-ch-ink">
                                          搭 {formatPlayerShort(entry.partnerId!)}
                                        </span>
                                        <span className="text-slate-400 mx-1.5">vs</span>
                                        <span className="text-slate-700">
                                          {formatPlayerShort(entry.opponentIds![0])}、
                                          {formatPlayerShort(entry.opponentIds![1])}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  {!isReadOnly && entry.court !== 'REST' && (
                                    <span className="font-mono-num text-slate-500 shrink-0">
                                      {entry.teamScore}:{entry.opponentScore} (差{entry.scoreDiff})
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
