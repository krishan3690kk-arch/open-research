import React, { useState } from 'react';
import {
  CalendarClock,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { api, formatRelativeTime, MODE_META } from '../lib/api';
import type { ResearchMode, ScheduledTask } from '../types';

interface SchedulerViewProps {
  schedules: ScheduledTask[];
  onRefresh: () => Promise<void>;
  onOpenChat: (chatId: string) => void;
  onNotify: (msg: string) => void;
}

export const SchedulerView: React.FC<SchedulerViewProps> = ({
  schedules,
  onRefresh,
  onOpenChat,
  onNotify,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<ResearchMode>('academic');
  const [frequency, setFrequency] = useState<'hourly' | 'daily' | 'weekly' | 'every_n_hours' | 'once'>('daily');
  const [intervalHours, setIntervalHours] = useState(6);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    try {
      await api.createSchedule({
        title: title.trim() || query.trim().slice(0, 48),
        query: query.trim(),
        mode,
        frequency,
        intervalHours: frequency === 'every_n_hours' ? intervalHours : undefined,
        enabled: true,
      });
      setTitle('');
      setQuery('');
      setModalOpen(false);
      await onRefresh();
      onNotify('Scheduled task created');
    } catch (err: any) {
      onNotify(`Failed: ${err.message}`);
    }
  };

  const handleToggle = async (task: ScheduledTask) => {
    try {
      await api.updateSchedule(task.id, { enabled: !task.enabled });
      await onRefresh();
    } catch (err: any) {
      onNotify(`Update failed: ${err.message}`);
    }
  };

  const handleRun = async (id: string) => {
    setRunningId(id);
    try {
      const res = await api.runScheduleNow(id);
      await onRefresh();
      onNotify('Scheduled task executed');
      if (res?.chatId || res?.run?.chatId) {
        onOpenChat(res.chatId || res.run.chatId);
      }
    } catch (err: any) {
      onNotify(`Run failed: ${err.message}`);
    } finally {
      setRunningId(null);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteSchedule(id);
      await onRefresh();
      onNotify('Scheduled task deleted');
    } catch (err: any) {
      onNotify(`Delete failed: ${err.message}`);
    }
  };

  return (
    <div className="workspace-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1 className="page-title">Task Scheduler</h1>
            <p className="page-subtitle">
              Automate recurring research briefs, literature digests, and fact-check monitors.
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
            <Plus size={15} />
            New Schedule
          </button>
        </div>

        {schedules.length === 0 ? (
          <div className="empty-state">
            <CalendarClock size={24} />
            <div>No scheduled research tasks yet. Create one to run briefs automatically.</div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>
              Create first schedule
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {schedules.map((task) => {
              const history = task.runHistory || task.runs || [];
              const expanded = expandedId === task.id;
              return (
                <div key={task.id} className="card">
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 15 }}>{task.title}</strong>
                        <span className="badge accent">{MODE_META[task.mode]?.label || task.mode}</span>
                        <span className="badge">{task.frequency}</span>
                        <span className={`badge ${task.enabled ? 'success' : ''}`}>
                          {task.enabled ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 5 }}>
                        {task.query}
                      </div>
                      <div style={{ display: 'flex', gap: 14, marginTop: 8, fontSize: 11.5, color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                        <span>Last run: {task.lastRunAt ? formatRelativeTime(task.lastRunAt) : 'Never'}</span>
                        <span>Next run: {task.nextRunAt ? new Date(task.nextRunAt).toLocaleString() : '—'}</span>
                        <span>Runs: {history.length}</span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        className={`switch ${task.enabled ? 'on' : ''}`}
                        onClick={() => void handleToggle(task)}
                        title={task.enabled ? 'Pause schedule' : 'Enable schedule'}
                      >
                        <span className="switch-thumb" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={runningId === task.id}
                        onClick={() => void handleRun(task.id)}
                      >
                        <Play size={13} />
                        {runningId === task.id ? 'Running...' : 'Run Now'}
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Toggle history"
                        onClick={() => setExpandedId(expanded ? null : task.id)}
                      >
                        {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Delete schedule"
                        onClick={() => void handleDelete(task.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div
                      style={{
                        borderTop: '1px solid var(--border)',
                        paddingTop: 10,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      {history.length === 0 ? (
                        <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>No run history yet.</div>
                      ) : (
                        history.map((run) => (
                          <div
                            key={run.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                              padding: '7px 10px',
                              borderRadius: 8,
                              background: 'var(--bg-elev)',
                              border: '1px solid var(--border)',
                              fontSize: 12.5,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span className={`badge ${run.status === 'error' ? 'danger' : 'success'}`}>
                                {run.status}
                              </span>
                              <span>{new Date(run.ranAt).toLocaleString()}</span>
                              {run.sourceCount != null && (
                                <span style={{ color: 'var(--text-muted)' }}>· {run.sourceCount} sources</span>
                              )}
                            </div>
                            {run.chatId && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => onOpenChat(run.chatId!)}
                              >
                                Open Report <ExternalLink size={12} />
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {modalOpen && (
          <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
            <form className="modal" onSubmit={handleCreate} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <span>Create Scheduled Research Task</span>
                <button type="button" className="icon-btn" onClick={() => setModalOpen(false)}>
                  <X size={16} />
                </button>
              </div>
              <div className="modal-body">
                <div className="field">
                  <label>Task Title</label>
                  <input
                    className="input"
                    placeholder="e.g. Weekly AI Agent Papers Digest"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Research Query</label>
                  <textarea
                    className="textarea"
                    rows={3}
                    required
                    placeholder="What should OpenResearch investigate each run?"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div className="field">
                    <label>Mode</label>
                    <select className="select" value={mode} onChange={(e) => setMode(e.target.value as ResearchMode)}>
                      {(Object.keys(MODE_META) as ResearchMode[]).map((m) => (
                        <option key={m} value={m}>{MODE_META[m].label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Frequency</label>
                    <select className="select" value={frequency} onChange={(e) => setFrequency(e.target.value as any)}>
                      <option value="hourly">Hourly</option>
                      <option value="every_n_hours">Every N hours</option>
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="once">Once</option>
                    </select>
                  </div>
                </div>
                {frequency === 'every_n_hours' && (
                  <div className="field">
                    <label>Interval (hours)</label>
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={168}
                      value={intervalHours}
                      onChange={(e) => setIntervalHours(Number(e.target.value) || 6)}
                    />
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Schedule</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
