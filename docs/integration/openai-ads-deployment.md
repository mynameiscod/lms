# OpenAI (ChatGPT) Ads: deployment, activation and rollback

**For:** whoever deploys the LMS and switches the integration on. **Related:** website contract `docs/integration/openai-ads-website-contract.md`; OpenAI docs <https://developers.openai.com/ads/conversions-api>.

**Measurement model (owner decision, December 2026): server-side only.**
- No OpenAI browser Pixel is loaded on the website.
- The website captures OpenAI's click reference from the landing URL's `oppref` parameter, only after explicit advertising measurement consent. It sends the reference unchanged with the enquiry.
- The LMS sends `lead_created` through the Conversions API. The Pixel ID is still needed as the `pid` on each request: it names the OpenAI data source.
- `obref` is optional and normally absent.
- No raw or hashed contact details go to OpenAI. Automatic advanced matching is a Pixel feature, so it does not apply.
- Website visitors and drop-offs stay in the LMS's own first-party analytics.

Three pull requests, each backward compatible and safe to deploy on its own:

| PR | What | Changes behaviour on deploy? |
|---|---|---|
| A — CRM foundation | Attribution and consent on website enquiries, ChatGPT Ads channel, funnel event types, consent endpoint, contract | Only stores more data when the website sends it. Old forms work unchanged. |
| B — Conversions API | Outbox, worker, admin API, settings | **No.** Delivery is off and validation-only by default. |
| C — Analytics and reporting | Funnel dashboard, lead attribution panel, conversion admin screen | New screens only |

---

## 1. Configuration

All values can be set as environment variables (`.env`) or, better, in **Platform Settings** (encrypted at rest for the key). Order: institute value → platform value → `.env`.

| Key | Default | Notes |
|---|---|---|
| `OPENAI_ADS_CONVERSION_ENABLED` | `false` | `true` lets the worker send. Nothing is queued while `false`. |
| `OPENAI_ADS_PIXEL_ID` | — | `MCqNyCjDhNdXTixTw8J4F2` (CodeBegun Student Enquiry data source). Used only as the `pid` of Conversions API requests; the browser Pixel is not loaded. |
| `OPENAI_ADS_CONVERSION_API_KEY` | — | **Secret.** The *Conversions API* key from Ads Manager → Conversions, not the Advertiser API key. Never commit, never paste into chat or tickets. Rotate it if it was ever shared. |
| `OPENAI_ADS_CONVERSION_API_URL` | `https://bzr.openai.com/v1/events` | Must be an https `openai.com` address; anything else is refused, so the key cannot be sent elsewhere. |
| `OPENAI_ADS_VALIDATE_ONLY` | `true` | Sends `validate_only: true`. OpenAI checks the events and does not store them. Set `false` only to go live. |
| `OPENAI_ADS_REQUEST_TIMEOUT_MS` | `10000` | 1,000–30,000 |
| `OPENAI_ADS_MAX_RETRIES` | `5` | 0–10 retries after the first attempt |
| `OPENAI_ADS_TENANT_ID` | the platform owner | **Platform level only.** The one institute whose leads may go to this Pixel. Leads of every other institute are never queued. |

The key is resolved with the institute-credential rule (`settingsService.getCredential`): a key in `.env` or at platform level applies only to the platform owner. Another institute can never use CodeBegun's key, and vice versa.

---

## 2. Database

No migration script. Mongoose creates the indexes on start.

| Collection | Purpose | Indexes | Retention |
|---|---|---|---|
| `leads.attribution` (new subdocument) | Channel, first/last touch, consent | `{tenantId, attribution.channel, createdAt}` (partial) | As the lead |
| `lead_ad_identifiers` (new) | OpenAI `oppref` (from the landing URL) and optional `obref`, only with consent | unique `{tenantId, leadId, provider}`; TTL `expireAt` | **35 days**; removed earlier on withdrawal or lead deletion |
| `ad_conversions` (new, PR B) | Conversion outbox and delivery log | unique `{provider, eventId}`, unique `{provider, tenantId, leadId, eventType}`, `{status, nextAttemptAt}`, `{status, lockedUntil}`; TTL on `createdAt` | 1 year |
| `web_sessions.channel` (new field) | Visit's acquisition channel | — | As the visit (13 months) |

Index check after deploy (inside the server container):

```js
db.lead_ad_identifiers.getIndexes(); db.ad_conversions.getIndexes();
```

---

## 3. Worker

`jobs/openAiAdsCron.ts` runs in the **job-runner process** next to the Meta CRM job (started in `server.ts`):

- every 30 s it sends due conversions, up to 50 per tick;
- every 10 min the reconciler queues eligible leads of the last 7 days that have no outbox row.

It does nothing while delivery is off or the configuration is incomplete. Claims are atomic (`findOneAndUpdate` to `processing` with a 2-minute lock), so a second job runner cannot send a row twice. A claim stuck in `processing` (a crashed worker) is taken back after its lock passes.

Delivery states: `pending`, `processing`, `retry_scheduled`, `delivered`, `validated` (validation-only success), `failed`, `skipped` (not sent on purpose; the reason is stored).

Retries:
- Temporary failures are retried: 408, 425, 429, 5xx, network errors, timeouts.
- Backoff is 1 min × 2^(attempt−1), ±20 % jitter, capped at 6 h, and never shorter than `Retry-After`.
- Permanent failures (other 4xx) stop at once.
- A retry that would pass OpenAI's 7-day limit is not attempted.
- OpenAI does not document its error codes or rate limits. A `409` is read as "already received" and counted as delivered.

Delivery is at-least-once with OpenAI's deduplication (Pixel ID + event name + event id), not exactly-once. The event id is stable: `cb-lead-<leadId>-lead_created`.

---

## 4. Activation sequence

1. **Deploy PR A** (delivery code not present yet). Check that website enquiries still arrive (Leads screen) and `GET /api/health` is OK.
2. **Website team ships** their side from the contract: `oppref` capture from the landing URL with consent, the `attribution` object on every form, funnel events, and **no OpenAI Pixel**. Do this when the website is ready, in any order with step 3.
3. **Verify direct CRM leads**: submit each form (website enquiry, course call-back, book a demo) on the live site. Each lead appears with source *website*, and the counsellor is assigned as before.
4. **Verify funnel events**: the website dashboard shows sessions; with the test tracking key, a batch with the new event types answers `202`.
5. **Deploy PR B.** Nothing changes: delivery is off.
6. **Set the key**: SUPER_ADMIN → Platform Settings (or `PUT /api/v1/openai-ads/settings` as a user with `manage_ad_integrations`). Paste the **rotated** Conversions API key and set the Pixel ID. The key is never shown again; the screen says only *configured*.
7. **Validate the configuration**: `POST /api/v1/openai-ads/validate`. This sends one validation-only test event with no click reference. Expect *OpenAI accepted a validation-only test event*.
8. **Switch on, validation-only**: `PUT /settings { "enabled": true }` (validate-only stays on). Real eligible leads are now sent with `validate_only: true` and recorded as `validated`. Watch `GET /status` for a day: failures, problems.
9. **Go live**: `PUT /settings { "validateOnly": false }`. New eligible leads are now delivered for real. Leads already `validated` are **not** re-sent automatically. To send those still inside the 7-day window, retry them one by one (`POST /conversions/:id/retry`).
10. **Check OpenAI**: Ads Manager → the data source → event stream. A sample of the last ~15 minutes is also at `GET https://api.ads.openai.com/v1/conversions/events?pid=…` with the Advertiser key. Absence there is not proof of failure.
11. **Activate the campaign** only after the owner approves. This integration never touches campaigns.

---

## 5. Monitoring and troubleshooting

| Look at | Where |
|---|---|
| Enabled, mode, Pixel (masked), key configured, problems, counts, last delivered/failed | `GET /api/v1/openai-ads/status` (PR C: admin screen) |
| Each conversion: status, attempts, next try, HTTP status, cleaned error | `GET /api/v1/openai-ads/conversions?status=failed` |
| Server log | `[OPENAI-ADS]` lines (errors cleaned of credentials) |

| Symptom | Likely cause |
|---|---|
| Nothing queued for a ChatGPT-ad enquiry | Delivery off; visitor did not give advertising consent; website did not send `attribution.openai.oppref` (landing URL had no `?oppref=`, or the value was refused, e.g. a `+` read as a space); repeat enquiry; another institute |
| `skipped`: "No advertising measurement consent" / "withdrawn" | As it says; correct behaviour |
| `failed` HTTP 401/403 | Wrong key type (Advertiser key instead of Conversions key) or revoked key → set the new key, then *Retry failed* |
| `failed` HTTP 400 | Event refused by OpenAI's validation; read `lastError` |
| `retry_scheduled` piling up with 429 | OpenAI rate limit; the worker honours `Retry-After` |
| `problems` lists the URL | `OPENAI_ADS_CONVERSION_API_URL` is not an https openai.com address |

---

## 6. Rollback

- **Stop sending immediately** (no deploy): set `OPENAI_ADS_CONVERSION_ENABLED=false` in Platform Settings. The worker stops at the next tick. Queued rows stay `pending` and are re-checked (consent, 7-day limit) if it is switched on again.
- **Back to validation-only**: `OPENAI_ADS_VALIDATE_ONLY=true`.
- **Code rollback**: switch the blue/green slot back to the previous image as usual. PR A/B add fields and collections only; older code ignores them. No data migration needs reversing.
- **Remove data** (if ever required): `db.lead_ad_identifiers.deleteMany({})` removes every stored OpenAI reference. `ad_conversions` holds no personal data.

---

## 7. What is deliberately not done (first release)

- No OpenAI browser Pixel; no contact details, hashes, IP address or browser string go to OpenAI; automatic advanced matching does not apply.
- Conversions are server-side only (Conversions API). Only `lead_created`. Appointment, admission and payment events are recorded in the CRM, but not sent to OpenAI. The outbox's `eventType` is ready for more.
- No conversion for organic ChatGPT referrals, Google/Meta ads, manual leads, repeat enquiries, or leads without a consented `oppref`.
