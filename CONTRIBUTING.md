# Contributing Guide (2-Person Sprint Workflow)

## 1. Track Ownership
- **Frontend / PWA UX (`apps/web`):** Shoaib Ahmed Sharif
- **Backend / AI / Fintech (`apps/api`, `supabase/`):** Muhammad Danish

## 2. Branch & Commit Conventions
- `main`: Always deployable (auto-deploys to Vercel + Backend host).
- Feature branches: `feat/<task-id>-<short-desc>` (e.g., `feat/t3.1-mesh-radius-engine`), `fix/<short-desc>`.
- Conventional Commits:
  - `feat(mesh): add 80/20 margin split and blind privacy serializer`
  - `feat(pwa): add IndexedDB offline sync queue for bill captures`
  - `fix(parser): trigger 3.8-flash fallback below 0.82 confidence`

## 3. Pre-Push Checklist
- **Frontend:** `pnpm lint && pnpm typecheck && pnpm build`
- **Backend:** `ruff check . && pytest`
- Verify no `.env` secrets or hardcoded API keys are staged.
- Update the corresponding checkbox in `TASKS.md` in the same PR.

## 4. Pull Request Template
```markdown
### Task ID
Closes T_._

### What Changed
-

### Invariant Checks
- [ ] Blind customer privacy verified (no buyer PII in supplier payloads)
- [ ] Money fields use `Decimal` (no floats)
- [ ] Tested on mobile viewport / offline mode (if frontend)
```
