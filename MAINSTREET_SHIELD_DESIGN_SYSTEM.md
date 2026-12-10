# MainStreet Shield — Design System Report

## Stop 2 — Design System + Theme Foundation

### Semantic Token Replacement
- Replaced all hardcoded zinc/emerald/rose/#111/#1a1a1a colors with semantic tokens across 8 files
- Mapped severity Tailwind color mappings to globals.css (@theme inline): severity-info/low/medium/high/critical

### Color Mapping
| Hardcoded | Semantic Replacement |
|-----------|---------------------|
| `bg-[#111]`, `bg-[#1a1a1a]` | `bg-bg` / `bg-bg-elevated` |
| `text-emerald-400`, `bg-emerald-*` | `text-brand-400` / `bg-brand-*` |
| `text-rose-*`, `bg-rose-*` | `text-fg-muted` / `bg-bg-elevated` (status use severity tokens) |
| `bg-zinc-*`, `text-zinc-*`, `border-zinc-*` | `bg-bg-subtle` / `text-fg-muted` / `border-border` |
| `text-white` on brand buttons | keep `text-white` on `bg-brand-600` (acceptable, single accent) |

### Files Changed (Stop 2)
- `app/globals.css`
- `app/page.tsx`
- `app/dashboard/page.tsx`
- `app/dashboard/assets/page.tsx`
- `app/dashboard/workflows/page.tsx`
- `app/dashboard/workflows/[id]/page.tsx`
- `app/dashboard/workflows/new/components/workflow-form.tsx`
- `app/dashboard/reports/page.tsx`

### Theme Support
- Both dark and light themes work via existing `:root`/.dark CSS variables
- `prefers-reduced-motion` respect implemented in app shell
- No competing UI framework (Tailwind CSS only)

### Verification
- `tsc --noEmit` = 0 errors (PASS)
- Lint: pre-existing ESLint 9 flat config failure (not re-added, generates 14k pre-existing errors)
- Hardcoded color inventory cleared (grep confirmed 0 matches for zinc/emerald/rose/#111/#1a1a1a)