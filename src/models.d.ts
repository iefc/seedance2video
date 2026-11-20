declare module '../../public/models.js' {
  export const MODELS: Array<{
    id: string;
    name: string;
    tag: string;
    description: string;
    resolutions: string[];
    minDuration: number;
    maxDuration: number;
    autoDuration: boolean;
    audio: boolean;
  }>;
  export const DEFAULT_MODEL: string;
  export function getModel(id: string): (typeof MODELS)[number] | undefined;
}
