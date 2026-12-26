import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const SERVER_ROOT = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(SERVER_ROOT, 'data');
export const UPLOADS_DIR = path.join(SERVER_ROOT, 'uploads');
export const DB_PATH = path.join(DATA_DIR, 'db.json');
export const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');

export const RESEARCH_MODES = ['general', 'academic', 'summarize', 'fact_check', 'code'];

export function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export function generateId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function atomicWriteJson(filePath, data) {
  ensureDirs();
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function safeReadJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf-8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch (err) {
    console.warn(`[store] Failed to read ${filePath}, using fallback:`, err.message);
    return fallback;
  }
}

export function defaultConnectors() {
  const now = new Date().toISOString();
  return [
    {
      id: 'conn_openalex',
      name: 'OpenAlex',
      type: 'openalex',
      category: 'academic',
      description: 'Open scholarly catalog of 250M+ works, authors, institutions, and citations.',
      baseUrl: 'https://api.openalex.org',
      apiKey: '',
      enabled: true,
      isBuiltIn: true,
      config: { maxResults: 6 },
      lastTestedAt: null,
      lastStatus: 'untested',
      lastMessage: '',
      createdAt: now,
    },
    {
      id: 'conn_arxiv',
      name: 'arXiv',
      type: 'arxiv',
      category: 'academic',
      description: 'Open-access preprints in physics, math, CS, q-bio, q-fin, and statistics.',
      baseUrl: 'https://export.arxiv.org/api/query',
      apiKey: '',
      enabled: true,
      isBuiltIn: true,
      config: { maxResults: 5 },
      lastTestedAt: null,
      lastStatus: 'untested',
      lastMessage: '',
      createdAt: now,
    },
    {
      id: 'conn_crossref',
      name: 'Crossref',
      type: 'crossref',
      category: 'academic',
      description: 'DOI registration metadata, journals, conference papers, and citations.',
      baseUrl: 'https://api.crossref.org',
      apiKey: '',
      enabled: true,
      isBuiltIn: true,
      config: { maxResults: 5 },
      lastTestedAt: null,
      lastStatus: 'untested',
      lastMessage: '',
      createdAt: now,
    },
    {
      id: 'conn_wikipedia',
      name: 'Wikipedia',
      type: 'wikipedia',
      category: 'general',
      description: 'Encyclopedic summaries, definitions, and background references.',
      baseUrl: 'https://en.wikipedia.org/w/api.php',
      apiKey: '',
      enabled: true,
      isBuiltIn: true,
      config: { maxResults: 4 },
      lastTestedAt: null,
      lastStatus: 'untested',
      lastMessage: '',
      createdAt: now,
    },
    {
      id: 'conn_github',
      name: 'GitHub Repositories',
      type: 'github',
      category: 'code',
      description: 'Public repository search, stars, languages, and technical descriptions.',
      baseUrl: 'https://api.github.com',
      apiKey: '',
      enabled: true,
      isBuiltIn: true,
      config: { maxResults: 6 },
      lastTestedAt: null,
      lastStatus: 'untested',
      lastMessage: '',
      createdAt: now,
    },
    {
      id: 'conn_ddg',
      name: 'DuckDuckGo Instant Answer',
      type: 'duckduckgo',
      category: 'general',
      description: 'Zero-key instant answers, abstracts, and related web topics.',
      baseUrl: 'https://api.duckduckgo.com',
      apiKey: '',
      enabled: true,
      isBuiltIn: true,
      config: { maxResults: 5 },
      lastTestedAt: null,
      lastStatus: 'untested',
      lastMessage: '',
      createdAt: now,
    },
    {
      id: 'conn_rss',
      name: 'RSS / Atom Feed Reader',
      type: 'rss',
      category: 'feeds',
      description: 'Fetch recent articles from configured RSS or Atom feed URLs.',
      baseUrl: '',
      apiKey: '',
      enabled: false,
      isBuiltIn: true,
      config: { feedUrls: [] },
      lastTestedAt: null,
      lastStatus: 'untested',
      lastMessage: '',
      createdAt: now,
    },
    {
      id: 'conn_webhook',
      name: 'Custom Webhook / JSON API',
      type: 'webhook',
      category: 'custom',
      description: 'Query any custom JSON search endpoint returning title, url, and snippet items.',
      baseUrl: '',
      apiKey: '',
      enabled: false,
      isBuiltIn: true,
      config: { queryParam: 'q', headers: {} },
      lastTestedAt: null,
      lastStatus: 'untested',
      lastMessage: '',
      createdAt: now,
    },
    {
      id: 'conn_local_folder',
      name: 'Local Folder Watch',
      type: 'local_folder',
      category: 'local',
      description: 'Index local markdown, text, or code files from a configured folder path.',
      baseUrl: '',
      apiKey: '',
      enabled: false,
      isBuiltIn: true,
      config: { folderPath: '' },
      lastTestedAt: null,
      lastStatus: 'untested',
      lastMessage: '',
      createdAt: now,
    },
  ];
}

export function defaultSettings() {
  return {
    provider: 'auto', // auto | openai | gemini | anthropic | groq | ollama | custom
    apiKey: '',
    model: '',
    baseUrl: '',
    temperature: 0.2,
    maxSources: 10,
    includeUploadedByDefault: true,
    updatedAt: new Date().toISOString(),
  };
}

function createInitialDb() {
  return {
    version: '1.0.0',
    chats: [],
    sources: [],
    connectors: defaultConnectors(),
    schedules: [],
  };
}

let dbCache = null;
let settingsCache = null;

export function getDb() {
  ensureDirs();
  if (!dbCache) {
    const loaded = safeReadJson(DB_PATH, null);
    if (!loaded || typeof loaded !== 'object') {
      dbCache = createInitialDb();
      atomicWriteJson(DB_PATH, dbCache);
    } else {
      dbCache = {
        version: loaded.version || '1.0.0',
        chats: Array.isArray(loaded.chats) ? loaded.chats : [],
        sources: Array.isArray(loaded.sources) ? loaded.sources : [],
        connectors:
          Array.isArray(loaded.connectors) && loaded.connectors.length > 0
            ? loaded.connectors
            : defaultConnectors(),
        schedules: Array.isArray(loaded.schedules) ? loaded.schedules : [],
      };
    }
  }
  return dbCache;
}

export function saveDb() {
  ensureDirs();
  if (!dbCache) getDb();
  atomicWriteJson(DB_PATH, dbCache);
}

export function getSettings() {
  ensureDirs();
  if (!settingsCache) {
    const loaded = safeReadJson(SETTINGS_PATH, null);
    settingsCache = {
      ...defaultSettings(),
      ...(loaded && typeof loaded === 'object' ? loaded : {}),
    };
  }
  return settingsCache;
}

export function updateSettings(patch = {}) {
  const current = getSettings();
  const allowedProviders = ['auto', 'openai', 'gemini', 'anthropic', 'groq', 'ollama', 'custom'];
  const next = { ...current };

  if (typeof patch.provider === 'string' && allowedProviders.includes(patch.provider)) {
    next.provider = patch.provider;
  }
  if (typeof patch.apiKey === 'string') {
    // Allow masked placeholder to keep existing key
    if (patch.apiKey !== '••••••••') {
      next.apiKey = patch.apiKey.trim();
    }
  }
  if (typeof patch.model === 'string') next.model = patch.model.trim();
  if (typeof patch.baseUrl === 'string') next.baseUrl = patch.baseUrl.trim();
  if (typeof patch.temperature === 'number' && Number.isFinite(patch.temperature)) {
    next.temperature = Math.min(1.5, Math.max(0, patch.temperature));
  }
  if (typeof patch.maxSources === 'number' && Number.isFinite(patch.maxSources)) {
    next.maxSources = Math.min(25, Math.max(3, Math.round(patch.maxSources)));
  }
  if (typeof patch.includeUploadedByDefault === 'boolean') {
    next.includeUploadedByDefault = patch.includeUploadedByDefault;
  }
  next.updatedAt = new Date().toISOString();

  settingsCache = next;
  atomicWriteJson(SETTINGS_PATH, settingsCache);
  return sanitizeSettingsForClient(settingsCache);
}

export function sanitizeSettingsForClient(settings) {
  const s = settings || getSettings();
  return {
    ...s,
    hasApiKey: Boolean(s.apiKey && s.apiKey.length > 0),
    apiKey: s.apiKey ? '••••••••' : '',
    envKeysConfigured: {
      openai: Boolean(process.env.OPENAI_API_KEY),
      gemini: Boolean(process.env.GEMINI_API_KEY),
      anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
      groq: Boolean(process.env.GROQ_API_KEY),
      ollama: Boolean(process.env.OLLAMA_BASE_URL),
    },
  };
}

// --- Chats CRUD ---

export function listChats() {
  const db = getDb();
  return db.chats
    .map((c) => ({
      id: c.id,
      title: c.title,
      mode: c.mode || 'general',
      messageCount: Array.isArray(c.messages) ? c.messages.length : 0,
      sourceCount: Array.isArray(c.messages)
        ? c.messages.reduce((acc, m) => acc + (Array.isArray(m.sources) ? m.sources.length : 0), 0)
        : 0,
      lastMessagePreview:
        Array.isArray(c.messages) && c.messages.length > 0
          ? String(c.messages[c.messages.length - 1].content || '').slice(0, 140)
          : '',
      scheduleId: c.scheduleId || null,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export function getChat(id) {
  const db = getDb();
  return db.chats.find((c) => c.id === id) || null;
}

export function createChat({ title = 'New Research', mode = 'general', scheduleId = null } = {}) {
  const db = getDb();
  const now = new Date().toISOString();
  const safeMode = RESEARCH_MODES.includes(mode) ? mode : 'general';
  const chat = {
    id: generateId('chat'),
    title: String(title || 'New Research').slice(0, 120),
    mode: safeMode,
    scheduleId,
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
  db.chats.unshift(chat);
  saveDb();
  return chat;
}

export function appendMessage(chatId, message) {
  const db = getDb();
  const chat = db.chats.find((c) => c.id === chatId);
  if (!chat) return null;
  const msg = {
    id: generateId('msg'),
    createdAt: new Date().toISOString(),
    ...message,
  };
  chat.messages.push(msg);
  chat.updatedAt = msg.createdAt;
  if (message.mode && RESEARCH_MODES.includes(message.mode)) {
    chat.mode = message.mode;
  }
  saveDb();
  return msg;
}

export function deleteChat(id) {
  const db = getDb();
  const idx = db.chats.findIndex((c) => c.id === id);
  if (idx === -1) return false;
  db.chats.splice(idx, 1);
  saveDb();
  return true;
}

// --- Sources CRUD ---

export function listSources() {
  const db = getDb();
  return [...db.sources]
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map((s) => ({
      ...s,
      chunkCount: Array.isArray(s.chunks) ? s.chunks.length : 0,
      textPreview: String(s.extractedText || '').slice(0, 400),
      // Omit huge base64 or full chunks array from list view
      chunks: undefined,
      dataUrl: s.category === 'image' && s.sizeBytes <= 2 * 1024 * 1024 ? s.dataUrl : undefined,
    }));
}

export function getSource(id) {
  const db = getDb();
  return db.sources.find((s) => s.id === id) || null;
}

export function addSource(source) {
  const db = getDb();
  db.sources.unshift(source);
  saveDb();
  return source;
}

export function deleteSource(id) {
  const db = getDb();
  const idx = db.sources.findIndex((s) => s.id === id);
  if (idx === -1) return null;
  const [removed] = db.sources.splice(idx, 1);
  saveDb();
  return removed;
}

// --- Connectors CRUD ---

export function listConnectors() {
  const db = getDb();
  return db.connectors;
}

export function getConnector(id) {
  const db = getDb();
  return db.connectors.find((c) => c.id === id) || null;
}

export function addConnector(payload) {
  const db = getDb();
  const connector = {
    id: generateId('conn'),
    name: String(payload.name || 'Custom Connector').trim(),
    type: payload.type || 'webhook',
    category: payload.category || 'custom',
    description: String(payload.description || '').trim(),
    baseUrl: String(payload.baseUrl || '').trim(),
    apiKey: String(payload.apiKey || '').trim(),
    enabled: payload.enabled !== undefined ? Boolean(payload.enabled) : true,
    isBuiltIn: false,
    config: payload.config && typeof payload.config === 'object' ? payload.config : {},
    lastTestedAt: null,
    lastStatus: 'untested',
    lastMessage: '',
    createdAt: new Date().toISOString(),
  };
  db.connectors.push(connector);
  saveDb();
  return connector;
}

export function updateConnector(id, patch = {}) {
  const db = getDb();
  const conn = db.connectors.find((c) => c.id === id);
  if (!conn) return null;

  if (typeof patch.name === 'string' && patch.name.trim()) conn.name = patch.name.trim();
  if (typeof patch.description === 'string') conn.description = patch.description.trim();
  if (typeof patch.baseUrl === 'string') conn.baseUrl = patch.baseUrl.trim();
  if (typeof patch.apiKey === 'string') {
    if (patch.apiKey !== '••••••••') conn.apiKey = patch.apiKey.trim();
  }
  if (typeof patch.enabled === 'boolean') conn.enabled = patch.enabled;
  if (patch.config && typeof patch.config === 'object') {
    conn.config = { ...(conn.config || {}), ...patch.config };
  }
  if (patch.lastTestedAt !== undefined) conn.lastTestedAt = patch.lastTestedAt;
  if (patch.lastStatus !== undefined) conn.lastStatus = patch.lastStatus;
  if (patch.lastMessage !== undefined) conn.lastMessage = patch.lastMessage;

  saveDb();
  return conn;
}

export function deleteConnector(id) {
  const db = getDb();
  const idx = db.connectors.findIndex((c) => c.id === id);
  if (idx === -1) return false;
  db.connectors.splice(idx, 1);
  saveDb();
  return true;
}

// --- Schedules CRUD ---

export function listSchedules() {
  const db = getDb();
  return [...db.schedules].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export function getSchedule(id) {
  const db = getDb();
  return db.schedules.find((s) => s.id === id) || null;
}

export function addSchedule(schedule) {
  const db = getDb();
  db.schedules.unshift(schedule);
  saveDb();
  return schedule;
}

export function updateSchedule(id, patch = {}) {
  const db = getDb();
  const sch = db.schedules.find((s) => s.id === id);
  if (!sch) return null;
  Object.assign(sch, patch);
  saveDb();
  return sch;
}

export function deleteSchedule(id) {
  const db = getDb();
  const idx = db.schedules.findIndex((s) => s.id === id);
  if (idx === -1) return false;
  db.schedules.splice(idx, 1);
  saveDb();
  return true;
}

// --- Full-text Search ---

function makeSnippet(text, queryTerms) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();
  let bestPos = -1;
  for (const term of queryTerms) {
    const pos = lower.indexOf(term);
    if (pos !== -1 && (bestPos === -1 || pos < bestPos)) {
      bestPos = pos;
    }
  }
  if (bestPos === -1) return clean.slice(0, 180) + (clean.length > 180 ? '…' : '');
  const start = Math.max(0, bestPos - 60);
  const end = Math.min(clean.length, bestPos + 140);
  return (start > 0 ? '…' : '') + clean.slice(start, end) + (end < clean.length ? '…' : '');
}

function scoreText(text, lowerQuery, terms) {
  if (!text) return 0;
  const lower = String(text).toLowerCase();
  let score = 0;
  if (lower.includes(lowerQuery)) score += 12;
  for (const t of terms) {
    const idx = lower.indexOf(t);
    if (idx !== -1) {
      score += 4;
      // bonus for multiple occurrences (capped)
      const matches = lower.split(t).length - 1;
      score += Math.min(matches - 1, 5);
    }
  }
  return score;
}

export function searchLibrary({ q = '', mode = '' } = {}) {
  const db = getDb();
  const query = String(q || '').trim();
  const modeFilter = mode && RESEARCH_MODES.includes(mode) ? mode : '';
  const lowerQuery = query.toLowerCase();
  const terms = lowerQuery
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  if (!query) {
    const recentChats = listChats()
      .filter((c) => !modeFilter || c.mode === modeFilter)
      .slice(0, 12)
      .map((c) => ({
        type: 'chat',
        id: c.id,
        chatId: c.id,
        title: c.title,
        mode: c.mode,
        snippet: c.lastMessagePreview || 'Empty research thread',
        score: 1,
        timestamp: c.updatedAt,
      }));
    return {
      query: '',
      mode: modeFilter || null,
      total: recentChats.length,
      results: recentChats,
    };
  }

  const effectiveTerms = terms.length > 0 ? terms : [lowerQuery];
  const results = [];

  // Search chats & messages
  for (const chat of db.chats) {
    if (modeFilter && chat.mode !== modeFilter) continue;
    const titleScore = scoreText(chat.title, lowerQuery, effectiveTerms) * 1.6;
    if (titleScore > 0) {
      results.push({
        type: 'chat',
        id: chat.id,
        chatId: chat.id,
        title: chat.title,
        mode: chat.mode || 'general',
        snippet: makeSnippet(
          chat.messages?.[chat.messages.length - 1]?.content || chat.title,
          effectiveTerms
        ),
        score: Number(titleScore.toFixed(2)),
        timestamp: chat.updatedAt,
      });
    }

    for (const msg of chat.messages || []) {
      const msgScore = scoreText(msg.content, lowerQuery, effectiveTerms);
      if (msgScore > 0) {
        results.push({
          type: 'message',
          id: msg.id,
          chatId: chat.id,
          role: msg.role,
          title: chat.title,
          mode: msg.mode || chat.mode || 'general',
          snippet: makeSnippet(msg.content, effectiveTerms),
          score: Number(msgScore.toFixed(2)),
          timestamp: msg.createdAt,
        });
      }
    }
  }

  // Search uploaded sources
  if (!modeFilter) {
    for (const src of db.sources) {
      const nameScore = scoreText(src.originalName || src.title, lowerQuery, effectiveTerms) * 1.5;
      const textScore = scoreText(src.extractedText, lowerQuery, effectiveTerms);
      const total = nameScore + textScore;
      if (total > 0) {
        results.push({
          type: 'source',
          id: src.id,
          sourceId: src.id,
          title: src.originalName || src.title,
          category: src.category,
          snippet: makeSnippet(src.extractedText || src.summary || src.originalName, effectiveTerms),
          score: Number(total.toFixed(2)),
          timestamp: src.createdAt,
        });
      }
    }
  }

  // Search scheduled task reports
  for (const sch of db.schedules) {
    if (modeFilter && sch.mode !== modeFilter) continue;
    const baseScore =
      scoreText(sch.title, lowerQuery, effectiveTerms) * 1.3 +
      scoreText(sch.query, lowerQuery, effectiveTerms);
    if (baseScore > 0) {
      results.push({
        type: 'schedule',
        id: sch.id,
        scheduleId: sch.id,
        chatId: sch.history?.[0]?.chatId || null,
        title: sch.title,
        mode: sch.mode || 'general',
        snippet: makeSnippet(sch.history?.[0]?.summary || sch.query, effectiveTerms),
        score: Number(baseScore.toFixed(2)),
        timestamp: sch.lastRunAt || sch.createdAt,
      });
    }
  }

  results.sort((a, b) => b.score - a.score || String(b.timestamp).localeCompare(String(a.timestamp)));

  return {
    query,
    mode: modeFilter || null,
    total: results.length,
    results: results.slice(0, 40),
  };
}
