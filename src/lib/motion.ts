/**
 * Shared motion system for Endstate GUI
 * 
 * Provides consistent animation variants, durations, and easing curves
 * for high-signal state transitions. Respects prefers-reduced-motion.
 */

import type { Variants, Transition } from 'framer-motion';
import tokens from './motion-tokens.json';

// ─────────────────────────────────────────────────────────────────────────────
// Timing constants
// ─────────────────────────────────────────────────────────────────────────────

export const DURATIONS = {
  fast: 0.15,
  normal: 0.2,
  slow: 0.3,
} as const;

export const DISTANCES = {
  subtle: 4,
  normal: 8,
  large: 16,
} as const;

// Standard easing curves (cubic-bezier)
export const EASING = {
  // Smooth deceleration - good for enter animations
  easeOut: [0.0, 0.0, 0.2, 1] as const,
  // Smooth acceleration - good for exit animations
  easeIn: [0.4, 0.0, 1, 1] as const,
  // Smooth both ways - good for layout shifts
  easeInOut: [0.4, 0.0, 0.2, 1] as const,
} as const;

// ─────────────────────────────────────────────────────────────────────────────
// Reduced motion detection
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Check if user prefers reduced motion.
 * Safe for SSR and test environments (returns false if window or matchMedia is undefined).
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Whether something may move to show what happens. Not in a page that cannot say what the person prefers, such as a test. */
export const motionAllowed = (): boolean => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !prefersReducedMotion();

// ─────────────────────────────────────────────────────────────────────────────
// The motion of the boards. The styles take the same numbers from `motion-tokens.json`, see `tailwind.config.js`.
// ─────────────────────────────────────────────────────────────────────────────

export const EASE = tokens.easing;
export const MS = tokens.ms;

/**
 * How long the one at `index` of `count` waits, so that they go one after the other. However many they are, the last
 * one waits no longer than `most`, so a picture is never far behind what the engine said.
 */
export function waveDelay(index: number, count: number, wave: keyof typeof tokens.wave): number {
  const { first, step, most } = tokens.wave[wave];
  return Math.round(first + index * Math.min(step, count > 1 ? most / (count - 1) : 0));
}

interface Playing { ms: number; easing?: string; delay?: number }

/** Moves an element with a script. Null where nothing may move, and then the element is at its end already. */
export function play(element: Element, frames: Keyframe[], { ms, easing = EASE.soft, delay = 0 }: Playing): Animation | null {
  if (!motionAllowed() || typeof element.animate !== 'function') return null;
  return element.animate(frames, { duration: ms, easing, delay, fill: delay > 0 ? 'backwards' : 'none' });
}

export interface Box { left: number; top: number; width: number }

/** How many drawn frames a page may need before the next one no longer counts as the one that follows. */
const FOLLOWS = 12;

/**
 * What a page leaves for the page that follows in the same moment. After that nobody would see where something came
 * from. It counts frames and not time, because a slow computer can take long to draw the next page.
 */
export function leftBehind<T>(): { leave: (value: T) => void; read: () => T | null } {
  let left: { value: T } | null = null;
  return {
    leave: (value) => {
      const mine = { value };
      let frames = 0;
      const count = () => {
        if (left !== mine) return;
        frames += 1;
        if (frames > FOLLOWS) left = null;
        else requestAnimationFrame(count);
      };
      left = mine;
      requestAnimationFrame(count);
    },
    read: () => left?.value ?? null,
  };
}

/** Lets elements come from other places of the window. All reads come before the first write. */
export function slideAll(all: ReadonlyArray<{ element: Element; from: Box }>, ms: number, wave: keyof typeof tokens.wave = 'travel'): void {
  if (!motionAllowed()) return;
  const places = all.map(({ element }) => element.getBoundingClientRect());
  all.forEach(({ element, from }, i) => {
    const now = places[i];
    if (now.width === 0 || from.width === 0) return;
    const start = `translate(${from.left - now.left}px, ${from.top - now.top}px) scale(${from.width / now.width})`;
    play(element, [{ transformOrigin: '0 0', transform: start }, { transformOrigin: '0 0', transform: 'none' }], { ms, delay: waveDelay(i, all.length, wave) });
  });
}

export const slideFrom = (element: Element, from: Box, { ms }: Pick<Playing, 'ms'>): void => slideAll([{ element, from }], ms);

/** Above the arc between its two ends, in pixels. */
const ARC = 30;

/**
 * Takes a copy of a picture through the window to where it belongs, in a small arc. `to` is asked when the page has
 * its new shape. The copy is only for the eye.
 */
export function fly(picture: Element, to: () => HTMLElement | null | undefined, onLand?: (target: HTMLElement) => void): void {
  if (!motionAllowed() || typeof picture.animate !== 'function') return;
  const from = picture.getBoundingClientRect();
  if (from.width === 0) return;
  const copy = picture.cloneNode(true) as HTMLElement;
  copy.setAttribute('aria-hidden', 'true');
  Object.assign(copy.style, { position: 'fixed', zIndex: '40', margin: '0', left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, pointerEvents: 'none', transformOrigin: '0 0' });
  document.body.appendChild(copy);
  requestAnimationFrame(() => {
    const target = to();
    const at = target?.getBoundingClientRect();
    if (!target || !at || at.width === 0) return copy.remove();
    const x = at.left - from.left;
    const y = at.top - from.top;
    const scale = at.width / from.width;
    const flight = copy.animate([
      { transform: 'none' },
      { transform: `translate(${x / 2}px, ${y / 2 - ARC}px) scale(${(1 + scale) / 2})`, offset: 0.5 },
      { transform: `translate(${x}px, ${y}px) scale(${scale})` },
    ], { duration: MS.fly, easing: EASE.arc, fill: 'forwards' });
    const end = () => copy.remove();
    flight.onfinish = () => { end(); if (target.isConnected) onLand?.(target); };
    flight.oncancel = end;
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Transition helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Get a transition config that respects reduced motion preferences.
 * With reduced motion: instant or very short opacity-only transitions.
 */
export function getTransition(
  duration: keyof typeof DURATIONS = 'normal',
  easing: keyof typeof EASING = 'easeInOut'
): Transition {
  if (prefersReducedMotion()) {
    return { duration: 0.01 };
  }
  return {
    duration: DURATIONS[duration],
    ease: EASING[easing],
  };
}

/**
 * Layout transition for height/position changes.
 */
export function getLayoutTransition(): Transition {
  if (prefersReducedMotion()) {
    return { duration: 0.01 };
  }
  return {
    type: 'spring',
    stiffness: 500,
    damping: 40,
    mass: 1,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Variant factories
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Expand/collapse variants for card bodies.
 * Uses opacity + height animation, respects reduced motion.
 */
export function getExpandCollapseVariants(): Variants {
  const reduced = prefersReducedMotion();
  return {
    collapsed: {
      opacity: 0,
      height: 0,
      overflow: 'hidden',
      transition: reduced
        ? { duration: 0.01 }
        : { duration: DURATIONS.fast, ease: EASING.easeIn },
    },
    expanded: {
      opacity: 1,
      height: 'auto',
      overflow: 'hidden',
      transition: reduced
        ? { duration: 0.01 }
        : { duration: DURATIONS.normal, ease: EASING.easeOut },
    },
  };
}

/**
 * Fade + slide variants for content swaps (e.g., running -> result).
 * With reduced motion: opacity only, no slide.
 */
export function getFadeSlideVariants(
  direction: 'up' | 'down' = 'up'
): Variants {
  const reduced = prefersReducedMotion();
  const distance = reduced ? 0 : DISTANCES.subtle;
  const yOffset = direction === 'up' ? distance : -distance;

  return {
    initial: {
      opacity: 0,
      y: yOffset,
    },
    animate: {
      opacity: 1,
      y: 0,
      transition: reduced
        ? { duration: 0.01 }
        : { duration: DURATIONS.fast, ease: EASING.easeOut },
    },
    exit: {
      opacity: 0,
      y: -yOffset,
      transition: reduced
        ? { duration: 0.01 }
        : { duration: DURATIONS.fast, ease: EASING.easeIn },
    },
  };
}

/**
 * Simple fade variants for container appear/disappear.
 */
export function getFadeVariants(): Variants {
  const reduced = prefersReducedMotion();
  return {
    initial: { opacity: 0 },
    animate: {
      opacity: 1,
      transition: reduced
        ? { duration: 0.01 }
        : { duration: DURATIONS.fast, ease: EASING.easeOut },
    },
    exit: {
      opacity: 0,
      transition: reduced
        ? { duration: 0.01 }
        : { duration: DURATIONS.fast, ease: EASING.easeIn },
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Pre-built static variants (for components that don't need dynamic config)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Static expand/collapse variants.
 * Note: These are evaluated at import time, so reduced motion preference
 * won't update dynamically. Use getExpandCollapseVariants() for dynamic checks.
 */
export const expandCollapseVariants = getExpandCollapseVariants();

/**
 * Static fade+slide variants (upward).
 */
export const fadeSlideUpVariants = getFadeSlideVariants('up');

/**
 * Static fade variants.
 */
export const fadeVariants = getFadeVariants();
