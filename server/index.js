import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import {
  ensureDirs,
  UPLOADS_DIR,
  RESEARCH_MODES,
  listChats,
  getChat,
  createChat,
  appendMessage,
  deleteChat,
  listSources,
  getSource,
  listConnectors,
  addConnector,
  updateConnector,
  deleteConnector,
  listSchedules,
  getSchedule,
  getSettings,
  updateSettings,
  sanitizeSettingsForClient,
  searchLibrary,
} from './src/store.js';
import { ALL_ALLOWED_EXTS, processUploadedFile, deleteUploadedSource } from './src/sources.js';
import { sanitizeConnector, testConnectorConnection } from './src/connectors.js';
import { getLlmStatus } from './src/llm.js';
import { runResearch } from './src/research.js';
import {
  createScheduledTask,
  patchScheduledTask,
  runScheduleNow,
  removeScheduledTask,
  startSchedulerTicker,
  stopSchedulerTicker,
} from './src/scheduler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

ensureDirs();

const app = express();
const PORT = Number(process.env.PORT) || 3847;
const STARTED_AT = Date.now();
const APP_VERSION = '1.0.0';

app.use(cors());
app.use(express.json({ limit: '15mb' }));

// Configure Multer for file uploads
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureDirs();
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeBase = path
      .basename(file.originalname || 'upload', ext)
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 50);
    cb(null, `${Date.now()}_${safeBase}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ext || ALL_ALLOWED_EXTS.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${ext}`));
    }
  },
});

// --- Health ---
app.get('/api/health', (_req, res) => {
  const connectors = listConnectors();
  const schedules = listSchedules();
  const sources = listSources();
  res.json({
    ok: true,
    status: 'ok',
    name: 'OpenResearch',
    version: APP_VERSION,
    uptime: Math.round((Date.now() - STARTED_AT) / 1000),
    uptimeSeconds: Math.round((Date.now() - STARTED_AT) / 1000),
    modes: RESEARCH_MODES,
    connectorsCount: connectors.length,
    enabledConnectorsCount: connectors.filter((c) => c.enabled).length,
    schedulesCount: schedules.length,
    sourcesCount: sources.length,
    llm: {
      ...getLlmStatus(),
      configured: getLlmStatus().hasExternalLlm,
    },
  });
});

// --- Chats ---
app.get('/api/chats', (_req, res) => {
  res.json({ chats: listChats() });
});

app.post('/api/chats', (req, res) => {
  const { title, mode } = req.body || {};
  const chat = createChat({ title, mode });
  res.status(201).json({ chat });
});

app.get('/api/chats/:id', (req, res) => {
  const chat = getChat(req.params.id);
  if (!chat) return res.status(404).json({ error: 'Chat not found' });
  res.json({ chat });
});

app.delete('/api/chats/:id', (req, res) => {
  const removed = deleteChat(req.params.id);
  if (!removed) return res.status(404).json({ error: 'Chat not found' });
  res.json({ ok: true });
});

// --- Research ---
app.post('/api/research', async (req, res) => {
  try {
    const { query, mode = 'general', chatId = null, sourceIds = [] } = req.body || {};
    const cleanQuery = String(query || '').trim();
    if (!cleanQuery) {
      return res.status(400).json({ error: 'Query is required' });
    }
    const safeMode = RESEARCH_MODES.includes(mode) ? mode : 'general';
    let chat = chatId ? getChat(chatId) : null;
    if (!chat) {
      chat = createChat({
        title: cleanQuery.length > 64 ? cleanQuery.slice(0, 61) + '…' : cleanQuery,
        mode: safeMode,
      });
    }

    const history = Array.isArray(chat.messages) ? chat.messages : [];
    const userMsg = appendMessage(chat.id, {
      role: 'user',
      content: cleanQuery,
      mode: safeMode,
      sourceIds: Array.isArray(sourceIds) ? sourceIds : [],
    });

    const result = await runResearch({
      query: cleanQuery,
      mode: safeMode,
      sourceIds: Array.isArray(sourceIds) ? sourceIds : [],
      history,
    });

    const assistantMsg = appendMessage(chat.id, {
      role: 'assistant',
      content: result.answer,
      mode: result.mode,
      sources: result.sources,
      followUps: result.followUps,
      verdict: result.verdict,
      engine: result.engine,
      durationMs: result.durationMs,
    });

    res.json({
      chatId: chat.id,
      chatTitle: chat.title,
      chat: getChat(chat.id),
      message: assistantMsg,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      factCheck: result.verdict,
      ...result,
    });
  } catch (err) {
    console.error('[research] Error:', err);
    res.status(500).json({ error: err.message || 'Research request failed' });
  }
});

// --- Full-text Search ---
app.get('/api/search', (req, res) => {
  const q = String(req.query.q || '');
  const mode = String(req.query.mode || '');
  res.json(searchLibrary({ q, mode }));
});

// --- Uploaded Sources ---
app.get('/api/sources', (_req, res) => {
  res.json({ sources: listSources() });
});

app.get('/api/sources/:id', (req, res) => {
  const src = getSource(req.params.id);
  if (!src) return res.status(404).json({ error: 'Source not found' });
  res.json({
    source: {
      ...src,
      chunkCount: Array.isArray(src.chunks) ? src.chunks.length : 0,
      chunks: undefined,
    },
  });
});

app.get('/api/sources/:id/raw', (req, res) => {
  const src = getSource(req.params.id);
  if (!src || !src.storedPath || !fs.existsSync(src.storedPath)) {
    return res.status(404).json({ error: 'File not found' });
  }
  res.setHeader('Content-Type', src.mimeType || 'application/octet-stream');
  res.sendFile(path.resolve(src.storedPath));
});

app.post('/api/sources/upload', upload.fields([{ name: 'files', maxCount: 10 }, { name: 'file', maxCount: 10 }]), async (req, res) => {
  try {
    const filesObj = req.files && typeof req.files === 'object' ? req.files : {};
    const files = [
      ...(Array.isArray(filesObj.files) ? filesObj.files : []),
      ...(Array.isArray(filesObj.file) ? filesObj.file : []),
    ];
    if (files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded. Use multipart field name "files" or "file".' });
    }
    const processed = [];
    for (const file of files) {
      const src = await processUploadedFile(file);
      processed.push({
        ...src,
        chunkCount: Array.isArray(src.chunks) ? src.chunks.length : 0,
        textPreview: String(src.extractedText || '').slice(0, 400),
        chunks: undefined,
      });
    }
    res.status(201).json({ sources: processed, source: processed[0] });
  } catch (err) {
    console.error('[upload] Error:', err);
    res.status(500).json({ error: err.message || 'Upload processing failed' });
  }
});

app.delete('/api/sources/:id', (req, res) => {
  const ok = deleteUploadedSource(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Source not found' });
  res.json({ ok: true });
});

// --- Connectors ---
app.get('/api/connectors', (_req, res) => {
  res.json({ connectors: listConnectors().map(sanitizeConnector) });
});

app.post('/api/connectors', (req, res) => {
  const { name, type, category, description, baseUrl, apiKey, enabled, config } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Connector name is required' });
  }
  const created = addConnector({ name, type, category, description, baseUrl, apiKey, enabled, config });
  res.status(201).json({ connector: sanitizeConnector(created) });
});

app.patch('/api/connectors/:id', (req, res) => {
  const updated = updateConnector(req.params.id, req.body || {});
  if (!updated) return res.status(404).json({ error: 'Connector not found' });
  res.json({ connector: sanitizeConnector(updated) });
});

app.delete('/api/connectors/:id', (req, res) => {
  const ok = deleteConnector(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Connector not found' });
  res.json({ ok: true });
});

app.post('/api/connectors/:id/test', async (req, res) => {
  const result = await testConnectorConnection(req.params.id);
  if (!result.found) return res.status(404).json({ error: 'Connector not found' });
  res.json(result);
});

// --- Scheduled Tasks ---
app.get('/api/schedules', (_req, res) => {
  res.json({ schedules: listSchedules() });
});

app.get('/api/schedules/:id', (req, res) => {
  const sch = getSchedule(req.params.id);
  if (!sch) return res.status(404).json({ error: 'Schedule not found' });
  res.json({ schedule: sch });
});

app.post('/api/schedules', (req, res) => {
  const { query } = req.body || {};
  if (!query || !String(query).trim()) {
    return res.status(400).json({ error: 'Schedule query is required' });
  }
  const schedule = createScheduledTask(req.body || {});
  res.status(201).json({ schedule });
});

app.patch('/api/schedules/:id', (req, res) => {
  const updated = patchScheduledTask(req.params.id, req.body || {});
  if (!updated) return res.status(404).json({ error: 'Schedule not found' });
  res.json({ schedule: updated });
});

app.delete('/api/schedules/:id', (req, res) => {
  const ok = removeScheduledTask(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Schedule not found' });
  res.json({ ok: true });
});

app.post('/api/schedules/:id/run', async (req, res) => {
  const result = await runScheduleNow(req.params.id);
  if (!result.found) return res.status(404).json({ error: 'Schedule not found' });
  res.json(result);
});

// --- Settings ---
app.get('/api/settings', (_req, res) => {
  res.json({
    settings: sanitizeSettingsForClient(getSettings()),
    llm: getLlmStatus(),
  });
});

app.patch('/api/settings', (req, res) => {
  const updated = updateSettings(req.body || {});
  res.json({
    settings: updated,
    llm: getLlmStatus(),
  });
});

// --- Error handler for API / Multer ---
app.use('/api', (err, _req, res, _next) => {
  console.error('[api error]', err.message);
  res.status(err.status || 400).json({ error: err.message || 'Bad request' });
});

// --- Static Frontend Serving (SPA Fallback) ---
const clientDistDir = path.resolve(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDistDir)) {
  app.use(express.static(clientDistDir));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'API endpoint not found' });
    }
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.json({
      name: 'OpenResearch API',
      version: APP_VERSION,
      status: 'running',
      message: 'API server is running. Build client/dist to serve the full UI here.',
      health: '/api/health',
    });
  });
}

const server = app.listen(PORT, () => {
  startSchedulerTicker();
  console.log(`OpenResearch server listening on http://localhost:${PORT}`);
});

function shutdown() {
  stopSchedulerTicker();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
