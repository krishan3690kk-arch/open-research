import React, { useEffect, useRef } from 'react';
import {
  BookOpen,
  ExternalLink,
  FileCode2,
  FileText,
  Globe,
  Image as ImageIcon,
  Paperclip,
  X,
} from 'lucide-react';
import { getDomain, normalizeAuthors } from '../lib/api';
import type { SourceItem } from '../types';

interface SourcesDrawerProps {
  open: boolean;
  sources: SourceItem[];
  highlightedIndex: number | null;
  onClose: () => void;
}

export function SourceTypeIcon({ source, size = 14 }: { source: SourceItem; size?: number }) {
  if (source.mimeType?.startsWith('image/')) return <ImageIcon size={size} />;
  if (source.isUploaded) return <Paperclip size={size} />;
  const t = (source.type || '').toLowerCase();
  if (t.includes('paper') || t.includes('academic') || t.includes('arxiv') || t.includes('openalex') || t.includes('crossref')) {
    return <BookOpen size={size} />;
  }
  if (t.includes('code') || t.includes('github') || t.includes('repo')) {
    return <FileCode2 size={size} />;
  }
  if (t.includes('doc') || t.includes('file') || t.includes('pdf')) {
    return <FileText size={size} />;
  }
  return <Globe size={size} />;
}

export const SourcesDrawer: React.FC<SourcesDrawerProps> = ({
  open,
  sources,
  highlightedIndex,
  onClose,
}) => {
  const cardRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    if (open && highlightedIndex != null) {
      const el = cardRefs.current[highlightedIndex];
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [open, highlightedIndex]);

  if (!open) return null;

  return (
    <aside className="drawer" aria-label="Sources and evidence drawer">
      <div className="drawer-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <BookOpen size={15} color="var(--accent-text)" />
          <span style={{ fontWeight: 600, fontSize: 13.5 }}>Sources & Evidence</span>
          <span className="badge accent">{sources.length}</span>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close sources drawer">
          <X size={16} />
        </button>
      </div>

      <div className="drawer-body">
        {sources.length === 0 && (
          <div className="empty-state" style={{ padding: '28px 16px' }}>
            <Globe size={22} />
            <div style={{ fontSize: 13 }}>No sources attached to this answer yet.</div>
          </div>
        )}

        {sources.map((src, i) => {
          const idx = src.index ?? i + 1;
          const isHighlighted = highlightedIndex === idx;
          const domain = getDomain(src.url, src.domain);
          const authors = normalizeAuthors(src.authors);
          const scorePct =
            typeof src.relevanceScore === 'number'
              ? Math.round(src.relevanceScore <= 1 ? src.relevanceScore * 100 : Math.min(100, src.relevanceScore))
              : null;

          return (
            <div
              key={src.id || idx}
              ref={(el) => {
                cardRefs.current[idx] = el;
              }}
              className={`drawer-source-card ${isHighlighted ? 'highlighted' : ''}`}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <span className="source-index">{idx}</span>
                  <span style={{ color: 'var(--text-muted)', display: 'flex' }}>
                    <SourceTypeIcon source={src} size={13} />
                  </span>
                  <span
                    style={{
                      fontSize: 11.5,
                      color: 'var(--text-muted)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {src.isUploaded ? 'Uploaded source' : domain}
                  </span>
                </div>
                {src.isUploaded && <span className="badge purple" style={{ fontSize: 10 }}>Local</span>}
                {src.year && !src.isUploaded && (
                  <span className="badge" style={{ fontSize: 10 }}>{src.year}</span>
                )}
              </div>

              <div style={{ fontWeight: 600, fontSize: 13, lineHeight: 1.38 }}>{src.title}</div>

              {(authors || src.venue) && (
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  {authors}
                  {authors && src.venue ? ' · ' : ''}
                  {src.venue}
                </div>
              )}

              {(src.dataUrl || src.previewUrl) && src.mimeType?.startsWith('image/') && (
                <img
                  src={src.dataUrl || src.previewUrl}
                  alt={src.title}
                  style={{
                    width: '100%',
                    maxHeight: 150,
                    objectFit: 'cover',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                  }}
                />
              )}

              {src.snippet && (
                <div
                  style={{
                    fontSize: 12.2,
                    color: 'var(--text-secondary)',
                    lineHeight: 1.5,
                    background: 'var(--bg-elev)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    padding: '8px 10px',
                  }}
                >
                  {src.snippet}
                </div>
              )}

              {scorePct !== null && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)' }}>
                    <span>Relevance</span>
                    <span>{scorePct}%</span>
                  </div>
                  <div className="score-bar">
                    <div className="score-fill" style={{ width: `${Math.max(8, scorePct)}%` }} />
                  </div>
                </div>
              )}

              {src.url && (
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-sm"
                  style={{ alignSelf: 'flex-start', marginTop: 2 }}
                >
                  Open source
                  <ExternalLink size={12} />
                </a>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
};
