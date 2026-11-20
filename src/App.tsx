import { CraftPanel } from '@/components/craft-panel';
import { ComparePanel } from '@/components/compare-panel';
import { LibraryPanel } from '@/components/library-panel';
import { SettingsDialog } from '@/components/settings-dialog';
import { Shell } from '@/components/shell';
import { useStudio } from '@/hooks/use-studio';

export default function App() {
  const studio = useStudio();
  return (
    <Shell studio={studio}>
      {!studio.loaded ? (
        <p className="p-6 text-xs text-[var(--color-muted)]">正在连接本地服务…</p>
      ) : studio.view === 'craft' ? (
        <CraftPanel studio={studio} />
      ) : studio.view === 'library' ? (
        <LibraryPanel studio={studio} />
      ) : (
        <ComparePanel studio={studio} />
      )}
      <SettingsDialog
        open={studio.settingsOpen}
        onOpenChange={studio.setSettingsOpen}
        config={studio.snapshot.config}
        onSave={studio.applyConfig}
      />
    </Shell>
  );
}
