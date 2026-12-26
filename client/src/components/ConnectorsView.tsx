import React, { useState } from 'react';
import {
  Activity,
  PlugZap,
  Plus,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Connector } from '../types';

interface ConnectorsViewProps {
  connectors: Connector[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export const ConnectorsView: React.FC<ConnectorsViewProps> = ({
  connectors,
  onRefresh,
  onNotify,
}) => {
  const [testingId, setTestingId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Connector | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const [editUrl, setEditUrl] = useState('');
  const [editKey, setEditKey] = useState('');

  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState('rss');
  const [newUrl, setNewUrl] = useState('');
  const [newKey, setNewKey] = useState('');

  const openConfig = (c: Connector) => {
    setEditing(c);
    setEditUrl(c.baseUrl || c.feedUrl || c.config?.url || '');
    setEditKey('');
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      const payload: Partial<Connector> = {
        baseUrl: editUrl || undefined,
        feedUrl: editing.type === 'rss' ? editUrl : undefined,
      };
      if (editKey.trim()) payload.apiKey = editKey.trim();
      await api.updateConnector(editing.id, payload);
      setEditing(null);
      await onRefresh();
      onNotify(`Updated ${editing.name}`);
    } catch (err: any) {
      onNotify(`Save failed: ${err.message}`);
    }
  };

  const handleToggle = async (c: Connector) => {
    try {
      await api.updateConnector(c.id, { enabled: !c.enabled });
      await onRefresh();
    } catch (err: any) {
      onNotify(`Toggle failed: ${err.message}`);
    }
  };

  const handleTest = async (c: Connector) => {
    setTestingId(c.id);
    try {
      const res = await api.testConnector(c.id);
      if (res.ok === false || res.error) {
        onNotify(`${c.name} test failed: ${res.error || res.message}`);
      } else {
        onNotify(`${c.name} OK${res.latencyMs ? ` (${res.latencyMs}ms)` : ''}`);
      }
      await onRefresh();
    } catch (err: any) {
      onNotify(`${c.name} failed: ${err.message}`);
    } finally {
      setTestingId(null);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newUrl.trim()) return;
    try {
      await api.createConnector({
        name: newName.trim(),
        type: newType,
        baseUrl: newUrl.trim(),
        feedUrl: newType === 'rss' ? newUrl.trim() : undefined,
        apiKey: newKey.trim() || undefined,
        enabled: true,
      });
      setNewName('');
      setNewUrl('');
      setNewKey('');
      setAddOpen(false);
      await onRefresh();
      onNotify('Custom connector added');
    } catch (err: any) {
      onNotify(`Add failed: ${err.message}`);
    }
  };

  const handleDelete = async (c: Connector) => {
    try {
      await api.deleteConnector(c.id);
      await onRefresh();
      onNotify(`Deleted ${c.name}`);
    } catch (err: any) {
      onNotify(`Delete failed: ${err.message}`);
    }
  };

  return (
    <div className="workspace-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1 className="page-title">Source Connectors</h1>
            <p className="page-subtitle">
              Connect academic databases, code hosts, RSS feeds, and custom JSON APIs.
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>
            <Plus size={15} />
            Add Connector
          </button>
        </div>

        <div className="card-grid">
          {connectors.map((c) => {
            const dotClass = !c.enabled
              ? ''
              : c.status === 'error'
              ? 'err'
              : 'ok';
            return (
              <div key={c.id} className="card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <span className={`status-dot ${dotClass}`} />
                    <strong style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {c.name}
                    </strong>
                  </div>
                  <button
                    type="button"
                    className={`switch ${c.enabled ? 'on' : ''}`}
                    onClick={() => void handleToggle(c)}
                    title={c.enabled ? 'Disable connector' : 'Enable connector'}
                  >
                    <span className="switch-thumb" />
                  </button>
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span className="badge">{c.type}</span>
                  {c.hasApiKey && <span className="badge purple">API Key set</span>}
                  {c.status === 'error' && <span className="badge danger">Error</span>}
                </div>

                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', minHeight: 34 }}>
                  {c.description || c.baseUrl || c.feedUrl || 'External research data connector.'}
                </div>

                {c.lastError && (
                  <div style={{ fontSize: 11.5, color: 'var(--danger)' }}>{c.lastError}</div>
                )}

                <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => openConfig(c)}
                  >
                    <Settings2 size={13} />
                    Configure
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={testingId === c.id}
                    onClick={() => void handleTest(c)}
                  >
                    <Activity size={13} />
                    {testingId === c.id ? 'Testing...' : 'Test'}
                  </button>
                  {!c.builtin && (
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ marginLeft: 'auto' }}
                      title="Delete connector"
                      onClick={() => void handleDelete(c)}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {connectors.length === 0 && (
          <div className="empty-state">
            <PlugZap size={24} />
            <div>No connectors loaded yet. Check backend status or add a custom connector.</div>
          </div>
        )}

        {editing && (
          <div className="modal-backdrop" onClick={() => setEditing(null)}>
            <form className="modal" onSubmit={handleSaveConfig} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <span>Configure {editing.name}</span>
                <button type="button" className="icon-btn" onClick={() => setEditing(null)}>
                  <X size={16} />
                </button>
              </div>
              <div className="modal-body">
                <div className="field">
                  <label>{editing.type === 'rss' ? 'Feed URL' : 'Base URL / Endpoint'}</label>
                  <input
                    className="input"
                    value={editUrl}
                    onChange={(e) => setEditUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>
                <div className="field">
                  <label>API Key (optional — leave blank to keep existing)</label>
                  <input
                    className="input"
                    type="password"
                    value={editKey}
                    onChange={(e) => setEditKey(e.target.value)}
                    placeholder={editing.hasApiKey ? '•••••••• (saved)' : 'Enter API key'}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save</button>
              </div>
            </form>
          </div>
        )}

        {addOpen && (
          <div className="modal-backdrop" onClick={() => setAddOpen(false)}>
            <form className="modal" onSubmit={handleAdd} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <span>Add Custom Connector</span>
                <button type="button" className="icon-btn" onClick={() => setAddOpen(false)}>
                  <X size={16} />
                </button>
              </div>
              <div className="modal-body">
                <div className="field">
                  <label>Name</label>
                  <input
                    className="input"
                    required
                    placeholder="e.g. Hacker News RSS"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Type</label>
                  <select className="select" value={newType} onChange={(e) => setNewType(e.target.value)}>
                    <option value="rss">RSS / Atom Feed</option>
                    <option value="webhook">Custom Webhook / JSON API</option>
                    <option value="api">REST API</option>
                  </select>
                </div>
                <div className="field">
                  <label>URL / Endpoint</label>
                  <input
                    className="input"
                    required
                    placeholder="https://..."
                    value={newUrl}
                    onChange={(e) => setNewUrl(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>API Key (optional)</label>
                  <input
                    className="input"
                    type="password"
                    placeholder="Optional bearer token or key"
                    value={newKey}
                    onChange={(e) => setNewKey(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setAddOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Add Connector</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
