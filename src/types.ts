export type Parameters = {
  ratio: string;
  resolution: string;
  duration: number;
  generate_audio: boolean;
  watermark: boolean;
};

export type Model = {
  id: string;
  name: string;
  tag: string;
  description: string;
  resolutions: string[];
  minDuration: number;
  maxDuration: number;
  autoDuration: boolean;
  audio: boolean;
  profileId?: string;
};

export type TaskResult = {
  remoteUrl?: string;
  localUrl?: string;
  cacheStatus?: 'pending' | 'saving' | 'saved' | 'failed';
  cacheError?: string;
  resolution?: string;
  ratio?: string;
  duration?: number;
};

export type Task = {
  id: string;
  requestId: string;
  prompt: string;
  parameters: Parameters;
  model: string;
  modelProfile?: string;
  modelName: string;
  status: string;
  taskId?: string;
  result?: TaskResult;
  error?: { message: string; code?: string };
  pollError?: string;
  createdAt: string;
  updatedAt: string;
};

export type Config = {
  hasApiKey: boolean;
  keySource: 'settings' | 'environment' | null;
  model: string;
  modelProfile: string;
  models: Model[];
};

export type Snapshot = {
  tasks: Task[];
  config: Config;
};

export type Draft = {
  prompt: string;
  model: string;
  parameters: Parameters;
};

export type View = 'craft' | 'library' | 'compare';
