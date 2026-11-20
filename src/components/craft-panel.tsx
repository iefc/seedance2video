import type { Studio } from '@/hooks/use-studio';
import type { Parameters } from '@/types';

const ratios = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'];

function statusLabel(status: string) {
  const map: Record<string, string> = {
    submitting: '提交中',
    queued: '排队中',
    running: '生成中',
    succeeded: '已完成',
    failed: '失败',
    unknown: '结果待确认',
    expired: '已过期',
    cancelled: '已取消',
  };
  return map[status] || status;
}

export function CraftPanel({ studio }: { studio: Studio }) {
  const { draft, model, latest, submitting, online } = studio;
  const p = draft.parameters;
  const durations = Array.from({ length: model.maxDuration - model.minDuration + 1 }, (_, i) => i + model.minDuration);
  if (model.autoDuration) durations.push(-1);

  function updateParams(next: Partial<Parameters>) {
    studio.updateDraft(previous => ({ ...previous, parameters: { ...previous.parameters, ...next } }));
  }

  const playUrl = latest?.result?.localUrl || latest?.result?.remoteUrl;

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-6 lg:grid-cols-[1.15fr_0.85fr]">
      <section className="rounded border border-[var(--color-line)] bg-[var(--color-panel)]">
        <div className="border-b border-[var(--color-line)] px-4 py-3">
          <h1 className="text-sm font-medium">创作台</h1>
          <p className="mt-1 text-xs text-[var(--color-muted)]">每次提交都是干净的新任务。写清提示词与参数后再生成。</p>
        </div>
        <form
          className="space-y-4 p-4"
          onSubmit={e => {
            e.preventDefault();
            void studio.generate();
          }}
        >
          <label className="block text-xs text-[var(--color-muted)]">
            模型
            <select
              value={draft.model}
              onChange={e => studio.changeModel(e.target.value)}
              className="mt-1.5 w-full rounded border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2 text-sm outline-none focus:border-[var(--color-accent)]"
            >
              {studio.snapshot.config.models.map(item => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-[var(--color-muted)]">
            提示词
            <textarea
              value={draft.prompt}
              onChange={e => studio.updateDraft(previous => ({ ...previous, prompt: e.target.value }))}
              rows={10}
              maxLength={10000}
              placeholder="描述画面、主体、镜头运动、风格与声音…"
              className="mt-1.5 w-full resize-y rounded border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-3 text-sm leading-6 outline-none focus:border-[var(--color-accent)]"
            />
          </label>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="block text-xs text-[var(--color-muted)]">
              比例
              <select value={p.ratio} onChange={e => updateParams({ ratio: e.target.value })} className="mt-1.5 w-full rounded border border-[var(--color-line)] bg-[var(--color-canvas)] px-2 py-2 text-sm">
                {ratios.map(value => (
                  <option key={value} value={value} disabled={value === 'adaptive' && !model.autoDuration}>
                    {value === 'adaptive' ? '自动' : value}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-[var(--color-muted)]">
              分辨率
              <select value={p.resolution} onChange={e => updateParams({ resolution: e.target.value })} className="mt-1.5 w-full rounded border border-[var(--color-line)] bg-[var(--color-canvas)] px-2 py-2 text-sm">
                {model.resolutions.map(value => (
                  <option key={value} value={value}>{value === '4k' ? '4K' : value}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-[var(--color-muted)]">
              时长
              <select value={String(p.duration)} onChange={e => updateParams({ duration: Number(e.target.value) })} className="mt-1.5 w-full rounded border border-[var(--color-line)] bg-[var(--color-canvas)] px-2 py-2 text-sm">
                {durations.map(value => (
                  <option key={value} value={value}>{value === -1 ? '自动' : `${value} 秒`}</option>
                ))}
              </select>
            </label>
            <div className="flex flex-col justify-end gap-2 pb-1 text-xs text-[var(--color-muted)]">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={p.generate_audio} disabled={!model.audio} onChange={e => updateParams({ generate_audio: e.target.checked })} />
                声音
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={p.watermark} onChange={e => updateParams({ watermark: e.target.checked })} />
                水印
              </label>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-[var(--color-muted)]">{model.description}</p>
            <button
              type="submit"
              disabled={submitting || !online}
              className="shrink-0 rounded bg-[var(--color-accent)] px-4 py-2 text-sm text-white hover:bg-[var(--color-accent-2)] disabled:opacity-50"
            >
              {submitting ? '提交中…' : '生成视频'}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded border border-[var(--color-line)] bg-[var(--color-panel)]">
        <div className="border-b border-[var(--color-line)] px-4 py-3">
          <h2 className="text-sm font-medium">当前结果</h2>
        </div>
        <div className="space-y-3 p-4">
          {!latest ? (
            <p className="text-xs leading-5 text-[var(--color-muted)]">提交后，最新任务状态与成片会出现在这里。</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded border border-[var(--color-line)] px-2 py-0.5 font-mono">{statusLabel(latest.status)}</span>
                <span className="text-[var(--color-muted)]">{latest.modelName}</span>
              </div>
              <p className="line-clamp-4 text-xs leading-5 text-[var(--color-muted)]">{latest.prompt}</p>
              {latest.error ? <p className="text-xs text-[var(--color-danger)]">{latest.error.message}</p> : null}
              {latest.pollError ? <p className="text-xs text-amber-300/90">轮询：{latest.pollError}</p> : null}
              {playUrl ? (
                <video key={playUrl} src={playUrl} controls className="w-full rounded border border-[var(--color-line)] bg-black" />
              ) : null}
              <div className="flex flex-wrap gap-2">
                {latest.result?.localUrl ? (
                  <a href={`${latest.result.localUrl}?download=1`} className="rounded border border-[var(--color-line)] px-2.5 py-1 text-xs hover:border-[var(--color-accent)]">下载</a>
                ) : null}
                {latest.status === 'succeeded' && playUrl ? (
                  <>
                    <button type="button" onClick={() => studio.setCompareSlot('left', latest.id)} className="rounded border border-[var(--color-line)] px-2.5 py-1 text-xs hover:border-[var(--color-accent)]">放入左对比</button>
                    <button type="button" onClick={() => studio.setCompareSlot('right', latest.id)} className="rounded border border-[var(--color-line)] px-2.5 py-1 text-xs hover:border-[var(--color-accent)]">放入右对比</button>
                  </>
                ) : null}
                {latest.result?.cacheStatus === 'failed' ? (
                  <button
                    type="button"
                    onClick={() => {
                      studio.showToast('正在重新保存…');
                      void fetch(`/api/tasks/${latest.id}/cache`, { method: 'POST' });
                    }}
                    className="rounded border border-[var(--color-line)] px-2.5 py-1 text-xs"
                  >
                    重新保存
                  </button>
                ) : null}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
