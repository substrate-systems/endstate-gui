import plugin from 'tailwindcss/plugin';
import tokens from './src/lib/motion-tokens.json';

const { easing, ms } = tokens;

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        panel: {
          DEFAULT: 'hsl(var(--panel))',
        },
        card: 'hsl(var(--card))',
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        success: {
          DEFAULT: 'hsl(var(--success))',
          foreground: 'hsl(var(--success-foreground))',
        },
        warning: {
          DEFAULT: 'hsl(var(--warning))',
          foreground: 'hsl(var(--warning-foreground))',
        },
        danger: {
          DEFAULT: 'hsl(var(--danger))',
          foreground: 'hsl(var(--danger-foreground))',
        },
        // The colour of the flow on the screen, from `.tone-save`, `.tone-setup` or `.tone-manage` (globals.css).
        // `solid` and `deep` go under white text.
        tone: {
          DEFAULT: 'hsl(var(--tone))',
          solid: 'hsl(var(--tone-solid))',
          deep: 'hsl(var(--tone-deep))',
        },
        // Purple of "Manage this computer". `solid` goes under white text.
        manage: {
          DEFAULT: 'hsl(var(--phase-manage))',
          solid: 'hsl(var(--manage-solid))',
        },
        // Status text and labels on result, preview and restore rows
        // (getColorClasses). Text only: fills keep the semantic tokens above.
        status: {
          success: 'hsl(var(--status-success))',
          warning: 'hsl(var(--status-warning))',
          danger: 'hsl(var(--status-danger))',
          info: 'hsl(var(--status-info))',
          action: 'hsl(var(--status-action))',
          detected: 'hsl(var(--status-detected))',
        },
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' } },
        'fade-out': { to: { opacity: '0' } },
        // The file of a save closes: it gives a little, and comes back.
        shut: { '0%': { transform: 'scale(1)' }, '45%': { transform: 'scale(.955)' }, '75%': { transform: 'scale(1.015)' }, '100%': { transform: 'scale(1)' } },
        tick: { from: { opacity: '0', transform: 'scale(.3)' }, '70%': { opacity: '1', transform: 'scale(1.12)' } },
        ring: { from: { opacity: '0', transform: 'scale(1.3)' } },
        arrive: { from: { opacity: '0', transform: 'translateY(6px)' } },
        breathe: { from: { opacity: '.25' }, to: { opacity: '.7' } },
      },
      transitionDuration: { state: `${ms.state}ms`, touch: `${ms.touch}ms`, vanish: `${ms.vanish}ms` },
      transitionTimingFunction: { soft: easing.soft },
      animation: {
        'fade-in': `fade-in ${ms.state}ms ease-out`,
        'fade-out': `fade-out ${ms.state}ms ease-out forwards`,
        shut: `shut ${ms.shut}ms ${easing.soft}`,
        tick: `tick ${ms.tick}ms ${easing.soft} .25s backwards`,
        // A mark on an icon comes when the icon changes, see `tile-motion.tsx`.
        mark: `tick ${ms.tick}ms ${easing.soft} var(--late, 0ms) backwards`,
        ring: `ring ${ms.enter}ms ${easing.soft} var(--late, 0ms) backwards`,
        arrive: `arrive ${ms.enter}ms ${easing.soft}`,
        // After something else has come to its place.
        'arrive-late': `arrive ${ms.enter}ms ${easing.soft} ${ms.enter}ms backwards`,
        breathe: `breathe ${ms.breathe}ms ease-in-out infinite alternate`,
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
    },
  },
  // The computer chooses the light colours, see `src/styles/globals.css`.
  plugins: [plugin(({ addVariant }) => addVariant('light', '@media (prefers-color-scheme: light)'))],
}
