import React, { useMemo, useRef, useState } from 'react';
import {
  FileText,
  MessageSquarePlus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, formatBytes, formatRelativeTime } from '../lib/api';
import type { SourceItem } from '../types';
import { SourceTypeIcon } from './SourcesDrawer';

interface LibraryViewProps {
  sources: SourceItem[];
  onRefresh: () => Promise<void>;
  onAskAboutSource: (source: SourceItem) => void;
  onNotify: (msg: string) => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  sources,
  onRefresh,
  onAskAboutSource,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'image' | 'doc' | 'code'>('all');
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<SourceItem | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      const added = await api.uploadSources(Array.from(fileList));
      await onRefresh();
      onNotify(`Uploaded ${added.length} file${added.length > 1 ? 's' : ''} to library`);
    } catch (err: any) {
      onNotify(`Upload failed: ${err.message}`);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteSource(id);
      if (preview?.id === id) setPreview(null);
      await onRefresh();
      onNotify('Source removed');
    } catch (err: any) {
      onNotify(`Delete failed: ${err.message}`);
    }
  };

  const filtered = useMemo(() => {
    return sources.filter((s) => {
      const matchesQ =
        !search.trim() ||
        `${s.title} ${s.filename || ''} ${s.snippet || ''} ${s.extractedText || ''}`
          .toLowerCase()
          .includes(search.toLowerCase());
      if (!matchesQ) return false;
      if (typeFilter === 'all') return true;
      const mime = (s.mimeType || '').toLowerCase();
      const name = (s.filename || s.title || '').toLowerCase();
      if (typeFilter === 'image') return mime.startsWith('image/') || /\.(png|jpg|jpeg|webp|gif|svg)$/.test(name);
      if (typeFilter === 'code') return /\.(js|ts|tsx|jsx|py|java|cpp|c|rs|go|sql|sh|json)$/.test(name);
      return !mime.startsWith('image/') && !/\.(js|ts|tsx|jsx|py|java|cpp|c|rs|go|sql|sh)$/.test(name);
    });
  }, [sources, search, typeFilter]);

  return (
    <div className="workspace-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1 className="page-title">Library & Sources</h1>
            <p className="page-subtitle">
              Upload images, PDFs, notes, CSVs, and code files for grounded citation & retrieval.
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => inputRef.current?.click()}>
            <Upload size={15} />
            {uploading ? 'Uploading...' : 'Upload Files'}
          </button>
          <input
            ref={inputRef}
            type="file"
            multiple
            hidden
            accept=".png,.jpg,.jpeg,.webp,.gif,.svg,.pdf,.txt,.md,.csv,.json,.html,.xml,.log,.js,.ts,.tsx,.jsx,.py,.java,.cpp,.c,.rs,.go,.sql,.sh"
            onChange={(e) => void handleUpload(e.target.files)}
          />
        </div>

        <div
          className={`dropzone ${dragging ? 'dragging' : ''}`}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void handleUpload(e.dataTransfer.files);
          }}
        >
          <Upload size={22} color="var(--accent-text)" />
          <div style={{ fontWeight: 600 }}>Drop files here or click to browse</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            Supports PNG, JPG, WebP, SVG, PDF, TXT, MD, CSV, JSON, HTML, and source code files
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
            <Search
              size={14}
              color="var(--text-muted)"
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
            />
            <input
              className="input"
              style={{ paddingLeft: 32 }}
              placeholder="Search uploaded sources..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {(['all', 'doc', 'image', 'code'] as const).map((t) => (
            <button
              key={t}
              type="button"
              className={`mode-pill ${typeFilter === t ? 'active' : ''}`}
              onClick={() => setTypeFilter(t)}
            >
              {t === 'all' ? `All (${sources.length})` : t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <FileText size={24} />
            <div>No matching sources yet. Upload files above to ground your research.</div>
          </div>
        ) : (
          <div className="card-grid">
            {filtered.map((src) => (
              <div key={src.id} className="card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <span className="badge accent">
                      <SourceTypeIcon source={src} size={12} />
                    </span>
                    <div
                      style={{
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                      title={src.title || src.filename}
                    >
                      {src.title || src.filename}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Delete source"
                    onClick={() => void handleDelete(src.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                {(src.dataUrl || src.previewUrl) && src.mimeType?.startsWith('image/') && (
                  <img
                    src={src.dataUrl || src.previewUrl}
                    alt={src.title}
                    style={{
                      width: '100%',
                      height: 120,
                      objectFit: 'cover',
                      borderRadius: 8,
                      border: '1px solid var(--border)',
                    }}
                  />
                )}

                <div
                  style={{
                    fontSize: 12.2,
                    color: 'var(--text-secondary)',
                    display: '-webkit-box',
                    WebkitLineClamp: 3,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    minHeight: 38,
                  }}
                >
                  {src.snippet || src.extractedText || 'Indexed local source ready for retrieval.'}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, color: 'var(--text-muted)' }}>
                  <span>{formatBytes(src.size)}</span>
                  {src.chunkCount ? <span>· {src.chunkCount} chunks</span> : null}
                  {src.createdAt && <span style={{ marginLeft: 'auto' }}>{formatRelativeTime(src.createdAt)}</span>}
                </div>

                <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => onAskAboutSource(src)}
                  >
                    <MessageSquarePlus size={13} />
                    Ask about this
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setPreview(src)}>
                    Preview
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {preview && (
          <div className="modal-backdrop" onClick={() => setPreview(null)}>
            <div className="modal" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <span>{preview.title || preview.filename}</span>
                <button type="button" className="icon-btn" onClick={() => setPreview(null)}>
                  <X size={16} />
                </button>
              </div>
              <div className="modal-body">
                {(preview.dataUrl || preview.previewUrl) && preview.mimeType?.startsWith('image/') && (
                  <img
                    src={preview.dataUrl || preview.previewUrl}
                    alt={preview.title}
                    style={{ maxWidth: '100%', borderRadius: 10, border: '1px solid var(--border)' }}
                  />
                )}
                <pre
                  style={{
                    margin: 0,
                    padding: 12,
                    borderRadius: 9,
                    background: 'var(--code-bg)',
                    border: '1px solid var(--border)',
                    whiteSpace: 'pre-wrap',
                    fontSize: 12.2,
                    fontFamily: 'JetBrains Mono, monospace',
                    maxHeight: 380,
                    overflowY: 'auto',
                  }}
                >
                  {preview.extractedText || preview.snippet || 'No extracted text preview available.'}
                </pre>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    onAskAboutSource(preview);
                    setPreview(null);
                  }}
                >
                  Ask about this source
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
