import {
  generateId,
  listSchedules,
  getSchedule,
  addSchedule,
  updateSchedule,
  deleteSchedule,
  createChat,
  appendMessage,
  RESEARCH_MODES,
} from './store.js';
import { runResearch } from './research.js';

let tickerHandle = null;
const runningIds = new Set();

export function computeNextRunAt(frequency, intervalMinutes = null, fromDate = new Date()) {
  const base = fromDate instanceof Date ? fromDate.getTime() : new Date(fromDate).getTime();
  if (frequency === 'once') {
    return null;
  }
  if (frequency === 'hourly') {
    return new Date(base + 60 * 60 * 1000).toISOString();
  }
  if (frequency === 'every_n_hours') {
    const mins = Math.max(5, Number(intervalMinutes) || 360); // default 6h
    return new Date(base + mins * 60 * 1000).toISOString();
  }
  if (frequency === 'daily') {
    return new Date(base + 24 * 60 * 60 * 1000).toISOString();
  }
  if (frequency === 'weekly') {
    return new Date(base + 7 * 24 * 60 * 60 * 1000).toISOString();
  }
  if (intervalMinutes && Number(intervalMinutes) > 0) {
    return new Date(base + Math.max(5, Number(intervalMinutes)) * 60 * 1000).toISOString();
  }
  return new Date(base + 24 * 60 * 60 * 1000).toISOString();
}

export function createScheduledTask(payload = {}) {
  const now = new Date();
  const frequency = ['once', 'hourly', 'every_n_hours', 'daily', 'weekly', 'interval'].includes(payload.frequency)
    ? payload.frequency
    : 'daily';
  const intervalMinutes = payload.intervalMinutes ? Number(payload.intervalMinutes) : frequency === 'every_n_hours' ? 360 : null;
  const safeMode = RESEARCH_MODES.includes(payload.mode) ? payload.mode : 'general';
  const enabled = payload.enabled !== undefined ? Boolean(payload.enabled) : true;

  const nextRunAt =
    frequency === 'once'
      ? payload.nextRunAt || new Date(now.getTime() + 60 * 1000).toISOString()
      : computeNextRunAt(frequency, intervalMinutes, now);

  const schedule = {
    id: generateId('sch'),
    title: String(payload.title || payload.query || 'Scheduled Research').slice(0, 120),
    query: String(payload.query || '').trim(),
    mode: safeMode,
    frequency,
    intervalMinutes,
    enabled,
    sourceIds: Array.isArray(payload.sourceIds) ? payload.sourceIds : [],
    status: 'idle',
    lastRunAt: null,
    nextRunAt: enabled ? nextRunAt : null,
    runCount: 0,
    history: [],
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  return addSchedule(schedule);
}

export function patchScheduledTask(id, patch = {}) {
  const existing = getSchedule(id);
  if (!existing) return null;

  const updates = { updatedAt: new Date().toISOString() };
  if (typeof patch.title === 'string' && patch.title.trim()) updates.title = patch.title.trim().slice(0, 120);
  if (typeof patch.query === 'string' && patch.query.trim()) updates.query = patch.query.trim();
  if (typeof patch.mode === 'string' && RESEARCH_MODES.includes(patch.mode)) updates.mode = patch.mode;
  if (typeof patch.frequency === 'string') updates.frequency = patch.frequency;
  if (patch.intervalMinutes !== undefined) updates.intervalMinutes = patch.intervalMinutes ? Number(patch.intervalMinutes) : null;
  if (Array.isArray(patch.sourceIds)) updates.sourceIds = patch.sourceIds;
  if (typeof patch.enabled === 'boolean') {
    updates.enabled = patch.enabled;
    if (patch.enabled && !existing.nextRunAt) {
      updates.nextRunAt = computeNextRunAt(updates.frequency || existing.frequency, updates.intervalMinutes ?? existing.intervalMinutes, new Date());
    }
    if (!patch.enabled) {
      updates.nextRunAt = null;
    }
  }
  return updateSchedule(id, updates);
}

export async function runScheduleNow(id) {
  const sch = getSchedule(id);
  if (!sch) return { found: false };
  if (runningIds.has(id)) return { found: true, alreadyRunning: true, schedule: sch };

  runningIds.add(id);
  updateSchedule(id, { status: 'running', updatedAt: new Date().toISOString() });

  try {
    const result = await runResearch({
      query: sch.query,
      mode: sch.mode || 'general',
      sourceIds: sch.sourceIds || [],
    });

    const runChat = createChat({
      title: `[Scheduled] ${sch.title}`,
      mode: sch.mode || 'general',
      scheduleId: sch.id,
    });
    appendMessage(runChat.id, { role: 'user', content: sch.query, mode: sch.mode, sourceIds: sch.sourceIds || [] });
    appendMessage(runChat.id, {
      role: 'assistant',
      content: result.answer,
      mode: result.mode,
      sources: result.sources,
      followUps: result.followUps,
      verdict: result.verdict,
      engine: result.engine,
      durationMs: result.durationMs,
    });

    const now = new Date();
    const runEntry = {
      id: generateId('run'),
      ranAt: now.toISOString(),
      status: 'completed',
      chatId: runChat.id,
      sourceCount: result.sources.length,
      durationMs: result.durationMs,
      summary: result.answer.slice(0, 320),
    };

    const nextHistory = [runEntry, ...(Array.isArray(sch.history) ? sch.history : [])].slice(0, 20);
    const shouldDisable = sch.frequency === 'once';
    const nextRunAt = shouldDisable
      ? null
      : sch.enabled
        ? computeNextRunAt(sch.frequency, sch.intervalMinutes, now)
        : null;

    const updated = updateSchedule(id, {
      status: 'idle',
      lastRunAt: now.toISOString(),
      nextRunAt,
      enabled: shouldDisable ? false : sch.enabled,
      runCount: (sch.runCount || 0) + 1,
      history: nextHistory,
      updatedAt: now.toISOString(),
    });

    return {
      found: true,
      ok: true,
      schedule: updated,
      run: runEntry,
      chatId: runChat.id,
      result,
    };
  } catch (err) {
    const now = new Date();
    const runEntry = {
      id: generateId('run'),
      ranAt: now.toISOString(),
      status: 'error',
      chatId: null,
      sourceCount: 0,
      durationMs: 0,
      summary: err.message || 'Scheduled run failed',
    };
    const nextHistory = [runEntry, ...(Array.isArray(sch.history) ? sch.history : [])].slice(0, 20);
    const updated = updateSchedule(id, {
      status: 'error',
      lastRunAt: now.toISOString(),
      nextRunAt: sch.enabled && sch.frequency !== 'once' ? computeNextRunAt(sch.frequency, sch.intervalMinutes, now) : null,
      history: nextHistory,
      updatedAt: now.toISOString(),
    });
    return { found: true, ok: false, error: err.message, schedule: updated, run: runEntry };
  } finally {
    runningIds.delete(id);
  }
}

export function removeScheduledTask(id) {
  return deleteSchedule(id);
}

export function startSchedulerTicker() {
  if (tickerHandle) return;
  tickerHandle = setInterval(() => {
    const now = Date.now();
    const schedules = listSchedules();
    for (const sch of schedules) {
      if (!sch.enabled || !sch.nextRunAt || runningIds.has(sch.id)) continue;
      const due = new Date(sch.nextRunAt).getTime();
      if (Number.isFinite(due) && due <= now) {
        runScheduleNow(sch.id).catch((err) => {
          console.warn(`[scheduler] Job ${sch.id} failed:`, err.message);
        });
      }
    }
  }, 30000);
  if (tickerHandle.unref) tickerHandle.unref();
}

export function stopSchedulerTicker() {
  if (tickerHandle) {
    clearInterval(tickerHandle);
    tickerHandle = null;
  }
}
