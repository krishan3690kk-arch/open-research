import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { UPLOADS_DIR, generateId, addSource, getDb, deleteSource as removeSourceFromDb } from './store.js';

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);
const DOC_EXTS = new Set(['.txt', '.md', '.markdown', '.csv', '.json', '.pdf', '.html', '.htm', '.xml', '.log', '.rst']);
const CODE_EXTS = new Set([
  '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.py', '.java', '.cpp', '.cc', '.c', '.h',
  '.hpp', '.rs', '.go', '.rb', '.php', '.sql', '.sh', '.bash', '.ps1', '.yaml', '.yml',
  '.toml', '.ini', '.css', '.scss', '.vue', '.svelte', '.kt', '.swift',
]);

export const ALL_ALLOWED_EXTS = new Set([...IMAGE_EXTS, ...DOC_EXTS, ...CODE_EXTS]);

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'are', 'from', 'was', 'were', 'been', 'have',
  'has', 'had', 'not', 'but', 'what', 'all', 'can', 'when', 'who', 'will', 'more', 'about',
  'into', 'than', 'then', 'them', 'these', 'some', 'such', 'only', 'over', 'also', 'which',
  'their', 'there', 'would', 'could', 'should', 'how', 'why', 'where', 'does', 'did', 'you',
  'your', 'our', 'use', 'using', 'used', 'based', 'between', 'within', 'through',
]);

export function classifyFile(filename = '') {
  const ext = path.extname(filename).toLowerCase();
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (CODE_EXTS.has(ext)) return 'code';
  if (DOC_EXTS.has(ext)) return 'document';
  return 'unknown';
}

export function tokenize(text = '') {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9_+#.-]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

export function chunkText(text = '', chunkSize = 900, overlap = 150) {
  const clean = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  if (clean.length <= chunkSize) {
    return [{ index: 0, text: clean, tokens: tokenize(clean) }];
  }
  const chunks = [];
  let start = 0;
  let idx = 0;
  while (start < clean.length) {
    let end = Math.min(clean.length, start + chunkSize);
    if (end < clean.length) {
      const nl = clean.lastIndexOf('\n', end);
      const sp = clean.lastIndexOf(' ', end);
      if (nl > start + chunkSize * 0.6) end = nl;
      else if (sp > start + chunkSize * 0.6) end = sp;
    }
    const piece = clean.slice(start, end).trim();
    if (piece.length > 0) {
      chunks.push({ index: idx++, text: piece, tokens: tokenize(piece) });
    }
    if (end >= clean.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

function stripHtml(html = '') {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function decodePdfLiteral(str) {
  return str
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

function extractTextFromPdfBuffer(buffer) {
  // Pure-JS PDF text extractor supporting uncompressed text streams and FlateDecode streams
  const raw = buffer.toString('latin1');
  const pieces = [];

  const extractFromSegment = (seg) => {
    const tjMatches = seg.match(/\((?:\\.|[^\\()])*\)\s*Tj/g);
    if (tjMatches) {
      for (const m of tjMatches) {
        const inner = m.slice(1, m.lastIndexOf(')'));
        const decoded = decodePdfLiteral(inner).trim();
        if (decoded) pieces.push(decoded);
      }
    }
    const tjArrMatches = seg.match(/\[[\s\S]*?\]\s*TJ/g);
    if (tjArrMatches) {
      for (const arr of tjArrMatches) {
        const strings = arr.match(/\((?:\\.|[^\\()])*\)/g) || [];
        const line = strings.map((s) => decodePdfLiteral(s.slice(1, -1))).join('');
        if (line.trim()) pieces.push(line.trim());
      }
    }
  };

  // First try raw uncompressed text operators
  extractFromSegment(raw);

  // Also try inflating FlateDecode streams
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  let streamCount = 0;
  while ((match = streamRegex.exec(raw)) !== null && streamCount < 60) {
    streamCount++;
    const streamStr = match[1];
    const streamBuf = Buffer.from(streamStr, 'latin1');
    try {
      const inflated = zlib.inflateSync(streamBuf).toString('latin1');
      if (inflated.includes('Tj') || inflated.includes('TJ')) {
        extractFromSegment(inflated);
      }
    } catch {
      // Not a FlateDecode stream or compressed differently — ignore
    }
  }

  const text = pieces
    .join(' ')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (text.length >= 25) {
    return { text, note: 'Extracted text from PDF streams (pure-JS parser).' };
  }
  return {
    text: '',
    note: 'This PDF appears to be scanned/image-only or uses unsupported compression/font encoding. Convert it to text/markdown or attach page images with a vision-capable LLM for full reading.',
  };
}

function getImageDimensions(buffer, ext) {
  try {
    if (ext === '.png' && buffer.length >= 24) {
      return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
    }
    if (ext === '.gif' && buffer.length >= 10) {
      return { width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) };
    }
    if ((ext === '.jpg' || ext === '.jpeg') && buffer.length > 4) {
      let i = 2;
      while (i < buffer.length - 9) {
        if (buffer[i] !== 0xff) break;
        const marker = buffer[i + 1];
        if (marker >= 0xc0 && marker <= 0xc3) {
          return { height: buffer.readUInt16BE(i + 5), width: buffer.readUInt16BE(i + 7) };
        }
        const len = buffer.readUInt16BE(i + 2);
        if (len < 2) break;
        i += 2 + len;
      }
    }
    if (ext === '.svg') {
      const s = buffer.toString('utf-8');
      const wm = s.match(/\bwidth=["']?(\d+)/i);
      const hm = s.match(/\bheight=["']?(\d+)/i);
      if (wm && hm) return { width: Number(wm[1]), height: Number(hm[1]) };
    }
  } catch {
    // ignore metadata parse error
  }
  return null;
}

export function getMimeType(ext, fallback = 'application/octet-stream') {
  const map = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.txt': 'text/plain',
    '.md': 'text/markdown',
    '.markdown': 'text/markdown',
    '.csv': 'text/csv',
    '.json': 'application/json',
    '.pdf': 'application/pdf',
    '.html': 'text/html',
    '.htm': 'text/html',
    '.xml': 'application/xml',
    '.log': 'text/plain',
    '.js': 'text/javascript',
    '.ts': 'text/typescript',
    '.py': 'text/x-python',
  };
  return map[ext] || fallback;
}

export async function processUploadedFile(file) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const category = classifyFile(file.originalname || '');
  const id = generateId('src');
  const storedPath = file.path;
  const buffer = fs.readFileSync(storedPath);
  const mimeType = getMimeType(ext, file.mimetype);

  let extractedText = '';
  let note = '';
  let dimensions = null;
  let dataUrl = null;

  if (category === 'image') {
    dimensions = getImageDimensions(buffer, ext);
    if (buffer.length <= 4 * 1024 * 1024) {
      dataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
    }
    if (ext === '.svg') {
      const svgText = stripHtml(buffer.toString('utf-8'));
      extractedText = svgText
        ? `SVG image "${file.originalname}" (${dimensions ? `${dimensions.width}x${dimensions.height}` : 'vector'}). Text content: ${svgText}`
        : `SVG image "${file.originalname}" (${dimensions ? `${dimensions.width}x${dimensions.height}` : 'vector'}).`;
    } else {
      extractedText = `Image attachment "${file.originalname}" (${mimeType}, ${(buffer.length / 1024).toFixed(1)} KB${dimensions ? `, ${dimensions.width}×${dimensions.height}px` : ''}). Configure a vision-capable LLM (OpenAI, Gemini, Anthropic) in Settings to inspect visual details directly.`;
    }
    note = dimensions ? `Image ${dimensions.width}×${dimensions.height}px` : 'Image metadata indexed';
  } else if (ext === '.pdf') {
    const res = extractTextFromPdfBuffer(buffer);
    extractedText = res.text;
    note = res.note;
  } else if (ext === '.html' || ext === '.htm' || ext === '.xml') {
    extractedText = stripHtml(buffer.toString('utf-8'));
    note = 'Parsed HTML/XML text content';
  } else if (ext === '.json') {
    const raw = buffer.toString('utf-8');
    try {
      extractedText = JSON.stringify(JSON.parse(raw), null, 2);
      note = 'Parsed and formatted JSON';
    } catch {
      extractedText = raw;
      note = 'Stored raw JSON text';
    }
  } else {
    extractedText = buffer.toString('utf-8');
    note = category === 'code' ? `Indexed source code (${ext.slice(1) || 'code'})` : 'Indexed full text document';
  }

  const trimmedText = extractedText.slice(0, 200000);
  const chunks = chunkText(trimmedText);

  const source = {
    id,
    title: file.originalname,
    originalName: file.originalname,
    storedName: path.basename(storedPath),
    storedPath,
    ext,
    category: category === 'unknown' ? 'document' : category,
    mimeType,
    sizeBytes: buffer.length,
    dimensions,
    note,
    extractedText: trimmedText,
    dataUrl,
    chunks,
    createdAt: new Date().toISOString(),
  };

  return addSource(source);
}

export function deleteUploadedSource(id) {
  const removed = removeSourceFromDb(id);
  if (!removed) return false;
  if (removed.storedPath && fs.existsSync(removed.storedPath)) {
    try {
      fs.unlinkSync(removed.storedPath);
    } catch {
      // ignore unlink errors
    }
  }
  return true;
}

// BM25-inspired chunk scoring across uploaded sources
export function retrieveUploadedChunks(query, sourceIds = null, topK = 5) {
  const db = getDb();
  const queryTokens = tokenize(query);
  const sources = Array.isArray(sourceIds) && sourceIds.length > 0
    ? db.sources.filter((s) => sourceIds.includes(s.id))
    : db.sources;

  if (sources.length === 0) return [];

  const allChunks = [];
  for (const src of sources) {
    if (Array.isArray(src.chunks) && src.chunks.length > 0) {
      for (const ch of src.chunks) {
        allChunks.push({ source: src, chunk: ch });
      }
    } else if (src.extractedText) {
      allChunks.push({
        source: src,
        chunk: { index: 0, text: src.extractedText.slice(0, 900), tokens: tokenize(src.extractedText) },
      });
    }
  }

  if (allChunks.length === 0) return [];

  // If user explicitly attached specific source IDs and query has no overlap (e.g., "summarize this"), return leading chunks
  const N = allChunks.length;
  const avgLen = allChunks.reduce((a, c) => a + (c.chunk.tokens?.length || 1), 0) / N || 1;
  const df = new Map();
  for (const term of new Set(queryTokens)) {
    let count = 0;
    for (const item of allChunks) {
      if ((item.chunk.tokens || []).includes(term)) count++;
    }
    df.set(term, count);
  }

  const k1 = 1.5;
  const b = 0.75;

  const scored = allChunks.map(({ source, chunk }) => {
    const tokens = chunk.tokens || tokenize(chunk.text);
    const len = tokens.length || 1;
    let score = 0;
    if (queryTokens.length > 0) {
      const freq = new Map();
      for (const t of tokens) freq.set(t, (freq.get(t) || 0) + 1);
      for (const qt of queryTokens) {
        const f = freq.get(qt) || 0;
        if (f === 0) continue;
        const nq = df.get(qt) || 0;
        const idf = Math.log(1 + (N - nq + 0.5) / (nq + 0.5));
        score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + b * (len / avgLen))));
      }
    }
    // Boost explicitly attached sources
    const isExplicit = Array.isArray(sourceIds) && sourceIds.includes(source.id);
    if (isExplicit && score === 0) score = 0.5;
    if (isExplicit) score *= 1.4;

    return {
      source,
      chunk,
      score,
      isExplicit,
    };
  });

  scored.sort((a, b2) => b2.score - a.score || a.chunk.index - b2.chunk.index);

  const selected = [];
  const perSourceCount = new Map();
  for (const item of scored) {
    if (item.score <= 0 && !item.isExplicit) continue;
    const count = perSourceCount.get(item.source.id) || 0;
    if (count >= 2 && selected.length < topK) continue;
    selected.push(item);
    perSourceCount.set(item.source.id, count + 1);
    if (selected.length >= topK) break;
  }

  // Fallback for explicit sources if somehow none selected
  if (selected.length === 0 && Array.isArray(sourceIds) && sourceIds.length > 0) {
    for (const item of scored.slice(0, topK)) {
      selected.push(item);
    }
  }

  return selected.map((item) => ({
    id: `${item.source.id}_c${item.chunk.index}`,
    sourceId: item.source.id,
    title: item.source.originalName || item.source.title,
    url: `/api/sources/${item.source.id}/raw`,
    snippet: item.chunk.text.slice(0, 650),
    type: item.source.category === 'image' ? 'image' : item.source.category === 'code' ? 'code' : 'document',
    domain: 'Uploaded Source',
    authors: [],
    year: new Date(item.source.createdAt).getFullYear(),
    relevanceScore: Math.min(1, Number((item.score > 0 ? Math.min(0.99, 0.5 + item.score * 0.08) : 0.65).toFixed(2))),
    isUploaded: true,
    category: item.source.category,
    mimeType: item.source.mimeType,
    dataUrl: item.source.category === 'image' ? item.source.dataUrl : undefined,
    note: item.source.note,
  }));
}

export function getUploadedImagesByIds(sourceIds = []) {
  if (!Array.isArray(sourceIds) || sourceIds.length === 0) return [];
  const db = getDb();
  return db.sources
    .filter((s) => sourceIds.includes(s.id) && s.category === 'image')
    .map((s) => ({
      id: s.id,
      title: s.originalName,
      mimeType: s.mimeType,
      dimensions: s.dimensions,
      sizeBytes: s.sizeBytes,
      dataUrl: s.dataUrl,
      note: s.note,
    }));
}
