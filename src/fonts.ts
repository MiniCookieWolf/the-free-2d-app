/**
 * Text tool fonts. The first two are bundled with the app; the rest use
 * widely installed system families with sensible fallbacks so the studio keeps
 * working fully offline without downloading anything.
 */
export interface TextFontDef {
  /** Font family name stored in projects and passed to the engine. */
  id: string;
  /** Friendly name shown (and previewed in its own face) in the font picker. */
  label: string;
  /** Short description shown beside the preview. */
  hint: string;
  /** CSS font-family stack used for the picker preview and the canvas text. */
  stack: string;
}

export const TEXT_FONTS: TextFontDef[] = [
  { id: 'Manrope Variable', label: 'Manrope', hint: 'Clean sans', stack: '"Manrope Variable", "Manrope", system-ui, sans-serif' },
  { id: 'Space Grotesk Variable', label: 'Space Grotesk', hint: 'Display sans', stack: '"Space Grotesk Variable", "Space Grotesk", system-ui, sans-serif' },
  { id: 'Segoe UI', label: 'Segoe UI', hint: 'Modern UI sans', stack: '"Segoe UI", system-ui, -apple-system, sans-serif' },
  { id: 'Arial', label: 'Arial', hint: 'Neo grotesk sans', stack: 'Arial, Helvetica, sans-serif' },
  { id: 'Verdana', label: 'Verdana', hint: 'Wide readable sans', stack: 'Verdana, Geneva, sans-serif' },
  { id: 'Tahoma', label: 'Tahoma', hint: 'Compact sans', stack: 'Tahoma, Verdana, sans-serif' },
  { id: 'Trebuchet MS', label: 'Trebuchet MS', hint: 'Friendly sans', stack: '"Trebuchet MS", "Segoe UI", sans-serif' },
  { id: 'Candara', label: 'Candara', hint: 'Humanist sans', stack: 'Candara, "Trebuchet MS", sans-serif' },
  { id: 'Franklin Gothic Medium', label: 'Franklin Gothic', hint: 'Condensed sans', stack: '"Franklin Gothic Medium", "Arial Narrow", Arial, sans-serif' },
  { id: 'Arial Black', label: 'Arial Black', hint: 'Heavy sans', stack: '"Arial Black", "Arial Bold", Arial, sans-serif' },
  { id: 'Impact', label: 'Impact', hint: 'Poster display', stack: 'Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif' },
  { id: 'Georgia', label: 'Georgia', hint: 'Editorial serif', stack: 'Georgia, "Times New Roman", serif' },
  { id: 'Times New Roman', label: 'Times New Roman', hint: 'Classic serif', stack: '"Times New Roman", Times, serif' },
  { id: 'Palatino Linotype', label: 'Palatino', hint: 'Calligraphic serif', stack: '"Palatino Linotype", "Book Antiqua", Palatino, serif' },
  { id: 'Garamond', label: 'Garamond', hint: 'Old-style serif', stack: 'Garamond, "EB Garamond", Georgia, serif' },
  { id: 'Rockwell', label: 'Rockwell', hint: 'Slab serif', stack: 'Rockwell, "Roboto Slab", Georgia, serif' },
  { id: 'Perpetua', label: 'Perpetua', hint: 'Fine book serif', stack: 'Perpetua, "Palatino Linotype", Georgia, serif' },
  { id: 'Courier New', label: 'Courier New', hint: 'Typewriter mono', stack: '"Courier New", Courier, monospace' },
  { id: 'Consolas', label: 'Consolas', hint: 'Coding mono', stack: 'Consolas, "Courier New", monospace' },
  { id: 'Lucida Console', label: 'Lucida Console', hint: 'Classic mono', stack: '"Lucida Console", Monaco, monospace' },
  { id: 'Brush Script MT', label: 'Brush Script', hint: 'Handwritten brush', stack: '"Brush Script MT", "Segoe Script", cursive' },
  { id: 'Segoe Script', label: 'Segoe Script', hint: 'Marker script', stack: '"Segoe Script", "Bradley Hand", cursive' },
  { id: 'Comic Sans MS', label: 'Comic Sans MS', hint: 'Playful comic', stack: '"Comic Sans MS", "Comic Neue", cursive' },
  { id: 'Copperplate', label: 'Copperplate', hint: 'Engraved display', stack: 'Copperplate, "Copperplate Gothic Light", fantasy' },
];

/** CSS font-family stack for a stored font id (falls back gracefully for unknown names). */
export function fontStackFor(id: string): string {
  const key = (id || '').trim();
  if (!key) return TEXT_FONTS[0].stack;
  const found = TEXT_FONTS.find((f) => f.id === key || f.label === key);
  if (found) return found.stack;
  const safe = key.replace(/["\\]/g, '').slice(0, 60) || 'Manrope Variable';
  return `"${safe}", "Manrope Variable", sans-serif`;
}

/** Friendly label for a stored font id. */
export function fontLabelFor(id: string): string {
  const found = TEXT_FONTS.find((f) => f.id === id || f.label === id);
  return found ? found.label : id;
}
