# Future development backlog
Feature freeze active. Record new ideas here without implementation. Review after turnover unless formal scope change approved.
| ID | Item | Status |
|---|---|---|
| BL-001 | Actual paddle rental checkout and inventory integration | Deferred |
| BL-002 | Multi-court expansion | Deferred; separate from the owner-requested near-term task to hide Courts 2–5 and make future court visibility/admin enablement configurable after Events. Do not expand booking to additional courts without separate approval. |
| BL-003 | Additional payment methods (card and Maya) | Deferred |

| BL-004 | Automated payment verification and booking confirmation (live PayMongo/QR Ph) | Deferred |
| BL-005 | Owner observation: Paddle Rentals placement on customer homepage (existing standalone Coming Soon page retained) | Implemented on homepage; owner ended visual iterations 2026-12-15; targeted browser regression pending |
| BL-006 | Owner observation: customer-facing Events page (existing admin event management retained) | Promoted to owner-approved limited extension on 2026-12-17; active E7 functional wiring tracked in roadmap/checkpoint. Visual redesign remains owner-controlled. |
| BL-007 | Owner-reported Paddle Rentals administrator page confusing spacing, structure and information density | Owner-approved Sample #2 gallery and direct visibility switch accepted visually 2026-12-15; explicit browser toggle round-trip not separately confirmed |

| BL-008 | Dedicated Email Campaigns admin workspace: compose announcements, discounts and exclusive events, eligible opt-in subscriber/customer/VIP or selected recipient segments, VIP labels, preview/test send, confirmation, delivery tracking | Post-turnover scope review; consent, opt-out/suppression, authorization, rate limits, deduplication, audit and safe delivery required; not authorized for implementation |

BL-008 interim location approved: existing paddle launch subscribers and one-time announcement controls temporarily live under Settings > Email announcements. Dedicated campaign tab and broader segmentation/composition remain deferred; no actual campaign launch authorized.


BL-004 reaffirmed 2026-12-15: automated PayMongo deferred; separate PHP612 historical reconciliation also postponed by owner, remains an unresolved financial release risk, not a verified receipt or waived gate.


### 2026-12-16 — Historical PayMongo intents clarified by operator
Operator explicitly identifies both July 2 and July 3 2026 PHP306 pending QR Ph intents (PHP612 nominal total) as PayMongo payment simulations only. Earlier audit recorded them as non-test pending and unlinked to bookings; the operator's clarification establishes reported test purpose, not independently verified provider settlement or test/live environment metadata. No known actual missing PHP612 or confirmed customer payment established. Reclassify follow-up as legacy simulation record verification/cleanup deferred with PayMongo (BL-004), not a confirmed financial loss or standalone blocker to controlled 6.1 pricing release. Preserve records unchanged; if PayMongo work resumes or evidence of real funds emerges, verify merchant environment/status and reconcile discrepancy before authorized cleanup. No deletion, status edit, refund, credit or payment action authorized. Current manual GCash workflow unchanged. Explicit production pricing rollout/activation approval still pending; full restoration rehearsal deferred and recorded separately.
| BL-009 | Future court visibility/configuration | After Events E7: hide Courts 2–5 from customer booking UI by default and provide a safe admin-controlled enablement path for future expansion. This is not authorization to activate Courts 2–5 or implement multi-court booking now. |


### 2026-12-18 — Cross-module integration request
User requested event counts and earnings in Revenue & Reports, event summaries in Overview, event payment verification in Payments, event visibility in admin Bookings, and independent paddle rental without court booking. Recommended event integration after core E7 acceptance and before turnover subject to roadmap approval; distinguish court-blocking events from customer bookings, use shared verification operations, separate cash receipts from credit consumption and avoid double-counting, preserve event privacy. Standalone paddle rental transactions/inventory remain deferred, with optional links to bookings/events. No implementation authorized by this record. Continue E7 reschedule acceptance next, then cancellation/refund and outstanding checks.


### 2026-12-18 — Owner-approved configurable time-based court pricing
Client confirmed operating hours 05:00–23:00, initial hourly rates PHP200 for slots starting 05:00–14:00 and PHP250 for slots starting 15:00–22:00. Operator approved admin-configurable operating hours and multiple pricing periods, weekday/weekend/specific-date rates, future effective changes, overlap/gap validation, mixed-rate booking totals, immutable historical booking prices and refund amounts. Audit existing pricing implementation first; extend only missing capabilities. Queue after E7 and before turnover; do not interrupt active E7 refund implementation or activate production pricing without verification and release approval. No pricing application or database changes in this entry.

### 2026-12-18 — Approved event refund queue and response expiry
Do not add manual guest response controls for resolving pending reschedules. Use the three-hour automatic expiry policy: original balance restored, verified GCash eligible for indefinite claim (balance or GCash), free/unpaid cancelled without refund, admin-recorded paid guests without accounts queued for personal manual refund. Integrate existing event refund records into Admin Payments → Pending Refunds after E7 core verification, before turnover; show participant/contact, event, amount, original payment method, reason, status, settlement action with proof/reference and refund history. No duplicate refund records or financial counting. Preserve existing court booking policies. UI design remains subject to owner approval. Live migrations e7_open_ended_gcash_refund_preferences and e7_expired_reschedule_refund_routing applied; runtime financial tests, frontend copy correction, SQL archival and release verification outstanding.