import React from 'react';
import {
  BookOpen,
  CalendarClock,
  Code2,
  Compass,
  FolderOpen,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PlugZap,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import { formatRelativeTime } from '../lib/api';
import type { ChatThread, HealthInfo, NavTab, ResearchMode, ThemeMode } from '../types';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  chats: ChatThread[];
  activeChatId: string | null;
  onSelectChat: (id: string) => void;
  onNewChat: () => void;
  onDeleteChat: (id: string) => void;
  onOpenSearch: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  health: HealthInfo | null;
}

export function ModeIcon({ mode, size = 14 }: { mode?: ResearchMode; size?: number }) {
  switch (mode) {
    case 'academic':
      return <BookOpen size={size} />;
    case 'summarize':
      return <Sparkles size={size} />;
    case 'fact_check':
      return <ShieldCheck size={size} />;
    case 'code':
      return <Code2 size={size} />;
    default:
      return <Compass size={size} />;
  }
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  activeTab,
  onSelectTab,
  chats,
  activeChatId,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onOpenSearch,
  theme,
  onToggleTheme,
  health,
}) => {
  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'research', label: 'Research', icon: <Compass size={16} /> },
    { id: 'library', label: 'Library & Sources', icon: <FolderOpen size={16} /> },
    { id: 'scheduler', label: 'Scheduler', icon: <CalendarClock size={16} /> },
    { id: 'connectors', label: 'Connectors', icon: <PlugZap size={16} /> },
    { id: 'settings', label: 'Settings', icon: <Settings size={16} /> },
  ];

  const isOnline = health?.status === 'ok' || health?.status === 'healthy' || Boolean(health?.version);

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      <div className="sidebar-header">
        <div
          className="brand"
          onClick={() => {
            onSelectTab('research');
            onNewChat();
          }}
        >
          <div className="brand-mark">
            <Compass size={17} />
          </div>
          {!collapsed && (
            <div className="brand-text">
              <span className="brand-name">OpenResearch</span>
              <span className="version-badge">v{health?.version || '1.0'}</span>
            </div>
          )}
        </div>
        {!collapsed && (
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleCollapse}
            title="Collapse sidebar"
          >
            <PanelLeftClose size={16} />
          </button>
        )}
      </div>

      {collapsed && (
        <div style={{ display: 'flex', justifyContent: 'center', paddingBottom: 8 }}>
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleCollapse}
            title="Expand sidebar"
          >
            <PanelLeftOpen size={16} />
          </button>
        </div>
      )}

      <div className="sidebar-actions">
        <button
          type="button"
          className="new-chat-btn"
          onClick={() => {
            onSelectTab('research');
            onNewChat();
          }}
          title="New Research"
        >
          <Plus size={15} />
          {!collapsed && <span>New Research</span>}
        </button>

        {!collapsed ? (
          <button type="button" className="sidebar-search-btn" onClick={onOpenSearch}>
            <Search size={14} />
            <span>Search chats...</span>
            <kbd>Ctrl K</kbd>
          </button>
        ) : (
          <button
            type="button"
            className="icon-btn bordered"
            style={{ width: '100%' }}
            onClick={onOpenSearch}
            title="Search (Ctrl+K)"
          >
            <Search size={15} />
          </button>
        )}
      </div>

      <nav className="sidebar-nav" aria-label="Primary navigation">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => onSelectTab(item.id)}
            title={collapsed ? item.label : undefined}
            style={collapsed ? { justifyContent: 'center', padding: '9px 0' } : undefined}
          >
            {item.icon}
            {!collapsed && <span>{item.label}</span>}
          </button>
        ))}
      </nav>

      {!collapsed && (
        <>
          <div className="sidebar-section-label">Recent Threads</div>
          <div className="sidebar-history">
            {chats.length === 0 ? (
              <div style={{ padding: '12px 8px', fontSize: 12, color: 'var(--text-muted)' }}>
                No threads yet. Start a query to save research history.
              </div>
            ) : (
              chats.map((chat) => (
                <div
                  key={chat.id}
                  className={`chat-item ${activeChatId === chat.id && activeTab === 'research' ? 'active' : ''}`}
                  onClick={() => {
                    onSelectTab('research');
                    onSelectChat(chat.id);
                  }}
                >
                  <span style={{ color: 'var(--text-muted)', display: 'flex' }}>
                    <ModeIcon mode={chat.mode} size={13} />
                  </span>
                  <div className="chat-item-main">
                    <div className="chat-item-title">{chat.title || 'Untitled Research'}</div>
                    <div className="chat-item-meta">{formatRelativeTime(chat.updatedAt || chat.createdAt)}</div>
                  </div>
                  <button
                    type="button"
                    className="chat-item-del"
                    aria-label="Delete thread"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteChat(chat.id);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            )}
          </div>
        </>
      )}

      <div className="sidebar-footer" style={collapsed ? { justifyContent: 'center' } : undefined}>
        {!collapsed && (
          <div className="status-pill" title={health?.llm?.provider || 'Built-in Extractive'}>
            <span className={`status-dot ${isOnline ? 'ok' : 'warn'}`} />
            <span>
              {isOnline
                ? health?.llm?.configured
                  ? health.llm.provider
                  : 'Local Engine Ready'
                : 'Connecting...'}
            </span>
          </div>
        )}
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to Paper Light' : 'Switch to Obsidian Dark'}
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>
    </aside>
  );
};
