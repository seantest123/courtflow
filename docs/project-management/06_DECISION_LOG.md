# Decision log
## 2026-12-11 — Approved project realignment
Adopt seven sequential phases in Master Roadmap v2.0; one active task; feature freeze; unrelated ideas deferred; evidence-based completion. Preserve existing implementation and production. Resume phase 1 task 1.1. Paddle notification backend resumes at 2.13, integrated testing phase 5, cleanup phase 6 subject to security exceptions.
## 2026-12-11 — Living documentation
GitHub development branch is authoritative project record; six permanent files, updated as part of task completion. ChatGPT project instructions bootstrap retrieval. Continue CourtFlow and Realign CourtFlow are short commands. No sensitive credentials or customer records in project docs.
Existing business rules in Master Control remain unchanged; future changes require explicit approval.

## 2026-12-11 — Payment scope correction
User confirmed semi-automated GCash QR/mobile-number payment with owner verification before booking confirmation. Automatic payment verification and confirmation deferred. Other nine proposed business objectives unchanged. Existing payment code preserved; implementation verification pending.

## Approved business objectives — Task 1.1
User approved all ten objectives on 2026-12-11: online reservations; semi-automated GCash with owner verification before confirmation; booking conflict prevention and availability management; walk-ins, schedules and pricing; customer accounts, restrictions and balances; payment and revenue records; essential email confirmations and reminders; maintenance and temporary closures; future expansion readiness without implementing deferred features; independent client operation after turnover.
Evidence: read-only database inspection found Court 1 as sole active court, GCash enabled, Maya and bank transfer disabled, manual payment receipt and review fields present. App.jsx inspection found manual payment and channel references. End-to-end verification deferred to applicable backend and QA tasks; no code or database changes.

## 2026-12-11 — Task 1.2 customer scope approved
Included: public availability; registration, login, email verification, password recovery; up to three hourly slots including nonconsecutive; GCash QR/mobile number, receipt submission, confirmation after admin approval; upcoming/history bookings; eligible rescheduling and balance conversion; view/use balance; profile management; confirmation/reminder emails; paddle launch subscriptions. Deferred: actual paddle rental checkout, automated payment verification, additional courts, card/Maya. Acceptance: each included capability must work end to end under approved policies and authorization in later technical and QA phases. User approved all listed scope.

## 2026-12-11 — Task 1.3 administrator scope approved
User approved dashboard, reservation management, walk-ins with availability blocking, GCash receipt approval/rejection and confirmation, GCash settings, court availability/hours, rates/fees, customer histories, restrictions/restoration, authorized balance adjustments with transaction records, financial records, four approved maintenance modes, secure Admin View, paddle Coming Soon/subscribers/controlled launch notifications, separate authorized admin authentication. Deferred: automated payments, actual rental checkout/inventory, multi-court operations, full accounting software. Acceptance: included workflows verified end to end with authorization and financial integrity in later phases.

## 2026-12-11 — Task 1.4 booking policies approved
User approved Court 1 only, hourly slots, maximum three including nonconsecutive, public browsing, authentication before booking, admin verification of GCash before confirmation, no double booking, non-refundable payments, eligible rescheduling or balance conversion at least 12 hours before session (inclusive cutoff), locked below 12 hours, walk-ins block availability, customer restrictions and court closures enforced. Acceptance: server-side enforcement and boundary/conflict tests in later phases. Payment deadlines and balance handling remain task 1.5.
