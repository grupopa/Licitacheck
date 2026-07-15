# Premium UI - Design Skill (LicitaCheck)

## Anti-AI Rules
- NEVER use more than 2 shadow levels per component
- NEVER use `shadow-sm` + `hover:shadow-md` combo (looks generic)
- NEVER use `rounded-xl` mixed with `rounded-2xl` (pick one radius family)
- NEVER use `border-{color}` without a matching `bg-{color}` nearby
- NEVER use `text-{size}` that's within 2px of another text size in the same view
- NEVER stack more than 3 font weights in a single component

## Depth System (Double-Bezel)
```
Level 0: flat (no shadow, just border)
Level 1: subtle (ring-1 ring-black/5 + shadow-sm)
Level 2: elevated (ring-1 ring-black/5 + shadow-lg)
Level 3: featured (ring-1 ring-brand/20 + shadow-xl + gradient bg)
```

## Typography Scale (strict) — STANDARD LicitCheck
- Display: `text-4xl font-bold tracking-tight` (hero only, homepage)
- Heading 1: `text-3xl font-semibold tracking-tight` (page titles)
- Heading 2: `text-2xl font-semibold tracking-tight` (section titles)
- Heading 3: `text-xl font-semibold` (card titles, subsections)
- Heading 4: `text-lg font-medium` (sub-card titles)
- Subheading: `text-base font-medium` (descriptions, subtitles)
- Body: `text-sm leading-relaxed` (default text, paragraphs)
- Caption: `text-xs font-medium` (labels, helper text, badges)
- Micro: `text-xs` (ONLY for timestamps, counters, meta info)

### Minimum font sizes
- NEVER use `text-[8px]`, `text-[9px]`, `text-[10px]` — too small to read
- Minimum readable size: `text-xs` (12px)
- Labels/captions: `text-xs` (12px)
- Body text: `text-sm` (14px)
- Section titles: `text-lg` or `text-xl`

## Color Discipline
- ONE brand accent color (blue-600) for CTAs
- ONE neutral scale (slate) for everything else
- ONE semantic color per meaning (green=success, amber=warning, red=error)
- Featured cards: use gradient from brand-600 to brand-800
- Regular cards: white bg, slate-100 border, slate-900 text

## Motion System
- Card hover: `transition-all duration-300 ease-out hover:-translate-y-0.5 hover:shadow-lg`
- Button hover: `transition-all duration-200 hover:brightness-110`
- No scale transforms on cards (causes layout shift)
- No animation on page load (feels cheap)

## Spacing Rhythm
- Section gap: `space-y-8` (32px)
- Card internal: `p-6` (24px)
- List item gap: `space-y-2` (8px)
- Inline gap: `gap-2` or `gap-3` (8px/12px)

## What Makes AI UI Look Cheap
1. Too many gradient backgrounds (use flat + subtle shadow instead)
2. Overuse of `backdrop-blur` (reserved for modals only)
3. Every card has hover effect (only interactive cards should)
4. Inconsistent border radius (pick `rounded-xl` OR `rounded-2xl`, never mix)
5. Text too small (`text-[11px]` is unreadable on mobile)
6. Badge overload (max 1 badge per card)
7. `shadow-sm hover:shadow-md` on everything (looks like a template)
