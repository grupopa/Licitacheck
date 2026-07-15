# Solar SaaS UI — LicitaCheck Adaptation

## Design Philosophy

Clean, energetic SaaS aesthetic with warm white backgrounds, blue accents (LicitaCheck brand), glass-morphism elements, and grid-based spatial layouts. Light mode only.

## Core Principles

1. **Warm whites over pure white** — Use `bg-slate-50`, `bg-gray-50/80`, `bg-white` with subtle warmth
2. **Blue accent system** — LicitaCheck blue (`#2563EB`) as primary, not orange
3. **Glass-morphism sparingly** — Only for hero sections and floating panels
4. **Grid-based spatial rhythm** — Consistent spacing, card-based layouts
5. **Depth through shadow, not dark backgrounds** — Use `shadow-sm`, `shadow-md`, `shadow-lg`

## Color System

### Primary (LicitaCheck Blue)
- 50: `#EFF6FF` (bg-blue-50)
- 100: `#DBEAFE` (bg-blue-100)
- 200: `#BFDBFE`
- 300: `#93C5FD`
- 400: `#60A5FA`
- 500: `#3B82F6`
- 600: `#2563EB` (main brand)
- 700: `#1D4ED8`
- 800: `#1E40AF`
- 900: `#1E3A8A`

### Neutral Surface
- Background: `bg-white` or `bg-slate-50`
- Card: `bg-white` with `border-slate-200`
- Muted: `bg-slate-100`
- Text primary: `text-slate-900`
- Text secondary: `text-slate-600`
- Text muted: `text-slate-400`

### Semantic Colors
- Success: `emerald-500/600` (keep as-is)
- Warning: `amber-500/600` (keep as-is)
- Danger: `red-500/600` (keep as-is)

## Component Patterns

### Cards
```css
/* Standard card */
bg-white border border-slate-200 rounded-2xl shadow-sm

/* Elevated card */
bg-white border border-slate-200 rounded-2xl shadow-[0_4px_20px_-4px_rgba(15,23,42,0.08)]

/* Interactive card */
bg-white border border-slate-200 rounded-2xl shadow-sm hover:shadow-md hover:border-blue-200 transition-all duration-200
```

### Buttons
```css
/* Primary */
bg-blue-600 text-white hover:bg-blue-700 rounded-xl px-5 py-2.5 font-medium shadow-sm

/* Secondary */
bg-slate-100 text-slate-900 hover:bg-slate-200 rounded-xl px-5 py-2.5 font-medium

/* Outline */
border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl px-5 py-2.5 font-medium
```

### Inputs
```css
w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900
placeholder:text-slate-400 focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100
```

### Badges
```css
/* Status badges */
bg-blue-50 text-blue-600 border border-blue-200 rounded-full px-2.5 py-0.5 text-xs font-medium
bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full px-2.5 py-0.5 text-xs font-medium
bg-amber-50 text-amber-700 border border-amber-200 rounded-full px-2.5 py-0.5 text-xs font-medium
bg-red-50 text-red-700 border border-red-200 rounded-full px-2.5 py-0.5 text-xs font-medium
```

### Tables
```css
/* Container */
rounded-2xl border border-slate-200 overflow-hidden

/* Header */
bg-slate-50 px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200

/* Row */
px-5 py-3 text-sm text-slate-900 border-b border-slate-100 hover:bg-slate-50/50
```

### Alerts
```css
/* Info */
border border-blue-200 bg-blue-50 text-blue-800 rounded-2xl p-4

/* Success */
border border-emerald-200 bg-emerald-50 text-emerald-800 rounded-2xl p-4

/* Warning */
border border-amber-200 bg-amber-50 text-amber-800 rounded-2xl p-4

/* Danger */
border border-red-200 bg-red-50 text-red-800 rounded-2xl p-4
```

## Layout System

### Page Shell
```css
mx-auto w-full max-w-[1480px] space-y-3 py-3 px-4 sm:px-6 lg:px-8
```

### Content Grid
```css
grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3
```

### Sidebar + Main
```css
/* Sidebar */
w-[280px] bg-white border-r border-slate-200

/* Main */
flex-1 overflow-auto bg-slate-50
```

## Typography

- Font family: Inter (sans)
- Display font: Sora (headings)
- Body: `text-sm` (14px) for content, `text-xs` (12px) minimum
- Headings: `font-semibold tracking-tight`
- Labels: `text-xs font-semibold uppercase tracking-[0.15em] text-slate-400`

## Spacing

- Card padding: `p-5` or `p-6`
- Section gaps: `space-y-3` or `space-y-4`
- Component gaps: `gap-3` or `gap-4`
- Compact mode: reduce by 1 level (p-4, space-y-2.5)

## Anti-Patterns

- NO dark backgrounds for cards (use white + shadow)
- NO pure black text (use slate-900)
- NO orange accents (use blue-600)
- NO gradient backgrounds on cards (keep flat white)
- NO heavy borders (use subtle slate-200)
- NO rounded-3xl on small elements (use rounded-xl or rounded-2xl)
