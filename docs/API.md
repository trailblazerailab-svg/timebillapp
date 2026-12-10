# TimeBill API

Types live in `shared/src/types.ts` (the contract). All routes are under `/api`, JSON in and out. Errors are `{ "error": { "code", "message" } }` with matching HTTP status (400 VALIDATION, 404 NOT_FOUND, 409 CONFLICT / ALREADY_BILLED / NOTHING_TO_INVOICE / TIMER_ACTIVE, 404 NO_TIMER).

| Method and path | Request | Response |
|---|---|---|
| GET `/api/config` | | `Config` |
| GET `/api/lookups` | | `LookupsResponse` |
| PATCH `/api/tasks/:id` | `UpdateTaskRequest` | `TaskLookup` |
| GET `/api/entries` | query `from`, `to` (ISO), `clientId` | `EntriesResponse` |
| POST `/api/entries` | `CreateManualEntryRequest` | `Entry` (201; 409 CONFLICT if it overlaps another entry) |
| PATCH `/api/entries/:id` | `UpdateEntryRequest` | `Entry` (409 ALREADY_BILLED if billed; 409 CONFLICT if the new times overlap another entry) |
| DELETE `/api/entries/:id` | | 204 (409 ALREADY_BILLED if billed) |
| GET `/api/timer` | | `TimerResponse` |
| POST `/api/timer/start` | `StartTimerRequest` | `TimerResponse` (409 TIMER_ACTIVE) |
| POST `/api/timer/pause` | | `TimerResponse` |
| POST `/api/timer/resume` | | `TimerResponse` |
| POST `/api/timer/stop` | | `StopTimerResponse` (saves the entry) |
| POST `/api/timer/discard` | | 204 |
| GET `/api/reports` | `ReportQuery` as query string (`projects` repeated or comma separated) | `ReportResponse` |
| POST `/api/invoices/preview` | `InvoiceRequest` | `InvoicePreview` |
| POST `/api/invoices` | `InvoiceRequest` | `Invoice` (201; 409 NOTHING_TO_INVOICE when nothing is unbilled) |
| GET `/api/invoices` | | `InvoicesResponse` |
| GET `/api/invoices/:id` | | `Invoice` |
| GET `/api/export/db` | | the SQLite file as a download (backup) |

## Rules the server enforces
- Names are unique inside their parent, case-insensitive; writes reuse the existing record and keep its stored casing.
- Duration is derived: `end - start - sum(breaks and pauses)`. Never stored. Manual entries have no breaks.
- Overlap: creating or updating an entry whose `[startAt, endAt)` overlaps any other entry (timer or manual, billed or not, the updated entry excluded) returns 409 CONFLICT naming the clashing entry. Touching ends do not overlap; breaks are ignored. Stopping a timer never runs this check (the entry is always saved), and the running timer is not checked.
- Timer timestamps come from the server clock.
- Pomodoro phases are measured in active time (wall time minus pauses). Break phases become `break` segments on the saved entry. Pauses become `pause` segments.
- A task's rate is stored on the task. Billing copies the rate onto `invoice_line.rate_snapshot`; a billed entry reports the snapshot rate.
- Invoicing runs in one DB transaction and only covers unbilled billable entries inside the period and filters (spec item 41). A second identical call returns 409 NOTHING_TO_INVOICE.
- Reports group weeks (Monday start) and months by the `tz` local date of each entry's start.
