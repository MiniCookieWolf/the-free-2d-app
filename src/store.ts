import { create } from 'zustand';
import type {
  BlurSettings,
  BrushSettings,
  BucketSettings,
  ColorValue,
  DocInfo,
  EraserSettings,
  EyedropperSettings,
  GradientSettings,
  HoldPickIndicator,
  LiquifySettings,
  NewProjectOptions,
  PlaybackState,
  SelectionMode,
  SelectionTransformMode,
  ShapeSettings,
  SmudgeSettings,
  SymmetryMode,
  TimelapseStats,
  TouchGestureSettings,
  ViewInfo,
} from './engine/types';
import { DEFAULT_LIQUIFY_SETTINGS, DEFAULT_SHAPE_SETTINGS, DEFAULT_TOUCH_SETTINGS } from './engine/types';
import type { BusyState, StudioMode, ToastTone, ToolId } from './engine/StudioEngine';
import { brushFromPreset } from './engine/brushes';
import type { GalleryArtworkRecord } from './gallery';

export type ModalState =
  | null
  | { type: 'new' }
  | { type: 'timelapse' }
  | { type: 'text'; x: number; y: number; editLayerId?: string }
  | { type: 'shortcuts' }
  | { type: 'about' }
  | { type: 'updates' }
  | { type: 'touch' };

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
  blur: BlurSettings;
  liquify: LiquifySettings;
  touchSettings: TouchGestureSettings;
  bucket: BucketSettings;
  gradient: GradientSettings;
  shape: ShapeSettings;
  eyedropper: EyedropperSettings;
  primary: ColorValue;
  secondary: ColorValue;
  recentColors: ColorValue[];
  selectMode: SelectionMode;
  transformMode: SelectionTransformMode;
  symmetry: boolean;
  symmetryMode: SymmetryMode;
  symmetryCount: number;
  /** Live colour carried by a wet mixing brush during a stroke (null otherwise). */
  mixColor: ColorValue | null;
  /** Cursor indicator for the hold-to-pick Quick Eyedropper (charging progress / picked flash). */
  holdPick: HoldPickIndicator | null;

  doc: DocInfo | null;
  view: ViewInfo;
  tl: TimelapseStats | null;
  playback: PlaybackState;
  modal: ModalState;
  busy: BusyState | null;
  toasts: ToastItem[];
  panels: { left: boolean; right: boolean };
  timelineCollapsed: boolean;

  setScreen: (screen: 'gallery' | 'studio') => void;
  setLaunch: (launch: LaunchAction | null) => void;
  setMode: (mode: StudioMode) => void;
  setActiveTool: (tool: ToolId) => void;
  setBrush: (patch: Partial<BrushSettings>) => void;
  selectPreset: (id: string) => void;
  setEraser: (patch: Partial<EraserSettings>) => void;
  setSmudge: (patch: Partial<SmudgeSettings>) => void;
  setBlur: (patch: Partial<BlurSettings>) => void;
  setLiquify: (patch: Partial<LiquifySettings>) => void;
  setSelectMode: (mode: SelectionMode) => void;
  setTransformMode: (mode: SelectionTransformMode) => void;
  setTouchSettings: (patch: Partial<TouchGestureSettings>) => void;
  resetTouchSettings: () => void;
  setBucket: (patch: Partial<BucketSettings>) => void;
  setGradient: (patch: Partial<GradientSettings>) => void;
  setShape: (patch: Partial<ShapeSettings>) => void;
  setEyedropper: (patch: Partial<EyedropperSettings>) => void;
  setPrimary: (color: ColorValue, remember?: boolean) => void;
  setSecondary: (color: ColorValue) => void;
  swapColors: () => void;
  setSymmetry: (on: boolean) => void;
  setSymmetryMode: (mode: SymmetryMode) => void;
  setSymmetryCount: (count: number) => void;
  openModal: (modal: ModalState) => void;
  closeModal: () => void;
  pushToast: (message: string, tone?: ToastTone) => void;
  dismissToast: (id: number) => void;
  togglePanel: (side: 'left' | 'right') => void;
  toggleTimelineCollapsed: () => void;
}

let toastSeq = 0;

const TOUCH_SETTINGS_KEY = 'free2d-touch-settings-v2';

function clampDelay(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_TOUCH_SETTINGS.quickEyedropperDelay;
  return Math.max(0.1, Math.min(2, Math.round(n * 20) / 20));
}

function loadTouchSettings(): TouchGestureSettings {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_TOUCH_SETTINGS };
    const raw = localStorage.getItem(TOUCH_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_TOUCH_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<TouchGestureSettings>;
    return {
      twoFingerUndo: parsed.twoFingerUndo !== false,
      threeFingerRedo: parsed.threeFingerRedo !== false,
      twoFingerRotate: parsed.twoFingerRotate !== false,
      quickEyedropper: parsed.quickEyedropper !== false,
      quickEyedropperDelay: clampDelay(parsed.quickEyedropperDelay),
      palmRejection: parsed.palmRejection !== false,
    };
  } catch {
    return { ...DEFAULT_TOUCH_SETTINGS };
  }
}

function persistTouchSettings(settings: TouchGestureSettings) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(TOUCH_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* storage unavailable */
  }
}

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
  blur: { size: 46, strength: 0.65 },
  liquify: { ...DEFAULT_LIQUIFY_SETTINGS },
  touchSettings: loadTouchSettings(),
  bucket: { tolerance: 18, contiguous: true },
  gradient: { type: 'linear', mode: 'primary-secondary', reverse: false, opacity: 1 },
  shape: { ...DEFAULT_SHAPE_SETTINGS },
  eyedropper: { composite: true },
  primary: { r: 20, g: 24, b: 38, a: 1 },
  secondary: { r: 255, g: 107, b: 74, a: 1 },
  recentColors: [],
  selectMode: 'rect',
  transformMode: 'free',
  symmetry: false,
  symmetryMode: 'off',
  symmetryCount: 6,
  mixColor: null,
  holdPick: null,

  doc: null,
  view: { zoom: 1, panX: 0, panY: 0, rotation: 0 },
  tl: null,
  playback: { playing: false, frameIndex: null },
  modal: null,
  busy: null,
  toasts: [],
  panels: { left: true, right: true },
  timelineCollapsed: false,

  setScreen: (screen) => set({ screen }),
  setLaunch: (launch) => set({ launch }),
  setMode: (mode) => set({ mode }),
  setActiveTool: (activeTool) => set({ activeTool }),
  setBrush: (patch) => set((s) => ({ brush: { ...s.brush, ...patch } })),
  selectPreset: (id) => set({ brush: brushFromPreset(id), activeTool: 'brush' }),
  setEraser: (patch) => set((s) => ({ eraser: { ...s.eraser, ...patch } })),
  setSmudge: (patch) => set((s) => ({ smudge: { ...s.smudge, ...patch } })),
  setBlur: (patch) => set((s) => ({ blur: { ...s.blur, ...patch } })),
  setLiquify: (patch) => set((s) => ({ liquify: { ...s.liquify, ...patch } })),
  setSelectMode: (selectMode) => set({ selectMode }),
  setTransformMode: (transformMode) => set({ transformMode }),
  setTouchSettings: (patch) =>
    set((s) => {
      const next: TouchGestureSettings = {
        ...s.touchSettings,
        ...patch,
        quickEyedropperDelay: clampDelay(patch.quickEyedropperDelay ?? s.touchSettings.quickEyedropperDelay),
      };
      persistTouchSettings(next);
      return { touchSettings: next };
    }),
  resetTouchSettings: () => {
    const next = { ...DEFAULT_TOUCH_SETTINGS };
    persistTouchSettings(next);
    set({ touchSettings: next });
  },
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
  setSymmetry: (on) =>
    set((s) => {
      if (!on) return { symmetry: false, symmetryMode: 'off' as SymmetryMode };
      const mode = s.symmetryMode === 'off' ? 'x' : s.symmetryMode;
      return { symmetry: true, symmetryMode: mode };
    }),
  setSymmetryMode: (symmetryMode) => set({ symmetryMode, symmetry: symmetryMode !== 'off' }),
  setSymmetryCount: (count) =>
    set({ symmetryCount: Math.max(2, Math.min(12, Math.round(Number.isFinite(count) ? count : 6))) }),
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
  toggleTimelineCollapsed: () => set((s) => ({ timelineCollapsed: !s.timelineCollapsed })),
}));
