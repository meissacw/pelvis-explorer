declare module 'virtual:pelvis-data' {
  import type { ContentFile, QuizConfig, StructuresFile, Tour } from './data/contract';
  export const structures: StructuresFile;
  /** URL (hosted build) or base64 data URL (single-file build) */
  export const glb: string;
  export const content: ContentFile | null;
  export const tours: Tour[] | null;
  export const quiz: QuizConfig | null;
  export const isMock: boolean;
  export const buildMode: 'hosted' | 'single';
}
declare const __APP_VERSION__: string;
