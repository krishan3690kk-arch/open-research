import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Download,
  FileJson,
  FileText,
  HelpCircle,
  Loader2,
  Paperclip,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { api, getDomain, MODE_META, normalizeAuthors } from '../lib/api';
import type { ChatThread, FactCheckVerdict, Message, ResearchMode, SourceItem } from '../types';
import { MarkdownAnswer } from './MarkdownAnswer';
import { ModeIcon } from './Sidebar';
import { SourceTypeIcon } from './SourcesDrawer';

interface ResearchViewProps {
  chat: ChatThread | null;
  mode: ResearchMode;
  onModeChange: (mode: ResearchMode) => void;
  attachedSources: SourceItem[];
  onAddAttachedSources: (sources: SourceItem[]) => void;
  onRemoveAttachedSource: (id: string) => void;
  onSubmitQuery: (query: string) => Promise<void>;
  loading: boolean;
  onOpenSourcesDrawer: (sources: SourceItem[], highlightIndex?: number | null) => void;
  activeHighlightedIndex: number | null;
  onNotify: (msg: string) => void;
}

const STARTERS: Array<{ mode: ResearchMode; query: string }> = [
  { mode: 'academic', query: 'Compare retrieval-augmented generation vs long-context fine-tuning for factual accuracy' },
  { mode: 'fact_check', query: 'Does drinking cold water burn significantly more calories than room-temperature water?' },
  { mode: 'code', query: 'Show best open-source local PDF extraction libraries in Node.js and Python' },
  { mode: 'summarize', query: 'Summarize the core architecture of Transformer models and FlashAttention' },
];

function VerdictBanner({ verdict }: { verdict: FactCheckVerdict }) {
  const v = (verdict.verdict || 'Unverified').toLowerCase();
  let color = 'var(--text-secondary)';
  let bg = 'var(--bg-hover)';
  let Icon = HelpCircle;

  if (v.includes('mostly')) {
    color = 'var(--accent-text)';
    bg = 'var(--accent-soft)';
    Icon = CheckCircle2;
  } else if (v.includes('supported') || v.includes('true')) {
    color = 'var(--success)';
    bg = 'var(--success-soft)';
    Icon = ShieldCheck;
  } else if (v.includes('mixed')) {
    color = 'var(--warning)';
    bg = 'var(--warning-soft)';
    Icon = AlertTriangle;
  } else if (v.includes('refuted') || v.includes('false')) {
    color = 'var(--danger)';
    bg = 'var(--danger-soft)';
    Icon = XCircle;
  } else {
    Icon = ShieldAlert;
  }

  const conf = Math.max(0, Math.min(100, Math.round(verdict.confidence ?? 50)));

  return (
    <div className="verdict-banner" style={{ borderColor: bg, background: bg }}>
      <div className="verdict-top">
        <div className="verdict-label" style={{ color }}>
          <Icon size={17} />
          <span>Verdict: {verdict.verdict}</span>
        </div>
        <div className="confidence-bar-wrap">
          <span>Confidence</span>
          <div className="confidence-track">
            <div className="confidence-fill" style={{ width: `${conf}%`, background: color }} />
          </div>
          <strong style={{ color }}>{conf}%</strong>
        </div>
      </div>
      {verdict.summary && (
        <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
          {verdict.summary}
        </div>
      )}
    </div>
  );
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const ResearchView: React.FC<ResearchViewProps> = ({
  chat,
  mode,
  onModeChange,
  attachedSources,
  onAddAttachedSources,
  onRemoveAttachedSource,
  onSubmitQuery,
  loading,
  onOpenSourcesDrawer,
  activeHighlightedIndex,
  onNotify,
}) => {
  const [input, setInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [exportOpen, setExportOpen] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const messages: Message[] = chat?.messages || [];
  const isEmpty = messages.length === 0;

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      const uploaded = await api.uploadSources(Array.from(fileList));
      onAddAttachedSources(uploaded);
      onNotify(`Attached ${uploaded.length} source${uploaded.length > 1 ? 's' : ''}`);
    } catch (err: any) {
      onNotify(`Upload failed: ${err.message}`);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSend = async () => {
    const q = input.trim();
    if (!q || loading) return;
    setInput('');
    await onSubmitQuery(q);
  };

  const exportMarkdown = () => {
    if (!chat) return;
    const lines: string[] = [`# ${chat.title || 'OpenResearch Thread'}`, `Mode: ${chat.mode}`, ''];
    messages.forEach((m) => {
      lines.push(m.role === 'user' ? `## Query\n${m.content}` : `## Answer\n${m.content}`);
      if (m.sources && m.sources.length > 0) {
        lines.push('', '### Sources');
        m.sources.forEach((s, i) => {
          lines.push(`${s.index ?? i + 1}. **${s.title}**${s.url ? ` — ${s.url}` : ''}`);
        });
      }
      lines.push('');
    });
    downloadFile(
      `${(chat.title || 'openresearch').replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()}.md`,
      lines.join('\n'),
      'text/markdown'
    );
    setExportOpen(null);
    onNotify('Exported Markdown');
  };

  const exportJson = () => {
    if (!chat) return;
    downloadFile(
      `${(chat.title || 'openresearch').replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()}.json`,
      JSON.stringify(chat, null, 2),
      'application/json'
    );
    setExportOpen(null);
    onNotify('Exported JSON');
  };

  const renderComposer = (placeholder: string) => (
    <div
      className={`composer-card ${dragging ? 'dragging' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void handleFiles(e.dataTransfer.files);
      }}
    >
      <textarea
        className="composer-textarea"
        placeholder={placeholder}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        rows={isEmpty ? 2 : 1}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void handleSend();
          }
        }}
      />

      {attachedSources.length > 0 && (
        <div className="composer-chips">
          {attachedSources.map((src) => (
            <div key={src.id} className="chip" title={src.title}>
              <SourceTypeIcon source={src} size={12} />
              <span>{src.title || src.filename}</span>
              <button type="button" onClick={() => onRemoveAttachedSource(src.id)} aria-label="Remove source">
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="composer-bar">
        <div className="composer-bar-left">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            accept=".png,.jpg,.jpeg,.webp,.gif,.svg,.pdf,.txt,.md,.csv,.json,.html,.xml,.log,.js,.ts,.tsx,.jsx,.py,.java,.cpp,.c,.rs,.go,.sql,.sh"
            onChange={(e) => void handleFiles(e.target.files)}
          />
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            title="Attach images, PDFs, docs, or code files"
          >
            {uploading ? <Loader2 size={13} className="spin" /> : <Paperclip size={13} />}
            <span>{uploading ? 'Uploading...' : 'Attach'}</span>
          </button>

          <select
            className="select"
            aria-label="Research mode"
            value={mode}
            onChange={(e) => onModeChange(e.target.value as ResearchMode)}
            style={{ width: 'auto', padding: '4px 9px', fontSize: 12, borderRadius: 7 }}
          >
            {(Object.keys(MODE_META) as ResearchMode[]).map((m) => (
              <option key={m} value={m}>
                {MODE_META[m].label}
              </option>
            ))}
          </select>
        </div>

        <div className="composer-bar-right">
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            {dragging ? 'Drop files to attach' : 'Enter to search'}
          </span>
          <button
            type="button"
            className="send-btn"
            disabled={!input.trim() || loading}
            onClick={() => void handleSend()}
            aria-label="Send query"
          >
            {loading ? <Loader2 size={15} /> : <ArrowUp size={16} />}
          </button>
        </div>
      </div>
    </div>
  );

  if (isEmpty && !loading) {
    return (
      <div className="workspace-scroll">
        <div className="home-hero">
          <div className="hero-eyebrow">
            <Sparkles size={13} />
            <span>Local-First · Grounded Citations · Zero Setup</span>
          </div>
          <h1 className="hero-title">Where rigorous research begins.</h1>
          <p className="hero-subtitle">
            Search web, academic papers, code repositories, and your own uploaded documents with
            inline verifiable citations — inspired by Perplexity, Feynman, and Scria.
          </p>

          <div className="mode-pills" role="tablist" aria-label="Research modes">
            {(Object.keys(MODE_META) as ResearchMode[]).map((m) => (
              <button
                key={m}
                type="button"
                className={`mode-pill ${mode === m ? 'active' : ''}`}
                onClick={() => onModeChange(m)}
                title={MODE_META[m].description}
              >
                <ModeIcon mode={m} size={13} />
                <span>{MODE_META[m].label}</span>
              </button>
            ))}
          </div>

          {renderComposer(`Ask anything in ${MODE_META[mode].label} mode — or drop PDFs, images, or code...`)}

          <div className="starter-grid">
            {STARTERS.map((s, idx) => (
              <button
                key={idx}
                type="button"
                className="starter-card"
                onClick={() => {
                  onModeChange(s.mode);
                  void onSubmitQuery(s.query);
                }}
              >
                <span className="starter-card-mode" style={{ color: MODE_META[s.mode].color }}>
                  <ModeIcon mode={s.mode} size={12} />
                  {MODE_META[s.mode].label}
                </span>
                <span className="starter-card-text">{s.query}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, width: '100%' }}>
      <div className="workspace-scroll">
        <div className="thread-container">
          {messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="msg-user">
                  <div className="msg-user-bubble">{msg.content}</div>
                  <div className="msg-meta-row">
                    {msg.mode && (
                      <span className="badge accent">
                        <ModeIcon mode={msg.mode} size={11} />
                        {MODE_META[msg.mode]?.label || msg.mode}
                      </span>
                    )}
                    {msg.attachedSources?.map((src) => (
                      <span key={src.id} className="badge purple">
                        <Paperclip size={10} />
                        {src.title || src.filename}
                      </span>
                    ))}
                  </div>
                </div>
              );
            }

            const sources = msg.sources || [];

            return (
              <div key={msg.id} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {sources.length > 0 && (
                  <div className="sources-strip">
                    {sources.slice(0, 6).map((src, i) => {
                      const idx = src.index ?? i + 1;
                      return (
                        <button
                          key={src.id || idx}
                          type="button"
                          className={`source-mini-card ${activeHighlightedIndex === idx ? 'active' : ''}`}
                          onClick={() => onOpenSourcesDrawer(sources, idx)}
                        >
                          <div className="source-mini-top">
                            <span className="source-index">{idx}</span>
                            <SourceTypeIcon source={src} size={12} />
                            <span
                              style={{
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {src.isUploaded ? 'Uploaded' : getDomain(src.url, src.domain)}
                            </span>
                            {src.year && <span style={{ marginLeft: 'auto' }}>{src.year}</span>}
                          </div>
                          <div className="source-mini-title">{src.title}</div>
                          {src.authors && (
                            <div
                              style={{
                                fontSize: 11,
                                color: 'var(--text-muted)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {normalizeAuthors(src.authors)}
                            </div>
                          )}
                        </button>
                      );
                    })}
                    {sources.length > 6 && (
                      <button
                        type="button"
                        className="source-mini-card"
                        style={{ justifyContent: 'center', alignItems: 'center' }}
                        onClick={() => onOpenSourcesDrawer(sources, null)}
                      >
                        <BookOpen size={16} color="var(--accent-text)" />
                        <span style={{ fontSize: 12, fontWeight: 600 }}>
                          +{sources.length - 6} more sources
                        </span>
                      </button>
                    )}
                  </div>
                )}

                <div className="msg-assistant">
                  <div className="answer-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className="badge accent">
                        <Sparkles size={11} />
                        Answer
                      </span>
                      {msg.provider && (
                        <span className="badge">{msg.provider}{msg.model ? ` · ${msg.model}` : ''}</span>
                      )}
                      {msg.durationMs ? (
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {(msg.durationMs / 1000).toFixed(1)}s
                        </span>
                      ) : null}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, position: 'relative' }}>
                      {sources.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onOpenSourcesDrawer(sources, null)}
                        >
                          <BookOpen size={13} />
                          Sources ({sources.length})
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setExportOpen(exportOpen === msg.id ? null : msg.id)}
                      >
                        <Download size={13} />
                        Export
                      </button>
                      {exportOpen === msg.id && (
                        <div
                          style={{
                            position: 'absolute',
                            right: 0,
                            top: '110%',
                            background: 'var(--bg-elev)',
                            border: '1px solid var(--border-strong)',
                            borderRadius: 10,
                            padding: 5,
                            boxShadow: 'var(--shadow-md)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 2,
                            minWidth: 150,
                            zIndex: 25,
                          }}
                        >
                          <button type="button" className="nav-item" onClick={exportMarkdown}>
                            <FileText size={14} /> Markdown (.md)
                          </button>
                          <button type="button" className="nav-item" onClick={exportJson}>
                            <FileJson size={14} /> JSON (.json)
                          </button>
                          <button
                            type="button"
                            className="nav-item"
                            onClick={() => {
                              setExportOpen(null);
                              window.print();
                            }}
                          >
                            <Printer size={14} /> Print / PDF
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {msg.verdict && <VerdictBanner verdict={msg.verdict} />}

                  <MarkdownAnswer
                    content={msg.content}
                    sources={sources}
                    onCiteClick={(index) => onOpenSourcesDrawer(sources, index)}
                  />

                  {msg.followUps && msg.followUps.length > 0 && (
                    <div className="followups">
                      <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        Follow-up questions
                      </div>
                      {msg.followUps.map((q, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className="followup-item"
                          onClick={() => void onSubmitQuery(q)}
                        >
                          <span>{q}</span>
                          <ArrowRight size={14} color="var(--text-muted)" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {loading && (
            <div className="msg-assistant">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-secondary)', fontSize: 13.5 }}>
                <span className="pulse-dot" />
                <span>Searching sources, ranking evidence, and synthesizing grounded answer...</span>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="thread-composer-wrap">
        {renderComposer('Ask a follow-up question or attach more sources...')}
      </div>
    </div>
  );
};
