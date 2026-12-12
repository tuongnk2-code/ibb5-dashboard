# Live Google Places lookup

The warehouse now has a distinct Google Maps live-search panel, separate from
the existing saved-record filters. `GET/POST /api/maps-search` checks the current
manager profile. Staff/lead/CTV/anonymous callers cannot use the endpoint, even
when supplying their own Google key.

The manager may enter a temporary Maps Demo Key/API key on the page. It is sent
over HTTPS to the fixed Google Places API endpoint by the server, never persisted
or logged by application code. Alternatively set server-only
`GOOGLE_PLACES_API_KEY` in the existing Vercel project. Never use a VITE_ key or
commit a real key. Inline key/results are cleared on leaving the warehouse,
pagehide, explicit clear, or failed authorization. No key is returned by GET.

The UI requires acknowledgement of Google usage/quota costs before each search;
subsequent pages are fetched only when explicitly requested. Search Text (New)
uses Vietnamese text query, VN region and up to 20 results/page, max 3 pages in
the UI. It is not a geographic ward-boundary guarantee or exhaustive scan. Each
page is one upstream request. The selected phone/website/rating fields can use
Google's Enterprise billing tier; enable Places API (New), restrict the key and
set project-level quotas/budgets before using a production key. Demo keys are
for prototyping only, with Google's daily limits. Sign-in to consumer Maps alone
is not an API key.

Requests time out without auto retry; errors distinguish missing key, upstream
access, quota, malformed request/response, and network failure from a real empty
result. The in-process 6/minute guard limits bursts, not distributed billing;
authoritative quotas belong in Google Cloud.

Google data is displayed with attribution and public terms/privacy notices at
`/maps-policy.html`. Search results do not enter lead_warehouse, localStorage,
CSV exports, KHTN, Zalo or SMS. This deliberately does not implement a bulk Maps
directory for marketing: Google Places policies restrict extracting/caching/
retaining content outside permitted exceptions (e.g. Place IDs). Any downstream
warehouse collector needs rights appropriate to long-term storage and reuse.

Tests use a stub Google transport and synthetic business data; no real key has
been supplied and no live successful Google query is claimed. Verify real access
with the manager's restricted key before calling the integration operational.
