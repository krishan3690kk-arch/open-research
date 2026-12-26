import { getSettings } from './store.js';
import { fetchWithTimeout } from './connectors.js';
import { tokenize } from './sources.js';

export function resolveLlmConfig() {
  const s = getSettings();
  const provider = s.provider || 'auto';

  const pick = (p) => {
    switch (p) {
      case 'openai': {
        const key = s.apiKey || process.env.OPENAI_API_KEY || '';
        return key ? { provider: 'openai', apiKey: key, model: s.model || 'gpt-4o-mini', baseUrl: s.baseUrl || 'https://api.openai.com/v1', temperature: s.temperature ?? 0.2 } : null;
      }
      case 'gemini': {
        const key = s.apiKey || process.env.GEMINI_API_KEY || '';
        return key ? { provider: 'gemini', apiKey: key, model: s.model || 'gemini-2.0-flash', baseUrl: s.baseUrl || 'https://generativelanguage.googleapis.com/v1beta', temperature: s.temperature ?? 0.2 } : null;
      }
      case 'anthropic': {
        const key = s.apiKey || process.env.ANTHROPIC_API_KEY || '';
        return key ? { provider: 'anthropic', apiKey: key, model: s.model || 'claude-3-5-sonnet-latest', baseUrl: s.baseUrl || 'https://api.anthropic.com/v1', temperature: s.temperature ?? 0.2 } : null;
      }
      case 'groq': {
        const key = s.apiKey || process.env.GROQ_API_KEY || '';
        return key ? { provider: 'groq', apiKey: key, model: s.model || 'llama-3.3-70b-versatile', baseUrl: s.baseUrl || 'https://api.groq.com/openai/v1', temperature: s.temperature ?? 0.2 } : null;
      }
      case 'ollama': {
        const baseUrl = s.baseUrl || process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
        if (s.provider === 'ollama' || process.env.OLLAMA_BASE_URL) {
          return { provider: 'ollama', apiKey: '', model: s.model || 'llama3.2', baseUrl, temperature: s.temperature ?? 0.2 };
        }
        return null;
      }
      case 'custom': {
        if (s.baseUrl) {
          return { provider: 'custom', apiKey: s.apiKey || '', model: s.model || 'gpt-4o-mini', baseUrl: s.baseUrl, temperature: s.temperature ?? 0.2 };
        }
        return null;
      }
      default:
        return null;
    }
  };

  if (provider !== 'auto') {
    const chosen = pick(provider);
    if (chosen) return chosen;
    return { provider: 'extractive', model: 'built-in-extractive-v1', isExtractive: true };
  }

  for (const candidate of ['openai', 'gemini', 'anthropic', 'groq', 'ollama', 'custom']) {
    const cfg = pick(candidate);
    if (cfg) return cfg;
  }
  return { provider: 'extractive', model: 'built-in-extractive-v1', isExtractive: true };
}

export function getLlmStatus() {
  const cfg = resolveLlmConfig();
  return {
    provider: cfg.provider,
    model: cfg.model,
    mode: cfg.isExtractive ? 'extractive' : 'llm',
    ready: true,
    hasExternalLlm: !cfg.isExtractive,
  };
}

function buildSystemPrompt(mode) {
  const base =
    'You are OpenResearch, a source-grounded research assistant. Answer ONLY from the provided numbered sources [1], [2], etc. Cite claims inline using [n] markers matching the source index. Never invent citations or fake URLs. Use clean GitHub-flavored Markdown.';
  switch (mode) {
    case 'academic':
      return `${base} Focus on scholarly rigor: synthesize findings across papers, mention authors/years/venues where available, highlight consensus vs open questions, and include a concise literature overview.`;
    case 'summarize':
      return `${base} Structure your answer with: ## Executive Summary, ## Key Takeaways, ## Structured Outline, and ## Notable Entities & Dates.`;
    case 'fact_check':
      return `${base} Critically verify the claim(s). Start with a clear verdict line: "Verdict: <Supported|Mostly Supported|Mixed|Refuted|Unverified> (Confidence: <0-100>%)", then provide ## Claim Breakdown, ## Supporting Evidence, and ## Contradicting / Qualifying Evidence with inline citations.`;
    case 'code':
      return `${base} Act as a senior engineer. Provide concise architecture context, highlight top relevant repositories from the sources, and include practical, well-commented fenced code blocks with language tags.`;
    default:
      return `${base} Provide a clear, direct synthesis with scannable headings or bullets and accurate inline citations.`;
  }
}

function buildSourcesContext(sources) {
  if (!sources || sources.length === 0) return 'No live or uploaded sources were retrieved.';
  return sources
    .map((s) => {
      const meta = [
        s.domain,
        s.year ? `Year: ${s.year}` : '',
        s.authors?.length ? `Authors: ${s.authors.slice(0, 4).join(', ')}` : '',
        s.venue ? `Venue: ${s.venue}` : '',
        s.stars !== undefined ? `Stars: ${s.stars}` : '',
        s.language ? `Lang: ${s.language}` : '',
        s.isUploaded ? 'UPLOADED USER SOURCE' : '',
      ]
        .filter(Boolean)
        .join(' | ');
      return `[${s.index}] ${s.title}\nURL: ${s.url}\nMeta: ${meta}\nExcerpt: ${s.snippet}`;
    })
    .join('\n\n');
}

async function callOpenAiCompatible(cfg, systemPrompt, userText, images = []) {
  const url = `${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`;
  const userContent =
    images.length > 0
      ? [
          { type: 'text', text: userText },
          ...images
            .filter((img) => img.dataUrl)
            .map((img) => ({ type: 'image_url', image_url: { url: img.dataUrl } })),
        ]
      : userText;

  const headers = { 'Content-Type': 'application/json' };
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;

  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: cfg.model,
        temperature: cfg.temperature,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
      }),
    },
    30000
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`LLM HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content?.trim() || '';
}

async function callGemini(cfg, systemPrompt, userText, images = []) {
  const url = `${cfg.baseUrl.replace(/\/$/, '')}/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
  const parts = [{ text: `${systemPrompt}\n\n${userText}` }];
  for (const img of images) {
    if (img.dataUrl && img.dataUrl.includes(',')) {
      const base64 = img.dataUrl.split(',')[1];
      parts.push({ inline_data: { mime_type: img.mimeType || 'image/png', data: base64 } });
    }
  }
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: cfg.temperature },
      }),
    },
    30000
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim() || '';
}

async function callAnthropic(cfg, systemPrompt, userText, images = []) {
  const url = `${cfg.baseUrl.replace(/\/$/, '')}/messages`;
  const content = [];
  for (const img of images) {
    if (img.dataUrl && img.dataUrl.includes(',')) {
      const base64 = img.dataUrl.split(',')[1];
      content.push({
        type: 'image',
        source: { type: 'base64', media_type: img.mimeType || 'image/png', data: base64 },
      });
    }
  }
  content.push({ type: 'text', text: userText });

  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: 1800,
        temperature: cfg.temperature,
        system: systemPrompt,
        messages: [{ role: 'user', content }],
      }),
    },
    30000
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Anthropic HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  return data.content?.map((c) => c.text || '').join('').trim() || '';
}

async function callOllama(cfg, systemPrompt, userText) {
  const url = `${cfg.baseUrl.replace(/\/$/, '')}/api/chat`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: cfg.model,
        stream: false,
        options: { temperature: cfg.temperature },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userText },
        ],
      }),
    },
    45000
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Ollama HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  return data.message?.content?.trim() || '';
}

// --- Extractive Multi-Source Synthesis (Zero API Key Required) ---

function splitSentences(text = '') {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25 && s.length <= 420);
}

function rankSentences(query, sources, maxSentences = 8) {
  const qTokens = new Set(tokenize(query));
  const candidates = [];

  for (const src of sources) {
    const sents = splitSentences(src.snippet);
    const pool = sents.length > 0 ? sents : [String(src.snippet || '').trim()].filter(Boolean);
    pool.forEach((sentence, idx) => {
      const sTokens = tokenize(sentence);
      let overlap = 0;
      for (const t of qTokens) {
        if (sTokens.includes(t)) overlap += 1;
      }
      const coverage = qTokens.size > 0 ? overlap / qTokens.size : 0;
      const uploadBoost = src.isUploaded ? 0.35 : 0;
      const leadBoost = idx === 0 ? 0.15 : 0;
      const score = coverage * 2 + overlap * 0.25 + (src.relevanceScore || 0.5) * 0.4 + uploadBoost + leadBoost;
      candidates.push({ sentence, source: src, score });
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  const picked = [];
  const seen = new Set();
  for (const item of candidates) {
    const key = item.sentence.toLowerCase().slice(0, 60);
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(item);
    if (picked.length >= maxSentences) break;
  }
  return picked;
}

function extractEntitiesAndDates(sources) {
  const text = sources.map((s) => `${s.title} ${s.snippet}`).join(' ');
  const years = [...new Set(text.match(/\b(19|20)\d{2}\b/g) || [])].sort().slice(-10);
  const entityMatches = text.match(/\b[A-Z][a-zA-Z0-9]+(?:\s+[A-Z][a-zA-Z0-9]+){0,2}\b/g) || [];
  const ignore = new Set(['The', 'This', 'That', 'These', 'Those', 'With', 'From', 'When', 'What', 'Where', 'Which', 'Also', 'However', 'Source', 'Uploaded', 'Image', 'Abstract', 'Paper', 'Study', 'Using', 'Based']);
  const counts = new Map();
  for (const e of entityMatches) {
    if (e.length < 3 || ignore.has(e)) continue;
    counts.set(e, (counts.get(e) || 0) + 1);
  }
  const entities = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name]) => name);
  return { years, entities };
}

export function evaluateFactCheck(query, sources) {
  const qLower = String(query || '').toLowerCase();
  const qTokens = tokenize(query);
  const negationWords = /\b(not|false|incorrect|debunked|myth|hoax|no evidence|disproven|wrong|refuted|contradicts|unlikely|cannot|never)\b/i;
  const supportWords = /\b(is|are|was|were|confirmed|verified|proven|shows|demonstrates|found|according|established|evidence|supports|true|accurate)\b/i;

  const evidenceFor = [];
  const evidenceAgainst = [];

  for (const src of sources) {
    const sText = `${src.title} ${src.snippet}`;
    const sTokens = new Set(tokenize(sText));
    let overlap = 0;
    for (const t of qTokens) if (sTokens.has(t)) overlap++;
    const ratio = qTokens.size > 0 ? overlap / qTokens.size : 0;
    if (ratio < 0.15 && !src.isUploaded) continue;

    const hasNeg = negationWords.test(src.snippet);
    const hasSup = supportWords.test(src.snippet);
    const snippetShort = splitSentences(src.snippet)[0] || src.snippet.slice(0, 220);

    if (hasNeg && !hasSup) {
      evidenceAgainst.push({ index: src.index, title: src.title, url: src.url, excerpt: snippetShort, overlap: Number(ratio.toFixed(2)) });
    } else if (hasNeg && hasSup && (qLower.includes('myth') || qLower.includes('false') || src.snippet.toLowerCase().includes('misconception'))) {
      evidenceAgainst.push({ index: src.index, title: src.title, url: src.url, excerpt: snippetShort, overlap: Number(ratio.toFixed(2)) });
    } else {
      evidenceFor.push({ index: src.index, title: src.title, url: src.url, excerpt: snippetShort, overlap: Number(ratio.toFixed(2)) });
    }
  }

  let label = 'Unverified';
  let confidence = 32;
  const forCount = evidenceFor.length;
  const againstCount = evidenceAgainst.length;
  const total = forCount + againstCount;

  if (total === 0) {
    label = 'Unverified';
    confidence = 28;
  } else if (forCount >= 3 && againstCount === 0) {
    label = 'Supported';
    confidence = Math.min(92, 68 + forCount * 5);
  } else if (forCount >= 1 && againstCount === 0) {
    label = 'Mostly Supported';
    confidence = Math.min(78, 55 + forCount * 6);
  } else if (againstCount >= 2 && forCount === 0) {
    label = 'Refuted';
    confidence = Math.min(88, 62 + againstCount * 6);
  } else if (forCount > 0 && againstCount > 0) {
    label = 'Mixed';
    confidence = Math.min(72, 48 + total * 4);
  } else {
    label = 'Unverified';
    confidence = 38;
  }

  const claimBreakdown = [
    {
      claim: query.trim(),
      status: label,
      citations: [...new Set([...evidenceFor, ...evidenceAgainst].map((e) => e.index))].slice(0, 5),
    },
  ];

  return {
    label,
    confidence,
    summary:
      label === 'Supported'
        ? 'Multiple independent sources corroborate this claim with no direct contradictions found.'
        : label === 'Mostly Supported'
          ? 'Available sources generally align with this claim, though additional independent verification is recommended.'
          : label === 'Mixed'
            ? 'Retrieved sources contain both supporting context and caveats or contradicting language.'
            : label === 'Refuted'
              ? 'Retrieved sources contain strong refuting or contradicting statements against this claim.'
              : 'Insufficient direct evidence was retrieved to confirm or refute this claim.',
    claimBreakdown,
    evidenceFor: evidenceFor.slice(0, 4),
    evidenceAgainst: evidenceAgainst.slice(0, 4),
  };
}

function synthesizeExtractive({ query, mode, sources, images = [], verdict = null }) {
  const imageNote =
    images.length > 0
      ? `\n\n> **Image attachment${images.length > 1 ? 's' : ''} detected:** ${images
          .map((i) => `\`${i.title}\`${i.dimensions ? ` (${i.dimensions.width}×${i.dimensions.height}px)` : ''}`)
          .join(', ')}. Configure a vision-capable LLM (OpenAI, Gemini, or Anthropic) in **Settings** for deep visual reasoning.\n`
      : '';

  if (sources.length === 0) {
    return (
      `No live or uploaded sources matched **"${query}"**.\n\n` +
      `Try rephrasing with broader keywords, checking your **Connectors** status, or uploading reference documents in **Library & Sources**.` +
      imageNote
    );
  }

  const ranked = rankSentences(query, sources, 9);
  const uploadedSources = sources.filter((s) => s.isUploaded);

  if (mode === 'academic') {
    const papersList = sources
      .map((s) => {
        const authors = s.authors?.length ? s.authors.slice(0, 3).join(', ') + (s.authors.length > 3 ? ' et al.' : '') : 'Author metadata unavailable';
        const year = s.year || 'n.d.';
        const venue = s.venue ? ` · *${s.venue}*` : '';
        const doi = s.doi ? ` · DOI: \`${s.doi}\`` : '';
        return `- **${s.title}** (${year}) [${s.index}] — ${authors}${venue}${doi}\n  > ${String(s.snippet || '').slice(0, 260)}${String(s.snippet || '').length > 260 ? '…' : ''}`;
      })
      .join('\n');

    const themeBullets = ranked
      .slice(0, 4)
      .map((r) => `- ${r.sentence} [${r.source.index}]`)
      .join('\n');

    return (
      `## Literature Synthesis: ${query}\n\n` +
      `Synthesized **${sources.length}** scholarly and reference source${sources.length === 1 ? '' : 's'}${uploadedSources.length ? ` (including **${uploadedSources.length}** uploaded document chunk${uploadedSources.length === 1 ? '' : 's'})` : ''}.\n\n` +
      `### Key Findings Across Sources\n${themeBullets || `- Core evidence is summarized from [${sources[0].index}].`}\n\n` +
      `### Annotated Source Overview\n${papersList}` +
      imageNote
    );
  }

  if (mode === 'summarize') {
    const execLines = ranked
      .slice(0, 3)
      .map((r) => `${r.sentence} [${r.source.index}]`)
      .join(' ');
    const takeaways = ranked
      .slice(0, 6)
      .map((r) => `- ${r.sentence} [${r.source.index}]`)
      .join('\n');
    const outline = sources
      .slice(0, 6)
      .map((s, idx) => `${idx + 1}. **${s.title}** [${s.index}] — ${splitSentences(s.snippet)[0] || s.snippet.slice(0, 160)}`)
      .join('\n');
    const { years, entities } = extractEntitiesAndDates(sources);

    return (
      `## Executive Summary\n${execLines || `${sources[0].snippet.slice(0, 300)} [${sources[0].index}]`}\n\n` +
      `## Key Takeaways\n${takeaways}\n\n` +
      `## Structured Outline\n${outline}\n\n` +
      `## Entities & Dates\n` +
      `- **Key Terms / Entities:** ${entities.length ? entities.join(', ') : 'None prominently detected'}\n` +
      `- **Dates / Years Referenced:** ${years.length ? years.join(', ') : 'None specified'}` +
      imageNote
    );
  }

  if (mode === 'fact_check') {
    const v = verdict || evaluateFactCheck(query, sources);
    const forLines = v.evidenceFor.length
      ? v.evidenceFor.map((e) => `- ${e.excerpt} [${e.index}]`).join('\n')
      : '- No strongly corroborating excerpts identified in the retrieved set.';
    const againstLines = v.evidenceAgainst.length
      ? v.evidenceAgainst.map((e) => `- ${e.excerpt} [${e.index}]`).join('\n')
      : '- No direct contradictions or refutations detected in the retrieved sources.';

    return (
      `**Verdict: ${v.label}** (Confidence: **${v.confidence}%**)\n\n` +
      `${v.summary}\n\n` +
      `## Claim Breakdown\n- **Claim:** "${query}" — assessed as **${v.label}** based on ${sources.length} retrieved source${sources.length === 1 ? '' : 's'}.\n\n` +
      `## Supporting Evidence\n${forLines}\n\n` +
      `## Contradicting / Qualifying Evidence\n${againstLines}\n\n` +
      `> *Note: This verdict uses OpenResearch's built-in source-grounded heuristic engine. Add an LLM API key in Settings for deeper semantic claim verification.*` +
      imageNote
    );
  }

  if (mode === 'code') {
    const repoSources = sources.filter((s) => s.type === 'code' || s.domain === 'github.com');
    const docSources = sources.filter((s) => !repoSources.includes(s));

    const repoSection = repoSources.length
      ? repoSources
          .slice(0, 5)
          .map((s) => {
            const meta = [s.language, s.stars !== undefined ? `★ ${s.stars.toLocaleString()}` : ''].filter(Boolean).join(' · ');
            return `- **[${s.title}](${s.url})** [${s.index}]${meta ? ` (${meta})` : ''}\n  ${s.snippet}`;
          })
          .join('\n')
      : '- No matching public GitHub repositories returned; showing technical references below.';

    const overview = ranked
      .slice(0, 3)
      .map((r) => `- ${r.sentence} [${r.source.index}]`)
      .join('\n');

    const safeQuery = query.replace(/[`"]/g, '').trim();
    const snippetBlock = repoSources.length
      ? `\`\`\`bash\n# Clone the top matched repository (${repoSources[0].title})\ngit clone ${repoSources[0].url}.git\ncd ${repoSources[0].title.split('/').pop() || 'repo'}\n# Search locally for relevant usage examples\ngit grep -n "${safeQuery.split(/\s+/)[0] || 'main'}" | head -n 20\n\`\`\``
      : `\`\`\`javascript\n// Quick starter query against the OpenResearch API\nconst res = await fetch('/api/research', {\n  method: 'POST',\n  headers: { 'Content-Type': 'application/json' },\n  body: JSON.stringify({ query: '${safeQuery}', mode: 'code' }),\n});\nconst data = await res.json();\nconsole.log(data.sources);\n\`\`\``;

    const refNotes = docSources.length
      ? `\n\n### Technical Notes & Uploaded Code\n${docSources.slice(0, 4).map((s) => `- **${s.title}** [${s.index}]: ${s.snippet.slice(0, 220)}`).join('\n')}`
      : '';

    return (
      `## Technical Synthesis: ${query}\n\n${overview || `Compiled relevant code repositories and documentation for **${query}**.`}\n\n` +
      `### Relevant Repositories\n${repoSection}\n\n` +
      `### Quick Start Snippet\n${snippetBlock}` +
      refNotes +
      imageNote
    );
  }

  // Default: general mode
  const leadParagraph = ranked
    .slice(0, 3)
    .map((r) => `${r.sentence} [${r.source.index}]`)
    .join(' ');
  const detailBullets = ranked
    .slice(3, 8)
    .map((r) => `- ${r.sentence} [${r.source.index}]`)
    .join('\n');
  const uploadedSection = uploadedSources.length
    ? `\n\n### From Your Uploaded Sources\n${uploadedSources
        .slice(0, 3)
        .map((s) => `- **${s.title}** [${s.index}]: ${splitSentences(s.snippet)[0] || s.snippet.slice(0, 200)}`)
        .join('\n')}`
    : '';

  return (
    `${leadParagraph || `${sources[0].snippet.slice(0, 320)} [${sources[0].index}]`}\n\n` +
    (detailBullets ? `### Key Details\n${detailBullets}` : '') +
    uploadedSection +
    imageNote
  );
}

export function extractVerdictFromLlmText(text, fallbackVerdict) {
  const match = String(text || '').match(
    /Verdict:\s*\*{0,2}(Supported|Mostly Supported|Mixed|Refuted|Unverified)\*{0,2}(?:\s*\(Confidence:\s*\*{0,2}(\d{1,3})%?\*{0,2}\))?/i
  );
  if (!match) return fallbackVerdict;
  const label = match[1];
  const confidence = match[2] ? Math.min(100, Math.max(0, Number(match[2]))) : fallbackVerdict.confidence;
  return {
    ...fallbackVerdict,
    label,
    confidence,
  };
}

export async function synthesizeAnswer({ query, mode, sources, images = [], history = [] }) {
  const cfg = resolveLlmConfig();
  const baseVerdict = mode === 'fact_check' ? evaluateFactCheck(query, sources) : null;

  if (cfg.isExtractive) {
    return {
      answer: synthesizeExtractive({ query, mode, sources, images, verdict: baseVerdict }),
      verdict: baseVerdict,
      engine: { provider: 'extractive', model: 'built-in-extractive-v1', isExtractive: true },
    };
  }

  const systemPrompt = buildSystemPrompt(mode);
  const recentContext =
    Array.isArray(history) && history.length > 0
      ? `\n\nPrevious conversation context:\n${history
          .slice(-4)
          .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${String(m.content || '').slice(0, 350)}`)
          .join('\n')}`
      : '';
  const userText = `Research Mode: ${mode}\nUser Query: ${query}${recentContext}\n\nNumbered Sources:\n${buildSourcesContext(sources)}\n\nWrite a thorough, accurate, source-grounded answer using inline [1], [2], etc. citations.`;

  try {
    let answer = '';
    if (cfg.provider === 'gemini') {
      answer = await callGemini(cfg, systemPrompt, userText, images);
    } else if (cfg.provider === 'anthropic') {
      answer = await callAnthropic(cfg, systemPrompt, userText, images);
    } else if (cfg.provider === 'ollama') {
      answer = await callOllama(cfg, systemPrompt, userText);
    } else {
      answer = await callOpenAiCompatible(cfg, systemPrompt, userText, images);
    }

    if (!answer) {
      throw new Error('Empty response from LLM provider');
    }

    const finalVerdict = mode === 'fact_check' ? extractVerdictFromLlmText(answer, baseVerdict) : null;
    return {
      answer,
      verdict: finalVerdict,
      engine: { provider: cfg.provider, model: cfg.model, isExtractive: false },
    };
  } catch (err) {
    console.warn(`[llm] Provider ${cfg.provider} failed (${err.message}), falling back to built-in extractive synthesis.`);
    return {
      answer:
        synthesizeExtractive({ query, mode, sources, images, verdict: baseVerdict }) +
        `\n\n> *Note: External LLM (${cfg.provider}) returned an error (${err.message}), so OpenResearch answered using built-in extractive synthesis.*`,
      verdict: baseVerdict,
      engine: { provider: 'extractive', model: 'built-in-extractive-v1', isExtractive: true, fallbackReason: err.message },
    };
  }
}
