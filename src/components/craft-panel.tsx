import { useRef, useState } from 'react';
import { durationOptions } from '@/lib/draft';
import { errorMessage } from '@/lib/api';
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
  const durations = durationOptions(model);
  const fileRef = useRef<HTMLInputElement>(null);
  const [recoverId, setRecoverId] = useState('');
  const [recoverBusy, setRecoverBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const canAddRefs = (model.maxReferences || 0) > 0;
  const room = Math.max(0, (model.maxReferences || 0) - draft.assets.length);

  function updateParams(next: Partial<Parameters>) {
    studio.updateDraft(previous => ({ ...previous, parameters: { ...previous.parameters, ...next } }));
  }

  async function onPickFiles(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    try {
      await studio.addAssets(files);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const playUrl = latest?.result?.localUrl;

  return (
    <div className="grid h-full min-h-0 lg:grid-cols-[minmax(360px,440px)_minmax(0,1fr)]">
      <section className="flex min-h-0 flex-col border-b border-[var(--color-line)] bg-[color-mix(in_srgb,var(--color-panel)_94%,transparent)] lg:border-b-0 lg:border-r">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--color-line)] px-5 py-3">
          <div>
            <h1 className="text-[13px] font-semibold tracking-wide">提示词与参数</h1>
            <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">每次都是新任务 · 写清再提交</p>
          </div>
          <span className="chip">{model.tag}</span>
        </div>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={e => {
            e.preventDefault();
            void studio.generate();
          }}
        >
          <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-auto px-5 py-4">
            <label className="block text-[11px] font-medium text-[var(--color-label)]">
              模型
              <select value={draft.model} onChange={e => studio.changeModel(e.target.value)} className="field">
                {studio.snapshot.config.models.map(item => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </label>

            <label className="flex min-h-0 flex-1 flex-col text-[11px] font-medium text-[var(--color-label)]">
              <span className="mb-1.5 flex items-center justify-between gap-2">
                提示词
                <span className="font-mono text-[10px] font-normal text-[var(--color-muted)]">{draft.prompt.length}/10000</span>
              </span>
              <textarea
                value={draft.prompt}
                onChange={e => studio.updateDraft(previous => ({ ...previous, prompt: e.target.value }))}
                maxLength={10000}
                placeholder="描述画面、主体、镜头运动、风格与声音…"
                className="field min-h-[160px] flex-1 resize-none leading-6"
              />
            </label>

            {canAddRefs ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--color-label)]">
                  <span>参考图</span>
                  <span className="font-mono text-[10px] font-normal text-[var(--color-muted)]">
                    {draft.assets.length}/{model.maxReferences}
                  </span>
                </div>
                <div
                  className="rounded-lg border border-dashed border-[var(--color-line-strong)] bg-[var(--color-canvas)]/50 px-3 py-3"
                  onDragOver={e => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDrop={e => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!room || uploading) return;
                    void onPickFiles(e.dataTransfer.files);
                  }}
                >
                  {draft.assets.length ? (
                    <ul className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {draft.assets.map(asset => (
                        <li key={asset.id} className="group relative overflow-hidden rounded-md border border-[var(--color-line)] bg-[var(--color-panel)]">
                          <img src={asset.url} alt={asset.name} className="aspect-square w-full object-cover" />
                          <button
                            type="button"
                            aria-label={`移除 ${asset.name}`}
                            onClick={() => studio.removeAsset(asset.id)}
                            className="absolute right-1 top-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white opacity-0 transition group-hover:opacity-100"
                          >
                            移除
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      multiple
                      className="hidden"
                      onChange={e => void onPickFiles(e.target.files)}
                    />
                    <button
                      type="button"
                      disabled={!room || uploading}
                      onClick={() => fileRef.current?.click()}
                      className="btn py-1.5 text-xs"
                    >
                      {uploading ? '上传中…' : room ? '添加图片' : '已达上限'}
                    </button>
                    <p className="text-[11px] leading-5 text-[var(--color-muted)]">
                      JPG / PNG / WEBP / GIF，单张 &lt; 30MB。拖放到此处亦可。
                    </p>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-3 gap-2.5">
              <label className="block text-[11px] font-medium text-[var(--color-label)]">
                比例
                <select value={p.ratio} onChange={e => updateParams({ ratio: e.target.value })} className="field px-2">
                  {ratios.map(value => (
                    <option key={value} value={value} disabled={value === 'adaptive' && !model.autoDuration}>
                      {value === 'adaptive' ? '自动' : value}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-[11px] font-medium text-[var(--color-label)]">
                分辨率
                <select value={p.resolution} onChange={e => updateParams({ resolution: e.target.value })} className="field px-2">
                  {model.resolutions.map(value => (
                    <option key={value} value={value}>{value === '4k' ? '4K' : value}</option>
                  ))}
                </select>
              </label>
              <label className="block text-[11px] font-medium text-[var(--color-label)]">
                时长
                <select value={String(p.duration)} onChange={e => updateParams({ duration: Number(e.target.value) })} className="field px-2">
                  {durations.map(value => (
                    <option key={value} value={value}>{value === -1 ? '自动' : `${value}s`}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-4 rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)]/60 px-3 py-2.5 text-xs">
              <label className="flex items-center gap-2 text-[var(--color-ink)]/90">
                <input type="checkbox" checked={p.generate_audio} disabled={!model.audio} onChange={e => updateParams({ generate_audio: e.target.checked })} />
                声音
              </label>
              <label className="flex items-center gap-2 text-[var(--color-ink)]/90">
                <input type="checkbox" checked={p.watermark} onChange={e => updateParams({ watermark: e.target.checked })} />
                水印
              </label>
              <span className="ml-auto max-w-[50%] truncate text-[11px] text-[var(--color-muted)]" title={model.description}>{model.description}</span>
            </div>
          </div>

          <div className="shrink-0 border-t border-[var(--color-line)] bg-[var(--color-panel-2)]/80 px-5 py-3.5">
            <div className="flex items-center gap-3">
              <p className="min-w-0 flex-1 text-[11px] leading-5 text-[var(--color-muted)]">
                {!online
                  ? '本地服务重连中，暂不可提交'
                  : !studio.snapshot.config.hasApiKey
                    ? '尚未配置 API Key，提交时会打开设置'
                    : draft.assets.length
                      ? `图生视频 · ${draft.assets.length} 张参考 · 提交后可在右侧查看进度`
                      : '提交后可在右侧查看进度与成片'}
              </p>
              <button type="submit" disabled={submitting || !online} className="btn btn-primary px-5 py-2.5 text-sm">
                {submitting ? '提交中…' : '生成视频'}
              </button>
            </div>
          </div>
        </form>
      </section>

      <section className="flex min-h-[360px] flex-col bg-[color-mix(in_srgb,var(--color-canvas)_70%,transparent)] lg:min-h-0">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--color-line)] px-5 py-3">
          <h2 className="text-[13px] font-semibold tracking-wide">当前结果</h2>
          {latest ? <span className="chip">{statusLabel(latest.status)}</span> : null}
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 p-5">
          {!latest ? (
            <div className="video-stage px-6 py-10 text-center">
              <div className="max-w-sm">
                <p className="text-sm font-medium">等待第一次生成</p>
                <p className="mt-2 text-xs leading-6 text-[var(--color-muted)]">写好左侧提示词，可选上传参考图，再点「生成视频」。成片会显示在这里。</p>
                <ol className="mt-5 space-y-2 text-left text-xs text-[var(--color-ink)]/85">
                  <li className="flex gap-2"><span className="font-mono text-[var(--color-accent)]">01</span>选择模型并写清提示词</li>
                  <li className="flex gap-2"><span className="font-mono text-[var(--color-accent)]">02</span>可选添加参考图，确认比例 / 分辨率 / 时长</li>
                  <li className="flex gap-2"><span className="font-mono text-[var(--color-accent)]">03</span>生成后在此预览与下载</li>
                </ol>
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-[var(--color-line)] bg-[var(--color-panel)]/80 px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-[var(--color-muted)]">{latest.modelName}</span>
                  <span className="text-[var(--color-line-strong)]">·</span>
                  <span className="font-mono text-[10px] text-[var(--color-muted)]">
                    {latest.parameters.mode !== 'text' ? '图参考 · ' : ''}
                    {latest.parameters.resolution} · {latest.parameters.ratio} · {latest.parameters.duration === -1 ? '自动' : `${latest.parameters.duration}s`}
                  </span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-[var(--color-ink)]/85">{latest.prompt}</p>
                {latest.assets?.length ? (
                  <div className="mt-2 flex gap-1.5 overflow-x-auto">
                    {latest.assets.map(asset => (
                      <img key={asset.id} src={asset.url} alt={asset.name} className="h-10 w-10 shrink-0 rounded border border-[var(--color-line)] object-cover" />
                    ))}
                  </div>
                ) : null}
              </div>

              {latest.error ? <p className="text-xs text-[var(--color-danger)]">{latest.error.message}</p> : null}
              {latest.pollError ? <p className="text-xs text-amber-300/90">轮询：{latest.pollError}</p> : null}

              {playUrl ? (
                <div className="video-stage p-3">
                  <video key={playUrl} src={playUrl} controls className="rounded-md" />
                </div>
              ) : latest.status === 'succeeded' ? (
                <div className="video-stage px-4 text-xs text-[var(--color-muted)]">
                  {latest.result?.cacheStatus === 'saving' || latest.result?.cacheStatus === 'pending'
                    ? '正在保存到本机…'
                    : latest.result?.cacheStatus === 'failed'
                      ? `保存失败：${latest.result.cacheError || '请重新保存'}`
                      : '等待本机文件就绪'}
                </div>
              ) : latest.status === 'queued' || latest.status === 'running' || latest.status === 'submitting' ? (
                <div className="video-stage px-4 text-xs text-[var(--color-muted)]">任务进行中，完成后会自动落盘并可播放</div>
              ) : (
                <div className="video-stage px-4 text-xs text-[var(--color-muted)]">暂无可播放成片</div>
              )}

              {latest.status === 'unknown' ? (
                <form
                  className="space-y-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-panel)] p-3.5"
                  onSubmit={async e => {
                    e.preventDefault();
                    setRecoverBusy(true);
                    try {
                      await studio.recover(latest.id, recoverId.trim());
                      setRecoverId('');
                    } catch (err) {
                      studio.showToast(errorMessage(err));
                    } finally {
                      setRecoverBusy(false);
                    }
                  }}
                >
                  <p className="text-[11px] leading-5 text-[var(--color-muted)]">若方舟控制台已有任务，粘贴 `cgt-` 任务 ID 恢复追踪，避免重复提交产生费用。</p>
                  <div className="flex gap-2">
                    <input
                      value={recoverId}
                      onChange={e => setRecoverId(e.target.value)}
                      placeholder="cgt-…"
                      className="field flex-1 py-2 font-mono text-xs"
                    />
                    <button type="submit" disabled={recoverBusy || !recoverId.trim()} className="btn shrink-0">恢复追踪</button>
                  </div>
                </form>
              ) : null}

              <div className="flex flex-wrap gap-2">
                {latest.result?.localUrl ? (
                  <a href={`${latest.result.localUrl}?download=1`} className="btn">下载</a>
                ) : null}
                {latest.status === 'succeeded' && playUrl ? (
                  <>
                    <button type="button" onClick={() => studio.setCompareSlot('left', latest.id)} className="btn">放入左对比</button>
                    <button type="button" onClick={() => studio.setCompareSlot('right', latest.id)} className="btn">放入右对比</button>
                  </>
                ) : null}
                {latest.result?.cacheStatus === 'failed' ? (
                  <button
                    type="button"
                    onClick={() => void studio.recache(latest.id).catch(err => studio.showToast(errorMessage(err)))}
                    className="btn"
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
