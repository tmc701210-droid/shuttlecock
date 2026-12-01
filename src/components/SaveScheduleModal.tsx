import { useState } from 'react';
import { Save, X } from 'lucide-react';
import { SavedScheduleRecord, ScheduleResult } from '../types/scheduler';

interface SaveScheduleModalProps {
  isOpen: boolean;
  playerCount: number;
  schedule: ScheduleResult;
  linkedRecord: SavedScheduleRecord | null;
  onClose: () => void;
  onSave: (payload: {
    title: string;
    sessionDate: string;
    note: string;
    overwriteId?: string;
  }) => void;
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function SaveScheduleModal({
  isOpen,
  playerCount,
  schedule,
  linkedRecord,
  onClose,
  onSave,
}: SaveScheduleModalProps) {
  const today = getTodayDateString();
  const modeText = schedule.courtMode === 'single_a' ? '僅A場' : 'AB雙場';
  const defaultTitle =
    linkedRecord?.title ??
    `${today.replace(/-/g, '/')} ${schedule.metrics.startTime} 羽球團（${playerCount}人·${modeText}）`;

  const [sessionDate, setSessionDate] = useState(
    linkedRecord?.sessionDate ?? today
  );
  const [title, setTitle] = useState(defaultTitle);
  const [note, setNote] = useState(linkedRecord?.note ?? '');
  const [saveMode, setSaveMode] = useState<'new' | 'overwrite'>(
    linkedRecord ? 'overwrite' : 'new'
  );

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim() || defaultTitle;
    onSave({
      title: trimmedTitle,
      sessionDate: sessionDate || today,
      note: note.trim(),
      overwriteId:
        saveMode === 'overwrite' && linkedRecord ? linkedRecord.id : undefined,
    });
    onClose();
  };

  const completedCount = schedule.rounds.reduce((acc, r) => {
    let c = r.courtA.completed || (r.courtA.score1 && r.courtA.score2) ? 1 : 0;
    if (r.courtB && (r.courtB.completed || (r.courtB.score1 && r.courtB.score2))) {
      c += 1;
    }
    return acc + c;
  }, 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-schedule-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-ch-navy-deep/45 backdrop-blur-[2px] p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-ch-border rounded-xl w-full max-w-md overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-ch-border flex items-center justify-between gap-3">
          <div>
            <h2
              id="save-schedule-title"
              className="text-sm font-semibold text-ch-navy"
            >
              儲存本次排程紀錄
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              將目前名單、對戰組合與現場比分完整封存，方便日後至「歷史紀錄」查詢。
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

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Snapshot metadata strip */}
          <div className="rounded-lg bg-[#F4F9FB] border border-ch-teal-border/80 px-3.5 py-2.5 text-xs text-slate-600 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono-num">
            <span className="font-sans font-semibold text-ch-navy">
              {playerCount} 人 · {modeText}
            </span>
            <span aria-hidden="true" className="text-ch-border">
              ·
            </span>
            <span>
              {schedule.metrics.startTime}–{schedule.metrics.endTime}
            </span>
            <span aria-hidden="true" className="text-ch-border">
              ·
            </span>
            <span>
              {schedule.metrics.totalRounds} 輪 / {schedule.metrics.totalMatches} 場
            </span>
            {completedCount > 0 && (
              <>
                <span aria-hidden="true" className="text-ch-border">
                  ·
                </span>
                <span className="text-ch-teal-dark font-sans font-medium">
                  含 {completedCount} 場比分
                </span>
              </>
            )}
          </div>

          {linkedRecord && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-ch-well rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setSaveMode('overwrite')}
                className={`py-1.5 font-medium rounded-md transition-colors ${
                  saveMode === 'overwrite'
                    ? 'bg-white text-ch-navy font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-ch-navy'
                }`}
              >
                更新原紀錄
              </button>
              <button
                type="button"
                onClick={() => setSaveMode('new')}
                className={`py-1.5 font-medium rounded-md transition-colors ${
                  saveMode === 'new'
                    ? 'bg-white text-ch-navy font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-ch-navy'
                }`}
              >
                另存為新紀錄
              </button>
            </div>
          )}

          <div className="space-y-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-700 block mb-1">
                打球日期
              </span>
              <input
                type="date"
                required
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                className="w-full text-sm font-mono-num bg-[#F7FAFC] border border-ch-border focus:border-ch-teal focus:bg-white rounded-lg px-3 py-2 text-ch-ink focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700 block mb-1">
                場次名稱
              </span>
              <input
                type="text"
                required
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：週三晚場千翔羽球團"
                className="w-full text-sm bg-[#F7FAFC] border border-ch-border focus:border-ch-teal focus:bg-white rounded-lg px-3 py-2 text-ch-ink focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700 block mb-1">
                備註（選填）
              </span>
              <input
                type="text"
                maxLength={120}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="例如：3、4 號場地、新球 2 桶"
                className="w-full text-sm bg-[#F7FAFC] border border-ch-border focus:border-ch-teal focus:bg-white rounded-lg px-3 py-2 text-ch-ink focus:outline-none placeholder:text-slate-400"
              />
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-ch-border bg-[#F5F9FB] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-ch-navy"
          >
            取消
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-ch-teal hover:bg-ch-teal-dark rounded-lg transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {saveMode === 'overwrite' && linkedRecord ? '更新存檔' : '儲存排程'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
