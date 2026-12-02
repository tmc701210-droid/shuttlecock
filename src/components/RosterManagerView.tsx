import { ChangeEvent, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CourtMode,
  DatabasePlayer,
  FixedPair,
  Player,
} from '../types/scheduler';
import {
  DEFAULT_SKILL_LEVEL,
  MAX_DATABASE_PLAYERS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  SKILL_LEVELS,
  normalizeSkillLevel,
  validateFixedPairs,
} from '../utils/scheduler';

interface RosterManagerViewProps {
  players: Player[];
  database: DatabasePlayer[];
  lastSavedAt: number | null;
  fixedPairs: FixedPair[];
  courtMode: CourtMode;
  validationError: string | null;
  onSaveDatabase: (nextDb: DatabasePlayer[], syncActiveScores: boolean) => void;
  onImportFromDatabase: (selectedMembers: DatabasePlayer[]) => void;
  onSyncActiveToDatabase: () => void;
  onResetDefaultDatabase: () => void;
  onAddFixedPair: (p1Id: number, p2Id: number) => void;
  onRemoveFixedPair: (pairId: string) => void;
}

export function RosterManagerView({
  players,
  database,
  lastSavedAt,
  fixedPairs,
  courtMode,
  validationError,
  onSaveDatabase,
  onImportFromDatabase,
  onSyncActiveToDatabase,
  onResetDefaultDatabase,
  onAddFixedPair,
  onRemoveFixedPair,
}: RosterManagerViewProps) {
  const [draftDb, setDraftDb] = useState<DatabasePlayer[]>(database);
  const [isDirty, setIsDirty] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showBatchImport, setShowBatchImport] = useState(false);
  const [batchText, setBatchText] = useState('');
  const [batchMode, setBatchMode] = useState<'append' | 'replace'>('append');
  const [batchError, setBatchError] = useState<string | null>(null);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [checkedDbIds, setCheckedDbIds] = useState<Set<string>>(() => {
    const activeIds = new Set(
      players.map((p) => p.dbId).filter((id): id is string => Boolean(id))
    );
    return new Set(database.filter((d) => activeIds.has(d.dbId)).map((d) => d.dbId));
  });

  const lockedIds = new Set<number>();
  fixedPairs.forEach((fp) => {
    lockedIds.add(fp.player1Id);
    lockedIds.add(fp.player2Id);
  });
  const availablePlayers = players.filter((p) => !lockedIds.has(p.id));
  const [selectedP1, setSelectedP1] = useState<string>('');
  const [selectedP2, setSelectedP2] = useState<string>('');
  const [pairError, setPairError] = useState<string | null>(null);

  const p1Id = selectedP1 ? Number(selectedP1) : availablePlayers[0]?.id ?? 0;
  const p2Options = availablePlayers.filter((p) => p.id !== p1Id);
  const p2Id =
    selectedP2 && Number(selectedP2) !== p1Id && !lockedIds.has(Number(selectedP2))
      ? Number(selectedP2)
      : p2Options[0]?.id ?? 0;

  const byId = new Map(players.map((p) => [p.id, p]));

  const updateDraft = (updater: (prev: DatabasePlayer[]) => DatabasePlayer[]) => {
    setDraftDb((prev) => updater(prev));
    setIsDirty(true);
  };

  const handleAddMember = () => {
    if (draftDb.length >= MAX_DATABASE_PLAYERS) return;
    const newMember: DatabasePlayer = {
      dbId: `db-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: `選手 ${draftDb.length + 1}`,
      score: DEFAULT_SKILL_LEVEL,
      note: '',
    };
    updateDraft((prev) => [...prev, newMember]);
  };

  const handleDeleteMember = (dbId: string) => {
    if (draftDb.length <= MIN_PLAYERS) return;
    updateDraft((prev) => prev.filter((m) => m.dbId !== dbId));
    setCheckedDbIds((prev) => {
      const next = new Set(prev);
      next.delete(dbId);
      return next;
    });
  };

  const handleBatchApply = () => {
    const lines = batchText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setBatchError('請至少輸入一行選手資料。');
      return;
    }

    const parsed: DatabasePlayer[] = lines.map((line, idx) => {
      const cleaned = line.replace(/^\d+[.)、\s]+/, '').trim();
      const match = cleaned.match(/^([^\s,，\t]+)[\s,，\t]+(\d+(?:\.\d+)?)(?:[\s,，\t]+(.+))?$/);
      if (match) {
        return {
          dbId: `db-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
          name: match[1].trim(),
          score: normalizeSkillLevel(parseFloat(match[2])),
          note: match[3]?.trim() ?? '',
        };
      }
      return {
        dbId: `db-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
        name: cleaned || `選手 ${idx + 1}`,
        score: DEFAULT_SKILL_LEVEL,
        note: '',
      };
    });

    if (batchMode === 'replace') {
      if (parsed.length < MIN_PLAYERS) {
        setBatchError(`覆蓋資料庫至少須保留 ${MIN_PLAYERS} 位選手。`);
        return;
      }
      if (parsed.length > MAX_DATABASE_PLAYERS) {
        setBatchError(`選手資料庫上限為 ${MAX_DATABASE_PLAYERS} 位。`);
        return;
      }
      updateDraft(() => parsed);
      setCheckedDbIds(new Set(parsed.slice(0, Math.min(12, parsed.length)).map((p) => p.dbId)));
    } else {
      const remainingCap = MAX_DATABASE_PLAYERS - draftDb.length;
      if (parsed.length > remainingCap) {
        setBatchError(
          `目前資料庫剩餘容量為 ${remainingCap} 位（上限 ${MAX_DATABASE_PLAYERS} 位），請減少匯入筆數或選擇覆蓋。`
        );
        return;
      }
      updateDraft((prev) => [...prev, ...parsed]);
    }

    setBatchError(null);
    setBatchText('');
    setShowBatchImport(false);
  };

  const handleSave = (syncActiveScores: boolean) => {
    const cleaned = draftDb.map((m, idx) => ({
      ...m,
      name: m.name.trim() || `選手 ${idx + 1}`,
      score: normalizeSkillLevel(m.score),
      note: (m.note ?? '').trim(),
    }));
    setDraftDb(cleaned);
    setIsDirty(false);
    onSaveDatabase(cleaned, syncActiveScores);
  };

  const handleImportSelectedToSchedule = () => {
    const selectedMembers = draftDb.filter((m) => checkedDbIds.has(m.dbId));
    if (selectedMembers.length < MIN_PLAYERS || selectedMembers.length > MAX_PLAYERS) {
      return;
    }
    if (isDirty) {
      handleSave(false);
    }
    onImportFromDatabase(selectedMembers);
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(draftDb, null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `雙打選手資料庫_${draftDb.length}人.json`;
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
        if (!Array.isArray(parsed) || parsed.length < MIN_PLAYERS) {
          setJsonError(`檔案格式錯誤，須為至少包含 ${MIN_PLAYERS} 位選手的 JSON 陣列。`);
          return;
        }
        const normalized: DatabasePlayer[] = parsed
          .slice(0, MAX_DATABASE_PLAYERS)
          .map((item, idx) => ({
            dbId:
              typeof item?.dbId === 'string' && item.dbId
                ? item.dbId
                : `db-imp-${Date.now()}-${idx}`,
            name:
              typeof item?.name === 'string' && item.name.trim()
                ? item.name.trim()
                : `選手 ${idx + 1}`,
            score: normalizeSkillLevel(item?.score),
            note: typeof item?.note === 'string' ? item.note : '',
          }));
        setJsonError(null);
        setDraftDb(normalized);
        setIsDirty(false);
        onSaveDatabase(normalized, false);
      } catch {
        setJsonError('無法解析 JSON 檔案，請確認格式是否正確。');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleAddFixed = () => {
    if (availablePlayers.length < 2 || !p1Id || !p2Id) return;
    const nextPairs: FixedPair[] = [
      ...fixedPairs,
      { id: `fp-${p1Id}-${p2Id}-${Date.now()}`, player1Id: p1Id, player2Id: p2Id },
    ];
    const check = validateFixedPairs(players, nextPairs, courtMode);
    if (!check.valid) {
      setPairError(check.error);
      return;
    }
    setPairError(null);
    onAddFixedPair(p1Id, p2Id);
    setSelectedP1('');
    setSelectedP2('');
  };

  const toggleCheck = (dbId: string) => {
    setCheckedDbIds((prev) => {
      const next = new Set(prev);
      if (next.has(dbId)) {
        next.delete(dbId);
      } else if (next.size < MAX_PLAYERS) {
        next.add(dbId);
      }
      return next;
    });
  };

  const filteredDb = draftDb.filter((m) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      m.name.toLowerCase().includes(q) ||
      (m.note && m.note.toLowerCase().includes(q))
    );
  });

  const avgScore =
    draftDb.length > 0
      ? Number(
          (draftDb.reduce((acc, p) => acc + p.score, 0) / draftDb.length).toFixed(1)
        )
      : 0;
  const checkedCount = checkedDbIds.size;
  const canImportChecked =
    checkedCount >= MIN_PLAYERS && checkedCount <= MAX_PLAYERS;

  const lastSavedText = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString('zh-TW', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-ch-navy">選手資料庫與名單管理</h1>
          <p className="mt-1 text-sm text-slate-500">
            可建立並儲存最多 {MAX_DATABASE_PLAYERS} 位常駐球友資料作為選手資料庫；於左側排程區可直接拉選或批次勾選 {MIN_PLAYERS}–{MAX_PLAYERS} 人匯入開打。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBatchImport((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-ch-border hover:bg-ch-well rounded-lg transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>批次貼上</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-ch-border hover:bg-ch-well rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>匯出 JSON</span>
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
            onClick={() => {
              onResetDefaultDatabase();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-ch-border hover:bg-ch-well rounded-lg transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>重設預設</span>
          </button>

          <button
            type="button"
            onClick={() => handleSave(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-ch-teal hover:bg-ch-teal-dark rounded-lg transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isDirty ? '儲存資料庫變更' : '儲存選手資料庫'}</span>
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

      {/* Optional Batch Paste Drawer */}
      {showBatchImport && (
        <div className="tech-panel rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ch-navy">批次貼上選手資料</h2>
            <div className="flex items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="batchMode"
                  checked={batchMode === 'append'}
                  onChange={() => setBatchMode('append')}
                  className="text-ch-teal focus:ring-ch-teal"
                />
                <span>附加至現有資料庫</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="batchMode"
                  checked={batchMode === 'replace'}
                  onChange={() => setBatchMode('replace')}
                  className="text-ch-teal focus:ring-ch-teal"
                />
                <span>覆蓋全部資料庫</span>
              </label>
            </div>
          </div>
          <p className="text-xs text-slate-500">
            每行一位，格式：姓名 等級(1–18) [選填備註]（例如：0任鴻 8 左手），資料庫最多支援 {MAX_DATABASE_PLAYERS} 人。
          </p>
          <textarea
            rows={6}
            value={batchText}
            onChange={(e) => {
              setBatchText(e.target.value);
              setBatchError(null);
            }}
            placeholder={'0任鴻 8\n蔡0哲 8 左手\n王朝 10 週三班'}
            className="w-full text-sm font-mono-num bg-[#F7FAFC] border border-ch-border rounded-lg p-3 focus:outline-none focus:border-ch-teal focus:bg-white"
          />
          {batchError && (
            <p className="text-xs text-red-700 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{batchError}</span>
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBatchImport(false)}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-ch-navy"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleBatchApply}
              className="px-4 py-1.5 text-xs font-medium text-white bg-ch-navy hover:bg-ch-navy-deep rounded-lg transition-colors"
            >
              寫入草稿
            </button>
          </div>
        </div>
      )}

      {/* 2-Column Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start">
        {/* Player Database Table */}
        <section className="tech-panel rounded-xl overflow-hidden">
          {/* Toolbar */}
          <div className="px-5 py-3.5 border-b border-ch-border flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500">
              <span className="text-sm font-semibold text-ch-navy">
                選手資料庫（{draftDb.length} / {MAX_DATABASE_PLAYERS} 人）
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">平均 {avgScore} 級</span>
              {isDirty ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-ch-gold-ink font-semibold">尚未儲存</span>
                </>
              ) : lastSavedText ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">已儲存 {lastSavedText}</span>
                </>
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜尋姓名或備註..."
                  className="pl-8 pr-2.5 py-1.5 text-xs bg-[#F7FAFC] border border-ch-border rounded-lg focus:outline-none focus:border-ch-teal focus:bg-white w-40"
                />
              </div>

              <button
                type="button"
                onClick={handleAddMember}
                disabled={draftDb.length >= MAX_DATABASE_PLAYERS}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ch-teal-dark bg-ch-teal-soft border border-ch-teal-border hover:bg-[#D8EDF2] disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>新增選手</span>
              </button>
            </div>
          </div>

          {/* Batch Check-to-Schedule Action Strip */}
          <div className="px-5 py-2.5 border-b border-ch-border bg-[#F5F9FB] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-3">
              <span className="text-slate-600">
                勾選本次出賽：
                <strong
                  className={`font-mono-num ml-1 ${
                    canImportChecked ? 'text-ch-teal-dark' : 'text-ch-gold-ink'
                  }`}
                >
                  {checkedCount}
                </strong>{' '}
                / {MIN_PLAYERS}–{MAX_PLAYERS} 人
              </span>
              <button
                type="button"
                onClick={() => setCheckedDbIds(new Set())}
                className="text-slate-500 hover:text-ch-navy underline-offset-2 hover:underline"
              >
                清空勾選
              </button>
            </div>

            <button
              type="button"
              disabled={!canImportChecked}
              onClick={handleImportSelectedToSchedule}
              className="px-3 py-1.5 text-xs font-medium text-white bg-ch-navy hover:bg-ch-navy-deep disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
            >
              將勾選名單匯入本次排程
            </button>
          </div>

          <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
            <table className="w-full min-w-[540px] text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-ch-navy-mid border-b border-ch-navy-mid">
                <tr className="text-xs font-semibold text-white">
                  <th className="py-2.5 pl-3 pr-1.5 sm:pl-5 sm:pr-2 w-11 sm:w-12 whitespace-nowrap">
                    上場
                  </th>
                  <th className="py-2.5 px-1.5 sm:px-2 w-10 sm:w-12 whitespace-nowrap">
                    序號
                  </th>
                  <th className="py-2.5 px-2 sm:px-3 min-w-[168px] sm:min-w-[210px] whitespace-nowrap">
                    姓名
                  </th>
                  <th className="py-2.5 px-2 sm:px-3 w-24 sm:w-28 whitespace-nowrap">
                    預設評分
                  </th>
                  <th className="py-2.5 px-2 sm:px-3 min-w-[152px] whitespace-nowrap">
                    備註（選填）
                  </th>
                  <th className="py-2.5 pl-1.5 pr-3 sm:pl-2 sm:pr-5 w-12 sm:w-14 text-right whitespace-nowrap">
                    刪除
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ch-border text-sm">
                {filteredDb.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
                      找不到符合「{searchQuery}」的資料庫選手。
                    </td>
                  </tr>
                ) : (
                  filteredDb.map((member, idx) => {
                    const isChecked = checkedDbIds.has(member.dbId);
                    const checkDisabled = !isChecked && checkedCount >= MAX_PLAYERS;

                    return (
                      <tr
                        key={member.dbId}
                        className={`transition-colors ${
                          isChecked ? 'bg-ch-teal-soft/45' : 'hover:bg-[#F5F9FB]'
                        }`}
                      >
                        <td className="py-2 pl-3 pr-1.5 sm:pl-5 sm:pr-2">
                          <input
                            type="checkbox"
                            aria-label={`勾選 ${member.name} 加入本次排程`}
                            checked={isChecked}
                            disabled={checkDisabled}
                            onChange={() => toggleCheck(member.dbId)}
                            className="h-4 w-4 rounded border-ch-border accent-ch-teal disabled:opacity-40"
                          />
                        </td>
                        <td className="py-2 px-1.5 sm:px-2 font-mono-num text-xs text-slate-400 whitespace-nowrap">
                          {String(idx + 1).padStart(2, '0')}
                        </td>
                        <td className="py-2 px-2 sm:px-3">
                          <input
                            type="text"
                            value={member.name}
                            aria-label={`資料庫第 ${idx + 1} 位姓名`}
                            onChange={(e) =>
                              updateDraft((prev) =>
                                prev.map((item) =>
                                  item.dbId === member.dbId
                                    ? { ...item, name: e.target.value }
                                    : item
                                )
                              )
                            }
                            className="w-full min-w-[152px] sm:min-w-[190px] max-w-[260px] text-sm font-medium text-ch-ink bg-white border border-ch-border hover:border-ch-teal-border focus:border-ch-teal focus:ring-2 focus:ring-ch-teal/15 rounded-md px-3 py-1.5 focus:outline-none transition-colors"
                          />
                        </td>
                        <td className="py-2 px-2 sm:px-3">
                          <select
                            value={normalizeSkillLevel(member.score)}
                            aria-label={`${member.name} 預設評分（1–18 級）`}
                            onChange={(e) => {
                              const parsed = parseInt(e.target.value, 10);
                              if (!Number.isNaN(parsed)) {
                                updateDraft((prev) =>
                                  prev.map((item) =>
                                    item.dbId === member.dbId
                                      ? { ...item, score: normalizeSkillLevel(parsed) }
                                      : item
                                  )
                                );
                              }
                            }}
                            className="w-[84px] sm:w-[94px] font-mono-num text-sm font-medium text-ch-ink bg-white border border-ch-border hover:border-ch-teal-border focus:border-ch-teal focus:ring-2 focus:ring-ch-teal/15 rounded-md px-2.5 py-1.5 focus:outline-none transition-colors cursor-pointer"
                          >
                            {SKILL_LEVELS.map((lvl) => (
                              <option key={lvl} value={lvl}>
                                {lvl} 級
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2 sm:px-3">
                          <input
                            type="text"
                            value={member.note ?? ''}
                            placeholder="例如：左手、週三班"
                            aria-label={`${member.name} 備註`}
                            onChange={(e) =>
                              updateDraft((prev) =>
                                prev.map((item) =>
                                  item.dbId === member.dbId
                                    ? { ...item, note: e.target.value }
                                    : item
                                )
                              )
                            }
                            className="w-full min-w-[136px] max-w-[220px] text-xs text-slate-700 bg-transparent border border-transparent hover:border-ch-border focus:border-ch-teal focus:bg-white rounded-md px-2.5 py-1.5 focus:outline-none transition-colors placeholder:text-slate-300"
                          />
                        </td>
                        <td className="py-2 pl-1.5 pr-3 sm:pl-2 sm:pr-5 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteMember(member.dbId)}
                            disabled={draftDb.length <= MIN_PLAYERS}
                            aria-label={`從資料庫刪除 ${member.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 disabled:cursor-not-allowed rounded-md transition-colors"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right Column: Active Session Overview & Fixed Pairs */}
        <div className="space-y-5">
          {/* Active Roster Sync Card */}
          <section className="tech-panel rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ch-navy">
                目前上場名單（{players.length} 人）
              </h2>
              <button
                type="button"
                onClick={onSyncActiveToDatabase}
                className="inline-flex items-center gap-1 text-xs font-medium text-ch-teal-dark hover:text-ch-navy underline-offset-2 hover:underline"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                <span>寫回資料庫</span>
              </button>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              若您剛剛在排程側邊欄新增了臨時球友或調整名單，可點擊「寫回資料庫」一鍵存檔備用。
            </p>
            <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-xs text-slate-700 pt-2 border-t border-[#E8F0F4]">
              {players.map((p) => (
                <span key={p.id} className="whitespace-nowrap">
                  <span className="font-mono-num text-slate-400">#{p.id}</span>{' '}
                  {p.name}
                  <span className="font-mono-num text-slate-500">({p.score})</span>
                </span>
              ))}
            </div>
          </section>

          {/* Fixed Pairs Management Panel */}
          <section className="tech-panel rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-ch-navy">本次固定搭檔設定</h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                鎖定後的兩人將全程同隊上場與同步輪休，其餘選手自動依評分均衡與隊友不重複原則分組。
              </p>
            </div>

            {fixedPairs.length === 0 ? (
              <div className="py-4 text-center text-xs text-slate-400 border-y border-[#E8F0F4]">
                尚未設定固定組合
              </div>
            ) : (
              <ul className="divide-y divide-ch-border border-y border-ch-border">
                {fixedPairs.map((fp) => {
                  const p1 = byId.get(fp.player1Id);
                  const p2 = byId.get(fp.player2Id);
                  if (!p1 || !p2) return null;
                  return (
                    <li
                      key={fp.id}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-ch-ink truncate flex items-center gap-1">
                          <Lock className="w-3 h-3 text-ch-gold-ink shrink-0" aria-hidden="true" />
                          <span className="font-mono-num text-slate-400">#{p1.id}</span>
                          <span>{p1.name}</span>
                          <span className="text-slate-400">+</span>
                          <span className="font-mono-num text-slate-400">#{p2.id}</span>
                          <span>{p2.name}</span>
                        </div>
                        <div className="mt-0.5 text-xs font-mono-num text-slate-500 pl-4">
                          合分 {Number((p1.score + p2.score).toFixed(1))}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPairError(null);
                          onRemoveFixedPair(fp.id);
                        }}
                        aria-label={`解除 ${p1.name} 與 ${p2.name} 的固定組合`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {availablePlayers.length >= 2 && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="固定組合第一位選手"
                    value={p1Id}
                    onChange={(e) => {
                      setSelectedP1(e.target.value);
                      setPairError(null);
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
                    aria-label="固定組合第二位選手"
                    value={p2Id}
                    onChange={(e) => {
                      setSelectedP2(e.target.value);
                      setPairError(null);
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
                  onClick={handleAddFixed}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 text-xs font-medium text-ch-navy bg-ch-well hover:bg-[#DDE9F0] rounded-lg transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>鎖定此固定組合</span>
                </button>
              </div>
            )}

            {(pairError || validationError) && (
              <div
                role="alert"
                className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{pairError || validationError}</span>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
