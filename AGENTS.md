<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Desktop App (`desktop/`)
- `desktop/` is a standalone Tauri 2 + Rust + Vite/React workspace (`desktop/package.json` and `desktop/src-tauri/Cargo.toml`) excluded from Next.js `tsconfig.json`, `eslint.config.mjs`, and `vitest.config.ts`.
- Any changes to `src/utils/vaultCrypto.ts` or `src/utils/totp.ts` MUST stay binary-compatible with `desktop/src-tauri/crates/vault-core/`. Re-generate `desktop/compat/vectors.json` (`desktop/node_modules/.bin/tsx desktop/compat/gen-vectors.ts`) and verify with `cargo test --workspace` in `desktop/src-tauri/`.
- Keep all cryptographic keys and plaintext secrets in Rust (`desktop/src-tauri/`); the React UI in `desktop/ui/` only receives masked view models.

## Web UI (`liquid-glass`)
- For all Next.js web UI work (excluding `desktop/` and printable CV paper in `src/app/(dashboard)/cv/CVPreview.module.css`), follow the `liquid-glass` skill and use `@/components/liquid-glass` controls on top of plain panels (`rounded-2xl border border-white/10 bg-white/[0.03]`).
- Never edit files inside `src/components/liquid-glass/`.
- Keep neutral controls (`GlassButton`, `GlassButtonGroup`, `GlassInput`) on `material="clear"` (never `material="tinted"` with `bg-white/*` or low-opacity `/15`–`/25`, which renders white-on-white in WebGL2). Reserve `material="tinted"` for solid vivid colors (`bg-indigo-600`, `bg-emerald-600`, `bg-rose-600`).
- When `<GlassButton asChild material="tinted">` wraps `<Link>` or `<a>`, always include `!text-white` (or `!text-slate-950`) so the unlayered `a { color: var(--primary); }` rule in `src/app/globals.css` does not override button text color.

