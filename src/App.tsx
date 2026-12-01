import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Link2 } from 'lucide-react';
import {
  ActiveTab,
  DatabasePlayer,
  FixedPair,
  Match,
  Player,
  SavedScheduleRecord,
  ScheduleConfig,
  ScheduleResult,
} from './types/scheduler';
import {
  DEFAULT_CONFIG,
  DEFAULT_ROSTER_POOL,
  MAX_DATABASE_PLAYERS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  buildScheduleCsv,
  createDefaultDatabasePlayers,
  createDefaultFixedPairs,
  createDefaultPlayers,
  formatScheduleForLine,
  generateSchedule,
  isUntouchedLegacySample,
  validateFixedPairs,
} from './utils/scheduler';
import {
  buildReadOnlyShareUrl,
  copyTextReliably,
  readShareStateFromLocation,
} from './utils/shareLink';
import { TopBar } from './components/TopBar';
import { RosterSidebar } from './components/RosterSidebar';
import { ScheduleBoard } from './components/ScheduleBoard';
import { PlayerRecordsView } from './components/PlayerRecordsView';
import { PairwiseMatrixView } from './components/PairwiseMatrixView';
import { RosterManagerView } from './components/RosterManagerView';
import { DatabaseImportModal } from './components/DatabaseImportModal';
import { SaveScheduleModal } from './components/SaveScheduleModal';
import { ScheduleHistoryView } from './components/ScheduleHistoryView';

const STORAGE_KEY = 'doubles_scheduler_state_v1';
const DB_STORAGE_KEY = 'doubles_player_database_v1';
const HISTORY_STORAGE_KEY = 'doubles_schedule_history_v1';
const MAX_SAVED_SCHEDULES = 100;

interface SavedState {
  players: Player[];
  fixedPairs: FixedPair[];
  config: ScheduleConfig;
}

interface SavedDatabasePayload {
  members: DatabasePlayer[];
  savedAt: number;
}

interface InitialAppData extends SavedState {
  database: DatabasePlayer[];
  lastSavedAt: number | null;
}

function persistDatabase(members: DatabasePlayer[], savedAt: number) {
  try {
    const payload: SavedDatabasePayload = { members, savedAt };
    window.localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function loadSavedHistory(): SavedScheduleRecord[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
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
      )
      .slice(0, MAX_SAVED_SCHEDULES);
  } catch {
    return [];
  }
}

function persistHistory(records: SavedScheduleRecord[]) {
  try {
    window.localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(records.slice(0, MAX_SAVED_SCHEDULES))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function loadInitialData(): InitialAppData {
  let database: DatabasePlayer[] = createDefaultDatabasePlayers();
  let lastSavedAt: number | null = null;
  let hasStoredDb = false;

  try {
    const rawDb = window.localStorage.getItem(DB_STORAGE_KEY);
    if (rawDb) {
      const parsedDb = JSON.parse(rawDb) as Partial<SavedDatabasePayload>;
      if (
        Array.isArray(parsedDb.members) &&
        parsedDb.members.length >= MIN_PLAYERS &&
        parsedDb.members.length <= MAX_DATABASE_PLAYERS
      ) {
        const candidateDb = parsedDb.members.map((m, idx) => ({
          dbId:
            typeof m.dbId === 'string' && m.dbId.trim()
              ? m.dbId
              : `db-loaded-${idx + 1}`,
          name:
            typeof m.name === 'string' && m.name.trim()
              ? m.name.trim()
              : `選手 ${idx + 1}`,
          score:
            typeof m.score === 'number' && Number.isFinite(m.score)
              ? m.score
              : 75,
          note: typeof m.note === 'string' ? m.note : '',
        }));
        if (!isUntouchedLegacySample(candidateDb.map((m) => m.name))) {
          database = candidateDb;
          lastSavedAt =
            typeof parsedDb.savedAt === 'number' ? parsedDb.savedAt : null;
          hasStoredDb = true;
        }
      }
    }
  } catch {
    // Fallback to default database
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedState>;
      const rawNames = Array.isArray(parsed.players)
        ? parsed.players.map((p) => (typeof p?.name === 'string' ? p.name : ''))
        : [];
      if (
        Array.isArray(parsed.players) &&
        parsed.players.length >= MIN_PLAYERS &&
        parsed.players.length <= MAX_PLAYERS &&
        !isUntouchedLegacySample(rawNames) &&
        Array.isArray(parsed.fixedPairs) &&
        parsed.config
      ) {
        const dbById = new Map(database.map((d) => [d.dbId, d]));
        const usedMatchedDbIds = new Set<string>();

        const validPlayers: Player[] = parsed.players.map((p, idx) => {
          const name =
            typeof p.name === 'string' && p.name.trim()
              ? p.name.trim()
              : `選手 ${idx + 1}`;
          const score =
            typeof p.score === 'number' && Number.isFinite(p.score)
              ? p.score
              : 75;

          let dbId: string | undefined =
            typeof p.dbId === 'string' && dbById.has(p.dbId) ? p.dbId : undefined;

          if (!dbId) {
            const matchedByName = database.find(
              (d) => d.name === name && !usedMatchedDbIds.has(d.dbId)
            );
            if (matchedByName) {
              dbId = matchedByName.dbId;
            } else if (!hasStoredDb && database.length < MAX_DATABASE_PLAYERS) {
              const migratedId = `db-mig-${idx + 1}`;
              const newEntry: DatabasePlayer = {
                dbId: migratedId,
                name,
                score,
                note: '',
              };
              database = [...database, newEntry];
              dbById.set(migratedId, newEntry);
              dbId = migratedId;
            }
          }

          if (dbId) usedMatchedDbIds.add(dbId);

          return {
            id: idx + 1,
            name,
            score,
            dbId,
          };
        });

        const idSet = new Set(validPlayers.map((p) => p.id));
        const validPairs = parsed.fixedPairs.filter(
          (fp) => idSet.has(fp.player1Id) && idSet.has(fp.player2Id)
        );
        const rawCfg = parsed.config as Partial<ScheduleConfig>;
        const nextConfig: ScheduleConfig = {
          courtMode: rawCfg.courtMode === 'single_a' ? 'single_a' : 'dual',
          startTime:
            typeof rawCfg.startTime === 'string' &&
            /^\d{2}:\d{2}$/.test(rawCfg.startTime)
              ? rawCfg.startTime
              : DEFAULT_CONFIG.startTime,
          durationMinutes:
            typeof rawCfg.durationMinutes === 'number' &&
            Number.isFinite(rawCfg.durationMinutes) &&
            rawCfg.durationMinutes >= 20
              ? rawCfg.durationMinutes
              : DEFAULT_CONFIG.durationMinutes,
          matchMinutes:
            typeof rawCfg.matchMinutes === 'number' &&
            Number.isFinite(rawCfg.matchMinutes) &&
            rawCfg.matchMinutes >= 5 &&
            rawCfg.matchMinutes <= 60
              ? rawCfg.matchMinutes
              : DEFAULT_CONFIG.matchMinutes,
          priority:
            rawCfg.priority === 'score_first' ||
            rawCfg.priority === 'diversity_first'
              ? rawCfg.priority
              : 'balanced',
        };
        if (validPlayers.length < 8 && nextConfig.courtMode === 'dual') {
          nextConfig.courtMode = 'single_a';
        }
        const check = validateFixedPairs(
          validPlayers,
          validPairs,
          nextConfig.courtMode
        );
        return {
          players: validPlayers,
          fixedPairs: check.valid ? validPairs : [],
          config: nextConfig,
          database,
          lastSavedAt,
        };
      }
    }
  } catch {
    // Fallback to defaults if localStorage is unavailable or corrupted
  }

  return {
    players: createDefaultPlayers(),
    fixedPairs: createDefaultFixedPairs(),
    config: DEFAULT_CONFIG,
    database,
    lastSavedAt,
  };
}

export default function App() {
  const shareResult = useMemo(() => readShareStateFromLocation(), []);
  const isReadOnly = shareResult.status === 'ok';
  const sharedData = shareResult.status === 'ok' ? shareResult.data : null;
  const [shareDecodeError, setShareDecodeError] = useState<string | null>(
    shareResult.status === 'error' ? shareResult.message : null
  );

  const initial = useMemo(() => loadInitialData(), []);

  const [players, setPlayers] = useState<Player[]>(
    sharedData ? sharedData.players : initial.players
  );
  const [database, setDatabase] = useState<DatabasePlayer[]>(initial.database);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(
    initial.lastSavedAt
  );
  const [dbVersion, setDbVersion] = useState(0);
  const [fixedPairs, setFixedPairs] = useState<FixedPair[]>(
    sharedData ? sharedData.fixedPairs : initial.fixedPairs
  );
  const [config, setConfig] = useState<ScheduleConfig>(
    sharedData ? sharedData.config : initial.config
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('schedule');
  const [isDbImportModalOpen, setIsDbImportModalOpen] = useState(false);
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [savedSchedules, setSavedSchedules] = useState<SavedScheduleRecord[]>(
    () => (isReadOnly ? [] : loadSavedHistory())
  );
  const [activeRecordId, setActiveRecordId] = useState<string | null>(null);
  const [expandedRecordPlayerId, setExpandedRecordPlayerId] = useState<
    number | null
  >(null);
  const [hasPendingScoreChanges, setHasPendingScoreChanges] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [schedule, setSchedule] = useState<ScheduleResult>(() =>
    sharedData
      ? sharedData.schedule
      : generateSchedule(initial.players, initial.fixedPairs, initial.config, 20261130)
  );

  const linkedRecord = useMemo(
    () =>
      !isReadOnly && activeRecordId
        ? savedSchedules.find((r) => r.id === activeRecordId) ?? null
        : null,
    [isReadOnly, activeRecordId, savedSchedules]
  );

  const validation = useMemo(
    () => validateFixedPairs(players, fixedPairs, config.courtMode),
    [players, fixedPairs, config.courtMode]
  );

  // Persist active roster, fixed pairs, and config cleanly in localStorage (disabled in read-only mode)
  useEffect(() => {
    if (isReadOnly) return;
    try {
      const payload: SavedState = { players, fixedPairs, config };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [isReadOnly, players, fixedPairs, config]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const handleSelectTab = (tab: ActiveTab) => {
    if (isReadOnly && (tab === 'roster' || tab === 'history')) {
      setActiveTab('schedule');
      return;
    }
    setActiveTab(tab);
  };

  const runScheduler = (
    nextPlayers: Player[],
    nextPairs: FixedPair[],
    nextConfig: ScheduleConfig,
    notify?: string
  ) => {
    if (isReadOnly) return;
    const check = validateFixedPairs(nextPlayers, nextPairs, nextConfig.courtMode);
    if (!check.valid) return;
    const nextResult = generateSchedule(nextPlayers, nextPairs, nextConfig);
    setSchedule(nextResult);
    setActiveRecordId(null);
    setHasPendingScoreChanges(false);
    if (notify) showToast(notify);
  };

  const handleRegenerate = () => {
    if (isReadOnly) return;
    runScheduler(players, fixedPairs, config, '已依目前設定重新隨機產生最佳化賽程');
  };

  const handleCopyShareLink = async () => {
    if (!validation.valid) return;
    try {
      const shareUrl = buildReadOnlyShareUrl({
        players,
        fixedPairs,
        config,
        schedule,
        title: linkedRecord?.title ?? sharedData?.title,
        sessionDate: linkedRecord?.sessionDate ?? sharedData?.sessionDate,
      });
      const ok = await copyTextReliably(shareUrl);
      if (ok) {
        showToast('已複製唯讀分享連結');
      } else {
        showToast('瀏覽器限制自動複製，請確認剪貼簿權限後再試');
      }
    } catch {
      showToast('產生唯讀分享連結時發生錯誤，請稍後再試');
    }
  };

  const handleChangePlayerCount = (targetCount: number) => {
    if (isReadOnly) return;
    const clamped = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, targetCount));
    if (clamped === players.length) return;

    let nextPlayers: Player[];
    if (clamped > players.length) {
      nextPlayers = [...players];
      const usedDbIds = new Set(
        nextPlayers.map((p) => p.dbId).filter((id): id is string => Boolean(id))
      );
      const unusedFromDb = database.filter((m) => !usedDbIds.has(m.dbId));
      let dbCursor = 0;

      for (let i = players.length; i < clamped; i++) {
        const dbPick = unusedFromDb[dbCursor];
        if (dbPick) {
          dbCursor += 1;
          nextPlayers.push({
            id: i + 1,
            name: dbPick.name,
            score: dbPick.score,
            dbId: dbPick.dbId,
          });
        } else {
          const template = DEFAULT_ROSTER_POOL[i] ?? {
            name: `選手 ${i + 1}`,
            score: 75,
          };
          nextPlayers.push({
            id: i + 1,
            name: template.name,
            score: template.score,
          });
        }
      }
    } else {
      nextPlayers = players.slice(0, clamped);
    }

    const idSet = new Set(nextPlayers.map((p) => p.id));
    let nextPairs = fixedPairs.filter(
      (fp) => idSet.has(fp.player1Id) && idSet.has(fp.player2Id)
    );
    // If removing players leaves exactly 1 solo player, drop last fixed pair to keep schedule valid
    if (nextPlayers.length - nextPairs.length * 2 === 1 && nextPairs.length > 0) {
      nextPairs = nextPairs.slice(0, -1);
    }

    const switchedToSingle = nextPlayers.length < 8 && config.courtMode === 'dual';
    const nextConfig: ScheduleConfig = switchedToSingle
      ? { ...config, courtMode: 'single_a' }
      : config;

    setPlayers(nextPlayers);
    setFixedPairs(nextPairs);
    if (switchedToSingle) setConfig(nextConfig);
    runScheduler(
      nextPlayers,
      nextPairs,
      nextConfig,
      switchedToSingle ? '7 人場次已自動切換為「僅開 A 場」排程' : undefined
    );
  };

  const handleUpdatePlayer = (
    id: number,
    patch: Partial<Pick<Player, 'name' | 'score' | 'dbId'>>
  ) => {
    if (isReadOnly) return;
    setPlayers((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch } : p))
    );
    if (patch.score !== undefined) {
      setHasPendingScoreChanges(true);
    }
  };

  const handleSelectPlayerFromDb = (slotId: number, member: DatabasePlayer) => {
    if (isReadOnly) return;
    setPlayers((prev) =>
      prev.map((p) =>
        p.id === slotId
          ? { ...p, name: member.name, score: member.score, dbId: member.dbId }
          : p
      )
    );
    setHasPendingScoreChanges(true);
  };

  const handleSaveDatabase = (
    nextDb: DatabasePlayer[],
    syncActiveScores: boolean
  ) => {
    const savedAt = Date.now();
    setDatabase(nextDb);
    setLastSavedAt(savedAt);
    persistDatabase(nextDb, savedAt);

    if (syncActiveScores) {
      const dbById = new Map(nextDb.map((d) => [d.dbId, d]));
      let scoreChanged = false;
      const syncedPlayers = players.map((p) => {
        if (!p.dbId) return p;
        const matched = dbById.get(p.dbId);
        if (!matched) return { ...p, dbId: undefined };
        if (matched.score !== p.score) scoreChanged = true;
        return { ...p, name: matched.name, score: matched.score };
      });
      setPlayers(syncedPlayers);
      if (scoreChanged) {
        runScheduler(
          syncedPlayers,
          fixedPairs,
          config,
          `已儲存 ${nextDb.length} 位選手至資料庫，並同步更新本次賽程`
        );
        return;
      }
    }

    showToast(`已儲存 ${nextDb.length} 位選手至資料庫`);
  };

  const handleImportFromDatabase = (selectedMembers: DatabasePlayer[]) => {
    const trimmed = selectedMembers.slice(0, MAX_PLAYERS);
    if (trimmed.length < MIN_PLAYERS) return;

    // Map old slot ID -> dbId so we can preserve valid fixed pairs when re-importing
    const oldSlotToDbId = new Map(
      players
        .filter((p) => Boolean(p.dbId))
        .map((p) => [p.id, p.dbId as string])
    );

    const nextPlayers: Player[] = trimmed.map((member, idx) => ({
      id: idx + 1,
      name: member.name,
      score: member.score,
      dbId: member.dbId,
    }));

    const newDbIdToSlot = new Map(
      nextPlayers.map((p) => [p.dbId as string, p.id])
    );

    let nextPairs: FixedPair[] = [];
    for (const fp of fixedPairs) {
      const db1 = oldSlotToDbId.get(fp.player1Id);
      const db2 = oldSlotToDbId.get(fp.player2Id);
      const new1 = db1 ? newDbIdToSlot.get(db1) : undefined;
      const new2 = db2 ? newDbIdToSlot.get(db2) : undefined;
      if (new1 && new2 && new1 !== new2) {
        nextPairs.push({ ...fp, player1Id: new1, player2Id: new2 });
      }
    }

    if (nextPlayers.length - nextPairs.length * 2 === 1 && nextPairs.length > 0) {
      nextPairs = nextPairs.slice(0, -1);
    }

    const switchedToSingle = nextPlayers.length < 8 && config.courtMode === 'dual';
    const nextConfig: ScheduleConfig = switchedToSingle
      ? { ...config, courtMode: 'single_a' }
      : config;

    setPlayers(nextPlayers);
    setFixedPairs(nextPairs);
    if (switchedToSingle) setConfig(nextConfig);
    setActiveTab('schedule');
    runScheduler(
      nextPlayers,
      nextPairs,
      nextConfig,
      switchedToSingle
        ? `已從資料庫匯入 ${nextPlayers.length} 位選手並切換為「僅開 A 場」排程`
        : `已從資料庫匯入 ${nextPlayers.length} 位選手並生成最新對戰表`
    );
  };

  const handleSyncActiveToDatabase = () => {
    const nextDb = database.map((d) => ({ ...d }));
    const indexByDbId = new Map(nextDb.map((d, idx) => [d.dbId, idx]));
    const indexByName = new Map(nextDb.map((d, idx) => [d.name.trim(), idx]));
    let addedCount = 0;

    const updatedPlayers = players.map((p) => {
      const cleanName = p.name.trim() || `選手 ${p.id}`;
      if (p.dbId && indexByDbId.has(p.dbId)) {
        const idx = indexByDbId.get(p.dbId)!;
        nextDb[idx] = { ...nextDb[idx], name: cleanName, score: p.score };
        return p;
      }
      if (indexByName.has(cleanName)) {
        const idx = indexByName.get(cleanName)!;
        nextDb[idx] = { ...nextDb[idx], score: p.score };
        return { ...p, dbId: nextDb[idx].dbId };
      }
      if (nextDb.length < MAX_DATABASE_PLAYERS) {
        const newId = `db-sync-${Date.now()}-${p.id}`;
        const newEntry: DatabasePlayer = {
          dbId: newId,
          name: cleanName,
          score: p.score,
          note: '',
        };
        indexByDbId.set(newId, nextDb.length);
        indexByName.set(cleanName, nextDb.length);
        nextDb.push(newEntry);
        addedCount += 1;
        return { ...p, dbId: newId };
      }
      return p;
    });

    const savedAt = Date.now();
    setDatabase(nextDb);
    setPlayers(updatedPlayers);
    setLastSavedAt(savedAt);
    setDbVersion((v) => v + 1);
    persistDatabase(nextDb, savedAt);
    showToast(
      addedCount > 0
        ? `已將目前名單寫回資料庫（新增 ${addedCount} 位，共 ${nextDb.length} 位）`
        : `已將目前 ${players.length} 位上場評分同步更新至資料庫`
    );
  };

  const handleResetDefaultDatabase = () => {
    const defDb = createDefaultDatabasePlayers();
    const savedAt = Date.now();
    setDatabase(defDb);
    setLastSavedAt(savedAt);
    setDbVersion((v) => v + 1);
    persistDatabase(defDb, savedAt);
    showToast(`已重設選手資料庫為預設 ${defDb.length} 位球友名單`);
  };

  const handleAddFixedPair = (p1Id: number, p2Id: number) => {
    if (isReadOnly) return;
    const nextPairs: FixedPair[] = [
      ...fixedPairs,
      { id: `fp-${p1Id}-${p2Id}-${Date.now()}`, player1Id: p1Id, player2Id: p2Id },
    ];
    const check = validateFixedPairs(players, nextPairs, config.courtMode);
    if (!check.valid) return;
    setFixedPairs(nextPairs);
    runScheduler(players, nextPairs, config, `已鎖定 #${p1Id} 與 #${p2Id} 固定同組並更新賽程`);
  };

  const handleRemoveFixedPair = (pairId: string) => {
    if (isReadOnly) return;
    const nextPairs = fixedPairs.filter((fp) => fp.id !== pairId);
    setFixedPairs(nextPairs);
    runScheduler(players, nextPairs, config, '已解除固定組合並更新賽程');
  };

  const handleUpdateConfig = (patch: Partial<ScheduleConfig>) => {
    if (isReadOnly) return;
    const nextConfig = { ...config, ...patch };
    setConfig(nextConfig);
    runScheduler(players, fixedPairs, nextConfig);
  };

  const handleUpdateMatchScore = (
    matchId: string,
    patch: Partial<Pick<Match, 'score1' | 'score2' | 'completed'>>
  ) => {
    if (isReadOnly) return;
    setSchedule((prev) => ({
      ...prev,
      rounds: prev.rounds.map((r) => ({
        ...r,
        courtA: r.courtA.id === matchId ? { ...r.courtA, ...patch } : r.courtA,
        courtB:
          r.courtB && r.courtB.id === matchId
            ? { ...r.courtB, ...patch }
            : r.courtB,
      })),
    }));
  };

  const handleCopyLineText = async (
    targetPlayers: Player[] = players,
    targetSchedule: ScheduleResult = schedule,
    targetPairs: FixedPair[] = fixedPairs
  ) => {
    const text = formatScheduleForLine(
      targetPlayers,
      targetSchedule,
      targetPairs,
      isReadOnly
    );
    try {
      await navigator.clipboard.writeText(text);
      showToast('已複製純文字賽程表，可直接貼至群組分享');
    } catch {
      showToast('瀏覽器不支援自動複製，請改用匯出 CSV 或列印');
    }
  };

  const handleExportCsv = (
    targetPlayers: Player[] = players,
    targetSchedule: ScheduleResult = schedule,
    filenamePrefix?: string
  ) => {
    const csv = buildScheduleCsv(targetPlayers, targetSchedule, isReadOnly);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const baseName =
      filenamePrefix ??
      `雙打對戰表_${
        targetSchedule.courtMode === 'single_a' ? '僅A場' : 'AB雙場'
      }_${targetPlayers.length}人_${targetSchedule.metrics.totalRounds}輪`;
    a.download = `${baseName}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('已下載 CSV 賽程與交手紀錄檔');
  };

  const handleSaveSchedule = (payload: {
    title: string;
    sessionDate: string;
    note: string;
    overwriteId?: string;
  }) => {
    const snapshot: SavedScheduleRecord = {
      id: payload.overwriteId ?? `rec-${Date.now()}`,
      title: payload.title,
      sessionDate: payload.sessionDate,
      note: payload.note || undefined,
      savedAt: Date.now(),
      players: JSON.parse(JSON.stringify(players)) as Player[],
      fixedPairs: JSON.parse(JSON.stringify(fixedPairs)) as FixedPair[],
      config: JSON.parse(JSON.stringify(config)) as ScheduleConfig,
      schedule: JSON.parse(JSON.stringify(schedule)) as ScheduleResult,
    };

    const nextList = payload.overwriteId
      ? [
          snapshot,
          ...savedSchedules.filter((r) => r.id !== payload.overwriteId),
        ]
      : [snapshot, ...savedSchedules];

    const trimmed = nextList.slice(0, MAX_SAVED_SCHEDULES);
    setSavedSchedules(trimmed);
    setActiveRecordId(snapshot.id);
    persistHistory(trimmed);
    showToast(
      payload.overwriteId
        ? `已更新存檔「${snapshot.title}」`
        : `已儲存排程「${snapshot.title}」，可至歷史紀錄隨時查詢`
    );
  };

  const handleLoadSavedRecord = (record: SavedScheduleRecord) => {
    const clonedPlayers = JSON.parse(JSON.stringify(record.players)) as Player[];
    const clonedPairs = JSON.parse(JSON.stringify(record.fixedPairs)) as FixedPair[];
    const clonedConfig = JSON.parse(JSON.stringify(record.config)) as ScheduleConfig;
    const clonedSchedule = JSON.parse(JSON.stringify(record.schedule)) as ScheduleResult;

    setPlayers(clonedPlayers);
    setFixedPairs(clonedPairs);
    setConfig(clonedConfig);
    setSchedule(clonedSchedule);
    setActiveRecordId(record.id);
    setHasPendingScoreChanges(false);
    setActiveTab('schedule');
    showToast(`已載入歷史排程「${record.title}」`);
  };

  const handleDeleteSavedRecord = (recordId: string) => {
    const nextList = savedSchedules.filter((r) => r.id !== recordId);
    setSavedSchedules(nextList);
    if (activeRecordId === recordId) {
      setActiveRecordId(null);
    }
    persistHistory(nextList);
    showToast('已刪除該筆歷史排程紀錄');
  };

  const handleImportHistoryJson = (imported: SavedScheduleRecord[]) => {
    const existingIds = new Set(savedSchedules.map((r) => r.id));
    const uniqueNew = imported.filter((item) => !existingIds.has(item.id));
    const merged = [...uniqueNew, ...savedSchedules]
      .sort((a, b) => b.savedAt - a.savedAt)
      .slice(0, MAX_SAVED_SCHEDULES);
    setSavedSchedules(merged);
    persistHistory(merged);
    showToast(
      uniqueNew.length > 0
        ? `已成功還原 ${uniqueNew.length} 筆歷史排程紀錄`
        : '備份檔內的紀錄皆已存在於歷史清單中'
    );
  };

  const handleInspectPlayerRecord = (playerId: number) => {
    setExpandedRecordPlayerId(playerId);
    setActiveTab('records');
  };

  return (
    <div className="min-h-screen flex flex-col text-ch-ink">
      <TopBar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onRegenerate={handleRegenerate}
        isDisabled={!validation.valid}
        isReadOnly={isReadOnly}
        sharedTitle={sharedData?.title}
        sharedDate={sharedData?.sessionDate}
      />

      {/* Dedicated Top Share Bar (sits cleanly below navigation tabs with zero overlap) */}
      <div className="no-print bg-white/90 border-b border-ch-border">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-3">
          <div className="text-xs text-slate-600 font-mono-num truncate">
            <span>{players.length} 人</span>
            <span className="mx-1.5 text-ch-border" aria-hidden="true">
              ·
            </span>
            <span className="font-sans">
              {schedule.courtMode === 'single_a' ? '僅開 A 場' : 'A / B 雙場'}
            </span>
            <span className="mx-1.5 text-ch-border" aria-hidden="true">
              ·
            </span>
            <span>
              {schedule.metrics.startTime}–{schedule.metrics.endTime}
            </span>
          </div>

          <button
            type="button"
            onClick={handleCopyShareLink}
            disabled={!validation.valid}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-ch-navy bg-[#EEF4FF] hover:bg-[#DFEAFE] border border-[#C3D6F5] disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-teal"
          >
            <Link2 className="w-3.5 h-3.5 text-ch-teal-dark shrink-0" aria-hidden="true" />
            <span>複製唯讀結果連結</span>
          </button>
        </div>
      </div>

      {shareDecodeError && (
        <div
          role="alert"
          className="no-print bg-red-50 border-b border-red-200 text-red-800"
        >
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" aria-hidden="true" />
              <span>{shareDecodeError}</span>
            </div>
            <button
              type="button"
              onClick={() => setShareDecodeError(null)}
              className="text-red-700 hover:text-red-900 font-medium underline underline-offset-2 whitespace-nowrap"
            >
              關閉提示
            </button>
          </div>
        </div>
      )}

      {/* Print-only heading */}
      <div className="hidden print:block px-6 pt-4 pb-2 border-b border-slate-300">
        <div className="flex items-baseline justify-between gap-4">
          <h1 className="text-lg font-bold text-slate-900">
            小高 千翔羽球團 — 雙打對戰表（{players.length} 人 ·{' '}
            {schedule.courtMode === 'single_a' ? '僅開 A 場' : 'A / B 雙場同步'} ·{' '}
            {schedule.metrics.startTime}–{schedule.metrics.endTime}）
          </h1>
          <span className="text-xs text-slate-500">Design by M.C.Tsai</span>
        </div>
        <p className="text-xs text-slate-600 mt-1">
          每場 {schedule.metrics.matchMinutes} 分鐘 · 共 {schedule.metrics.totalRounds} 輪 · 每人{' '}
          {schedule.metrics.minGames === schedule.metrics.maxGames
            ? `${schedule.metrics.minGames}`
            : `${schedule.metrics.minGames}–${schedule.metrics.maxGames}`}{' '}
          場
          {!isReadOnly && ` · 平均分差 ${schedule.metrics.avgScoreDiff}`} ·{' '}
          {schedule.courtMode === 'single_a'
            ? `連打 ${schedule.metrics.backToBackPlayCount} 次`
            : `撞場衝突 ${schedule.metrics.courtConflicts}`}
        </p>
      </div>

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'schedule' && (
          <div className="flex flex-col lg:flex-row gap-6 items-start">
            <RosterSidebar
              players={players}
              database={database}
              fixedPairs={fixedPairs}
              config={config}
              validationError={validation.error}
              hasPendingChanges={hasPendingScoreChanges}
              onChangePlayerCount={handleChangePlayerCount}
              onUpdatePlayer={handleUpdatePlayer}
              onSelectPlayerFromDb={handleSelectPlayerFromDb}
              onAddFixedPair={handleAddFixedPair}
              onRemoveFixedPair={handleRemoveFixedPair}
              onUpdateConfig={handleUpdateConfig}
              onApplyAndGenerate={() =>
                runScheduler(players, fixedPairs, config, '已套用新名單與評分並重新均衡排程')
              }
              onOpenFullRoster={() => handleSelectTab('roster')}
              onOpenDbImportModal={() => {
                if (!isReadOnly) setIsDbImportModalOpen(true);
              }}
              isReadOnly={isReadOnly}
            />
            <ScheduleBoard
              players={players}
              result={schedule}
              linkedRecord={linkedRecord}
              savedCount={savedSchedules.length}
              onUpdateMatchScore={handleUpdateMatchScore}
              onCopyLineText={() => handleCopyLineText()}
              onExportCsv={() => handleExportCsv()}
              onInspectPlayerRecord={handleInspectPlayerRecord}
              onOpenSaveModal={() => {
                if (!isReadOnly) setIsSaveModalOpen(true);
              }}
              onOpenHistory={() => handleSelectTab('history')}
              isReadOnly={isReadOnly}
            />
          </div>
        )}

        {activeTab === 'records' && (
          <PlayerRecordsView
            key={expandedRecordPlayerId ?? 'all'}
            players={players}
            result={schedule}
            initialExpandedPlayerId={expandedRecordPlayerId}
            isReadOnly={isReadOnly}
          />
        )}

        {activeTab === 'matrix' && (
          <PairwiseMatrixView
            players={players}
            fixedPairs={fixedPairs}
            result={schedule}
            isReadOnly={isReadOnly}
          />
        )}

        {!isReadOnly && activeTab === 'roster' && (
          <RosterManagerView
            key={dbVersion}
            players={players}
            database={database}
            lastSavedAt={lastSavedAt}
            fixedPairs={fixedPairs}
            courtMode={config.courtMode}
            validationError={validation.error}
            onSaveDatabase={handleSaveDatabase}
            onImportFromDatabase={handleImportFromDatabase}
            onSyncActiveToDatabase={handleSyncActiveToDatabase}
            onResetDefaultDatabase={handleResetDefaultDatabase}
            onAddFixedPair={handleAddFixedPair}
            onRemoveFixedPair={handleRemoveFixedPair}
          />
        )}

        {!isReadOnly && activeTab === 'history' && (
          <ScheduleHistoryView
            records={savedSchedules}
            activeRecordId={activeRecordId}
            onOpenSaveCurrentModal={() => setIsSaveModalOpen(true)}
            onLoadRecord={handleLoadSavedRecord}
            onDeleteRecord={handleDeleteSavedRecord}
            onCopyRecordLineText={(rec) =>
              handleCopyLineText(rec.players, rec.schedule, rec.fixedPairs)
            }
            onExportRecordCsv={(rec) =>
              handleExportCsv(
                rec.players,
                rec.schedule,
                `${rec.sessionDate}_${rec.title}`
              )
            }
            onImportHistoryJson={handleImportHistoryJson}
          />
        )}
      </main>

      {!isReadOnly && isDbImportModalOpen && (
        <DatabaseImportModal
          isOpen={isDbImportModalOpen}
          database={database}
          currentPlayers={players}
          onClose={() => setIsDbImportModalOpen(false)}
          onImportSelected={handleImportFromDatabase}
        />
      )}

      {!isReadOnly && isSaveModalOpen && (
        <SaveScheduleModal
          isOpen={isSaveModalOpen}
          playerCount={players.length}
          schedule={schedule}
          linkedRecord={linkedRecord}
          onClose={() => setIsSaveModalOpen(false)}
          onSave={handleSaveSchedule}
        />
      )}

      {/* Subtle Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 right-5 z-50 bg-ch-navy-deep text-white border border-ch-teal/40 text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
