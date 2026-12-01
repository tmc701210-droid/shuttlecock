import { useState } from 'react';
import { FixedPair, Player, ScheduleResult } from '../types/scheduler';

interface PairwiseMatrixViewProps {
  players: Player[];
  fixedPairs: FixedPair[];
  result: ScheduleResult;
  isReadOnly?: boolean;
}

type MatrixMode = 'both' | 'teammate' | 'opponent';

export function PairwiseMatrixView({
  players,
  fixedPairs,
  result,
  isReadOnly = false,
}: PairwiseMatrixViewProps) {
  const [mode, setMode] = useState<MatrixMode>('both');
  const [hoveredCell, setHoveredCell] = useState<{ row: number; col: number } | null>(
    null
  );

  const fixedSet = new Set<string>();
  if (!isReadOnly) {
    fixedPairs.forEach((fp) => {
      fixedSet.add(`${fp.player1Id}-${fp.player2Id}`);
      fixedSet.add(`${fp.player2Id}-${fp.player1Id}`);
    });
  }

  const byId = new Map(players.map((p) => [p.id, p]));

  const hoveredInfo = hoveredCell
    ? {
        p1: byId.get(hoveredCell.row),
        p2: byId.get(hoveredCell.col),
        data: result.matrix[hoveredCell.row]?.[hoveredCell.col],
        isFixed: fixedSet.has(`${hoveredCell.row}-${hoveredCell.col}`),
      }
    : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-ch-navy">隊友與對手交手矩陣</h1>
          <p className="mt-1 text-sm text-slate-500">
            以 N × N 矩陣快速核對任兩位選手之間的同隊次數（隊）與對戰次數（對），確認整場賽程的配對多元度。
          </p>
        </div>

        <div
          role="group"
          aria-label="矩陣顯示模式"
          className="inline-flex items-center gap-1 p-1 bg-ch-well rounded-lg self-start sm:self-auto"
        >
          {(
            [
              { id: 'both', label: '隊友 + 對手' },
              { id: 'teammate', label: '僅看同隊' },
              { id: 'opponent', label: '僅看對手' },
            ] as Array<{ id: MatrixMode; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === item.id
                  ? 'bg-white text-ch-navy font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-ch-navy'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Live Hover Readout & Legend */}
      <div className="tech-panel rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="text-slate-700">
          {hoveredInfo && hoveredInfo.p1 && hoveredInfo.p2 && hoveredInfo.data ? (
            <span>
              <span className="font-semibold text-ch-navy">
                #{hoveredInfo.p1.id} {hoveredInfo.p1.name}
              </span>
              <span className="mx-1.5 text-slate-400">×</span>
              <span className="font-semibold text-ch-navy">
                #{hoveredInfo.p2.id} {hoveredInfo.p2.name}
              </span>
              <span className="mx-2 text-ch-border">|</span>
              <span>
                同隊{' '}
                <strong className="font-mono-num text-ch-teal-dark">
                  {hoveredInfo.data.teammate}
                </strong>{' '}
                次{hoveredInfo.isFixed ? '（固定搭檔）' : ''}
              </span>
              <span className="mx-2 text-ch-border">·</span>
              <span>
                對手{' '}
                <strong className="font-mono-num text-ch-navy-mid">
                  {hoveredInfo.data.opponent}
                </strong>{' '}
                次
              </span>
            </span>
          ) : (
            <span className="text-slate-500">
              將游標移至任一交叉格即可檢視兩位選手的詳細配對與交手次數。
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-slate-500">
          <span>
            <strong className="text-ch-teal-dark font-semibold">隊</strong>：同隊次數
          </span>
          <span>
            <strong className="text-ch-navy-mid font-semibold">對</strong>：對戰次數
          </span>
          <span>
            <strong className="text-ch-gold-ink font-semibold">金字</strong>：
            {isReadOnly ? '同隊 ≥2 或對手 ≥3' : '非固定同隊 ≥2 或對手 ≥3'}
          </span>
        </div>
      </div>

      {/* Matrix Table */}
      <div className="tech-panel rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-ch-navy-mid border-b border-ch-navy-mid">
                <th className="py-2.5 px-3 text-left font-semibold text-white sticky left-0 bg-ch-navy-mid z-10 border-r border-white/15 min-w-[116px]">
                  選手
                </th>
                {players.map((colP) => {
                  const isColHover = hoveredCell?.col === colP.id;
                  return (
                    <th
                      key={colP.id}
                      className={`py-2.5 px-2 text-center font-medium border-r border-white/10 last:border-r-0 min-w-[58px] transition-colors ${
                        isColHover ? 'bg-ch-navy text-ch-gold' : 'text-white'
                      }`}
                    >
                      <div className="font-mono-num text-[11px] text-[#B6CCF7]">
                        #{colP.id}
                      </div>
                      <div className="truncate max-w-[54px] mx-auto">
                        {colP.name}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-ch-border">
              {players.map((rowP) => {
                const isRowHover = hoveredCell?.row === rowP.id;
                return (
                  <tr key={rowP.id}>
                    <th
                      scope="row"
                      className={`py-2.5 px-3 text-left font-medium sticky left-0 z-10 border-r border-ch-border whitespace-nowrap transition-colors ${
                        isRowHover ? 'bg-ch-teal-soft/70 text-ch-navy' : 'bg-white text-ch-ink'
                      }`}
                    >
                      <span className="font-mono-num text-slate-400 mr-1.5">
                        #{rowP.id}
                      </span>
                      <span>{rowP.name}</span>
                    </th>

                    {players.map((colP) => {
                      if (rowP.id === colP.id) {
                        return (
                          <td
                            key={colP.id}
                            className="bg-[#F0F5F8] text-center text-slate-300 border-r border-[#E8F0F4] last:border-r-0 select-none"
                          >
                            —
                          </td>
                        );
                      }

                      const cell = result.matrix[rowP.id]?.[colP.id] ?? {
                        teammate: 0,
                        opponent: 0,
                      };
                      const isFixed = fixedSet.has(`${rowP.id}-${colP.id}`);
                      const isCrosshair =
                        hoveredCell?.row === rowP.id || hoveredCell?.col === colP.id;
                      const isExact =
                        hoveredCell?.row === rowP.id && hoveredCell?.col === colP.id;

                      const hasWarnTm = !isFixed && cell.teammate >= 2;
                      const hasWarnOpp = cell.opponent >= 3;

                      let bgClass = isCrosshair ? 'bg-[#F5F9FB]' : 'bg-white';
                      if (isExact) {
                        bgClass = 'bg-ch-teal-soft';
                      } else if (isFixed) {
                        bgClass = 'bg-ch-teal-soft/50';
                      } else if (
                        (mode !== 'opponent' && hasWarnTm) ||
                        (mode !== 'teammate' && hasWarnOpp)
                      ) {
                        bgClass = 'bg-[#FEF7E2]';
                      }

                      return (
                        <td
                          key={colP.id}
                          onMouseEnter={() =>
                            setHoveredCell({ row: rowP.id, col: colP.id })
                          }
                          onMouseLeave={() => setHoveredCell(null)}
                          className={`py-2 px-1 text-center font-mono-num border-r border-[#E8F0F4] last:border-r-0 transition-colors cursor-default ${bgClass}`}
                        >
                          {mode === 'both' && (
                            <div className="leading-tight space-y-0.5">
                              <div
                                className={
                                  cell.teammate === 0
                                    ? 'text-slate-300'
                                    : hasWarnTm
                                    ? 'text-ch-gold-ink font-semibold'
                                    : 'text-ch-teal-dark font-semibold'
                                }
                              >
                                {cell.teammate > 0
                                  ? `${isFixed ? '固' : '隊'}${cell.teammate}`
                                  : '·'}
                              </div>
                              <div
                                className={
                                  cell.opponent === 0
                                    ? 'text-slate-300'
                                    : hasWarnOpp
                                    ? 'text-ch-gold-ink font-semibold'
                                    : 'text-ch-navy-mid'
                                }
                              >
                                {cell.opponent > 0 ? `對${cell.opponent}` : '·'}
                              </div>
                            </div>
                          )}

                          {mode === 'teammate' && (
                            <span
                              className={
                                cell.teammate === 0
                                  ? 'text-slate-300'
                                  : hasWarnTm
                                  ? 'text-ch-gold-ink font-semibold'
                                  : 'text-ch-teal-dark font-semibold'
                              }
                            >
                              {cell.teammate > 0
                                ? isFixed
                                  ? `固${cell.teammate}`
                                  : cell.teammate
                                : '0'}
                            </span>
                          )}

                          {mode === 'opponent' && (
                            <span
                              className={
                                cell.opponent === 0
                                  ? 'text-slate-300'
                                  : hasWarnOpp
                                  ? 'text-ch-gold-ink font-semibold'
                                  : 'text-ch-navy-mid font-medium'
                              }
                            >
                              {cell.opponent}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
