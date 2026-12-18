import { create } from 'zustand';
import type {
  BrushSettings,
  BucketSettings,
  ColorValue,
  DocInfo,
  EraserSettings,
  EyedropperSettings,
  GradientSettings,
  NewProjectOptions,
  PlaybackState,
  ShapeSettings,
  SmudgeSettings,
  TimelapseStats,
  ViewInfo,
} from './engine/types';
import type { BusyState, StudioMode, ToastTone, ToolId } from './engine/StudioEngine';
import { brushFromPreset } from './engine/brushes';
import type { GalleryArtworkRecord } from './gallery';

export type ModalState =
  | null
  | { type: 'new' }
  | { type: 'timelapse' }
  | { type: 'text'; x: number; y: number }
  | { type: 'shortcuts' }
  | { type: 'about' }
  | { type: 'updates' };

/** What the studio should load when its canvas mounts. */
export type LaunchAction =
  | { kind: 'new'; options: NewProjectOptions }
  | { kind: 'demo' }
  | { kind: 'open'; record: GalleryArtworkRecord; openTimelapse?: boolean }
  | { kind: 'fileData'; project: unknown; name: string };

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

export interface StudioState {
  screen: 'gallery' | 'studio';
  launch: LaunchAction | null;
  ready: boolean;
  mode: StudioMode;
  activeTool: ToolId;
  brush: BrushSettings;
  eraser: EraserSettings;
  smudge: SmudgeSettings;
  bucket: BucketSettings;
  gradient: GradientSettings;
  shape: ShapeSettings;
  eyedropper: EyedropperSettings;
  primary: ColorValue;
  secondary: ColorValue;
  recentColors: ColorValue[];
  symmetry: boolean;

  doc: DocInfo | null;
  view: ViewInfo;
  tl: TimelapseStats | null;
  playback: PlaybackState;
  modal: ModalState;
  busy: BusyState | null;
  toasts: ToastItem[];
  panels: { left: boolean; right: boolean };

  setScreen: (screen: 'gallery' | 'studio') => void;
  setLaunch: (launch: LaunchAction | null) => void;
  setMode: (mode: StudioMode) => void;
  setActiveTool: (tool: ToolId) => void;
  setBrush: (patch: Partial<BrushSettings>) => void;
  selectPreset: (id: string) => void;
  setEraser: (patch: Partial<EraserSettings>) => void;
  setSmudge: (patch: Partial<SmudgeSettings>) => void;
  setBucket: (patch: Partial<BucketSettings>) => void;
  setGradient: (patch: Partial<GradientSettings>) => void;
  setShape: (patch: Partial<ShapeSettings>) => void;
  setEyedropper: (patch: Partial<EyedropperSettings>) => void;
  setPrimary: (color: ColorValue, remember?: boolean) => void;
  setSecondary: (color: ColorValue) => void;
  swapColors: () => void;
  setSymmetry: (on: boolean) => void;
  openModal: (modal: ModalState) => void;
  closeModal: () => void;
  pushToast: (message: string, tone?: ToastTone) => void;
  dismissToast: (id: number) => void;
  togglePanel: (side: 'left' | 'right') => void;
}

let toastSeq = 0;

function sameRGB(a: ColorValue, b: ColorValue) {
  return Math.round(a.r) === Math.round(b.r) && Math.round(a.g) === Math.round(b.g) && Math.round(a.b) === Math.round(b.b);
}

export const useStudio = create<StudioState>((set, get) => ({
  screen: 'gallery',
  launch: null,
  ready: false,
  mode: 'illustrate',
  activeTool: 'brush',
  brush: brushFromPreset('ink'),
  eraser: {
    size: 36,
    opacity: 1,
    flow: 0.9,
    hardness: 0.75,
    spacing: 0.07,
    stabilizer: 0.2,
    pressureSize: true,
    pressureOpacity: false,
  },
  smudge: { size: 42, strength: 0.65 },
  bucket: { tolerance: 18, contiguous: true },
  gradient: { type: 'linear', mode: 'primary-secondary', reverse: false, opacity: 1 },
  shape: { kind: 'line', mode: 'stroke', strokeWidth: 6, opacity: 1 },
  eyedropper: { composite: true },
  primary: { r: 20, g: 24, b: 38, a: 1 },
  secondary: { r: 255, g: 107, b: 74, a: 1 },
  recentColors: [],
  symmetry: false,

  doc: null,
  view: { zoom: 1, panX: 0, panY: 0, rotation: 0 },
  tl: null,
  playback: { playing: false, frameIndex: null },
  modal: null,
  busy: null,
  toasts: [],
  panels: { left: true, right: true },

  setScreen: (screen) => set({ screen }),
  setLaunch: (launch) => set({ launch }),
  setMode: (mode) => set({ mode }),
  setActiveTool: (activeTool) => set({ activeTool }),
  setBrush: (patch) => set((s) => ({ brush: { ...s.brush, ...patch } })),
  selectPreset: (id) => set({ brush: brushFromPreset(id), activeTool: 'brush' }),
  setEraser: (patch) => set((s) => ({ eraser: { ...s.eraser, ...patch } })),
  setSmudge: (patch) => set((s) => ({ smudge: { ...s.smudge, ...patch } })),
  setBucket: (patch) => set((s) => ({ bucket: { ...s.bucket, ...patch } })),
  setGradient: (patch) => set((s) => ({ gradient: { ...s.gradient, ...patch } })),
  setShape: (patch) => set((s) => ({ shape: { ...s.shape, ...patch } })),
  setEyedropper: (patch) => set((s) => ({ eyedropper: { ...s.eyedropper, ...patch } })),
  setPrimary: (color, remember = false) =>
    set((s) => {
      const c = { ...color };
      let recent = s.recentColors;
      if (remember) {
        const existing = recent.filter((x) => !sameRGB(x, c));
        recent = [c, ...existing].slice(0, 12);
      }
      return { primary: c, recentColors: recent };
    }),
  setSecondary: (secondary) => set({ secondary: { ...secondary } }),
  swapColors: () =>
    set((s) => {
      const primary = { ...s.secondary, a: s.primary.a };
      const secondary = { ...s.primary, a: s.secondary.a };
      return { primary, secondary };
    }),
  setSymmetry: (symmetry) => set({ symmetry }),
  openModal: (modal) => set({ modal }),
  closeModal: () => set({ modal: null }),
  pushToast: (message, tone = 'info') => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, tone }] }));
    window.setTimeout(() => {
      const cur = get().toasts;
      if (cur.some((t) => t.id === id)) set({ toasts: cur.filter((t) => t.id !== id) });
    }, 4200);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  togglePanel: (side) => set((s) => ({ panels: { ...s.panels, [side]: !s.panels[side] } })),
}));
