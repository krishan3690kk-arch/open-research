import fs from 'node:fs';
import { getConnector, updateConnector } from './store.js';

export const DEFAULT_USER_AGENT = 'OpenResearch/1.0 (+https://github.com/krishan3690kk-arch/open-research)';

export async function fetchWithTimeout(url, options = {}, timeoutMs = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': DEFAULT_USER_AGENT,
        ...(options.headers || {}),
      },
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export function sanitizeConnector(conn) {
  if (!conn) return null;
  return {
    ...conn,
    hasApiKey: Boolean(conn.apiKey && conn.apiKey.length > 0),
    apiKey: conn.apiKey ? '••••••••' : '',
  };
}

export async function testConnectorConnection(id) {
  const conn = getConnector(id);
  if (!conn) return { found: false };

  const start = Date.now();
  let ok = false;
  let message = '';

  try {
    switch (conn.type) {
      case 'openalex': {
        const res = await fetchWithTimeout(`${conn.baseUrl || 'https://api.openalex.org'}/works?search=transformer&per-page=1`);
        ok = res.ok;
        message = ok ? `OpenAlex reachable (HTTP ${res.status})` : `OpenAlex returned HTTP ${res.status}`;
        break;
      }
      case 'arxiv': {
        const res = await fetchWithTimeout(`${conn.baseUrl || 'https://export.arxiv.org/api/query'}?search_query=all:neural&max_results=1`);
        ok = res.ok;
        message = ok ? `arXiv API reachable (HTTP ${res.status})` : `arXiv returned HTTP ${res.status}`;
        break;
      }
      case 'crossref': {
        const res = await fetchWithTimeout(`${conn.baseUrl || 'https://api.crossref.org'}/works?query=machine+learning&rows=1`);
        ok = res.ok;
        message = ok ? `Crossref reachable (HTTP ${res.status})` : `Crossref returned HTTP ${res.status}`;
        break;
      }
      case 'wikipedia': {
        const res = await fetchWithTimeout(`${conn.baseUrl || 'https://en.wikipedia.org/w/api.php'}?action=query&list=search&srsearch=science&srlimit=1&format=json`);
        ok = res.ok;
        message = ok ? `Wikipedia API reachable (HTTP ${res.status})` : `Wikipedia returned HTTP ${res.status}`;
        break;
      }
      case 'github': {
        const headers = conn.apiKey ? { Authorization: `Bearer ${conn.apiKey}` } : {};
        const res = await fetchWithTimeout(`${conn.baseUrl || 'https://api.github.com'}/search/repositories?q=open-source&per_page=1`, { headers });
        ok = res.ok;
        message = ok ? `GitHub API reachable (HTTP ${res.status})` : `GitHub returned HTTP ${res.status}`;
        break;
      }
      case 'duckduckgo': {
        const res = await fetchWithTimeout(`${conn.baseUrl || 'https://api.duckduckgo.com'}/?q=wikipedia&format=json&no_html=1&skip_disambig=1`);
        ok = res.ok;
        message = ok ? `DuckDuckGo reachable (HTTP ${res.status})` : `DuckDuckGo returned HTTP ${res.status}`;
        break;
      }
      case 'rss': {
        const feeds = conn.config?.feedUrls || [];
        const target = conn.baseUrl || feeds[0];
        if (!target) {
          ok = false;
          message = 'Configure at least one RSS/Atom feed URL first.';
        } else {
          const res = await fetchWithTimeout(target);
          ok = res.ok;
          message = ok ? `RSS feed reachable (HTTP ${res.status})` : `RSS feed returned HTTP ${res.status}`;
        }
        break;
      }
      case 'webhook': {
        if (!conn.baseUrl) {
          ok = false;
          message = 'Configure a base URL for this custom webhook/JSON API.';
        } else {
          const qp = conn.config?.queryParam || 'q';
          const sep = conn.baseUrl.includes('?') ? '&' : '?';
          const headers = { ...(conn.config?.headers || {}) };
          if (conn.apiKey) headers.Authorization = `Bearer ${conn.apiKey}`;
          const res = await fetchWithTimeout(`${conn.baseUrl}${sep}${encodeURIComponent(qp)}=test`, { headers });
          ok = res.ok;
          message = ok ? `Endpoint reachable (HTTP ${res.status})` : `Endpoint returned HTTP ${res.status}`;
        }
        break;
      }
      case 'local_folder': {
        const folderPath = conn.config?.folderPath || conn.baseUrl;
        if (!folderPath) {
          ok = false;
          message = 'Configure a local folder path to watch.';
        } else if (fs.existsSync(folderPath) && fs.statSync(folderPath).isDirectory()) {
          const entries = fs.readdirSync(folderPath);
          ok = true;
          message = `Folder accessible (${entries.length} entries found).`;
        } else {
          ok = false;
          message = `Folder does not exist: ${folderPath}`;
        }
        break;
      }
      default: {
        if (!conn.baseUrl) {
          ok = false;
          message = 'No base URL configured.';
        } else {
          const res = await fetchWithTimeout(conn.baseUrl);
          ok = res.ok;
          message = ok ? `Reachable (HTTP ${res.status})` : `Returned HTTP ${res.status}`;
        }
      }
    }
  } catch (err) {
    ok = false;
    message = err.name === 'AbortError' ? 'Connection timed out' : err.message || 'Connection failed';
  }

  const latencyMs = Date.now() - start;
  const testedAt = new Date().toISOString();
  const updated = updateConnector(id, {
    lastTestedAt: testedAt,
    lastStatus: ok ? 'ok' : 'error',
    lastMessage: `${message} (${latencyMs}ms)`,
  });

  return {
    found: true,
    ok,
    status: ok ? 'ok' : 'error',
    latencyMs,
    message,
    testedAt,
    connector: sanitizeConnector(updated),
  };
}
