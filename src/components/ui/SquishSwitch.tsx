'use client';

import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useSpring, useTransform, useVelocity } from 'motion/react';
import './SquishSwitch.css';

export interface SquishSwitchProps {
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
  trackColor?: string;
  trackOnColor?: string;
  thumbColor?: string;
  thumbOnColor?: string;
  width?: number;
  height?: number;
  radius?: number;
  speed?: number;
  stretch?: number;
  hoverScale?: number;
  colorDuration?: number;
  ariaLabel?: string;
  className?: string;
  id?: string;
}

interface Grip {
  id: number;
  grab: number;
  moved: boolean;
  startX: number;
  slop: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const FLOW_SPRING = { stiffness: 320, damping: 40, mass: 0.6 };
const SWELL_SPRING = { stiffness: 520, damping: 34, mass: 0.6 };

export default function SquishSwitch({
  checked, defaultChecked = false, onChange, label = '', disabled = false,
  trackColor = '#27272a', trackOnColor = '#f5f5f5', thumbColor = '', thumbOnColor = '',
  width = 76, height = 38, radius = 19, speed = 50, stretch = 36,
  hoverScale = 1.035, colorDuration = 320, ariaLabel, className = '', id,
}: SquishSwitchProps) {
  const reduce = useReducedMotion();
  const inset = Math.max(3, Math.round(height * 0.11));
  const thumb = Math.max(1, height - inset * 2);
  const min = inset;
  const max = Math.max(inset, width - inset - thumb);
  const mid = (min + max) / 2;
  const trackRadius = clamp(radius, 0, height / 2);
  const [inner, setInner] = useState(defaultChecked);
  const on = checked ?? inner;
  const [dragging, setDragging] = useState(false);
  const [dragPreview, setDragPreview] = useState<boolean | null>(null);
  const track = useRef<HTMLSpanElement>(null);
  const grip = useRef<Grip | null>(null);
  const skipPointerClick = useRef(false);
  const autoId = useId();
  const buttonId = id ?? autoId;

  const x = useMotionValue(on ? max : min);
  const flow = useSpring(useVelocity(x), FLOW_SPRING);
  const swell = useSpring(1, SWELL_SPRING);
  const gain = reduce ? 0 : clamp(stretch, 0, 100) / 100;
  const stretchOf = (value: number) => 1 + Math.min(0.4, Math.abs(value) / 600) * gain;
  const scaleX = useTransform([flow, swell], ([velocity, hover]: number[]) => stretchOf(velocity) * hover);
  const scaleY = useTransform([flow, swell], ([velocity, hover]: number[]) => hover / stretchOf(velocity));

  useEffect(() => {
    if (dragging) return;
    const target = on ? max : min;
    if (reduce) {
      x.jump(target);
      return;
    }
    const controls = animate(x, target, {
      type: 'spring', stiffness: 115 + clamp(speed, 0, 100) * 1.1,
      damping: 21.5, mass: 0.9, restDelta: 0.001, restSpeed: 0.01,
    });
    return () => controls.stop();
  }, [on, dragging, min, max, speed, reduce, x]);

  function commit(next: boolean) {
    if (disabled || next === on) return;
    if (checked === undefined) setInner(next);
    onChange?.(next);
  }

  function localX(clientX: number) {
    const el = track.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const scale = rect.width / (el.offsetWidth || rect.width) || 1;
    return (clientX - rect.left) / scale;
  }

  function down(event: PointerEvent<HTMLButtonElement>) {
    if (disabled || grip.current || event.button !== 0) return;
    skipPointerClick.current = false;
    grip.current = {
      id: event.pointerId, grab: localX(event.clientX) - x.get(), startX: event.clientX,
      moved: false, slop: event.pointerType === 'touch' ? 8 : 4,
    };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch {}
    setDragging(true);
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = grip.current;
    if (!current || current.id !== event.pointerId) return;
    current.moved ||= Math.abs(event.clientX - current.startX) > current.slop;
    if (!current.moved) return;
    const next = clamp(localX(event.clientX) - current.grab, min, max);
    x.set(next);
    setDragPreview(next > mid);
  }

  function finish(button: HTMLButtonElement, pointerId: number, cancelled: boolean) {
    const current = grip.current;
    if (!current || current.id !== pointerId) return;
    grip.current = null;
    if (button.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId);
    skipPointerClick.current = true;
    setDragging(false);
    setDragPreview(null);
    if (!cancelled) commit(current.moved ? x.get() > mid : !on);
  }

  return (
    <span className={`squish-switch-root ${className}`.trim()}>
      <button
        id={buttonId}
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={ariaLabel}
        disabled={disabled}
        className="squish-switch"
        data-on={(dragPreview ?? on) ? '' : undefined}
        data-held={dragging ? '' : undefined}
        style={{
          '--ss-w': `${width}px`, '--ss-h': `${height}px`, '--ss-inset': `${inset}px`,
          '--ss-thumb': `${thumb}px`, '--ss-r': `${trackRadius}px`, '--ss-thumb-r': `${Math.max(2, trackRadius - inset)}px`,
          '--ss-track': trackColor, '--ss-track-on': trackOnColor,
          '--ss-thumb-color': thumbColor || `color-mix(in srgb, ${trackOnColor} 19%, ${trackColor})`,
          '--ss-thumb-on': thumbOnColor || trackColor, '--ss-fade': `${colorDuration}ms`,
        } as CSSProperties}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={event => {
          move(event);
          finish(event.currentTarget, event.pointerId, false);
        }}
        onPointerCancel={event => finish(event.currentTarget, event.pointerId, true)}
        onLostPointerCapture={event => finish(event.currentTarget, event.pointerId, true)}
        onPointerEnter={event => { if (!reduce && event.pointerType === 'mouse' && !disabled) swell.set(hoverScale); }}
        onPointerLeave={() => swell.set(1)}
        onKeyDown={event => {
          if (event.key !== 'Escape' || !grip.current) return;
          event.stopPropagation();
          finish(event.currentTarget, grip.current.id, true);
        }}
        onClick={event => {
          if (event.detail && skipPointerClick.current) {
            skipPointerClick.current = false;
            return;
          }
          commit(!on);
        }}
      >
        <span ref={track} className="squish-switch__track">
          <motion.span className="squish-switch__thumb" aria-hidden="true" style={{ x, scaleX, scaleY }} />
        </span>
      </button>
      {label && <label htmlFor={buttonId} className="squish-switch__label">{label}</label>}
    </span>
  );
}
