<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Desktop App (`desktop/`)
- `desktop/` is a standalone Tauri 2 + Rust + Vite/React workspace (`desktop/package.json` and `desktop/src-tauri/Cargo.toml`) excluded from Next.js `tsconfig.json`, `eslint.config.mjs`, and `vitest.config.ts`.
- Any changes to `src/utils/vaultCrypto.ts` or `src/utils/totp.ts` MUST stay binary-compatible with `desktop/src-tauri/crates/vault-core/`. Re-generate `desktop/compat/vectors.json` (`desktop/node_modules/.bin/tsx desktop/compat/gen-vectors.ts`) and verify with `cargo test --workspace` in `desktop/src-tauri/`.
- Keep all cryptographic keys and plaintext secrets in Rust (`desktop/src-tauri/`); the React UI in `desktop/ui/` only receives masked view models.

