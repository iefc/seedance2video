import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import type { Config } from '@/types';

export function SettingsDialog({
  open,
  onOpenChange,
  config,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: Config;
  onSave: (config: Config) => void;
}) {
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(config.model);
  const [modelProfile, setModelProfile] = useState(config.modelProfile);
  const [custom, setCustom] = useState(config.model.startsWith('ep-'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setApiKey('');
    setModel(config.model);
    setModelProfile(config.modelProfile);
    setCustom(config.model.startsWith('ep-'));
    setError('');
  }, [open, config]);

  if (!open) return null;

  async function save() {
    setBusy(true);
    setError('');
    try {
      const body: Record<string, unknown> = {
        model: custom ? model.trim() : model,
        modelProfile: custom ? modelProfile : undefined,
      };
      if (apiKey.trim()) body.apiKey = apiKey.trim();
      const next = await api<Config>('/api/settings', { method: 'PUT', body });
      onSave(next);
      onOpenChange(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function clearKey() {
    setBusy(true);
    setError('');
    try {
      const next = await api<Config>('/api/settings', { method: 'PUT', body: { clearKey: true } });
      onSave(next);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <div className="w-full max-w-md rounded border border-[var(--color-line)] bg-[var(--color-panel)] p-5 shadow-xl">
        <h2 id="settings-title" className="text-base font-medium">工作台设置</h2>
        <p className="mt-1 text-xs leading-5 text-[var(--color-muted)]">密钥保存在本机 `.data/settings.json`，不会进入浏览器存储。</p>
        <label className="mt-4 block text-xs text-[var(--color-muted)]">
          ARK API Key
          <input
            type="password"
            value={apiKey}
            onChange={e => setApiKey(e.target.value)}
            placeholder={config.hasApiKey ? '已配置（留空则不修改）' : '粘贴方舟 API Key'}
            className="mt-1.5 w-full rounded border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2 text-sm outline-none focus:border-[var(--color-accent)]"
            autoComplete="off"
          />
        </label>
        <label className="mt-3 flex items-center gap-2 text-xs text-[var(--color-muted)]">
          <input type="checkbox" checked={custom} onChange={e => setCustom(e.target.checked)} />
          使用自定义接入点（ep-…）
        </label>
        {custom ? (
          <>
            <label className="mt-3 block text-xs text-[var(--color-muted)]">
              接入点 ID
              <input
                value={model}
                onChange={e => setModel(e.target.value)}
                className="mt-1.5 w-full rounded border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2 font-mono text-sm outline-none focus:border-[var(--color-accent)]"
              />
            </label>
            <label className="mt-3 block text-xs text-[var(--color-muted)]">
              接入点对应模型
              <select
                value={modelProfile}
                onChange={e => setModelProfile(e.target.value)}
                className="mt-1.5 w-full rounded border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2 text-sm outline-none focus:border-[var(--color-accent)]"
              >
                {config.models.filter(m => !m.id.startsWith('ep-')).map(m => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <label className="mt-3 block text-xs text-[var(--color-muted)]">
            默认模型
            <select
              value={model}
              onChange={e => setModel(e.target.value)}
              className="mt-1.5 w-full rounded border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2 text-sm outline-none focus:border-[var(--color-accent)]"
            >
              {config.models.map(m => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </label>
        )}
        {error ? <p className="mt-3 text-xs text-[var(--color-danger)]" role="alert">{error}</p> : null}
        <div className="mt-5 flex items-center justify-between gap-2">
          <button type="button" disabled={busy || !config.hasApiKey} onClick={() => void clearKey()} className="text-xs text-[var(--color-muted)] hover:text-[var(--color-danger)] disabled:opacity-40">
            清除页面密钥
          </button>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => onOpenChange(false)} className="rounded border border-[var(--color-line)] px-3 py-1.5 text-xs">取消</button>
            <button type="button" disabled={busy} onClick={() => void save()} className="rounded bg-[var(--color-accent)] px-3 py-1.5 text-xs text-white hover:bg-[var(--color-accent-2)]">保存</button>
          </div>
        </div>
      </div>
    </div>
  );
}
