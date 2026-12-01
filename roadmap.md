# LeafLink build roadmap

- [x] Create schema, safe demo seed records, and row access rules.
- [x] Build public marketplace and QR passport flow, including enquiry submission.
- [x] Build grower spray diary, label scan/manual entry, and lot creation.
- [x] Add association summary and passcode-protected approved-list import.
- [x] Verify desktop/mobile flows, logs, route metadata, and tests; commit the finished work.

## Grower connection repair
- [x] Use the connected project’s ignored local frontend settings.
- [x] Catch homepage initialization and query errors with a clear message.
- [x] Verify the seeded growers, grower switching, and ignored-file status.

## Final MVP completion sprint
- [ ] Keep AI brand and product-name extraction separate; allow either as product identity.
- [ ] Preserve extraction confidence, visible supporting text, and uncertainty in scan review.
- [ ] Add fixture-backed scanner regression coverage for complete and incomplete labels.
- [ ] Verify non-mutating marketplace, grower, passport, and mobile flows; avoid changing demo data.
- [ ] Run typecheck, full tests, changed-file lint, production build, smoke checks, and review the diff.
- [ ] Commit the verified changes; do not publish or push.
