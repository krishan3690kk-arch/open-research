import fs from 'node:fs';
import path from 'node:path';
import { getSettings, listConnectors, RESEARCH_MODES } from './store.js';
import { fetchWithTimeout } from './connectors.js';
import { retrieveUploadedChunks, getUploadedImagesByIds } from './sources.js';
import { synthesizeAnswer } from './llm.js';

function getDomain(urlStr = '') {
  try {
    return new URL(urlStr).hostname.replace(/^www\./, '');
  } catch {
    return 'source';
  }
}

function reconstructOpenAlexAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const words = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      words[pos] = word;
    }
  }
  return words.filter(Boolean).join(' ').slice(0, 600);
}

function stripTags(str = '') {
  return String(str || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function getEnabledConnector(type) {
  return listConnectors().find((c) => c.type === type && c.enabled);
}

// --- Live Source Fetchers ---

async function searchWikipedia(query, maxResults = 4) {
  const conn = getEnabledConnector('wikipedia');
  if (!conn) return [];
  try {
    const base = conn.baseUrl || 'https://en.wikipedia.org/w/api.php';
    const url = `${base}?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=${maxResults}&utf8=1&format=json`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await res.json();
    const hits = data.query?.search || [];
    return hits.map((h, i) => ({
      id: `wiki_${h.pageid || i}`,
      title: h.title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, '_'))}`,
      snippet: stripTags(h.snippet),
      type: 'web',
      domain: 'en.wikipedia.org',
      authors: [],
      year: h.timestamp ? Number(String(h.timestamp).slice(0, 4)) : null,
      relevanceScore: Number((0.92 - i * 0.06).toFixed(2)),
      isUploaded: false,
    }));
  } catch {
    return [];
  }
}

async function searchDuckDuckGo(query, maxResults = 5) {
  const conn = getEnabledConnector('duckduckgo');
  if (!conn) return [];
  try {
    const base = conn.baseUrl || 'https://api.duckduckgo.com';
    const url = `${base}/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await res.json();
    const items = [];
    if (data.AbstractText && data.AbstractURL) {
      items.push({
        id: 'ddg_abstract',
        title: data.Heading || query,
        url: data.AbstractURL,
        snippet: stripTags(data.AbstractText).slice(0, 600),
        type: 'web',
        domain: getDomain(data.AbstractURL),
        authors: [],
        year: null,
        relevanceScore: 0.94,
        isUploaded: false,
      });
    }
    const topics = Array.isArray(data.RelatedTopics) ? data.RelatedTopics : [];
    for (const topic of topics) {
      if (items.length >= maxResults) break;
      const entry = topic.Text && topic.FirstURL ? topic : null;
      if (!entry) continue;
      items.push({
        id: `ddg_${items.length}`,
        title: entry.Text.split(' - ')[0].slice(0, 90),
        url: entry.FirstURL,
        snippet: stripTags(entry.Text).slice(0, 450),
        type: 'web',
        domain: getDomain(entry.FirstURL),
        authors: [],
        year: null,
        relevanceScore: Number((0.82 - items.length * 0.05).toFixed(2)),
        isUploaded: false,
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function searchOpenAlex(query, maxResults = 5) {
  const conn = getEnabledConnector('openalex');
  if (!conn) return [];
  try {
    const base = conn.baseUrl || 'https://api.openalex.org';
    const url = `${base}/works?search=${encodeURIComponent(query)}&per-page=${maxResults}`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await res.json();
    const works = data.results || [];
    return works.map((w, i) => {
      const authors = (w.authorships || []).map((a) => a.author?.display_name).filter(Boolean).slice(0, 5);
      const abstract = reconstructOpenAlexAbstract(w.abstract_inverted_index);
      const doi = w.doi ? w.doi.replace(/^https?:\/\/doi\.org\//i, '') : null;
      const targetUrl = w.doi || w.primary_location?.landing_page_url || w.id || 'https://openalex.org';
      return {
        id: `oa_${w.id?.split('/').pop() || i}`,
        title: w.display_name || w.title || 'Untitled paper',
        url: targetUrl,
        snippet: abstract || `Published in ${w.primary_location?.source?.display_name || 'scholarly venue'} (${w.publication_year || 'n.d.'}). Cited by ${w.cited_by_count ?? 0}.`,
        type: 'paper',
        domain: 'openalex.org',
        authors,
        year: w.publication_year || null,
        venue: w.primary_location?.source?.display_name || '',
        doi,
        citedBy: w.cited_by_count ?? 0,
        relevanceScore: Number((0.95 - i * 0.05).toFixed(2)),
        isUploaded: false,
      };
    });
  } catch {
    return [];
  }
}

async function searchArxiv(query, maxResults = 4) {
  const conn = getEnabledConnector('arxiv');
  if (!conn) return [];
  try {
    const base = conn.baseUrl || 'https://export.arxiv.org/api/query';
    const url = `${base}?search_query=all:${encodeURIComponent(query)}&start=0&max_results=${maxResults}`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const xml = await res.text();
    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
    return entries.map((entry, i) => {
      const title = stripTags((entry.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || 'arXiv Preprint');
      const idUrl = stripTags((entry.match(/<id>([\s\S]*?)<\/id>/) || [])[1] || 'https://arxiv.org');
      const summary = stripTags((entry.match(/<summary>([\s\S]*?)<\/summary>/) || [])[1] || '').slice(0, 580);
      const published = (entry.match(/<published>(\d{4})/) || [])[1];
      const authorMatches = [...entry.matchAll(/<name>([\s\S]*?)<\/name>/g)].map((m) => stripTags(m[1])).slice(0, 5);
      return {
        id: `arxiv_${i}_${published || ''}`,
        title,
        url: idUrl,
        snippet: summary,
        type: 'paper',
        domain: 'arxiv.org',
        authors: authorMatches,
        year: published ? Number(published) : null,
        venue: 'arXiv Preprint',
        doi: null,
        relevanceScore: Number((0.91 - i * 0.05).toFixed(2)),
        isUploaded: false,
      };
    });
  } catch {
    return [];
  }
}

async function searchCrossref(query, maxResults = 4) {
  const conn = getEnabledConnector('crossref');
  if (!conn) return [];
  try {
    const base = conn.baseUrl || 'https://api.crossref.org';
    const url = `${base}/works?query=${encodeURIComponent(query)}&rows=${maxResults}`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await res.json();
    const items = data.message?.items || [];
    return items.map((item, i) => {
      const title = Array.isArray(item.title) ? item.title[0] : item.title || 'Scholarly work';
      const authors = (item.author || [])
        .map((a) => [a.given, a.family].filter(Boolean).join(' '))
        .filter(Boolean)
        .slice(0, 5);
      const year =
        item.published?.['date-parts']?.[0]?.[0] ||
        item.created?.['date-parts']?.[0]?.[0] ||
        null;
      const venue = Array.isArray(item['container-title']) ? item['container-title'][0] : '';
      const doi = item.DOI || null;
      const snippet = stripTags(item.abstract || `${title}. Published in ${venue || 'academic journal'}${year ? ` (${year})` : ''}.`).slice(0, 560);
      return {
        id: `cr_${i}_${(doi || '').slice(-6)}`,
        title,
        url: item.URL || (doi ? `https://doi.org/${doi}` : 'https://crossref.org'),
        snippet,
        type: 'paper',
        domain: 'crossref.org',
        authors,
        year,
        venue,
        doi,
        relevanceScore: Number((0.86 - i * 0.05).toFixed(2)),
        isUploaded: false,
      };
    });
  } catch {
    return [];
  }
}

async function searchGitHub(query, maxResults = 6) {
  const conn = getEnabledConnector('github');
  if (!conn) return [];
  try {
    const base = conn.baseUrl || 'https://api.github.com';
    const headers = { Accept: 'application/vnd.github+json' };
    if (conn.apiKey) headers.Authorization = `Bearer ${conn.apiKey}`;
    const url = `${base}/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=${maxResults}`;
    const res = await fetchWithTimeout(url, { headers });
    if (!res.ok) return [];
    const data = await res.json();
    const items = data.items || [];
    return items.map((r, i) => ({
      id: `gh_${r.id}`,
      title: r.full_name,
      url: r.html_url,
      snippet: `${r.description || 'No description provided.'} Language: ${r.language || 'Multiple'}. Stars: ${(r.stargazers_count || 0).toLocaleString()}. Forks: ${(r.forks_count || 0).toLocaleString()}.`,
      type: 'code',
      domain: 'github.com',
      authors: r.owner?.login ? [r.owner.login] : [],
      year: r.updated_at ? Number(String(r.updated_at).slice(0, 4)) : null,
      stars: r.stargazers_count || 0,
      language: r.language || '',
      relevanceScore: Number((0.94 - i * 0.04).toFixed(2)),
      isUploaded: false,
    }));
  } catch {
    return [];
  }
}

async function searchRssFeeds(query) {
  const conn = getEnabledConnector('rss');
  if (!conn) return [];
  const urls = [...(conn.config?.feedUrls || [])];
  if (conn.baseUrl && !urls.includes(conn.baseUrl)) urls.unshift(conn.baseUrl);
  if (urls.length === 0) return [];

  const qLower = query.toLowerCase();
  const terms = qLower.split(/\s+/).filter((t) => t.length >= 3);
  const results = [];

  for (const feedUrl of urls.slice(0, 3)) {
    try {
      const res = await fetchWithTimeout(feedUrl, {}, 6000);
      if (!res.ok) continue;
      const xml = await res.text();
      const items = xml.match(/<(?:item|entry)[\s\S]*?<\/(?:item|entry)>/gi) || [];
      for (const item of items.slice(0, 15)) {
        const title = stripTags((item.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
        const desc = stripTags((item.match(/<(?:description|summary|content)[^>]*>([\s\S]*?)<\/(?:description|summary|content)>/i) || [])[1] || '');
        const link = (item.match(/<link[^>]*href=["']([^"']+)["']/i) || item.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1] || feedUrl;
        const hay = `${title} ${desc}`.toLowerCase();
        if (terms.length > 0 && !terms.some((t) => hay.includes(t))) continue;
        results.push({
          id: `rss_${results.length}`,
          title: title || 'Feed Article',
          url: stripTags(link),
          snippet: desc.slice(0, 450),
          type: 'web',
          domain: getDomain(stripTags(link)),
          authors: [],
          year: null,
          relevanceScore: 0.72,
          isUploaded: false,
        });
        if (results.length >= 4) break;
      }
    } catch {
      // ignore unreachable feeds
    }
  }
  return results;
}

async function searchCustomWebhook(query) {
  const conn = getEnabledConnector('webhook');
  if (!conn || !conn.baseUrl) return [];
  try {
    const qp = conn.config?.queryParam || 'q';
    const sep = conn.baseUrl.includes('?') ? '&' : '?';
    const headers = { ...(conn.config?.headers || {}) };
    if (conn.apiKey) headers.Authorization = `Bearer ${conn.apiKey}`;
    const res = await fetchWithTimeout(`${conn.baseUrl}${sep}${encodeURIComponent(qp)}=${encodeURIComponent(query)}`, { headers });
    if (!res.ok) return [];
    const data = await res.json();
    const arr = Array.isArray(data) ? data : data.results || data.items || [];
    return arr.slice(0, 5).map((item, i) => ({
      id: `wh_${i}`,
      title: String(item.title || item.name || 'Webhook Result'),
      url: String(item.url || item.link || conn.baseUrl),
      snippet: stripTags(String(item.snippet || item.description || item.content || '')).slice(0, 500),
      type: 'web',
      domain: getDomain(String(item.url || conn.baseUrl)),
      authors: Array.isArray(item.authors) ? item.authors : [],
      year: item.year || null,
      relevanceScore: 0.75,
      isUploaded: false,
    }));
  } catch {
    return [];
  }
}

async function searchLocalFolder(query) {
  const conn = getEnabledConnector('local_folder');
  const folderPath = conn?.config?.folderPath || conn?.baseUrl;
  if (!conn || !folderPath || !fs.existsSync(folderPath)) return [];
  try {
    const terms = query.toLowerCase().split(/\s+/).filter((t) => t.length >= 2);
    const entries = fs.readdirSync(folderPath).slice(0, 40);
    const allowed = new Set(['.txt', '.md', '.json', '.csv', '.js', '.ts', '.py']);
    const matches = [];
    for (const name of entries) {
      const ext = path.extname(name).toLowerCase();
      if (!allowed.has(ext)) continue;
      const full = path.join(folderPath, name);
      if (!fs.statSync(full).isFile()) continue;
      const content = fs.readFileSync(full, 'utf-8').slice(0, 4000);
      const lower = content.toLowerCase();
      if (terms.length > 0 && !terms.some((t) => lower.includes(t))) continue;
      matches.push({
        id: `local_${name}`,
        title: name,
        url: `file:///${full.replace(/\\/g, '/')}`,
        snippet: content.replace(/\s+/g, ' ').slice(0, 500),
        type: 'document',
        domain: 'Local Folder',
        authors: [],
        year: null,
        relevanceScore: 0.78,
        isUploaded: true,
      });
      if (matches.length >= 3) break;
    }
    return matches;
  } catch {
    return [];
  }
}

function deduplicateAndIndex(sources, maxSources = 10) {
  const seen = new Set();
  const out = [];
  for (const s of sources) {
    if (!s || !s.title) continue;
    const key = `${String(s.title).toLowerCase().slice(0, 55)}|${s.isUploaded ? s.id : s.domain}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  // Keep uploaded explicitly relevant chunks near top
  out.sort((a, b) => {
    const aScore = (a.relevanceScore || 0.5) + (a.isUploaded ? 0.12 : 0);
    const bScore = (b.relevanceScore || 0.5) + (b.isUploaded ? 0.12 : 0);
    return bScore - aScore;
  });
  return out.slice(0, maxSources).map((s, idx) => ({
    ...s,
    index: idx + 1,
    authors: Array.isArray(s.authors) ? s.authors : [],
    year: s.year || null,
    relevanceScore: s.relevanceScore ?? 0.7,
    isUploaded: Boolean(s.isUploaded),
  }));
}

function generateFollowUps(query, mode, sources) {
  const shortQ = query.trim().slice(0, 60);
  const topTitle = sources[0]?.title ? sources[0].title.slice(0, 45) : shortQ;
  switch (mode) {
    case 'academic':
      return [
        `Compare the methodologies used across the top papers on "${shortQ}"`,
        `What are the open limitations and future directions in ${shortQ}?`,
        `Summarize key findings from ${topTitle}`,
      ];
    case 'summarize':
      return [
        `Create a concise executive brief with bulleted action items for "${shortQ}"`,
        `Extract key risks, metrics, and dates mentioned in these sources`,
        `Explain "${shortQ}" in simple terms for a non-technical reader`,
      ];
    case 'fact_check':
      return [
        `What primary peer-reviewed sources address "${shortQ}"?`,
        `Are there common misconceptions related to "${shortQ}"?`,
        `Provide more historical context around "${shortQ}"`,
      ];
    case 'code':
      return [
        `Show an end-to-end example implementation for "${shortQ}"`,
        `Compare the trade-offs between the top repositories for "${shortQ}"`,
        `What are best practices and security pitfalls for "${shortQ}"?`,
      ];
    default:
      return [
        `Give me an academic literature view on "${shortQ}"`,
        `Fact-check the core claims surrounding "${shortQ}"`,
        `Summarize the key takeaways and timeline for "${shortQ}"`,
      ];
  }
}

export async function runResearch({ query, mode = 'general', sourceIds = [], history = [] }) {
  const startedAt = Date.now();
  const safeMode = RESEARCH_MODES.includes(mode) ? mode : 'general';
  const settings = getSettings();
  const maxSources = settings.maxSources || 10;

  const hasExplicitSources = Array.isArray(sourceIds) && sourceIds.length > 0;
  const includeUploaded = hasExplicitSources || settings.includeUploadedByDefault !== false;

  const uploadedChunks = includeUploaded
    ? retrieveUploadedChunks(query, hasExplicitSources ? sourceIds : null, hasExplicitSources ? 6 : 3)
    : [];
  const attachedImages = hasExplicitSources ? getUploadedImagesByIds(sourceIds) : [];

  const tasks = [];
  if (safeMode === 'academic') {
    tasks.push(searchOpenAlex(query, 5), searchArxiv(query, 4), searchCrossref(query, 4));
  } else if (safeMode === 'code') {
    tasks.push(searchGitHub(query, 6), searchWikipedia(query, 2), searchDuckDuckGo(query, 3));
  } else if (safeMode === 'fact_check') {
    tasks.push(searchWikipedia(query, 4), searchDuckDuckGo(query, 4), searchOpenAlex(query, 3));
  } else if (safeMode === 'summarize') {
    // If user explicitly uploaded docs, favor them heavily while still grabbing light web context if needed
    if (!hasExplicitSources) {
      tasks.push(searchWikipedia(query, 4), searchDuckDuckGo(query, 4), searchOpenAlex(query, 2));
    }
  } else {
    // general
    tasks.push(searchWikipedia(query, 4), searchDuckDuckGo(query, 5), searchRssFeeds(query), searchCustomWebhook(query));
  }

  tasks.push(searchLocalFolder(query));

  const settled = await Promise.allSettled(tasks);
  const liveSources = settled
    .filter((r) => r.status === 'fulfilled' && Array.isArray(r.value))
    .flatMap((r) => r.value);

  const combined = deduplicateAndIndex([...uploadedChunks, ...liveSources], maxSources);

  const { answer, verdict, engine } = await synthesizeAnswer({
    query,
    mode: safeMode,
    sources: combined,
    images: attachedImages,
    history,
  });

  return {
    query,
    mode: safeMode,
    answer,
    sources: combined,
    followUps: generateFollowUps(query, safeMode, combined),
    verdict,
    engine,
    durationMs: Date.now() - startedAt,
    createdAt: new Date().toISOString(),
  };
}
