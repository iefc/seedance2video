import type { Studio } from '@/hooks/use-studio';
import type { Task } from '@/types';

function Pane({
  label,
  task,
  onClear,
}: {
  label: string;
  task: Task | null;
  onClear: () => void;
}) {
  const playUrl = task?.result?.localUrl;
  return (
    <section className="surface flex min-h-0 flex-col rounded-xl">
      <div className="flex items-center justify-between border-b border-[var(--color-line)] px-3.5 py-2.5">
        <h2 className="text-xs font-semibold tracking-wide text-[var(--color-muted)]">{label}</h2>
        {task ? (
          <button type="button" onClick={onClear} className="text-[11px] text-[var(--color-muted)] hover:text-[var(--color-ink)]">清空</button>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-3.5">
        {!task || !playUrl ? (
          <div className="video-stage flex-1 px-4 text-xs text-[var(--color-muted)]">从成片库选择一条成功任务放入此侧</div>
        ) : (
          <>
            <div className="video-stage p-2">
              <video key={`${label}-${task.id}`} src={playUrl} controls className="rounded-md" />
            </div>
            <div className="space-y-1 text-xs">
              <p className="font-mono text-[10px] text-[var(--color-muted)]">{task.modelName} · {task.parameters.resolution} · {task.parameters.ratio} · {task.parameters.duration === -1 ? '自动' : `${task.parameters.duration}s`}</p>
              <p className="max-h-28 overflow-auto leading-5 text-[var(--color-ink)]/90">{task.prompt}</p>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export function ComparePanel({ studio }: { studio: Studio }) {
  const left = studio.snapshot.tasks.find(task => task.id === studio.compare.left) || null;
  const right = studio.snapshot.tasks.find(task => task.id === studio.compare.right) || null;
  return (
    <div className="mx-auto flex h-full max-w-6xl flex-col px-5 py-5">
      <div className="mb-4">
        <h1 className="text-[13px] font-semibold tracking-wide">双窗对比</h1>
        <p className="mt-1 text-[11px] text-[var(--color-muted)]">左右独立播放，互不影响。对照提示词与参数，决定下一轮怎么写。</p>
      </div>
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-2">
        <Pane label="左侧" task={left} onClear={() => studio.setCompareSlot('left', null)} />
        <Pane label="右侧" task={right} onClear={() => studio.setCompareSlot('right', null)} />
      </div>
    </div>
  );
}
