export type ResearchMode = 'general' | 'academic' | 'summarize' | 'fact_check' | 'code';

export type NavTab = 'research' | 'library' | 'scheduler' | 'connectors' | 'settings';

export type ThemeMode = 'dark' | 'light';

export interface SourceItem {
  id: string;
  index?: number;
  title: string;
  url?: string;
  snippet?: string;
  type?: string;
  domain?: string;
  authors?: string[] | string;
  year?: number | string;
  venue?: string;
  doi?: string;
  relevanceScore?: number;
  isUploaded?: boolean;
  mimeType?: string;
  size?: number;
  filename?: string;
  extractedText?: string;
  dataUrl?: string;
  previewUrl?: string;
  createdAt?: string;
  chunkCount?: number;
  tags?: string[];
}

export interface FactCheckVerdict {
  verdict: 'Supported' | 'Mostly Supported' | 'Mixed' | 'Refuted' | 'Unverified' | string;
  confidence: number;
  summary?: string;
  evidenceFor?: string[];
  evidenceAgainst?: string[];
  claims?: Array<{
    claim: string;
    status: string;
    explanation?: string;
    citations?: number[];
  }>;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: ResearchMode;
  createdAt: string;
  sources?: SourceItem[];
  attachedSources?: SourceItem[];
  followUps?: string[];
  verdict?: FactCheckVerdict | null;
  provider?: string;
  model?: string;
  durationMs?: number;
}

export interface ChatThread {
  id: string;
  title: string;
  mode: ResearchMode;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
  messages?: Message[];
  pinned?: boolean;
}

export interface SearchResultItem {
  id: string;
  type: 'chat' | 'message' | 'source' | 'schedule';
  chatId?: string;
  sourceId?: string;
  scheduleId?: string;
  title: string;
  snippet: string;
  mode?: ResearchMode;
  createdAt?: string;
  score?: number;
}

export interface ScheduleRun {
  id: string;
  ranAt: string;
  status: 'success' | 'error' | 'running' | string;
  chatId?: string;
  summary?: string;
  error?: string;
  sourceCount?: number;
}

export interface ScheduledTask {
  id: string;
  title: string;
  query: string;
  mode: ResearchMode;
  frequency: 'hourly' | 'daily' | 'weekly' | 'every_n_hours' | 'interval' | 'once' | string;
  intervalHours?: number;
  intervalMinutes?: number;
  enabled: boolean;
  status?: string;
  lastRunAt?: string;
  nextRunAt?: string;
  createdAt?: string;
  runHistory?: ScheduleRun[];
  runs?: ScheduleRun[];
}

export interface Connector {
  id: string;
  name: string;
  type: string;
  description?: string;
  enabled: boolean;
  status?: 'connected' | 'ready' | 'error' | 'disabled' | 'unknown' | string;
  baseUrl?: string;
  feedUrl?: string;
  apiKey?: string;
  hasApiKey?: boolean;
  category?: string;
  lastTestedAt?: string;
  lastError?: string;
  builtin?: boolean;
  config?: Record<string, any>;
}

export interface AppSettings {
  llmProvider: string;
  apiKey?: string;
  hasApiKey?: boolean;
  model?: string;
  baseUrl?: string;
  maxSources?: number;
  defaultMode?: ResearchMode;
  saveHistory?: boolean;
}

export interface HealthInfo {
  status: string;
  version?: string;
  uptime?: number;
  modes?: string[];
  connectorsCount?: number;
  schedulesCount?: number;
  llm?: {
    provider?: string;
    configured?: boolean;
    model?: string;
    mode?: string;
  };
}
