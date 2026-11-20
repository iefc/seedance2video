import { useMemo, useState } from 'react';
import { errorMessage } from '@/lib/api';
import type { Studio } from '@/hooks/use-studio';
import type { Task } from '@/types';

function summary(task: Task) {
  const p = task.parameters;
  return `${p.resolution} · ${p.ratio} · ${p.duration === -1 ? '自动时长' : `${p.duration}s`}${p.generate_audio ? ' · 有声' : ''}`;
}

export function LibraryPanel({ studio }: { studio: Studio }) {
  const [query, setQuery] = useState('');
  const [pendingDelete, setPendingDelete] = useState<Task | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const tasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return studio.snapshot.tasks;
    return studio.snapshot.tasks.filter(task => task.prompt.toLowerCase().includes(q) || task.modelName.toLowerCase().includes(q));
  }, [query, studio.snapshot.tasks]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-sm font-medium">成片库</h1>
          <p className="mt-1 text-xs text-[var(--color-muted)]">浏览历史、复用提示词，或送入左右对比槽。</p>
        </div>
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="搜索提示词…"
          className="w-full max-w-xs rounded border border-[var(--color-line)] bg-[var(--color-panel)] px-3 py-2 text-sm outline-none focus:border-[var(--color-accent)] sm:w-64"
        />
      </div>
      <div className="space-y-3">
        {tasks.length === 0 ? (
          <p className="rounded border border-dashed border-[var(--color-line)] px-4 py-10 text-center text-xs text-[var(--color-muted)]">暂无记录</p>
        ) : (
          tasks.map(task => {
            const playUrl = task.result?.localUrl;
            return (
              <article key={task.id} className="rounded border border-[var(--color-line)] bg-[var(--color-panel)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-muted)]">
                      <span className="font-mono">{new Date(task.createdAt).toLocaleString()}</span>
                      <span>{task.modelName}</span>
                      <span>{task.status}</span>
                      <span>{summary(task)}</span>
                      {task.result?.cacheStatus === 'saved' ? <span className="text-[var(--color-ok)]">已落盘</span> : null}
                      {task.result?.cacheStatus === 'failed' ? <span className="text-[var(--color-danger)]">保存失败</span> : null}
                    </div>
                    <p className="mt-2 line-clamp-3 text-sm leading-6">{task.prompt}</p>
                  </div>
                  {playUrl ? <video src={playUrl} className="h-20 w-36 shrink-0 rounded border border-[var(--color-line)] bg-black object-cover" muted preload="metadata" /> : null}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => studio.reuse(task)} className="rounded border border-[var(--color-line)] px-2.5 py-1 text-xs hover:border-[var(--color-accent)]">复用提示词</button>
                  {task.result?.cacheStatus === 'failed' && task.result.remoteUrl ? (
                    <button
                      type="button"
                      onClick={() => void studio.recache(task.id).catch(err => studio.showToast(errorMessage(err)))}
                      className="rounded border border-[var(--color-line)] px-2.5 py-1 text-xs"
                    >
                      重新保存
                    </button>
                  ) : null}
                  {task.status === 'succeeded' && playUrl ? (
                    <>
                      <button type="button" onClick={() => studio.setCompareSlot('left', task.id)} className="rounded border border-[var(--color-line)] px-2.5 py-1 text-xs">左对比</button>
                      <button type="button" onClick={() => studio.setCompareSlot('right', task.id)} className="rounded border border-[var(--color-line)] px-2.5 py-1 text-xs">右对比</button>
                      <a href={`${task.result!.localUrl}?download=1`} className="rounded border border-[var(--color-line)] px-2.5 py-1 text-xs">下载</a>
                    </>
                  ) : null}
                  <button type="button" onClick={() => { setPendingDelete(task); setError(''); }} className="rounded border border-[var(--color-line)] px-2.5 py-1 text-xs text-[var(--color-danger)]">删除</button>
                </div>
              </article>
            );
          })
        )}
      </div>

      {pendingDelete ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/55 p-4">
          <div className="w-full max-w-sm rounded border border-[var(--color-line)] bg-[var(--color-panel)] p-5">
            <h2 className="text-sm font-medium">删除这条任务？</h2>
            <p className="mt-2 text-xs leading-5 text-[var(--color-muted)]">将同时删除历史记录与本机视频文件（若已保存）。</p>
            {error ? <p className="mt-2 text-xs text-[var(--color-danger)]">{error}</p> : null}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setPendingDelete(null)} className="rounded border border-[var(--color-line)] px-3 py-1.5 text-xs">取消</button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await studio.removeTask(pendingDelete.id);
                    setPendingDelete(null);
                  } catch (err) {
                    setError(errorMessage(err));
                  } finally {
                    setBusy(false);
                  }
                }}
                className="rounded bg-[var(--color-danger)] px-3 py-1.5 text-xs text-white"
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
