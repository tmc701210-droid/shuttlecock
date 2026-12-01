import { ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Calendar,
  Copy,
  Download,
  History,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CourtMode,
  Match,
  Player,
  SavedScheduleRecord,
} from '../types/scheduler';

interface ScheduleHistoryViewProps {
  records: SavedScheduleRecord[];
  activeRecordId: string | null;
  onOpenSaveCurrentModal: () => void;
  onLoadRecord: (record: SavedScheduleRecord) => void;
  onDeleteRecord: (recordId: string) => void;
  onCopyRecordLineText: (record: SavedScheduleRecord) => void;
  onExportRecordCsv: (record: SavedScheduleRecord) => void;
  onImportHistoryJson: (imported: SavedScheduleRecord[]) => void;
}

function countScoredMatches(record: SavedScheduleRecord): number {
  return record.schedule.rounds.reduce((acc, r) => {
    let c = r.courtA.completed || (r.courtA.score1 && r.courtA.score2) ? 1 : 0;
    if (
      r.courtB &&
      (r.courtB.completed || (r.courtB.score1 && r.courtB.score2))
    ) {
      c += 1;
    }
    return acc + c;
  }, 0);
}

function computeWinLossMap(
  record: SavedScheduleRecord
): Map<number, { wins: number; losses: number; draws: number }> {
  const map = new Map<number, { wins: number; losses: number; draws: number }>();
  record.players.forEach((p) => {
    map.set(p.id, { wins: 0, losses: 0, draws: 0 });
  });

  const tallyMatch = (m: Match | null) => {
    if (!m) return;
    if (!m.score1 || !m.score2) return;
    const s1 = parseInt(m.score1, 10);
    const s2 = parseInt(m.score2, 10);
    if (Number.isNaN(s1) || Number.isNaN(s2)) return;

    const add = (ids: [number, number], key: 'wins' | 'losses' | 'draws') => {
      ids.forEach((pid) => {
        const cur = map.get(pid);
        if (cur) cur[key] += 1;
      });
    };

    if (s1 > s2) {
      add(m.team1.playerIds, 'wins');
      add(m.team2.playerIds, 'losses');
    } else if (s2 > s1) {
      add(m.team2.playerIds, 'wins');
      add(m.team1.playerIds, 'losses');
    } else {
      add(m.team1.playerIds, 'draws');
      add(m.team2.playerIds, 'draws');
    }
  };

  record.schedule.rounds.forEach((r) => {
    tallyMatch(r.courtA);
    tallyMatch(r.courtB);
  });

  return map;
}

export function ScheduleHistoryView({
  records,
  activeRecordId,
  onOpenSaveCurrentModal,
  onLoadRecord,
  onDeleteRecord,
  onCopyRecordLineText,
  onExportRecordCsv,
  onImportHistoryJson,
}: ScheduleHistoryViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(
    activeRecordId ?? records[0]?.id ?? null
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [courtFilter, setCourtFilter] = useState<'all' | CourtMode>('all');
  const [detailTab, setDetailTab] = useState<'rounds' | 'players'>('rounds');
  const [highlightedPlayerId, setHighlightedPlayerId] = useState<number | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      if (courtFilter !== 'all' && rec.schedule.courtMode !== courtFilter) {
        return false;
      }
      if (!q) return true;
      const inTitle = rec.title.toLowerCase().includes(q);
      const inDate = rec.sessionDate.toLowerCase().includes(q);
      const inNote = (rec.note ?? '').toLowerCase().includes(q);
      const inPlayers = rec.players.some((p) =>
        p.name.toLowerCase().includes(q)
      );
      return inTitle || inDate || inNote || inPlayers;
    });
  }, [records, searchQuery, courtFilter]);

  const selectedRecord = useMemo(() => {
    if (filteredRecords.length === 0) return null;
    const found = filteredRecords.find((r) => r.id === selectedId);
    return found ?? filteredRecords[0];
  }, [filteredRecords, selectedId]);

  const handleExportAllJson = () => {
    const payload = JSON.stringify(records, null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `小高千翔羽球團_排程歷史紀錄_${records.length}筆.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportJsonFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed)) {
          setJsonError('檔案格式錯誤，須為排程歷史紀錄的 JSON 陣列。');
          return;
        }
        const validItems: SavedScheduleRecord[] = parsed.filter(
          (item): item is SavedScheduleRecord =>
            Boolean(
              item &&
                typeof item.id === 'string' &&
                typeof item.title === 'string' &&
                typeof item.sessionDate === 'string' &&
                Array.isArray(item.players) &&
                item.schedule &&
                Array.isArray(item.schedule.rounds)
            )
        );
        if (validItems.length === 0) {
          setJsonError('找不到可匯入的有效排程紀錄。');
          return;
        }
        setJsonError(null);
        onImportHistoryJson(validItems);
      } catch {
        setJsonError('無法解析 JSON 檔案，請確認格式是否正確。');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const byId = useMemo(() => {
    const map = new Map<number, Player>();
    selectedRecord?.players.forEach((p) => map.set(p.id, p));
    return map;
  }, [selectedRecord]);

  const winLossMap = useMemo(
    () => (selectedRecord ? computeWinLossMap(selectedRecord) : new Map()),
    [selectedRecord]
  );

  const renderArchivedMatch = (match: Match | null, courtLabel: 'A' | 'B') => {
    if (!match) {
      return (
        <div className="p-4 flex items-center justify-center text-xs text-slate-400">
          本輪未開 B 場
        </div>
      );
    }

    const pIds = [...match.team1.playerIds, ...match.team2.playerIds];
    const hasFocus =
      highlightedPlayerId !== null && pIds.includes(highlightedPlayerId);
    const dimmed = highlightedPlayerId !== null && !hasFocus;
    const hasScore = Boolean(match.score1 || match.score2);

    const renderTeam = (
      ids: [number, number],
      totalScore: number,
      isFixed: boolean,
      align: 'left' | 'right'
    ) => (
      <div className={`flex-1 min-w-0 ${align === 'right' ? 'text-right' : 'text-left'}`}>
        <div className="space-y-0.5">
          {ids.map((pid) => {
            const p = byId.get(pid);
            if (!p) return null;
            const isSel = highlightedPlayerId === pid;
            return (
              <div
                key={pid}
                className={`flex items-center gap-1 ${
                  align === 'right' ? 'justify-end' : 'justify-start'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setHighlightedPlayerId((prev) => (prev === pid ? null : pid))
                  }
                  className={`inline-flex items-baseline gap-1 text-xs sm:text-sm rounded px-1 -mx-1 py-0.5 transition-colors max-w-full ${
                    isSel
                      ? 'bg-ch-navy text-white font-semibold'
                      : 'text-ch-ink hover:bg-ch-well font-medium'
                  }`}
                >
                  <span
                    className={`text-[11px] font-mono-num ${
                      isSel ? 'text-ch-gold' : 'text-slate-400'
                    }`}
                  >
                    #{p.id}
                  </span>
                  <span className="truncate">{p.name}</span>
                  <span
                    className={`text-[11px] font-mono-num ${
                      isSel ? 'text-sky-200' : 'text-slate-500'
                    }`}
                  >
                    {p.score}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
        <div
          className={`mt-1 text-[11px] font-mono-num text-slate-500 flex items-center gap-1 ${
            align === 'right' ? 'justify-end' : 'justify-start'
          }`}
        >
          <span>總分 {totalScore}</span>
          {isFixed && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-ch-gold-ink font-sans font-medium">固定組</span>
            </>
          )}
        </div>
      </div>
    );

    return (
      <div
        className={`p-4 transition-opacity ${
          hasFocus ? 'bg-ch-teal-soft/55' : ''
        } ${dimmed ? 'opacity-40' : 'opacity-100'}`}
      >
        <div className="flex items-center justify-between gap-2 mb-2.5 text-xs">
          <div className="flex items-center gap-1.5">
            <span
              className={`font-semibold ${
                courtLabel === 'A' ? 'text-ch-teal-dark' : 'text-ch-navy-mid'
              }`}
            >
              {courtLabel} 場
            </span>
            <span className="text-ch-border" aria-hidden="true">
              ·
            </span>
            <span className="font-mono-num text-slate-500">
              分差 {match.scoreDiff}
            </span>
          </div>
          {match.completed && (
            <span className="text-ch-teal-dark font-medium">已完賽</span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {renderTeam(
            match.team1.playerIds,
            match.team1.totalScore,
            match.team1.isFixedPair,
            'left'
          )}

          <div className="shrink-0 px-1.5 text-center">
            {hasScore ? (
              <span className="font-mono-num text-xs font-semibold text-ch-navy bg-ch-well px-2 py-1 rounded">
                {match.score1 || '0'} : {match.score2 || '0'}
              </span>
            ) : (
              <span className="font-mono-num text-xs font-semibold text-slate-400">
                VS
              </span>
            )}
          </div>

          {renderTeam(
            match.team2.playerIds,
            match.team2.totalScore,
            match.team2.isFixedPair,
            'right'
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-ch-navy">排程歷史紀錄</h1>
          <p className="mt-1 text-sm text-slate-500">
            查詢歷次羽球團的對戰表、名單與現場比分紀錄，可依日期或選手姓名快速檢索，並支援載入回主排程或 JSON 備份。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportAllJson}
            disabled={records.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-ch-border hover:bg-ch-well disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>匯出紀錄 JSON</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-ch-border hover:bg-ch-well rounded-lg transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>還原 JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportJsonFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={onOpenSaveCurrentModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-ch-teal hover:bg-ch-teal-dark rounded-lg transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>儲存目前排程</span>
          </button>
        </div>
      </div>

      {jsonError && (
        <div
          role="alert"
          className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{jsonError}</span>
        </div>
      )}

      {records.length === 0 ? (
        <section className="tech-panel rounded-xl p-10 text-center space-y-3">
          <div className="mx-auto w-10 h-10 rounded-lg bg-ch-teal-soft flex items-center justify-center text-ch-teal-dark">
            <History className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-ch-navy">
              尚未儲存任何排程紀錄
            </h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              每次排好對戰表或登記完現場比分後，點擊「儲存排程」即可永久保留於此清單，日後可隨時搜尋某位球友的歷史場次或重新載入對戰表。
            </p>
          </div>
          <div className="pt-1">
            <button
              type="button"
              onClick={onOpenSaveCurrentModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-ch-teal hover:bg-ch-teal-dark rounded-lg transition-colors"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>立即儲存目前排程</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-6 items-start">
          {/* Left Panel: Searchable Saved Sessions List */}
          <aside className="tech-panel rounded-xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-ch-border space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-ch-navy">
                  已存檔紀錄（{filteredRecords.length} / {records.length}）
                </span>
              </div>

              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜尋日期、名稱、備註或選手..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F7FAFC] border border-ch-border rounded-lg focus:outline-none focus:border-ch-teal focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 bg-ch-well rounded-lg text-xs">
                {(
                  [
                    { id: 'all', label: '全部' },
                    { id: 'dual', label: 'A/B 雙場' },
                    { id: 'single_a', label: '僅開 A 場' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCourtFilter(opt.id)}
                    className={`py-1 font-medium rounded-md transition-colors whitespace-nowrap ${
                      courtFilter === opt.id
                        ? 'bg-white text-ch-navy font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-ch-navy'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[#E8F0F4] max-h-[640px] overflow-y-auto">
              {filteredRecords.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  找不到符合篩選條件的歷史紀錄。
                </div>
              ) : (
                filteredRecords.map((rec) => {
                  const isSelected = selectedRecord?.id === rec.id;
                  const isCurrentActive = activeRecordId === rec.id;
                  const scoredCount = countScoredMatches(rec);
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(rec.id);
                        setHighlightedPlayerId(null);
                        setConfirmDeleteId(null);
                      }}
                      className={`w-full text-left px-4 py-3.5 transition-colors space-y-1 ${
                        isSelected
                          ? 'bg-ch-navy text-white'
                          : 'hover:bg-[#F2F6FC]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-mono-num ${
                            isSelected ? 'text-[#B6CCF7]' : 'text-slate-500'
                          }`}
                        >
                          <Calendar
                            className={`w-3 h-3 ${
                              isSelected ? 'text-ch-gold' : 'text-ch-teal'
                            }`}
                            aria-hidden="true"
                          />
                          <span>{rec.sessionDate}</span>
                          <span>
                            {rec.schedule.metrics.startTime}–{rec.schedule.metrics.endTime}
                          </span>
                        </span>
                        {isCurrentActive && (
                          <span
                            className={`text-[11px] font-semibold ${
                              isSelected ? 'text-ch-gold' : 'text-ch-teal-dark'
                            }`}
                          >
                            目前載入
                          </span>
                        )}
                      </div>

                      <div
                        className={`text-sm font-medium truncate ${
                          isSelected ? 'text-white font-semibold' : 'text-ch-ink'
                        }`}
                      >
                        {rec.title}
                      </div>

                      <div
                        className={`text-xs font-mono-num flex flex-wrap items-center gap-x-1.5 ${
                          isSelected ? 'text-[#C9DAFB]' : 'text-slate-500'
                        }`}
                      >
                        <span className="font-sans">
                          {rec.schedule.courtMode === 'single_a'
                            ? '僅A場'
                            : 'AB雙場'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{rec.players.length} 人</span>
                        <span aria-hidden="true">·</span>
                        <span>{rec.schedule.metrics.totalMatches} 場</span>
                        {scoredCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-sans ${
                                isSelected ? 'text-ch-gold' : 'text-ch-teal-dark'
                              }`}
                            >
                              已記 {scoredCount} 場比分
                            </span>
                          </>
                        )}
                      </div>

                      {rec.note && (
                        <div
                          className={`text-[11px] truncate ${
                            isSelected ? 'text-[#A9C2F5]' : 'text-slate-400'
                          }`}
                        >
                          {rec.note}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Panel: Selected Record Detail Inspector */}
          {selectedRecord ? (
            <section className="min-w-0 space-y-4">
              {/* Summary Card */}
              <div className="tech-panel rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono-num">
                      <span>{selectedRecord.sessionDate}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {selectedRecord.schedule.metrics.startTime}–
                        {selectedRecord.schedule.metrics.endTime}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans">
                        儲存於{' '}
                        {new Date(selectedRecord.savedAt).toLocaleString('zh-TW', {
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <h2 className="text-base font-bold text-ch-navy">
                      {selectedRecord.title}
                    </h2>
                    {selectedRecord.note && (
                      <p className="text-xs text-slate-500">
                        備註：{selectedRecord.note}
                      </p>
                    )}
                  </div>

                  {/* Record Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onLoadRecord(selectedRecord)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-ch-teal hover:bg-ch-teal-dark rounded-lg transition-colors whitespace-nowrap"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>載入至主排程</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onCopyRecordLineText(selectedRecord)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-ch-border hover:bg-ch-well rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>複製文字</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onExportRecordCsv(selectedRecord)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-ch-border hover:bg-ch-well rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>匯出 CSV</span>
                    </button>

                    {confirmDeleteId === selectedRecord.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteRecord(selectedRecord.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
                        >
                          確認刪除
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 text-xs text-slate-500 hover:text-ch-navy"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedRecord.id)}
                        aria-label={`刪除 ${selectedRecord.title}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 border border-ch-border hover:border-red-200 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Compact Metrics Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#E8F0F4] text-xs">
                  <div>
                    <span className="text-slate-400 block">參賽人數 / 場地</span>
                    <span className="font-mono-num font-semibold text-ch-navy mt-0.5 block">
                      {selectedRecord.players.length} 人 ·{' '}
                      {selectedRecord.schedule.courtMode === 'single_a'
                        ? '僅開 A 場'
                        : 'A / B 雙場'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">總輪數 / 每人場數</span>
                    <span className="font-mono-num font-semibold text-ch-navy mt-0.5 block">
                      {selectedRecord.schedule.metrics.totalRounds} 輪 ·{' '}
                      {selectedRecord.schedule.metrics.minGames ===
                      selectedRecord.schedule.metrics.maxGames
                        ? `${selectedRecord.schedule.metrics.minGames}`
                        : `${selectedRecord.schedule.metrics.minGames}–${selectedRecord.schedule.metrics.maxGames}`}{' '}
                      場
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">對戰平均分差</span>
                    <span className="font-mono-num font-semibold text-ch-navy mt-0.5 block">
                      {selectedRecord.schedule.metrics.avgScoreDiff}（最大{' '}
                      {selectedRecord.schedule.metrics.maxScoreDiff}）
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">現場比分登記</span>
                    <span className="font-mono-num font-semibold text-ch-navy mt-0.5 block">
                      {countScoredMatches(selectedRecord)} /{' '}
                      {selectedRecord.schedule.metrics.totalMatches} 場
                    </span>
                  </div>
                </div>

                {/* Detail Sub-tabs & Player Focus */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E8F0F4]">
                  <div className="inline-flex p-1 bg-ch-well rounded-lg text-xs">
                    <button
                      type="button"
                      onClick={() => setDetailTab('rounds')}
                      className={`px-3 py-1 font-medium rounded-md transition-colors ${
                        detailTab === 'rounds'
                          ? 'bg-white text-ch-navy font-semibold shadow-xs'
                          : 'text-slate-600 hover:text-ch-navy'
                      }`}
                    >
                      對戰表與比分
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab('players')}
                      className={`px-3 py-1 font-medium rounded-md transition-colors ${
                        detailTab === 'players'
                          ? 'bg-white text-ch-navy font-semibold shadow-xs'
                          : 'text-slate-600 hover:text-ch-navy'
                      }`}
                    >
                      名單與場次統計
                    </button>
                  </div>

                  {detailTab === 'rounds' && (
                    <div className="flex items-center gap-2 text-xs">
                      <label
                        htmlFor="history-player-focus"
                        className="text-slate-500 whitespace-nowrap"
                      >
                        標示選手
                      </label>
                      <select
                        id="history-player-focus"
                        value={highlightedPlayerId ?? ''}
                        onChange={(e) =>
                          setHighlightedPlayerId(
                            e.target.value ? Number(e.target.value) : null
                          )
                        }
                        className="text-xs bg-[#F7FAFC] border border-ch-border rounded-lg px-2.5 py-1 text-ch-ink focus:outline-none focus:border-ch-teal"
                      >
                        <option value="">全部顯示</option>
                        {selectedRecord.players.map((p) => (
                          <option key={p.id} value={p.id}>
                            #{p.id} {p.name} ({p.score})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {/* Detail Content */}
              {detailTab === 'rounds' ? (
                <div className="tech-panel rounded-xl overflow-hidden divide-y divide-ch-border">
                  {selectedRecord.schedule.rounds.map((r) => {
                    const isRestFocused =
                      highlightedPlayerId !== null &&
                      r.restingIds.includes(highlightedPlayerId);

                    return (
                      <div
                        key={r.round}
                        className={`grid grid-cols-1 divide-y xl:divide-y-0 xl:divide-x divide-ch-border ${
                          selectedRecord.schedule.courtMode === 'single_a'
                            ? 'xl:grid-cols-[200px_1fr]'
                            : 'xl:grid-cols-[144px_1fr_1fr]'
                        }`}
                      >
                        <div
                          className={`p-4 flex xl:flex-col justify-between xl:justify-start gap-2 bg-[#F8FBFD] ${
                            isRestFocused ? 'bg-[#FEF7E2]' : ''
                          }`}
                        >
                          <div>
                            <div className="font-mono-num text-sm font-semibold text-ch-navy">
                              第 {String(r.round).padStart(2, '0')} 輪
                            </div>
                            <div className="font-mono-num text-xs text-ch-teal-dark font-medium">
                              {r.startTime}–{r.endTime}
                            </div>
                          </div>
                          <div className="text-xs text-slate-500">
                            <span className="text-slate-400 block mb-0.5">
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
                                    onClick={() =>
                                      setHighlightedPlayerId((prev) =>
                                        prev === rid ? null : rid
                                      )
                                    }
                                    className={`rounded px-1 -mx-1 transition-colors ${
                                      isSel
                                        ? 'bg-ch-gold text-ch-navy-deep font-semibold'
                                        : 'text-slate-600 hover:text-ch-navy'
                                    }`}
                                  >
                                    #{rp.id} {rp.name}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {renderArchivedMatch(r.courtA, 'A')}
                        {selectedRecord.schedule.courtMode === 'dual' &&
                          renderArchivedMatch(r.courtB, 'B')}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="tech-panel rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead className="bg-ch-navy-mid border-b border-ch-navy-mid text-xs font-semibold text-white">
                        <tr>
                          <th className="py-2.5 pl-5 pr-3 w-12">號</th>
                          <th className="py-2.5 px-3">選手姓名</th>
                          <th className="py-2.5 px-3 text-right">當時評分</th>
                          <th className="py-2.5 px-3 text-right">上場</th>
                          <th className="py-2.5 px-3 text-right">A / B 場</th>
                          <th className="py-2.5 px-3 text-right">不同隊友</th>
                          <th className="py-2.5 px-3 text-right">不同對手</th>
                          <th className="py-2.5 pl-3 pr-5 text-right">
                            已登記勝敗
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ch-border">
                        {selectedRecord.schedule.records.map((rec) => {
                          const wl = winLossMap.get(rec.player.id) ?? {
                            wins: 0,
                            losses: 0,
                            draws: 0,
                          };
                          const totalWL = wl.wins + wl.losses + wl.draws;
                          return (
                            <tr
                              key={rec.player.id}
                              className="hover:bg-[#F5F9FB]"
                            >
                              <td className="py-2.5 pl-5 pr-3 font-mono-num text-xs text-slate-400">
                                {String(rec.player.id).padStart(2, '0')}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-ch-ink">
                                {rec.player.name}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-num text-slate-600">
                                {rec.player.score}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-num text-ch-navy font-semibold">
                                {rec.gamesPlayed} 場
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-num text-xs text-slate-500">
                                {rec.courtACount} / {rec.courtBCount}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-num text-slate-600">
                                {rec.uniqueTeammatesCount} 人
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-num text-slate-600">
                                {rec.uniqueOpponentsCount} 人
                              </td>
                              <td className="py-2.5 pl-3 pr-5 text-right font-mono-num text-xs text-slate-600">
                                {totalWL > 0
                                  ? `${wl.wins}勝 ${wl.losses}敗${
                                      wl.draws > 0 ? ` ${wl.draws}和` : ''
                                    }`
                                  : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
