import { useState } from 'react';
import { Search, X } from 'lucide-react';
import { DatabasePlayer, Player } from '../types/scheduler';
import { MAX_PLAYERS, MIN_PLAYERS } from '../utils/scheduler';

interface DatabaseImportModalProps {
  isOpen: boolean;
  database: DatabasePlayer[];
  currentPlayers: Player[];
  onClose: () => void;
  onImportSelected: (selected: DatabasePlayer[]) => void;
}

export function DatabaseImportModal({
  isOpen,
  database,
  currentPlayers,
  onClose,
  onImportSelected,
}: DatabaseImportModalProps) {
  const initialSelected = () => {
    const curDbIds = new Set(
      currentPlayers.map((p) => p.dbId).filter((id): id is string => Boolean(id))
    );
    const matched = database
      .filter((d) => curDbIds.has(d.dbId))
      .map((d) => d.dbId);
    return new Set(matched);
  };

  const [selectedIds, setSelectedIds] = useState<Set<string>>(initialSelected);
  const [query, setQuery] = useState('');

  if (!isOpen) return null;

  const filtered = database.filter((d) => {
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      d.name.toLowerCase().includes(q) ||
      (d.note && d.note.toLowerCase().includes(q))
    );
  });

  const toggleId = (dbId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(dbId)) {
        next.delete(dbId);
      } else if (next.size < MAX_PLAYERS) {
        next.add(dbId);
      }
      return next;
    });
  };

  const count = selectedIds.size;
  const isValidCount = count >= MIN_PLAYERS && count <= MAX_PLAYERS;

  const handleConfirm = () => {
    if (!isValidCount) return;
    const ordered = database.filter((d) => selectedIds.has(d.dbId));
    onImportSelected(ordered);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="db-import-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-ch-navy-deep/45 backdrop-blur-[2px] p-4"
    >
      <div className="bg-white border border-ch-border rounded-xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-ch-border flex items-center justify-between gap-3">
          <div>
            <h2 id="db-import-title" className="text-sm font-semibold text-ch-navy">
              從選手資料庫勾選匯入
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              勾選本次出賽的 {MIN_PLAYERS}–{MAX_PLAYERS} 位選手，匯入後將自動帶入姓名與評分並重新排程。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="p-1.5 text-slate-400 hover:text-ch-navy rounded-md transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Search & Quick Actions */}
        <div className="px-5 py-3 border-b border-[#E8F0F4] flex flex-wrap items-center justify-between gap-2 bg-[#F5F9FB]">
          <div className="relative flex-1 min-w-[180px]">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋資料庫姓名或備註..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-ch-border rounded-lg focus:outline-none focus:border-ch-teal"
            />
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() =>
                setSelectedIds(
                  new Set(database.slice(0, Math.min(12, database.length)).map((d) => d.dbId))
                )
              }
              className="text-ch-teal-dark hover:text-ch-navy underline-offset-2 hover:underline whitespace-nowrap"
            >
              選前 12 位
            </button>
            <span className="text-ch-border">|</span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-slate-600 hover:text-ch-navy underline-offset-2 hover:underline whitespace-nowrap"
            >
              清除全部
            </button>
          </div>
        </div>

        {/* Checklist */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#E8F0F4] px-5">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              資料庫中找不到符合條件的選手。
            </div>
          ) : (
            filtered.map((member, idx) => {
              const checked = selectedIds.has(member.dbId);
              const disabled = !checked && count >= MAX_PLAYERS;
              return (
                <label
                  key={member.dbId}
                  className={`py-2.5 flex items-center justify-between gap-3 cursor-pointer select-none ${
                    disabled ? 'opacity-45 cursor-not-allowed' : 'hover:bg-[#F5F9FB]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleId(member.dbId)}
                      className="h-4 w-4 rounded border-ch-border accent-ch-teal"
                    />
                    <span className="font-mono-num text-xs text-slate-400 w-6">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <span className="text-sm font-medium text-ch-ink truncate block">
                        {member.name}
                      </span>
                      {member.note && (
                        <span className="text-xs text-slate-500 truncate block">
                          {member.note}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="font-mono-num text-xs text-slate-600 shrink-0">
                    評分 {member.score}
                  </span>
                </label>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-ch-border flex items-center justify-between gap-3 bg-[#F5F9FB]">
          <div className="text-xs font-mono-num">
            已勾選{' '}
            <strong
              className={
                isValidCount ? 'text-ch-teal-dark' : 'text-ch-gold-ink'
              }
            >
              {count}
            </strong>{' '}
            位（需 {MIN_PLAYERS}–{MAX_PLAYERS} 位）
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-ch-navy"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!isValidCount}
              onClick={handleConfirm}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-ch-teal hover:bg-ch-teal-dark disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
            >
              匯入並生成賽程
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
