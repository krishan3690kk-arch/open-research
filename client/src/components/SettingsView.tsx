import React, { useEffect, useState } from 'react';
import {
  Check,
  Cpu,
  Download,
  ExternalLink,
  Info,
  Save,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AppSettings, HealthInfo } from '../types';

interface SettingsViewProps {
  health: HealthInfo | null;
  onNotify: (msg: string) => void;
  onSaved: () => Promise<void>;
}

const PROVIDERS = [
  { id: 'extractive', label: 'Built-in Extractive (No API key needed)' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'gemini', label: 'Google Gemini' },
  { id: 'anthropic', label: 'Anthropic Claude' },
  { id: 'groq', label: 'Groq' },
  { id: 'ollama', label: 'Ollama (Local)' },
  { id: 'custom', label: 'Custom OpenAI-Compatible' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({ health, onNotify, onSaved }) => {
  const [settings, setSettings] = useState<AppSettings>({
    llmProvider: 'extractive',
    model: '',
    baseUrl: '',
    apiKey: '',
  });
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void api
      .getSettings()
      .then((s) => {
        setSettings({
          llmProvider: s.llmProvider || 'extractive',
          model: s.model || '',
          baseUrl: s.baseUrl || '',
          hasApiKey: s.hasApiKey,
          maxSources: s.maxSources ?? 8,
        });
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Partial<AppSettings> = {
        llmProvider: settings.llmProvider,
        model: settings.model || undefined,
        baseUrl: settings.baseUrl || undefined,
        maxSources: settings.maxSources,
      };
      if (apiKeyInput.trim()) payload.apiKey = apiKeyInput.trim();
      await api.updateSettings(payload);
      setApiKeyInput('');
      await onSaved();
      onNotify('Settings saved');
    } catch (err: any) {
      onNotify(`Save failed: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="workspace-scroll">
      <div className="page-container" style={{ maxWidth: 820 }}>
        <div className="page-header">
          <div>
            <h1 className="page-title">Settings</h1>
            <p className="page-subtitle">
              Configure optional LLM synthesis providers, download the local desktop app, and view system info.
            </p>
          </div>
        </div>

        <form className="card" onSubmit={handleSave} style={{ gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Cpu size={16} color="var(--accent-text)" />
            <strong style={{ fontSize: 15 }}>Synthesis & LLM Provider</strong>
          </div>

          <div className="field">
            <label>Provider</label>
            <select
              className="select"
              value={settings.llmProvider}
              onChange={(e) => setSettings({ ...settings, llmProvider: e.target.value })}
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </div>

          {settings.llmProvider !== 'extractive' && (
            <>
              <div className="field">
                <label>API Key {settings.hasApiKey ? '(already configured)' : ''}</label>
                <input
                  className="input"
                  type="password"
                  placeholder={settings.hasApiKey ? '•••••••• (leave blank to keep)' : 'Paste your API key'}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="field">
                  <label>Model Name (optional)</label>
                  <input
                    className="input"
                    placeholder="e.g. gpt-4o-mini, gemini-2.5-flash"
                    value={settings.model || ''}
                    onChange={(e) => setSettings({ ...settings, model: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Custom Base URL (optional)</label>
                  <input
                    className="input"
                    placeholder="http://localhost:11434/v1"
                    value={settings.baseUrl || ''}
                    onChange={(e) => setSettings({ ...settings, baseUrl: e.target.value })}
                  />
                </div>
              </div>
            </>
          )}

          <div className="field" style={{ maxWidth: 220 }}>
            <label>Max Sources per Query</label>
            <input
              className="input"
              type="number"
              min={3}
              max={20}
              value={settings.maxSources ?? 8}
              onChange={(e) => setSettings({ ...settings, maxSources: Number(e.target.value) || 8 })}
            />
          </div>

          <div>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <Check size={14} /> : <Save size={14} />}
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>

        <div className="card" style={{ gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Download size={16} color="var(--accent-text)" />
            <strong style={{ fontSize: 15 }}>Download Local & Desktop App</strong>
          </div>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Run OpenResearch completely locally on Windows, macOS, or Linux with one-click launchers
            and an optional Electron desktop shell.
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <a
              href="https://github.com/krishan3690kk-arch/open-research/releases/latest"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
            >
              <Download size={14} />
              Latest Release
              <ExternalLink size={12} />
            </a>
            <a
              href="https://github.com/krishan3690kk-arch/open-research/releases"
              target="_blank"
              rel="noopener noreferrer"
              className="btn"
            >
              All Releases
              <ExternalLink size={12} />
            </a>
          </div>
        </div>

        <div className="card" style={{ gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Info size={16} color="var(--accent-text)" />
            <strong style={{ fontSize: 15 }}>About OpenResearch</strong>
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            Version <strong>{health?.version || '1.0.0'}</strong> · Open-source MIT License.
            Synthesizes grounded research UX inspired by <strong>Perplexity</strong>,{' '}
            <strong>Feynman</strong>, and <strong>Scria</strong>, built with a local-first
            architecture and zero required API keys.
          </div>
        </div>
      </div>
    </div>
  );
};
