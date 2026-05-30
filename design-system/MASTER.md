---
name: licitacheck-design-system
description: Design system global para LicitaCheck SaaS B2B - cores, tipografia, espaçamentos e componentes
metadata:
  type: reference
---

# LicitaCheck Design System

## Visão Geral
Design system premium para SaaS B2B, focado em clareza, hierarquia e profissionalismo. Menos poluição visual, mais tomada de decisão.

## Cores Principais

### Paleta de Cores Primárias
```css
/* Azul Profissional (Brand) */
--primary-50: #EFF6FF;
--primary-100: #DBEAFE;
--primary-200: #BFDBFE;
--primary-300: #93C5FD;
--primary-400: #60A5FA;
--primary-500: #3B82F6;  /* Principal */
--primary-600: #2563EB;  /* Hover states */
--primary-700: #1D4ED8;
--primary-800: #1E40AF;
--primary-900: #1E3A8A;

/* Verde (Sucesso) */
--success-50: #F0FDF4;
--success-100: #DCFCE7;
--success-200: #BBF7D0;
--success-300: #86EFAC;
--success-400: #4ADE80;
--success-500: #22C55E;
--success-600: #16A34A;
--success-700: #15803D;
--success-800: #166534;
--success-900: #14532D;

/* Vermelho (Erro/Danger) */
--danger-50: #FEF2F2;
--danger-100: #FEE2E2;
--danger-200: #FECACA;
--danger-300: #FCA5A5;
--danger-400: #F87171;
--danger-500: #EF4444;
--danger-600: #DC2626;
--danger-700: #B91C1C;
--danger-800: #991B1B;
--danger-900: #7F1D1D;

/* Amarelo (Aviso/Warning) */
--warning-50: #FFFBEB;
--warning-100: #FEF3C7;
--warning-200: #FDE68A;
--warning-300: #FCD34D;
--warning-400: #FBBF24;
--warning-500: #F59E0B;
--warning-600: #D97706;
--warning-700: #B45309;
--warning-800: #92400E;
--warning-900: #78350F;
```

### Paleta de Cores Secundárias (Neutras)
```css
/* Cinza (Textos e Fundos) */
--gray-50: #F9FAFB;
--gray-100: #F3F4F6;
--gray-200: #E5E7EB;
--gray-300: #D1D5DB;
--gray-400: #9CA3AF;
--gray-500: #6B7280;
--gray-600: #4B5563;
--gray-700: #374151;
--gray-800: #1F2937;
--gray-900: #111827;

/* Blue-gray (Para UI Elements) */
--slate-50: #F8FAFC;
--slate-100: #F1F5F9;
--slate-200: #E2E8F0;
--slate-300: #CBD5E1;
--slate-400: #94A3B8;
--slate-500: #64748B;
--slate-600: #475569;
--slate-700: #334155;
--slate-800: #1E293B;
--slate-900: #0F172A;
```

## Tipografia

### Fontes
- **Primary**: Inter (system-ui, sans-serif)
- **Display**: Inter (system-ui, sans-serif)

### Escala Tipográfica
```css
/* Text sizes */
--text-xs: 0.75rem;    /* 12px */
--text-sm: 0.875rem;   /* 14px */
--text-base: 1rem;     /* 16px */
--text-lg: 1.125rem;   /* 18px */
--text-xl: 1.25rem;    /* 20px */
--text-2xl: 1.5rem;    /* 24px */
--text-3xl: 1.875rem;  /* 30px */
--text-4xl: 2.25rem;   /* 36px */
--text-5xl: 3rem;      /* 48px */

/* Font weights */
--font-light: 300;
--font-normal: 400;
--font-medium: 500;
--font-semibold: 600;
--font-bold: 700;

/* Line heights */
--leading-tight: 1.25;
--leading-snug: 1.375;
--leading-normal: 1.5;
--leading-relaxed: 1.625;
--leading-loose: 2;

/* Letter spacing */
--tracking-tighter: -0.025em;
--tracking-tight: -0.0125em;
--tracking-normal: 0;
--tracking-wide: 0.025em;
--tracking-wider: 0.05em;
```

### Hierarquia Tipográfica
```css
h1 { font-size: var(--text-4xl); font-weight: var(--font-bold); line-height: var(--leading-tight); }
h2 { font-size: var(--text-3xl); font-weight: var(--font-bold); line-height: var(--leading-tight); }
h3 { font-size: var(--text-2xl); font-weight: var(--font-semibold); line-height: var(--leading-snug); }
h4 { font-size: var(--text-xl); font-weight: var(--font-semibold); line-height: var(--leading-snug); }
h5 { font-size: var(--text-lg); font-weight: var(--font-medium); line-height: var(--leading-normal); }
h6 { font-size: var(--text-base); font-weight: var(--font-medium); line-height: var(--leading-normal); }

p { font-size: var(--text-base); line-height: var(--leading-relaxed); }
```

## Espaçamentos (Spacing Scale)

```css
/* Base spacing unit: 0.25rem (4px) */
--spacing-0: 0;
--spacing-1: 0.25rem;   /* 4px */
--spacing-2: 0.5rem;    /* 8px */
--spacing-3: 0.75rem;   /* 12px */
--spacing-4: 1rem;      /* 16px */
--spacing-5: 1.25rem;   /* 20px */
--spacing-6: 1.5rem;    /* 24px */
--spacing-7: 1.75rem;   /* 28px */
--spacing-8: 2rem;      /* 32px */
--spacing-9: 2.25rem;   /* 36px */
--spacing-10: 2.5rem;   /* 40px */
--spacing-11: 2.75rem;  /* 44px */
--spacing-12: 3rem;     /* 48px */
--spacing-14: 3.5rem;   /* 56px */
--spacing-16: 4rem;     /* 64px */
--spacing-20: 5rem;     /* 80px */
--spacing-24: 6rem;     /* 96px */
--spacing-32: 8rem;     /* 128px */
```

## Bordas e Raio (Border Radius)

```css
/* Border radius scale */
--radius-none: 0;
--radius-sm: 0.125rem;   /* 2px */
--radius: 0.375rem;      /* 6px - default */
--radius-md: 0.5rem;     /* 8px */
--radius-lg: 0.75rem;    /* 12px */
--radius-xl: 1rem;       /* 16px */
--radius-2xl: 1.5rem;    /* 24px */
--radius-3xl: 2rem;      /* 32px */
--radius-full: 9999px;
```

## Sombras (Box Shadows)

```css
/* Shadow levels */
--shadow-sm: 0 1px 2px 0 rgba(0, 0, 0, 0.05);
--shadow: 0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06);
--shadow-md: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
--shadow-lg: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05);
--shadow-xl: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
--shadow-2xl: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
--shadow-inner: inset 0 2px 4px 0 rgba(0, 0, 0, 0.06);
--shadow-none: 0 0 0 0 rgba(0, 0, 0, 0);
```

## Z-Index Management

```css
/* Z-index scale */
--z-dropdown: 1000;
--z-sticky: 1020;
--z-fixed: 1030;
--z-modal-backdrop: 1040;
--z-modal: 1050;
--z-popover: 1060;
--z-tooltip: 1070;
--z-toast: 1080;
```

## Componentes Principais

### Botões
```css
/* Button sizes */
.btn-sm { padding: var(--spacing-2) var(--spacing-3); font-size: var(--text-sm); }
.btn-base { padding: var(--spacing-3) var(--spacing-6); font-size: var(--text-base); }
.btn-lg { padding: var(--spacing-4) var(--spacing-8); font-size: var(--text-base); }

/* Button variants */
.btn-primary { 
  background: var(--primary-600); 
  color: white; 
  border: none;
  transition: all 0.2s ease;
}
.btn-primary:hover { 
  background: var(--primary-700); 
  transform: translateY(-1px); 
  box-shadow: var(--shadow-md);
}

.btn-secondary {
  background: var(--gray-100);
  color: var(--gray-900);
  border: 1px solid var(--gray-300);
}
.btn-secondary:hover {
  background: var(--gray-200);
}

.btn-outline {
  background: transparent;
  color: var(--primary-600);
  border: 1px solid var(--primary-600);
}
.btn-outline:hover {
  background: var(--primary-50);
}
```

### Cards
```css
.card {
  background: white;
  border: 1px solid var(--gray-200);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  transition: all 0.2s ease;
}
.card:hover {
  box-shadow: var(--shadow-md);
  transform: translateY(-2px);
}

.card-header {
  padding: var(--spacing-6);
  border-bottom: 1px solid var(--gray-200);
}
.card-body {
  padding: var(--spacing-6);
}
.card-footer {
  padding: var(--spacing-6);
  border-top: 1px solid var(--gray-200);
}
```

### Inputs
```css
.input {
  padding: var(--spacing-3) var(--spacing-4);
  border: 1px solid var(--gray-300);
  border-radius: var(--radius);
  font-size: var(--text-base);
  transition: all 0.2s ease;
}
.input:focus {
  outline: none;
  border-color: var(--primary-600);
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.1);
}
.input::placeholder {
  color: var(--gray-500);
}
```

### Badges
```css
.badge {
  display: inline-flex;
  align-items: center;
  padding: 0.25rem 0.75rem;
  border-radius: 9999px;
  font-size: var(--text-xs);
  font-weight: var(--font-medium);
}

.badge-success {
  background: var(--success-100);
  color: var(--success-700);
}
.badge-warning {
  background: var(--warning-100);
  color: var(--warning-700);
}
.badge-danger {
  background: var(--danger-100);
  color: var(--danger-700);
}
.badge-info {
  background: var(--primary-100);
  color: var(--primary-700);
}
```

### Tabelas
```css
.table {
  width: 100%;
  border-collapse: collapse;
}
.table th {
  background: var(--gray-50);
  font-weight: var(--font-semibold);
  text-align: left;
  padding: var(--spacing-4);
  border-bottom: 2px solid var(--gray-200);
}
.table td {
  padding: var(--spacing-4);
  border-bottom: 1px solid var(--gray-200);
}
.table tr:hover {
  background: var(--gray-50);
}
```

## Estados Interativos

### Hover States
```css
.hover-lift {
  transition: all 0.2s ease;
}
.hover-lift:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-lg);
}

.hover-scale {
  transition: all 0.2s ease;
}
.hover-scale:hover {
  transform: scale(1.02);
}
```

### Focus States
```css
.focus-ring {
  outline: none;
  transition: all 0.2s ease;
}
.focus-ring:focus-visible {
  outline: 2px solid var(--primary-600);
  outline-offset: 2px;
}
```

### Disabled States
```css
.disabled {
  opacity: 0.5;
  cursor: not-allowed;
  pointer-events: none;
}
```

## Dark Mode

```css
.dark {
  --background: 213 74% 8%;
  --foreground: 213 31% 91%;
  --card: 213 60% 11%;
  --card-foreground: 213 31% 91%;
  --popover: 213 55% 11%;
  --popover-foreground: 213 31% 91%;
  --primary: 217 91% 60%;
  --primary-foreground: 0 0% 100%;
  --secondary: 217 33% 22%;
  --secondary-foreground: 213 31% 91%;
  --muted: 217 33% 18%;
  --muted-foreground: 217 19% 72%;
  --accent: 217 33% 22%;
  --accent-foreground: 213 31% 91%;
  --destructive: 0 63% 46%;
  --destructive-foreground: 0 0% 100%;
  --border: 217 33% 23%;
  --input: 217 33% 23%;
  --ring: 217 91% 60%;
}
```

## Grid System

```css
/* Container widths */
.container-sm { max-width: 640px; }
.container { max-width: 1024px; }
.container-lg { max-width: 1280px; }
.container-xl { max-width: 1536px; }

/* Grid breakpoints */
@media (min-width: 640px) { /* sm */ }
@media (min-width: 768px) { /* md */ }
@media (min-width: 1024px) { /* lg */ }
@media (min-width: 1280px) { /* xl */ }
@media (min-width: 1536px) { /* 2xl */ }
```

## Animation Timing

```css
/* Animation durations */
.duration-75 { transition-duration: 75ms; }
.duration-100 { transition-duration: 100ms; }
.duration-150 { transition-duration: 150ms; }
.duration-200 { transition-duration: 200ms; }
.duration-300 { transition-duration: 300ms; }
.duration-500 { transition-duration: 500ms; }
.duration-700 { transition-duration: 700ms; }
.duration-1000 { transition-duration: 1000ms; }
```

## Anti-Patterns a Evitar

1. **Não usar emojis como ícones** - Use SVGs de fontes consistentes
2. **Evitar gradientes excessivos** - Priorizar cores sólidas
3. **Não misturar diferentes fontes** - Usar Inter consistentemente
4. **Evitar cores com baixo contraste** - Garantir 4.5:1 ratio mínimo
5. **Não usar transform que alteram layout** - Usar translate/opacity
6. **Evitar estados instantâneos** - Usar transições de 150-300ms