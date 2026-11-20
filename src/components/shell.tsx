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
    <div className="relative flex h-full min-h-0 flex-col text-[var(--color-ink)]">
      <header className="relative z-10 flex h-12 shrink-0 items-center gap-5 border-b border-[var(--color-line)] bg-[color-mix(in_srgb,var(--color-panel)_88%,transparent)] px-5 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-6 place-items-center rounded-md bg-[color-mix(in_srgb,var(--color-accent)_22%,transparent)] text-[10px] font-semibold tracking-wide text-[var(--color-accent)]">S</span>
          <div className="min-w-0 leading-tight">
            <div className="text-sm font-semibold tracking-wide">Seedance</div>
            <div className="hidden text-[10px] text-[var(--color-muted)] sm:block">本机文生视频控制台</div>
          </div>
        </div>
        <nav className="flex items-center gap-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)]/70 p-0.5" aria-label="主分区">
          {tabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => studio.setView(tab.id)}
              className={`rounded-md px-3.5 py-1.5 text-xs transition-colors ${
                studio.view === tab.id
                  ? 'bg-[var(--color-raised)] text-[var(--color-ink)] shadow-sm'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-[11px] text-[var(--color-muted)]">
            <span className={`size-1.5 rounded-full ${studio.online ? 'bg-[var(--color-ok)]' : 'bg-amber-400/80'}`} />
            {studio.online ? '本地运行' : '重连中'}
          </span>
          <button type="button" onClick={() => studio.setSettingsOpen(true)} className="btn">
            设置
          </button>
        </div>
      </header>
      <main className="relative z-10 min-h-0 flex-1 overflow-auto">{children}</main>
      {studio.toast ? (
        <div className="pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-[var(--color-line)] bg-[var(--color-panel)] px-3.5 py-2 text-xs shadow-xl">
          {studio.toast}
        </div>
      ) : null}
    </div>
  );
}
