import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarClock,
  FileText,
  MessageSquare,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { api, formatRelativeTime, MODE_META } from '../lib/api';
import type { ResearchMode, SearchResultItem } from '../types';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectChat: (chatId: string) => void;
  onSelectSource: (sourceId: string) => void;
  onSelectSchedule: () => void;
  onQuickQuery: (query: string, mode: ResearchMode) => void;
}

function Highlight({ text, query }: { text: string; query: string }) {
  if (!query.trim()) return <>{text}</>;
  const safe = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${safe})`, 'gi'));
  return (
    <>
      {parts.map((part, idx) =>
        part.toLowerCase() === query.trim().toLowerCase() ? (
          <mark
            key={idx}
            style={{
              background: 'var(--accent-soft)',
              color: 'var(--accent-text)',
              borderRadius: 3,
              padding: '0 2px',
            }}
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onSelectChat,
  onSelectSource,
  onSelectSchedule,
  onQuickQuery,
}) => {
  const [query, setQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<ResearchMode | 'all'>('all');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 30);
    } else {
      setQuery('');
      setResults([]);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.search(trimmed, modeFilter);
        setResults(res);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query, modeFilter, open]);

  if (!open) return null;

  const iconFor = (type: SearchResultItem['type']) => {
    if (type === 'source') return <FileText size={15} />;
    if (type === 'schedule') return <CalendarClock size={15} />;
    return <MessageSquare size={15} />;
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '13px 16px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <Search size={17} color="var(--text-muted)" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats, messages, uploaded sources, or schedules..."
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              fontSize: 14.5,
              color: 'var(--text)',
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && query.trim() && results.length === 0) {
                onQuickQuery(query.trim(), modeFilter === 'all' ? 'general' : modeFilter);
                onClose();
              }
            }}
          />
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close search">
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            gap: 6,
            padding: '9px 16px',
            borderBottom: '1px solid var(--border)',
            flexWrap: 'wrap',
          }}
        >
          {(['all', 'general', 'academic', 'summarize', 'fact_check', 'code'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`mode-pill ${modeFilter === m ? 'active' : ''}`}
              style={{ padding: '4px 10px', fontSize: 11.5 }}
              onClick={() => setModeFilter(m)}
            >
              {m === 'all' ? 'All modes' : MODE_META[m].shortLabel}
            </button>
          ))}
        </div>

        <div style={{ maxHeight: '55vh', overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {!query.trim() && (
            <div style={{ padding: '26px 14px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              Type to search across all saved research threads, answers, sources, and scheduled reports.
            </div>
          )}

          {loading && (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              Searching...
            </div>
          )}

          {!loading && query.trim() && results.length === 0 && (
            <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
              <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                No saved matches for “{query}”.
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  onQuickQuery(query.trim(), modeFilter === 'all' ? 'general' : modeFilter);
                  onClose();
                }}
              >
                <Sparkles size={13} />
                Research “{query.trim().slice(0, 36)}”
              </button>
            </div>
          )}

          {!loading &&
            results.map((item) => (
              <button
                key={item.id}
                type="button"
                className="followup-item"
                style={{ alignItems: 'flex-start', padding: '10px 12px' }}
                onClick={() => {
                  if (item.chatId) onSelectChat(item.chatId);
                  else if (item.sourceId) onSelectSource(item.sourceId);
                  else if (item.type === 'schedule') onSelectSchedule();
                  onClose();
                }}
              >
                <div style={{ display: 'flex', gap: 10, flex: 1, minWidth: 0 }}>
                  <span style={{ color: 'var(--accent-text)', marginTop: 2 }}>{iconFor(item.type)}</span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span
                        style={{
                          fontWeight: 600,
                          color: 'var(--text)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        <Highlight text={item.title} query={query} />
                      </span>
                      <span className="badge" style={{ fontSize: 10, padding: '1px 6px' }}>
                        {item.type}
                      </span>
                      {item.mode && (
                        <span className="badge accent" style={{ fontSize: 10, padding: '1px 6px' }}>
                          {MODE_META[item.mode]?.shortLabel || item.mode}
                        </span>
                      )}
                    </div>
                    {item.snippet && (
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--text-secondary)',
                          marginTop: 3,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        <Highlight text={item.snippet} query={query} />
                      </div>
                    )}
                  </div>
                </div>
                {item.createdAt && (
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>
                    {formatRelativeTime(item.createdAt)}
                  </span>
                )}
              </button>
            ))}
        </div>
      </div>
    </div>
  );
};
