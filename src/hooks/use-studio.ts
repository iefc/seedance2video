import { useEffect, useRef, useState } from 'react';
import { DEFAULT_MODEL, MODELS } from '../../public/models.js';
import { ApiError, api, errorMessage } from '@/lib/api';
import { defaults, normalizeDraft, readDraft, storage, validateImageFile } from '@/lib/draft';
import type { Config, Draft, Snapshot, Task, View } from '@/types';

export type { View };

const initialSnapshot: Snapshot = {
  tasks: [],
  config: {
    hasApiKey: false,
    keySource: null,
    model: DEFAULT_MODEL,
    modelProfile: DEFAULT_MODEL,
    models: MODELS as Snapshot['config']['models'],
  },
};

export function useStudio() {
  const [snapshot, setSnapshot] = useState<Snapshot>(initialSnapshot);
  const [draft, setDraft] = useState<Draft>(() => readDraft());
  const [view, setView] = useState<View>('craft');
  const [online, setOnline] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [compare, setCompare] = useState<{ left: string | null; right: string | null }>(() =>
    storage.get('compare', { left: null, right: null }),
  );
  const snapshotRef = useRef(snapshot);
  const draftRef = useRef(draft);
  const submittingRef = useRef(false);
  const requestIdentity = useRef<{ signature: string; id: string } | null>(null);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(null), 3500);
  }

  function updateDraft(next: Draft | ((previous: Draft) => Draft)) {
    const value = typeof next === 'function' ? next(draftRef.current) : next;
    draftRef.current = value;
    setDraft(value);
    storage.set('draft', value);
  }

  function applySnapshot(next: Snapshot) {
    snapshotRef.current = next;
    setSnapshot(next);
    setLoaded(true);
  }

  useEffect(() => {
    const controller = new AbortController();
    api<Snapshot>('/api/state', { signal: controller.signal })
      .then(data => {
        applySnapshot(data);
        setOnline(true);
        updateDraft(normalizeDraft(draftRef.current, data.config.models));
      })
      .catch(error => {
        if (!controller.signal.aborted) showToast(errorMessage(error));
      });
    const stream = new EventSource('/api/events');
    stream.addEventListener('state', event => {
      try {
        applySnapshot(JSON.parse(event.data));
        setOnline(true);
      } catch {
        showToast('同步记录失败，请刷新页面重试。');
      }
    });
    stream.onopen = () => setOnline(true);
    stream.onerror = () => setOnline(false);
    return () => {
      controller.abort();
      stream.close();
    };
  }, []);

  function changeModel(id: string) {
    const models = snapshotRef.current.config.models;
    const spec = models.find(m => m.id === id) || models[0];
    const current = draftRef.current;
    const assets = current.assets.slice(0, spec.maxReferences || 0);
    updateDraft(
      normalizeDraft(
        {
          ...current,
          model: id,
          assets,
          parameters: {
            ...current.parameters,
            mode: assets.length ? (current.parameters.mode === 'frames' ? 'frames' : 'reference') : 'text',
          },
        },
        models,
      ),
    );
    storage.set('selected-model', id);
  }

  async function generate() {
    if (submittingRef.current) return;
    if (!online) {
      showToast('本地服务正在重连，请稍后再试。');
      return;
    }
    if (!snapshotRef.current.config.hasApiKey) {
      setSettingsOpen(true);
      return;
    }
    const current = draftRef.current;
    const prompt = current.prompt.trim();
    if (!prompt) {
      showToast('请先填写提示词。');
      return;
    }
    const assetIds = current.assets.map(a => a.id);
    const payload = {
      prompt,
      parameters: current.parameters,
      model: current.model,
      assetIds,
    };
    const signature = JSON.stringify(payload);
    if (requestIdentity.current?.signature !== signature) {
      requestIdentity.current = { signature, id: crypto.randomUUID() };
    }
    const requestId = requestIdentity.current.id;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await api('/api/generations', { method: 'POST', body: { ...payload, requestId } });
      applySnapshot(await api('/api/state'));
      requestIdentity.current = null;
      setView('craft');
      showToast('已提交生成任务。');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setSettingsOpen(true);
      showToast(errorMessage(error));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function addAssets(files: FileList | File[]) {
    const list = Array.from(files);
    const current = draftRef.current;
    const models = snapshotRef.current.config.models;
    const spec = models.find(m => m.id === current.model) || models[0];
    const room = Math.max(0, (spec.maxReferences || 0) - current.assets.length);
    if (!room) {
      showToast(`当前模型最多 ${spec.maxReferences} 张参考图。`);
      return;
    }
    const take = list.slice(0, room);
    try {
      for (const file of take) await validateImageFile(file, spec);
      const uploaded = [];
      for (const file of take) {
        const asset = await api<import('@/types').Asset>('/api/uploads', {
          method: 'POST',
          body: file,
          headers: {
            'Content-Type': file.type || 'application/octet-stream',
            'X-File-Name': encodeURIComponent(file.name || '参考图片'),
          },
        });
        uploaded.push(asset);
      }
      const assets = [...current.assets, ...uploaded];
      updateDraft(
        normalizeDraft(
          {
            ...current,
            assets,
            parameters: { ...current.parameters, mode: assets.length ? 'reference' : 'text' },
          },
          models,
        ),
      );
      if (list.length > room) showToast(`已添加 ${uploaded.length} 张，其余超出上限未加入。`);
    } catch (error) {
      showToast(errorMessage(error));
    }
  }

  function removeAsset(id: string) {
    const current = draftRef.current;
    const assets = current.assets.filter(a => a.id !== id);
    updateDraft(
      normalizeDraft(
        {
          ...current,
          assets,
          parameters: { ...current.parameters, mode: assets.length ? 'reference' : 'text' },
        },
        snapshotRef.current.config.models,
      ),
    );
  }

  async function recover(taskId: string, arkTaskId: string) {
    await api(`/api/tasks/${taskId}/recover`, { method: 'POST', body: { taskId: arkTaskId } });
    applySnapshot(await api('/api/state'));
    showToast('已恢复追踪。');
  }

  async function recache(taskId: string) {
    await api(`/api/tasks/${taskId}/cache`, { method: 'POST', body: {} });
    showToast('正在重新保存到本机…');
  }

  function reuse(task: Task) {
    if (!snapshotRef.current.config.models.some(m => m.id === task.model)) {
      showToast('该任务使用的接入点已变更，请先在设置中恢复。');
      return;
    }
    updateDraft(
      normalizeDraft(
        {
          prompt: task.prompt,
          model: task.model,
          assets: task.assets || [],
          parameters: { ...defaults, ...task.parameters },
        },
        snapshotRef.current.config.models,
      ),
    );
    setView('craft');
    showToast('提示词与参数已填回创作台。');
  }

  function setCompareSlot(side: 'left' | 'right', taskId: string | null) {
    const next = { ...compare, [side]: taskId };
    setCompare(next);
    storage.set('compare', next);
    if (taskId) setView('compare');
  }

  async function removeTask(id: string) {
    await api(`/api/tasks/${id}`, { method: 'DELETE' });
    if (compare.left === id || compare.right === id) {
      const next = {
        left: compare.left === id ? null : compare.left,
        right: compare.right === id ? null : compare.right,
      };
      setCompare(next);
      storage.set('compare', next);
    }
    applySnapshot(await api('/api/state'));
    showToast('任务已删除。');
  }

  async function applyConfig(config: Config) {
    const next = { ...snapshotRef.current, config };
    snapshotRef.current = next;
    setSnapshot(next);
    updateDraft(normalizeDraft(draftRef.current, config.models));
  }

  const latest = snapshot.tasks[0] ?? null;
  const model = snapshot.config.models.find(m => m.id === draft.model) || (MODELS[0] as Snapshot['config']['models'][number]);

  return {
    snapshot,
    draft,
    model,
    view,
    setView,
    online,
    loaded,
    submitting,
    settingsOpen,
    setSettingsOpen,
    toast,
    compare,
    latest,
    updateDraft,
    changeModel,
    generate,
    addAssets,
    removeAsset,
    reuse,
    recover,
    recache,
    setCompareSlot,
    removeTask,
    applyConfig,
    showToast,
  };
}

export type Studio = ReturnType<typeof useStudio>;
