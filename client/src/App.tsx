import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, Menu, Search } from 'lucide-react';
import { api, MODE_META } from './lib/api';
import type {
  ChatThread,
  Connector,
  HealthInfo,
  NavTab,
  ResearchMode,
  ScheduledTask,
  SourceItem,
  ThemeMode,
} from './types';
import { CommandPalette } from './components/CommandPalette';
import { ConnectorsView } from './components/ConnectorsView';
import { LibraryView } from './components/LibraryView';
import { ResearchView } from './components/ResearchView';
import { SchedulerView } from './components/SchedulerView';
import { SettingsView } from './components/SettingsView';
import { ModeIcon, Sidebar } from './components/Sidebar';
import { SourcesDrawer } from './components/SourcesDrawer';

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('openresearch-theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('research');
  const [searchOpen, setSearchOpen] = useState(false);

  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [chats, setChats] = useState<ChatThread[]>([]);
  const [activeChat, setActiveChat] = useState<ChatThread | null>(null);
  const [mode, setMode] = useState<ResearchMode>('general');
  const [attachedSources, setAttachedSources] = useState<SourceItem[]>([]);
  const [loadingQuery, setLoadingQuery] = useState(false);

  const [sources, setSources] = useState<SourceItem[]>([]);
  const [schedules, setSchedules] = useState<ScheduledTask[]>([]);
  const [connectors, setConnectors] = useState<Connector[]>([]);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerSources, setDrawerSources] = useState<SourceItem[]>([]);
  const [highlightedCite, setHighlightedCite] = useState<number | null>(null);

  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('openresearch-theme', theme);
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const refreshAll = useCallback(async () => {
    const [h, c, s, sch, conn] = await Promise.allSettled([
      api.health(),
      api.listChats(),
      api.listSources(),
      api.listSchedules(),
      api.listConnectors(),
    ]);
    if (h.status === 'fulfilled') setHealth(h.value);
    if (c.status === 'fulfilled') setChats(c.value);
    if (s.status === 'fulfilled') setSources(s.value);
    if (sch.status === 'fulfilled') setSchedules(sch.value);
    if (conn.status === 'fulfilled') setConnectors(conn.value);
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const handleSelectChat = useCallback(
    async (chatId: string) => {
      try {
        const full = await api.getChat(chatId);
        setActiveChat(full);
        if (full.mode) setMode(full.mode);
        setActiveTab('research');
        const lastAssistant = [...(full.messages || [])].reverse().find((m) => m.role === 'assistant');
        if (lastAssistant?.sources?.length) {
          setDrawerSources(lastAssistant.sources);
        } else {
          setDrawerSources([]);
        }
        setHighlightedCite(null);
      } catch (err: any) {
        notify(`Could not load chat: ${err.message}`);
      }
    },
    [notify]
  );

  const handleNewChat = useCallback(() => {
    setActiveChat(null);
    setDrawerOpen(false);
    setDrawerSources([]);
    setHighlightedCite(null);
    setAttachedSources([]);
    setActiveTab('research');
  }, []);

  const handleDeleteChat = useCallback(
    async (id: string) => {
      try {
        await api.deleteChat(id);
        setChats((prev) => prev.filter((c) => c.id !== id));
        if (activeChat?.id === id) handleNewChat();
        notify('Thread deleted');
      } catch (err: any) {
        notify(`Delete failed: ${err.message}`);
      }
    },
    [activeChat?.id, handleNewChat, notify]
  );

  const handleSubmitQuery = useCallback(
    async (query: string) => {
      const trimmed = query.trim();
      if (!trimmed) return;

      const attachedSnapshot = [...attachedSources];
      const optimisticUser = {
        id: `tmp-u-${Date.now()}`,
        role: 'user' as const,
        content: trimmed,
        mode,
        createdAt: new Date().toISOString(),
        attachedSources: attachedSnapshot,
      };

      setActiveChat((prev) => ({
        id: prev?.id || '',
        title: prev?.title || trimmed.slice(0, 56),
        mode,
        createdAt: prev?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        messages: [...(prev?.messages || []), optimisticUser],
      }));
      setAttachedSources([]);
      setLoadingQuery(true);
      setActiveTab('research');

      try {
        const res = await api.research({
          query: trimmed,
          mode,
          chatId: activeChat?.id || undefined,
          sourceIds: attachedSnapshot.map((s) => s.id),
        });

        const returnedChatId = res.chat?.id || res.chatId || activeChat?.id;
        if (res.chat?.messages && res.chat.messages.length > 0) {
          setActiveChat(res.chat);
          const lastA = [...res.chat.messages].reverse().find((m) => m.role === 'assistant');
          if (lastA?.sources?.length) {
            setDrawerSources(lastA.sources);
          }
        } else if (returnedChatId) {
          const full = await api.getChat(returnedChatId);
          setActiveChat(full);
          const lastA = [...(full.messages || [])].reverse().find((m) => m.role === 'assistant');
          if (lastA?.sources?.length) {
            setDrawerSources(lastA.sources);
          }
        } else {
          const assistantMsg = {
            id: `tmp-a-${Date.now()}`,
            role: 'assistant' as const,
            content: res.answer || res.message?.content || 'No response returned.',
            mode,
            createdAt: new Date().toISOString(),
            sources: res.sources || res.message?.sources || [],
            followUps: res.followUps || res.message?.followUps || [],
            verdict: res.verdict || res.message?.verdict || null,
            provider: res.provider,
            model: res.model,
            durationMs: res.durationMs,
          };
          setActiveChat((prev) =>
            prev
              ? { ...prev, messages: [...(prev.messages || []), assistantMsg] }
              : prev
          );
          if (assistantMsg.sources?.length) {
            setDrawerSources(assistantMsg.sources);
          }
        }

        const updatedChats = await api.listChats().catch(() => null);
        if (updatedChats) setChats(updatedChats);
      } catch (err: any) {
        notify(`Research failed: ${err.message}`);
        setActiveChat((prev) =>
          prev
            ? {
                ...prev,
                messages: [
                  ...(prev.messages || []),
                  {
                    id: `err-${Date.now()}`,
                    role: 'assistant',
                    content: `**Error:** ${err.message}\n\nMake sure the OpenResearch server is running on port \`3847\`.`,
                    createdAt: new Date().toISOString(),
                  },
                ],
              }
            : prev
        );
      } finally {
        setLoadingQuery(false);
      }
    },
    [activeChat?.id, attachedSources, mode, notify]
  );

  const handleOpenSourcesDrawer = (srcs: SourceItem[], highlightIndex?: number | null) => {
    setDrawerSources(srcs);
    setHighlightedCite(highlightIndex ?? null);
    setDrawerOpen(true);
  };

  const handleAskAboutSource = (src: SourceItem) => {
    setAttachedSources((prev) => (prev.some((s) => s.id === src.id) ? prev : [...prev, src]));
    setActiveChat(null);
    setActiveTab('research');
    notify(`Attached “${src.title || src.filename}”`);
  };

  const topbarLabel =
    activeTab === 'research'
      ? activeChat?.title || 'New Research'
      : activeTab === 'library'
      ? 'Library & Sources'
      : activeTab === 'scheduler'
      ? 'Task Scheduler'
      : activeTab === 'connectors'
      ? 'Source Connectors'
      : 'Settings';

  return (
    <div className="app-shell">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        chats={chats}
        activeChatId={activeChat?.id || null}
        onSelectChat={(id) => void handleSelectChat(id)}
        onNewChat={handleNewChat}
        onDeleteChat={(id) => void handleDeleteChat(id)}
        onOpenSearch={() => setSearchOpen(true)}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        health={health}
      />

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label="Toggle sidebar"
              style={{ display: sidebarCollapsed ? 'inline-flex' : 'none' }}
            >
              <Menu size={17} />
            </button>
            <span className="topbar-title">{topbarLabel}</span>
            {activeTab === 'research' && (
              <span className="badge accent">
                <ModeIcon mode={mode} size={11} />
                {MODE_META[mode].label}
              </span>
            )}
          </div>

          <div className="topbar-right">
            <button type="button" className="btn btn-sm" onClick={() => setSearchOpen(true)}>
              <Search size={13} />
              <span style={{ opacity: 0.8 }}>Search</span>
            </button>
            {activeTab === 'research' && drawerSources.length > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setDrawerOpen((o) => !o)}
              >
                <BookOpen size={13} />
                <span>Sources ({drawerSources.length})</span>
              </button>
            )}
          </div>
        </header>

        <div className="workspace-split">
          {activeTab === 'research' && (
            <ResearchView
              chat={activeChat}
              mode={mode}
              onModeChange={setMode}
              attachedSources={attachedSources}
              onAddAttachedSources={(added) =>
                setAttachedSources((prev) => [
                  ...prev,
                  ...added.filter((a) => !prev.some((p) => p.id === a.id)),
                ])
              }
              onRemoveAttachedSource={(id) =>
                setAttachedSources((prev) => prev.filter((s) => s.id !== id))
              }
              onSubmitQuery={handleSubmitQuery}
              loading={loadingQuery}
              onOpenSourcesDrawer={handleOpenSourcesDrawer}
              activeHighlightedIndex={highlightedCite}
              onNotify={notify}
            />
          )}

          {activeTab === 'library' && (
            <LibraryView
              sources={sources}
              onRefresh={async () => {
                const s = await api.listSources();
                setSources(s);
              }}
              onAskAboutSource={handleAskAboutSource}
              onNotify={notify}
            />
          )}

          {activeTab === 'scheduler' && (
            <SchedulerView
              schedules={schedules}
              onRefresh={async () => {
                const sch = await api.listSchedules();
                setSchedules(sch);
              }}
              onOpenChat={(chatId) => void handleSelectChat(chatId)}
              onNotify={notify}
            />
          )}

          {activeTab === 'connectors' && (
            <ConnectorsView
              connectors={connectors}
              onRefresh={async () => {
                const conn = await api.listConnectors();
                setConnectors(conn);
              }}
              onNotify={notify}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView health={health} onNotify={notify} onSaved={refreshAll} />
          )}

          {activeTab === 'research' && (
            <SourcesDrawer
              open={drawerOpen}
              sources={drawerSources}
              highlightedIndex={highlightedCite}
              onClose={() => setDrawerOpen(false)}
            />
          )}
        </div>
      </main>

      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectChat={(id) => void handleSelectChat(id)}
        onSelectSource={() => setActiveTab('library')}
        onSelectSchedule={() => setActiveTab('scheduler')}
        onQuickQuery={(q, m) => {
          setMode(m);
          setActiveChat(null);
          void handleSubmitQuery(q);
        }}
      />

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
