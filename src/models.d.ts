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
    maxReferences: number;
    frameImages: number;
    forceAdaptiveFrames: boolean;
    omniType: boolean;
  }>;
  export const DEFAULT_MODEL: string;
  export function getModel(id: string): (typeof MODELS)[number] | undefined;
  export function durationOptions(spec: (typeof MODELS)[number]): number[];
  export function isAllowedDuration(duration: number, spec: (typeof MODELS)[number]): boolean;
}
