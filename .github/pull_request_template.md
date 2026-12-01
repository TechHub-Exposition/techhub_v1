Closes #

## What and why


## Checklist

- [ ] `make check` passes locally
- [ ] Runs on Workers: `make preview` or the PR preview, not only `next dev`
- [ ] No service-role / secret key in request-handling code; no new `NEXT_PUBLIC_` secret
- [ ] Public pages stay cacheable: no `cookies()` / session reads in ISR routes
- [ ] User-facing strings in `src/lib/messages/en.ts`

### Database (skip if no `supabase/` changes)

- [ ] New tables have RLS enabled in the same migration
- [ ] Grants are explicit (column-level where users write)
- [ ] pgTAP tests cover anon, user, owner and admin for each new policy, trigger and RPC
- [ ] `make db-reset && make db-test && make db-lint` pass
- [ ] Types regenerated (`make db-types`)
- [ ] No merged migration was edited
