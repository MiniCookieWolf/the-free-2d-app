import {
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Lock,
  LockOpen,
  Merge,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { engine } from '../bridge';
import { BLEND_MODES, type BlendMode } from '../engine/types';
import { useStudio } from '../store';
import { IconButton, Slider } from './ui';

export function LayersPanel() {
  const doc = useStudio((s) => s.doc);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (renamingId) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [renamingId]);

  if (!doc) return null;
  const layers = doc.layers;
  const active = layers.find((l) => l.id === doc.activeLayerId) ?? layers[0];
  const activeIndexTop = layers.findIndex((l) => l.id === active?.id); // 0 = topmost
  const canMoveUp = activeIndexTop > 0;
  const canMoveDown = activeIndexTop >= 0 && activeIndexTop < layers.length - 1;
  const canMerge = activeIndexTop >= 0 && activeIndexTop < layers.length - 1;

  const commitRename = () => {
    if (renamingId) engine.renameLayer(renamingId, renameValue);
    setRenamingId(null);
  };

  return (
    <section className="panel layers-panel">
      <div className="panel-head">
        <h3 title={doc.workspace === 'animate' && doc.timelineStyle === 'layers' ? 'One layer row per animation layer; each keyframe owns its own drawing' : undefined}>
          {doc.workspace === 'animate'
            ? doc.timelineStyle === 'layers'
              ? 'Animation Layers'
              : `Frame ${doc.activeFrameIndex + 1} Layers`
            : 'Illustration Layers'}
          <span className="count-pill">{layers.length}</span>
        </h3>
        <div className="layer-head-actions">
          <IconButton tip="Add layer" tipPos="top" onClick={() => engine.addLayer()}>
            <Plus size={16} />
          </IconButton>
          <IconButton tip="Duplicate layer" tipPos="top" onClick={() => engine.duplicateLayer(active?.id)} disabled={!active}>
            <Copy size={15} />
          </IconButton>
          <IconButton tip="Merge down" tipPos="top" onClick={() => engine.mergeDown(active?.id)} disabled={!active || !canMerge}>
            <Merge size={15} />
          </IconButton>
          <IconButton tip="Delete layer" tipPos="top" onClick={() => engine.deleteLayer(active?.id)} disabled={!active || layers.length <= 1}>
            <Trash2 size={15} />
          </IconButton>
        </div>
      </div>

      {active && (
        <div className="layer-inspector">
          <div className="inspector-row">
            <label className="blend-field">
              <span>Blend</span>
              <div className="select-wrap">
                <select
                  className="select small"
                  value={active.blendMode}
                  onChange={(e) => engine.applyLayerMeta(active.id, { blendMode: e.target.value as BlendMode }, 'Blend mode')}
                >
                  {BLEND_MODES.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
                <ChevronDown size={13} className="select-caret" />
              </div>
            </label>
            <div className="inspector-move">
              <IconButton tip="Move layer up" tipPos="top" onClick={() => engine.moveLayer(active.id, 1)} disabled={!canMoveUp}>
                <ChevronUp size={16} />
              </IconButton>
              <IconButton tip="Move layer down" tipPos="top" onClick={() => engine.moveLayer(active.id, -1)} disabled={!canMoveDown}>
                <ChevronDown size={16} />
              </IconButton>
            </div>
          </div>
          <Slider
            label="Opacity"
            value={Math.round(active.opacity * 100)}
            min={0}
            max={100}
            onChange={(v) => engine.updateLayerLive(active.id, { opacity: v / 100 })}
            onBegin={() => engine.beginInteraction('Layer opacity')}
            onEnd={() => engine.endInteraction()}
            format={(v) => `${v}%`}
          />
          <div className="inspector-chips">
            <button
              type="button"
              className={`mini-toggle ${active.locked ? 'is-on' : ''}`}
              onClick={() => engine.applyLayerMeta(active.id, { locked: !active.locked }, active.locked ? 'Unlock layer' : 'Lock layer')}
              title="Lock layer — prevents painting, erasing and moving"
            >
              {active.locked ? <Lock size={12} /> : <LockOpen size={12} />}
              Lock
            </button>
            <button
              type="button"
              className={`mini-toggle ${active.alphaLock ? 'is-on' : ''}`}
              onClick={() => engine.applyLayerMeta(active.id, { alphaLock: !active.alphaLock }, active.alphaLock ? 'Disable alpha lock' : 'Enable alpha lock')}
              title="Alpha lock — paint only where the layer is already opaque"
            >
              <span className="alpha-glyph">α</span>
              Lock alpha
            </button>
            <button
              type="button"
              className={`mini-toggle ${active.clipping ? 'is-on' : ''}`}
              onClick={() => engine.applyLayerMeta(active.id, { clipping: !active.clipping }, active.clipping ? 'Release clipping' : 'Clip to layer below')}
              title="Clipping mask — use the layer below as a mask for this layer"
            >
              <Layers size={12} />
              Clip
            </button>
          </div>
        </div>
      )}

      <div className="layer-list" role="listbox" aria-label="Layers">
        {layers.map((layer, i) => {
          const isActive = layer.id === active?.id;
          const meta: string[] = [];
          if (layer.blendMode !== 'source-over') {
            meta.push(BLEND_MODES.find((b) => b.id === layer.blendMode)?.label ?? layer.blendMode);
          }
          if (layer.opacity < 0.995) meta.push(`${Math.round(layer.opacity * 100)}%`);
          return (
            <div
              key={layer.id}
              role="option"
              aria-selected={isActive}
              className={`layer-row ${isActive ? 'is-active' : ''} ${layer.visible ? '' : 'is-hidden'}`}
              onClick={() => engine.setActiveLayer(layer.id)}
              onDoubleClick={() => {
                setRenamingId(layer.id);
                setRenameValue(layer.name);
              }}
            >
              <button
                type="button"
                className="layer-eye"
                onClick={(e) => {
                  e.stopPropagation();
                  engine.applyLayerMeta(layer.id, { visible: !layer.visible }, layer.visible ? 'Hide layer' : 'Show layer');
                }}
                title={layer.visible ? 'Hide layer' : 'Show layer'}
                aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
              >
                {layer.visible ? <Eye size={16} /> : <EyeOff size={16} />}
              </button>
              <div className="layer-thumb checker-bg">
                <img src={layer.thumbnail} alt="" draggable={false} />
              </div>
              <div className="layer-info">
                {renamingId === layer.id ? (
                  <input
                    ref={inputRef}
                    className="layer-rename"
                    value={renameValue}
                    maxLength={48}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename();
                      if (e.key === 'Escape') setRenamingId(null);
                    }}
                  />
                ) : (
                  <div className="layer-name" title={`${layer.name} — double-click to rename`}>
                    {layer.name}
                  </div>
                )}
                {meta.length > 0 && <div className="layer-meta">{meta.join(' · ')}</div>}
              </div>
              <div className="layer-badges">
                {layer.clipping && (
                  <span className="badge" title="Clipped to layer below">
                    <Layers size={11} />
                  </span>
                )}
                {layer.alphaLock && (
                  <span className="badge" title="Alpha locked">
                    α
                  </span>
                )}
                {layer.locked && (
                  <span className="badge" title="Locked">
                    <Lock size={11} />
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
