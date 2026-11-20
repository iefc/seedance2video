import type { ReactNode } from 'react';
import type { Studio, View } from '@/hooks/use-studio';

const tabs: { id: View; label: string }[] = [
  { id: 'craft', label: '创作台' },
  { id: 'library', label: '成片库' },
  { id: 'compare', label: '对比' },
];

export function Shell({
  studio,
  children,
}: {
  studio: Studio;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--color-canvas)] text-[var(--color-ink)]">
      <header className="flex h-12 shrink-0 items-center gap-4 border-b border-[var(--color-line)] px-4">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="text-sm font-medium tracking-wide">Seedance</span>
          <span className="hidden text-xs text-[var(--color-muted)] sm:inline">本机文生视频</span>
        </div>
        <nav className="flex items-center gap-1" aria-label="主分区">
          {tabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => studio.setView(tab.id)}
              className={`rounded px-3 py-1.5 text-xs transition-colors ${
                studio.view === tab.id
                  ? 'bg-[var(--color-panel-2)] text-[var(--color-ink)]'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-[10px] text-[var(--color-muted)]">
            <span className={`size-1.5 rounded-full ${studio.online ? 'bg-[var(--color-ok)]' : 'bg-amber-400/80'}`} />
            {studio.online ? '本地运行' : '重连中'}
          </span>
          <button
            type="button"
            onClick={() => studio.setSettingsOpen(true)}
            className="rounded border border-[var(--color-line)] px-2.5 py-1 text-xs text-[var(--color-muted)] hover:border-[var(--color-accent)] hover:text-[var(--color-ink)]"
          >
            设置
          </button>
        </div>
      </header>
      <main className="min-h-0 flex-1 overflow-auto">{children}</main>
      {studio.toast ? (
        <div className="pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded border border-[var(--color-line)] bg-[var(--color-panel)] px-3 py-2 text-xs shadow-lg">
          {studio.toast}
        </div>
      ) : null}
    </div>
  );
}
