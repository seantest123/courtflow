# Coordinated calendar release

Status: staged, not authorized for production promotion. Preserve maintenance and disabled expansion courts.

## Database dependency order
1. calendar-daily-rate-periods.sql
2. calendar-pricing-validation.sql
3. calendar-advanced-pricing.sql
4. calendar-court-activation.sql
5. calendar-court-activation-guard.sql (temporary enable gate)
6. calendar-rate-edit-guard.sql
7. calendar-pricing-snapshot.sql
8. calendar-booking-validator.sql
9. calendar-balance-walkin-prices.sql
10. calendar-manual-payment-snapshots.sql

Before execution verify real schema, existing triggers, privileges, backup and rollback, and all caller compatibility. Do not run test fixture SQL on live. Files containing transactions must not be assumed to compose into one atomic transaction.

## Coordinated application release
Deploy compatible checkout Edge Functions and frontend preview together with compatible database schema. Preserve retired legacy checkout and paused PayMongo. Verify court configuration, pricing, availability, existing pending payments, and customer/admin synchronization. Enable rate editing intentionally only after compatibility verification. Apply calendar-court-activation-release.sql only after all booking paths enforce activation. Court 2–5 remain disabled. No public reopening or production promotion without approval.

## Evidence and limitations
CI #34 passed existing suite. Manual checkout/review tests use a simplified isolated fixture; balance/walk-in SQL and real-schema integration still need verification. Live payment RPC permissions verified service-only. No live mutations performed.

## Launch configuration gate
After schema and checkout compatibility are verified, apply calendar-pricing-release-settings.sql to initialize the approved Court 1 daily rates and unlock rate editing on all five courts. This requires unchanged maintenance_booking status, 05:00–23:00 hours, no prior daily/advanced configuration and four disabled expansion courts. Abort on mismatch; never overwrite a changed schedule. CI #38 pending. The frontend activation switch remains intentionally disabled until final compatible release. No live execution authorized by this document.

## Release preflight — December 19
CI #38 and #39 passed; #39 includes receipt-required fixture constraints. Live read-only preflight: Court 1 maintenance_booking, 05–23, PHP300, editing enabled, zero pending payments, active holds and booked slots. Backup is older than current state; full restore deferred, not certified. The pricing-validation file contains a rollback-only test block: exclude that block from the deployment artifact, retain it in CI. Assemble a single transaction from reviewed DDL bodies, stripping only standalone outer transaction wrappers; verify on isolated fixture before execution. Keep final activation release and launch settings as separate gates. On failure before commit rollback entire schema transaction; after commit retain maintenance, preserve financial snapshots, use compatible forward fix or reviewed recovery definitions, never drop columns with recorded payments. Shared Supabase is live: no schema or Edge deployment without explicit coordinated live-backend approval or an isolated target. Browser acceptance remains open.
