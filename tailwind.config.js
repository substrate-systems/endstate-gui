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
      },
      animation: {
        'fade-in': 'fade-in .45s ease-out',
        'fade-out': 'fade-out .45s ease-out forwards',
        shut: 'shut .5s cubic-bezier(.2,.7,.2,1)',
        tick: 'tick .35s cubic-bezier(.2,.7,.2,1) .25s backwards',
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
    },
  },
  plugins: [],
}
