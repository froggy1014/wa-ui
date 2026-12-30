# Contributing

## Setup

```bash
git clone https://github.com/froggy1014/wa-ui
cd wa-ui
pnpm install
pnpm storybook   # component development
pnpm dev         # demo site
```

## Adding a component

1. Create `components/ui/whatsapp/your-component.tsx`
2. Add a story in `stories/whatsapp/`
3. Register in `registry.json` — list every local file it imports under `files` and every npm package under `dependencies`
4. Show it on the demo site — add it to `CATEGORY_ORDER` in `app/page.tsx` and give it a preview in `components/component-preview.tsx` (the build fails otherwise)
5. Run `pnpm build && pnpm registry:test` to install each component into an empty project and build it (CI runs this too)

## Guidelines

- UI-only — no business logic, no external state
- Icons as inline SVG — the registry only ships text files, so PNGs break on install
- All values via `--wa-*` CSS tokens (see `DESIGN.md`)
- Dark mode: every token needs a light + dark value in `whatsapp.css`
- Use `@base-ui/react` primitives where possible (`Button`, `Toggle`, `Menu`…)
- Polymorphism via `render` prop — avoid forking `<button>` vs `<a>`

## Pull requests

Open a PR against `main`. Keep each PR focused on one component or fix.
