# Independent lead warehouse

`#leadWarehouse` is separate from private KHTN, NET contracts, reports and campaigns.
The initial scope is manager-only. The API checks the current database profile on
every request. CTV, staff and leads cannot read or change the warehouse. Tables
and the mutation RPC are service-role-only with RLS; no client credentials change.

Records contain business name, category, province, ward, address, original and
normalized phone, email, website, Maps URL, Place ID, source/source URL, search
keyword, collection/check dates, verification state, operating status, rating,
review count, coordinates, opening hours, tags, notes and up to 30 extra attributes.
Unknown values stay empty. Missing/invalid phones do not discard the business;
phone normalization does not infer Zalo membership or consent to contact.

Intake currently supports manual entry and UTF-8 CSV. It does not automatically
scrape Maps, schedule collection, or send any Zalo/SMS messages. A collector can
later submit validated records using the same server-authorized intake contract;
no keys, browser cookies or local tool credentials are collected by this feature.
Use sources with appropriate rights to retain/export the records.

CSV headers are canonical keys (downloadable template) or matching Vietnamese
labels. Other named columns are retained as extra attributes, subject to the same
30-property/size limits. Import validates the entire file before writes, then submits batches of
100, each atomic. File limits: 5 MB and 5,000 records. Failed/uncertain batches
can be explicitly retried with the same IDs; conflicts preserve the old record.
Duplicates are detected using an exact normalized name+address/source fingerprint
or a nonempty exact Place ID. Shared phone numbers alone do not merge branches.
Near matches, changed addresses, and cross-source records without shared identity
need review; this is not fuzzy or nationwide completeness matching.

Record edits use revisions, reject stale writes and retain previous values in
server history. No delete endpoint exists; use the archived verification state.
List/filter/paging is server-side (50/page). CSV export includes all matching
records up to 5,000 per file, rejects obvious concurrent paging changes and escapes
spreadsheet formula prefixes. No prospect/contract/shared-state tables change.

Apply `supabase/lead-warehouse.sql`, then `supabase/lead-warehouse-indexes.sql` before publishing the app. Tests:
`node --test tests/lead-warehouse.test.js`, browser test, and transaction-only
`tests/lead-warehouse.rollback.sql`. Never commit real business test records.

## Tiếp cận Zalo (Digital Worker)

The "Tiếp cận Zalo" panel at the top of `#leadWarehouse` (manager-only) shows Chốt Care
campaigns started from GM Scanner via Telegram (`/gui`) and the replies of KHTN / partners.
Data flow: GM Scanner extension → local Telegram gateway (`E:\n8n`, `/gm/dash`) →
`POST /api/lead-warehouse?mode=outreach-ingest` with header `x-outreach-key`. Only the
SHA-256 of that key is stored (`outreach_ingest_keys`); revoke by setting `revoked_at`.
Ingest upserts by campaign + phone and never overwrites a status the manager set
(agreed/assigned/won/lost). `GET/POST ?mode=outreach` read stats and update status/note.
Tables (`supabase/outreach.sql`) are service-role-only with RLS. Tests: `node --test tests/outreach.test.js`.
No Zalo cookies, Chốt Care tokens or message-sending happen in the dashboard.

AI reply drafts: when a contact's reply text is new, ingest asks `askAI` (OPENAI_API_KEY, up to 3 per
call) for a Vietnamese Zalo reply using live FPT packages for Đà Nẵng (apis.fpt.vn public API, cached 6h)
and, for partners, the commission policy in `outreach_settings` (editable in the panel). Drafts are stored
on the contact (`ai_*`) and returned to the gateway so GM Scanner posts them to Telegram. Nothing is sent
to customers automatically; staff copy, review and send. Tests: `node --test tests/outreach.test.js`.
