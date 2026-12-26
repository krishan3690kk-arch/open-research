import type {
  AppSettings,
  ChatThread,
  Connector,
  HealthInfo,
  ResearchMode,
  ScheduledTask,
  SearchResultItem,
  SourceItem,
} from '../types';

const BASE = '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      message = err.error || err.message || message;
    } catch {
      const text = await res.text().catch(() => '');
      if (text) message = text.slice(0, 200);
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

function unwrapArray<T>(data: any, keys: string[]): T[] {
  if (Array.isArray(data)) return data;
  for (const key of keys) {
    if (data && Array.isArray(data[key])) return data[key];
  }
  return [];
}

export const api = {
  health: () => request<HealthInfo>('/health'),

  // Chats
  listChats: async (): Promise<ChatThread[]> => {
    const data = await request<any>('/chats');
    return unwrapArray<ChatThread>(data, ['chats', 'items', 'data']);
  },
  getChat: async (id: string): Promise<ChatThread> => {
    const data = await request<any>(`/chats/${encodeURIComponent(id)}`);
    return data.chat || data;
  },
  createChat: async (payload: { title?: string; mode?: ResearchMode }): Promise<ChatThread> => {
    const data = await request<any>('/chats', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data.chat || data;
  },
  deleteChat: (id: string) =>
    request<{ ok?: boolean }>(`/chats/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Research query
  research: async (payload: {
    query: string;
    mode: ResearchMode;
    chatId?: string;
    sourceIds?: string[];
  }): Promise<{
    chat?: ChatThread;
    chatId?: string;
    message?: any;
    answer?: string;
    sources?: SourceItem[];
    followUps?: string[];
    verdict?: any;
    provider?: string;
    model?: string;
    durationMs?: number;
  }> => {
    return request('/research', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Search
  search: async (q: string, mode?: ResearchMode | 'all'): Promise<SearchResultItem[]> => {
    const params = new URLSearchParams({ q });
    if (mode && mode !== 'all') params.set('mode', mode);
    const data = await request<any>(`/search?${params.toString()}`);
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.results)) return data.results;
    const out: SearchResultItem[] = [];
    if (Array.isArray(data.chats)) {
      data.chats.forEach((c: any) =>
        out.push({
          id: `chat-${c.id}`,
          type: 'chat',
          chatId: c.id,
          title: c.title || 'Untitled Research',
          snippet: c.snippet || c.preview || '',
          mode: c.mode,
          createdAt: c.updatedAt || c.createdAt,
        })
      );
    }
    if (Array.isArray(data.messages)) {
      data.messages.forEach((m: any) =>
        out.push({
          id: `msg-${m.id}`,
          type: 'message',
          chatId: m.chatId,
          title: m.chatTitle || 'Matched Message',
          snippet: m.snippet || m.content || '',
          mode: m.mode,
          createdAt: m.createdAt,
        })
      );
    }
    if (Array.isArray(data.sources)) {
      data.sources.forEach((s: any) =>
        out.push({
          id: `src-${s.id}`,
          type: 'source',
          sourceId: s.id,
          title: s.title || s.filename || 'Source',
          snippet: s.snippet || '',
          createdAt: s.createdAt,
        })
      );
    }
    if (Array.isArray(data.schedules)) {
      data.schedules.forEach((sc: any) =>
        out.push({
          id: `sch-${sc.id}`,
          type: 'schedule',
          scheduleId: sc.id,
          title: sc.title || sc.query,
          snippet: sc.snippet || sc.query || '',
          mode: sc.mode,
          createdAt: sc.lastRunAt || sc.createdAt,
        })
      );
    }
    return out;
  },

  // Sources
  listSources: async (): Promise<SourceItem[]> => {
    const data = await request<any>('/sources');
    return unwrapArray<SourceItem>(data, ['sources', 'items', 'data']);
  },
  uploadSources: async (files: File[]): Promise<SourceItem[]> => {
    const form = new FormData();
    if (files.length === 1) {
      form.append('file', files[0]);
      form.append('files', files[0]);
    } else {
      files.forEach((f) => form.append('files', f));
    }
    const data = await request<any>('/sources/upload', {
      method: 'POST',
      body: form,
    });
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.sources)) return data.sources;
    if (data.source) return [data.source];
    return [data];
  },
  deleteSource: (id: string) =>
    request<{ ok?: boolean }>(`/sources/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Schedules
  listSchedules: async (): Promise<ScheduledTask[]> => {
    const data = await request<any>('/schedules');
    return unwrapArray<ScheduledTask>(data, ['schedules', 'tasks', 'items', 'data']);
  },
  createSchedule: async (payload: Partial<ScheduledTask>): Promise<ScheduledTask> => {
    const data = await request<any>('/schedules', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data.schedule || data.task || data;
  },
  updateSchedule: async (id: string, payload: Partial<ScheduledTask>): Promise<ScheduledTask> => {
    const data = await request<any>(`/schedules/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return data.schedule || data.task || data;
  },
  deleteSchedule: (id: string) =>
    request<{ ok?: boolean }>(`/schedules/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  runScheduleNow: (id: string) =>
    request<any>(`/schedules/${encodeURIComponent(id)}/run`, { method: 'POST' }),

  // Connectors
  listConnectors: async (): Promise<Connector[]> => {
    const data = await request<any>('/connectors');
    return unwrapArray<Connector>(data, ['connectors', 'items', 'data']);
  },
  createConnector: async (payload: Partial<Connector>): Promise<Connector> => {
    const data = await request<any>('/connectors', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data.connector || data;
  },
  updateConnector: async (id: string, payload: Partial<Connector>): Promise<Connector> => {
    const data = await request<any>(`/connectors/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return data.connector || data;
  },
  deleteConnector: (id: string) =>
    request<{ ok?: boolean }>(`/connectors/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  testConnector: (id: string) =>
    request<{ ok?: boolean; status?: string; latencyMs?: number; message?: string; error?: string; sampleCount?: number }>(
      `/connectors/${encodeURIComponent(id)}/test`,
      { method: 'POST' }
    ),

  // Settings
  getSettings: async (): Promise<AppSettings> => {
    const data = await request<any>('/settings');
    return data.settings || data;
  },
  updateSettings: async (payload: Partial<AppSettings>): Promise<AppSettings> => {
    const data = await request<any>('/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return data.settings || data;
  },
};

export function formatRelativeTime(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diff = Date.now() - date.getTime();
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, i);
  return `${value >= 10 || i === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`;
}

export function getDomain(url?: string, fallback?: string): string {
  if (fallback) return fallback;
  if (!url) return 'local';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'local';
  }
}

export function normalizeAuthors(authors?: string[] | string): string {
  if (!authors) return '';
  if (Array.isArray(authors)) return authors.slice(0, 3).join(', ') + (authors.length > 3 ? ' et al.' : '');
  return authors;
}

export const MODE_META: Record<
  ResearchMode,
  { label: string; shortLabel: string; description: string; color: string }
> = {
  general: {
    label: 'General',
    shortLabel: 'General',
    description: 'Web, Wikipedia & uploaded docs',
    color: '#20b8cd',
  },
  academic: {
    label: 'Academic',
    shortLabel: 'Academic',
    description: 'OpenAlex, arXiv & Crossref papers',
    color: '#a78bfa',
  },
  summarize: {
    label: 'Summarize',
    shortLabel: 'Summarize',
    description: 'Structured synthesis & key takeaways',
    color: '#34d399',
  },
  fact_check: {
    label: 'Fact Check',
    shortLabel: 'Fact Check',
    description: 'Claims, verdict & confidence score',
    color: '#fbbf24',
  },
  code: {
    label: 'Code',
    shortLabel: 'Code',
    description: 'GitHub repos, docs & code snippets',
    color: '#60a5fa',
  },
};
