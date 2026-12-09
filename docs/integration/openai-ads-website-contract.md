# CodeBegun website ↔ LMS CRM: enquiries, attribution and ChatGPT Ads

**For:** the team building `cbwebsite`
**From:** the LMS / CRM team
**Status:** PR A (CRM side) ready for review, December 2026. Everything below is backward compatible: a website that sends none of the new fields keeps working exactly as it does today.

All enquiries go straight to the LMS CRM. No RevenuePilot, no other relay. **The website never sees or needs the OpenAI conversion secret.** The LMS sends the `lead_created` conversion to OpenAI from its own server (PR B).

---

## 1. What the website has to do (summary)

1. **Every enquiry form** (website enquiry, course call-back, book a demo) posts to the LMS directly, as today, plus one new `attribution` object (§4).
2. **Keep the first and the latest landing** of each visitor (campaign tags, landing URL, referrer) and send both with each enquiry (§4.3).
3. **Ask for two separate consents:** analytics (first-party visitor tracking) and advertising measurement (OpenAI / Meta measurement). Advertising measurement is **off until the visitor turns it on** (§5).
4. **ChatGPT Ads:** with advertising consent only, capture OpenAI's click reference from the landing URL (`?oppref=`), keep it up to 30 days, and send it unchanged in `attribution.openai.oppref` (§5.3). **No OpenAI Pixel** in this release.
5. **Funnel events** (page views, course CTA, form start, OTP steps, failures) go through the website **server** to the LMS events API, as already built (§6).
6. **Consent withdrawn:** tell the LMS from the website server (§7).
7. **Do not** load the OpenAI Pixel or send any event to OpenAI from the browser. The LMS server is the only source of `lead_created`.

---

## 2. Base URL, authentication, headers

| | |
|---|---|
| Base URL (production) | `https://platform.codebegun.com/api/v1/public/codebegun` |
| Institute slug | `codebegun` (in the path). It is how the LMS knows the institute; nothing else in a request can choose an institute. |
| Enquiry forms and OTP | Called **from the browser**. No API key. Protected by OTP, rate limits and a honeypot field. |
| Funnel events, consent changes, visitor deletion | Called **from the website server only**, with header `X-Tracking-Key: <key>`. A request carrying an `Origin` header (a browser) is refused with 403. The key is server-side configuration on both sides; ask the LMS team for it. A separate test key exists (its data is kept 7 days and never reported). |
| Content type | `application/json` (the website-lead form also accepts `multipart/form-data`) |

CORS is not authentication. The LMS does not trust a request because of where it came from.

---

## 3. Endpoints

| # | Method and path (after the base URL) | Called from | Purpose | Status |
|---|---|---|---|---|
| E1 | `POST /website-lead` | browser | General enquiry / contact form | existing, **new field `attribution`**, optional `verificationToken` |
| E2 | `POST /otp/send` | browser | Send a WhatsApp OTP | existing, unchanged |
| E3 | `POST /otp/verify` | browser | Verify the OTP, get a `verificationToken` | existing, unchanged |
| E4 | `POST /course-lead` | browser | Course call-back form (OTP required) | existing, **new field `attribution`** |
| E5 | `POST https://platform.codebegun.com/api/v1/public/demo/codebegun/book` | browser | Book a demo slot (OTP required) | existing, **new field `attribution`** |
| E6 | `GET /courses` | browser / server | Course list; each course's `key` is what E4 sends as `course` | existing |
| E7 | `POST /website-events` | **website server** | Funnel and analytics events | existing, **new event types** |
| E8 | `POST /website-consent` | **website server** | Advertising measurement withdrawn | **new** |
| E9 | `DELETE /website-visitors/:visitorId` | **website server** | A visitor's delete request | existing (now also ends advertising measurement) |

Note that E5 has a different base: `/api/v1/public/demo/codebegun/book`.

---

## 4. Enquiries (E1, E4, E5)

### 4.1 The fields each form already sends (unchanged)

| Form | Required | Optional |
|---|---|---|
| E1 `website-lead` | `name`, and `phone` (or `mobile`) or `email` | `email`, `courseInterest` (or `course`), `message` (or `notes`), `utm_source` … `utm_term`, `visitorId`, `sessionId`, `pageUrl`, Meta fields (`adConsent`, `fbp`, `fbc`, `fbclid`, `metaEventId`), **`verificationToken`** (new, optional) |
| E4 `course-lead` | `course` (a key from E6, or `fde`), `name`, `email`, `phone`, `degree`, `designation`, `graduationYear`, `verificationToken` | `pageUrl`, `utm_*`, Meta fields, `website` (honeypot: leave empty) |
| E5 `book` | `slotId`, `name`, `phone`, `verificationToken` | `email`, `pageUrl`, `utm_*` (or `utm: {…}`), Meta fields, `website` (honeypot) |

`website-lead` never required OTP and still doesn't. If the form did verify the phone, send the `verificationToken` and the lead is marked *phone verified*. An invalid or used token does not block the enquiry; the lead is just not marked verified.

### 4.2 The new `attribution` object (all three forms)

Send it as a JSON object. In a `multipart/form-data` post (E1), send it as **one field named `attribution` holding the JSON string**.

```ts
/** Sent with every enquiry. Every field is optional; send what you have. */
export interface WebsiteAttribution {
  consent: AttributionConsent;
  /** The tracker's ids (1–64 chars: letters, digits, _ . : -). Links the visitor's visits to the lead. */
  visitorId?: string;
  sessionId?: string;
  /** The visitor's first landing, kept by the website (see 4.3). */
  firstTouch?: AttributionTouch;
  /** The landing that led to this enquiry (the current session's landing). */
  lastTouch?: AttributionTouch;
  /** ONLY when consent.adMeasurement === true. Otherwise leave it out. */
  openai?: OpenAiReferences;
}

export interface AttributionConsent {
  /** First-party analytics (visitor tracking). */
  analytics: boolean;
  /** Advertising measurement (OpenAI, Meta). Anything but `true` counts as NO. */
  adMeasurement: boolean;
  /** Your consent text version, e.g. "2026-12". Max 40 chars. */
  version: string;
}

export interface AttributionTouch {
  /** ISO 8601 time of the landing. */
  at: string;
  /** Full landing URL. The LMS keeps only scheme, host, path and utm_* parameters. */
  landingUrl: string;
  /** document.referrer of the landing. The LMS keeps only origin + path. */
  referrer?: string;
  utm_source?: string;   // max 100
  utm_medium?: string;   // max 100
  utm_campaign?: string; // max 200
  utm_content?: string;  // max 200
  utm_term?: string;     // max 200
  utm_id?: string;       // campaign id, max 100
  /** The landing URL carried OpenAI's click reference. A flag only: send it with or without consent. */
  hasOppref?: boolean;
  /** The landing URL carried gclid / gbraid / wbraid (Google Ads). Flag only. */
  hasGclid?: boolean;
  /** The landing URL carried fbclid (Meta). Flag only. */
  hasFbclid?: boolean;
}

export interface OpenAiReferences {
  /** OpenAI's click reference from the landing URL's `oppref` parameter, read with readOppref() (§5.3). Never trimmed or changed. Max 1024. */
  oppref?: string;
  /** Optional. OpenAI's browser reference; not available without the Pixel, so normally left out. Max 256. */
  obref?: string;
}
```

Rules the LMS applies:

- **Consent is denied by default.** `attribution.openai` is ignored and not stored unless `consent.adMeasurement === true`. The enquiry and the lead never depend on consent.
- `oppref` / `obref` must be printable ASCII without spaces and within the length limits. Anything else is dropped (the enquiry still succeeds).
- URLs: only `http(s)`; everything except `utm_*` is removed from `landingUrl` before storing, and the referrer keeps origin and path only. **Never put names, phones, emails or form values in a URL.**
- `at` more than a day in the future or more than 400 days old is ignored.
- If `attribution` is missing, the old flat fields `utm_*` and `pageUrl` are read as the last touch, with advertising consent denied. That is today's behaviour.
- Invalid attribution never fails an enquiry.

### 4.3 First touch and latest touch (website side)

- On a visitor's **first ever** landing, save a `firstTouch` (in `localStorage`, under analytics consent) and never overwrite it.
- On **each new session**, save that session's landing as `lastTouch`.
- Send both with every enquiry. The LMS also keeps the first touch it already has on a lead: a repeat enquiry through another campaign updates `lastTouch` only.
- Without analytics consent, keep them in memory for the current page only (they still go with an enquiry made on that page).

### 4.4 How the LMS names the acquisition channel

The lead keeps `source: "website"`. Lead assignment rules and workflows depend on that value, so it does not change. The new **acquisition channel** is stored next to it (`lead.attribution.channel`):

| Channel | Rule (first match wins) |
|---|---|
| `chatgpt_ads` | `hasOppref`, or `utm_source` is chatgpt/openai with a paid `utm_medium` (cpc, ppc, paid, ads, display, sponsored …) |
| `chatgpt_organic` | `utm_source` chatgpt.com/chatgpt/openai without a paid medium (ChatGPT tags its own citations `utm_source=chatgpt.com`), or a chatgpt.com / chat.openai.com referrer |
| `google_ads` | `hasGclid`, or `utm_source` google/adwords with a paid medium |
| `meta_ads` | `utm_source` facebook/instagram/meta/fb/ig with a paid medium, or `hasFbclid` |
| `organic_social` | facebook/instagram/… without a paid medium, or a social-network referrer |
| `whatsapp` | `utm_source` whatsapp, or a whatsapp.com / wa.me referrer |
| `email` | `utm_source` email/newsletter or `utm_medium` email |
| `other_ads` | any other `utm_source` with a paid medium |
| `organic_search` | google/bing/… as `utm_source` without a paid medium, or a search-engine referrer |
| `referral` | any other external referrer or `utm_source` |
| `direct` | nothing of the above (codebegun.com referrers count as direct) |

The lead's channel is the `lastTouch` channel, unless that was `direct` and the first touch was not. It is set when the lead is created and **not changed by later enquiries**. The latest enquiry's channel is kept separately.

`chatgpt_ads` is the **website's report** of the landing, used for CRM reporting. Only OpenAI decides the final attribution of a conversion. The LMS sends a conversion only for a new lead with a consented `oppref` (PR B).

### 4.5 Responses

| Status | Body | Meaning | Website action |
|---|---|---|---|
| `201` | `{ "success": true, "message": "…", "isExisting": false }` (E5: `{ "success": true, "data": { "token", "already", "rescheduled" } }`) | New lead created | Show thank-you |
| `200` | `{ "success": true, "message": "…", "isExisting": true }` | **Duplicate**: the same phone (any format) or email is already a lead. The enquiry is added to that lead (re-enquiry). No new lead, never a conversion. | Show the same thank-you. Do not reveal that the person was already known. |
| `400` | `{ "success": false, "message": "Please correct the highlighted fields.", "data": { "fields": { "email": "A valid email is required" } } }` | Validation (E4/E5 list fields; E1 sends only `message`) | Show the field messages; send `form_validation_failed` (§6) |
| `400` | `{ "success": false, "message": "Unknown course." }` | E4 `course` is not a known key | Use keys from E6 |
| `401` | `{ "success": false, "message": "Please verify your mobile number first.", "data": { "reason": "not_verified" } }` (E5: `"code": "NOT_VERIFIED"`) | OTP missing, used or expired | Restart OTP |
| `404` | `{ "success": false, "message": "Invalid form endpoint." }` | Wrong institute slug | — |
| `409` | E5 only: `{ "success": false, "message": "…", "code": "SLOT_GONE" }` | Slot full or closed | Reload slots |
| `413` | E1 multipart: file over 50 MB | — | — |
| `429` | `{ "success": false, "message": "Too many requests. Please try again later." }` | Rate limited | Ask the visitor to wait |
| `500` | `{ "success": false, "message": "Something went wrong. Please try again." }` | Server error. **E4/E5 give the OTP proof back**, so the visitor can press submit again without a new OTP. | Send `form_submission_failed` (§6) and let them retry |

Treat both `200` and `201` as success.

---

## 5. Consent, and capturing OpenAI's click reference

**Decision for the first release (owner, December 2026): no OpenAI browser Pixel.** OpenAI measurement is server-side only. The LMS sends `lead_created` through OpenAI's Conversions API. The website's only part is to capture the click reference from the landing URL, with consent, and send it with the enquiry.

### 5.1 Two consents, separately

| Consent | Covers | Default |
|---|---|---|
| `analytics` | First-party visitor tracking (§6), keeping first/latest touch in `localStorage` | As your banner decides. The events API refuses a batch with `analytics: false`. |
| `adMeasurement` | Capturing and keeping OpenAI's click reference (`oppref`), sending it to the LMS for OpenAI conversion measurement; the Meta pixel | **Off.** On only after the visitor explicitly turns it on. |

The existing Meta field `adConsent` stays as it is. Send it with the same value as `adMeasurement` if one banner choice covers both.

### 5.2 Rules (from the owner, mandatory)

- Enquiries and leads work with no consent at all.
- **Do not load the OpenAI Pixel** (`oaiq` / `bzrcdn.openai.com`) on any page. No CSP entries for OpenAI are needed.
- **Do not depend on the `__oppref` or `__obref` cookies.** Without the Pixel they are not set.
- Without `adMeasurement`: do not store `oppref` anywhere, and leave out `attribution.openai`.
- **No raw or hashed contact details go to OpenAI**, from the browser or from the server. Automatic advanced matching is a Pixel feature. OpenAI's help article says it is on by default outside Japan, with the toggle only for Japanese ad accounts. Not loading the Pixel is what keeps it off.
- When the visitor withdraws advertising consent: delete the stored `oppref`, stop sending it, and tell the LMS (§7).
- Keep using the first-party analytics (§6) for visitors and drop-offs, under `analytics` consent.

### 5.3 Capturing `oppref` from the landing URL

From OpenAI ([help article](https://help.openai.com/en/articles/20001409-measuring-conversions-for-chatgpt-ads), [Conversions API](https://developers.openai.com/ads/conversions-api)):

- The click reference "is appended to the end of the landing page URL" as the query parameter **`oppref`**, e.g. `https://www.codebegun.com/courses/java-full-stack?oppref=gAAAAAb123`.
- "Pass the original string without modification."
- Preserve it "through redirects and landing-page navigation". Any website redirect (http→https, `www`, trailing slash, locale) must keep the query string.

**Read it exactly.** Do not use `URLSearchParams.get('oppref')`: it turns `+` into a space, which changes a base64-style token. The LMS refuses a value with spaces and stores nothing. Use this helper. It percent-decodes only and keeps `+`, `/`, `=`, `-`, `_` and `~` exactly as they appear.

```ts
/** The raw oppref from a URL's query string; undefined when absent or empty. */
export function readOppref(href: string = window.location.href): string | undefined {
  const query = href.split('#')[0].split('?')[1];
  if (!query) return undefined;
  for (const pair of query.split('&')) {
    const eq = pair.indexOf('=');
    if (eq > 0 && pair.slice(0, eq) === 'oppref') {
      const raw = pair.slice(eq + 1);
      try { return decodeURIComponent(raw) || undefined; } catch { return raw || undefined; }
    }
  }
  return undefined;
}
```

**Keep it, only with consent:**

```ts
const KEY = 'cb_openai_click';            // first-party localStorage
const KEEP_MS = 30 * 24 * 3600 * 1000;    // the 30-day click-through window
let pending: string | undefined;          // this page view only, never stored

/** On every page load. */
export function captureOpenAiClick() {
  const oppref = readOppref();
  if (!oppref) return;
  if (hasAdMeasurementConsent()) save(oppref);
  else pending = oppref;                  // kept in memory in case consent is given on this page
}

/** When the visitor turns advertising measurement on. */
export function onAdMeasurementGranted() {
  if (pending) { save(pending); pending = undefined; }
}

/** When the visitor turns it off: forget it, and tell the LMS from your server (§7). */
export function onAdMeasurementWithdrawn() {
  pending = undefined;
  localStorage.removeItem(KEY);
}

function save(oppref: string) {           // the newest ad click replaces an older one
  localStorage.setItem(KEY, JSON.stringify({ oppref, capturedAt: Date.now() }));
}

/** For attribution.openai — only with consent and within 30 days. */
export function openAiReferences(): OpenAiReferences | undefined {
  if (!hasAdMeasurementConsent()) return undefined;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v?.oppref && Date.now() - v.capturedAt <= KEEP_MS) return { oppref: v.oppref };
  } catch { /* nothing stored */ }
  localStorage.removeItem(KEY);
  return undefined;
}
```

- **`obref` is optional.** Without the Pixel there is no browser reference, so leave it out. The LMS sends it only if one is present.
- **`hasOppref`** in a touch is a yes/no flag ("this landing URL had an `oppref`"), with no value attached. It may be sent with or without advertising consent; the LMS uses it for CRM reporting only.
- The landing URL in `firstTouch`/`lastTouch` and in events may still contain `?oppref=…`. The LMS removes every non-`utm_*` parameter before storing. You may also remove it from the address bar after reading it (`history.replaceState`), so it is not copied or shared.
- **Tag every ChatGPT ad URL** with `utm_source=chatgpt&utm_medium=paid&utm_campaign=<name>`, so CRM reports work even without consent.

---

## 6. Funnel events (E7, website server only)

Already live: `POST /website-events` with `X-Tracking-Key`. One batch = one visitor and one session, 1–50 events, at most 64 KB. The batch shape is unchanged:

```ts
export interface WebsiteEventBatch {
  visitorId: string;            // 1–64
  sessionId: string;            // 1–64
  consent: { analytics: boolean; version: string };  // analytics:false → 403, nothing stored
  device?: { type?: 'mobile' | 'tablet' | 'desktop'; os?: string; browser?: string; screen?: string; lang?: string };
  geo?: { country?: string; region?: string; city?: string };
  ipHash?: string;              // never a raw IP
  events: WebsiteEvent[];       // 1–50
}

export interface WebsiteEvent {
  eventId: string;              // unique per event (e.g. crypto.randomUUID()); a repeat is skipped
  type: WebsiteEventType;
  ts: string;                   // ISO 8601; not > 1 day ahead or > 30 days old
  path: string;                 // starts with '/'; query removed (session_start may keep utm_*)
  props?: Record<string, string | number | boolean>;  // ≤ 2 KB
}
```

### 6.1 Event types

Send either name; the LMS stores one. **New in this release** are marked ★.

| Contract name | Stored as | When | Allowed `props` |
|---|---|---|---|
| `session_start` | `session_start` | First event of a session | `landingPage`, `referrer`, `utm_source` … `utm_term`, `gclid`, `fbclid`, ★`hasOppref` (boolean) |
| `page_viewed` | `page_view` | Page load | `title`, `prevPath` |
| ★`contents_viewed` | `content_view` | Course content engaged (syllabus opened, curriculum tab, video) | `contentId`, `contentType`, `course`, `section`, `label` |
| ★`course_cta_clicked` | `cta_click` | Course CTA clicked (Enquire, Download brochure, Book demo) | `label`, `course`, `section`, `target` |
| `form_started` | `form_start` | First interaction with an enquiry form | `formId`, `course` |
| ★`form_validation_failed` | `form_invalid` | Client-side validation stopped a submit | `formId`, `course`, `field` (the field's **name**), `reason` (a code like `invalid_phone`) |
| ★`otp_requested` | `otp_request` | OTP send answered 200 | `formId`, `course` |
| ★`otp_verified` | `otp_verify` | OTP verify answered 200 | `formId`, `course` |
| ★`otp_failed` | `otp_fail` | OTP verify answered 400 | `formId`, `reason` (`wrong_code` / `expired` / `too_many_attempts`), `attempt` |
| `form_submitted` | `form_submit` | Enquiry answered 200/201 | `formId`, `course` |
| ★`form_submission_failed` | `form_error` | Enquiry answered 5xx or the network failed | `formId`, `course`, `status` |
| `whatsapp_clicked` | `whatsapp_click` | WhatsApp button | `label`, `section` |
| `phone_clicked` | `call_click` | Phone link | `label`, `section` |
| (existing) | `click`, `scroll`, `page_leave`, `download`, `web_vitals`, `js_error` | as before | as before |

**Refused (400): recorded by the CRM itself:** `lead_created`, `appointment_scheduled`, `admission_completed`, `payment_received`, `form_abandoned`. Abandonment is worked out by the LMS: a session with a form start and no successful submission within an observation window.

### 6.2 Privacy rules for events

- **Never send what a visitor typed.** No form values, no keystrokes, no partial phone numbers. `field` is a field name (`"phone"`), never its value.
- Keys that look like personal data (`phone`, `email`, `name`, `otp`, `password` …) are removed by the LMS. **`oppref` / `obref` keys are removed too.** Analytics consent does not cover advertising identifiers; they go only in an enquiry's `attribution.openai`, with advertising consent.
- New funnel types keep only the props listed above; anything else is dropped.

### 6.3 Responses, deduplication, limits

- `202 { "accepted": n, "duplicates": d }`. A repeated `eventId` is skipped and counted, so retrying a batch is safe.
- `400 { "error", "index", "accepted", "duplicates" }`. The first bad event is named; the good ones are still stored.
- `401` wrong/missing key, `403` browser call or `analytics:false`, `413` over 64 KB, `429` over 300 batches/minute per key.
- Bots (by browser name) and visitors over 500 events/hour are dropped quietly.
- Retention: 13 months, then removed automatically. Data linked to a lead is kept with the lead. Test-key data: 7 days.

---

## 7. Consent withdrawn (E8, website server only)

```http
POST /website-consent
X-Tracking-Key: <key>
Content-Type: application/json

{ "visitorId": "v_8f2c…", "consent": { "adMeasurement": false, "analytics": true, "version": "2026-12" } }
```

```json
{ "ok": true, "leads": 1, "withdrawn": 1 }
```

For every lead this visitor is linked to, the LMS deletes OpenAI's references, marks advertising consent withdrawn, and does not send any queued or future conversion for them. Granting consent again (`adMeasurement: true`) answers `{ "ok": true, "leads": 0, "withdrawn": 0 }`. It applies to the visitor's next enquiry and does not bring old references back.

Errors: `400` (bad `visitorId`, or `consent.adMeasurement` not a boolean), `401` / `403` as in §6.3, `404` unknown institute.

A visitor **delete request** (`DELETE /website-visitors/:visitorId`, E9) also withdraws advertising measurement for their leads before deleting the visits.

---

## 8. The OTP sequence (E2 → E3 → E4/E5)

```
browser                                LMS
  │ POST /otp/send {phone}               │
  │ ───────────────────────────────────▶ │  WhatsApp code sent
  │ ◀── 200 {data:{requestId, expiresInSec:600, resendAfterSec:30}}
  │   [event otp_requested]              │
  │ POST /otp/verify {requestId, code}   │
  │ ───────────────────────────────────▶ │
  │ ◀── 200 {data:{verified:true, verificationToken, expiresInSec:1800}}
  │   [event otp_verified]  (400 {data:{reason}} → event otp_failed)
  │ POST /course-lead {…, verificationToken, attribution}
  │ ───────────────────────────────────▶ │  proof spent; lead created / re-enquiry
  │ ◀── 201 / 200                        │  (server: lead_created → OpenAI, PR B)
  │   [event form_submitted]             │
```

- `otp/send`: `{ phone, requestId? }`. Send `requestId` on a resend. Errors: `400` bad number, `429` too many (8 per 30 min per phone, 5 new requests per hour), `502` WhatsApp could not deliver.
- `otp/verify`: `{ requestId, code }`. Errors: `400` with `data.reason` `wrong_code` | `expired` | `too_many_attempts` | `not_found`. Limit 15 per 30 min per request.
- The `verificationToken` is valid for 30 minutes and works for **one** successful submit.

---

## 9. Rate limits

| Endpoint | Limit |
|---|---|
| E1 `website-lead` | 10 per minute per IP |
| E4 `course-lead`, E2/E3 | 60 per hour per IP (shared `websiteIp`), plus the OTP limits in §8 |
| E5 `book` | 60 per hour per IP |
| E6 and other reads | 600 per 10 minutes per IP |
| E7/E8/E9 | 300 per minute per tracking key |

---

## 10. Course identifiers

- E4 `course` must be a course **key**: `fde`, or the `key` of a course listed by `GET /courses` (E6). The LMS turns the key into the course name on the lead. Free text from the browser never becomes a lead's course.
- New courses (Java Full Stack with AI, Python Full Stack, MERN, Data Analytics, Data Science, AI & ML, Generative AI, Agentic AI, and future ones) are added by the LMS admin under **Website → Courses**. They become valid keys immediately. Do not hard-code a list on the website; read E6.
- E1 `courseInterest` stays free text (shown to counsellors as is).
- Send the same key as `props.course` in funnel events, so course reports join up.

---

## 11. Examples

### 11.1 ChatGPT ad visitor, consented, course call-back (201)

```json
POST /course-lead
{
  "course": "java_full_stack",
  "name": "Priya Sharma",
  "email": "priya@example.com",
  "phone": "9876512345",
  "degree": "B.Tech",
  "designation": "Student",
  "graduationYear": 2025,
  "verificationToken": "3f9a…from otp/verify…",
  "pageUrl": "https://www.codebegun.com/courses/java-full-stack",
  "adConsent": true,
  "attribution": {
    "consent": { "analytics": true, "adMeasurement": true, "version": "2026-12" },
    "visitorId": "v_8f2c1d", "sessionId": "s_77ab01",
    "firstTouch": {
      "at": "2026-12-10T04:31:00.000Z",
      "landingUrl": "https://www.codebegun.com/courses/java-full-stack?utm_source=chatgpt&utm_medium=paid&utm_campaign=java-dec",
      "referrer": "https://chatgpt.com/",
      "utm_source": "chatgpt", "utm_medium": "paid", "utm_campaign": "java-dec",
      "hasOppref": true
    },
    "lastTouch": {
      "at": "2026-12-10T04:31:00.000Z",
      "landingUrl": "https://www.codebegun.com/courses/java-full-stack?utm_source=chatgpt&utm_medium=paid&utm_campaign=java-dec",
      "referrer": "https://chatgpt.com/",
      "utm_source": "chatgpt", "utm_medium": "paid", "utm_campaign": "java-dec",
      "hasOppref": true
    },
    "openai": { "oppref": "gAAAAAb123" }
  }
}
```
→ `201 { "success": true, "message": "Thank you! We will call you within 24 hours.", "isExisting": false }`

### 11.2 Same visitor, advertising consent declined (201, nothing sent to OpenAI)

Same request, but `"consent": { "analytics": true, "adMeasurement": false, "version": "2026-12" }` and **no `openai`**. The lead is created with channel `chatgpt_ads` for reporting. No reference is stored and no conversion is sent.

### 11.3 Organic ChatGPT referral, general enquiry (201)

```json
POST /website-lead
{
  "name": "Ravi", "phone": "9876500000", "courseInterest": "Data Science",
  "attribution": {
    "consent": { "analytics": true, "adMeasurement": false, "version": "2026-12" },
    "visitorId": "v_11aa22",
    "lastTouch": { "at": "2026-12-10T06:00:00Z", "landingUrl": "https://www.codebegun.com/?utm_source=chatgpt.com", "referrer": "https://chatgpt.com/", "utm_source": "chatgpt.com" }
  }
}
```
→ channel `chatgpt_organic`.

### 11.4 Repeat enquiry (200)

The same phone enquires again from a Google ad → `200 { "success": true, "isExisting": true, … }`. The lead keeps its first touch and channel; `lastTouch` becomes the Google landing. No conversion is sent.

### 11.5 Failures

```json
POST /course-lead  (no verificationToken)
→ 401 { "success": false, "message": "Please verify your mobile number first.", "data": { "reason": "not_verified" } }

POST /course-lead  { "course": "java_full_stack", "email": "not-an-email", … }
→ 400 { "success": false, "message": "Please correct the highlighted fields.", "data": { "fields": { "email": "A valid email is required" } } }

POST /website-events  { …, "events": [{ "type": "lead_created", … }] }
→ 400 { "error": "\"lead_created\" is recorded by the CRM itself — do not send it", "index": 0, "accepted": 0, "duplicates": 0 }
```

### 11.6 Funnel batch (website server → LMS)

```json
POST /website-events
X-Tracking-Key: <key>
{
  "visitorId": "v_8f2c1d", "sessionId": "s_77ab01",
  "consent": { "analytics": true, "version": "2026-12" },
  "device": { "type": "mobile", "os": "Android", "browser": "Chrome" },
  "events": [
    { "eventId": "0b6f…", "type": "session_start", "ts": "2026-12-10T04:31:00Z", "path": "/courses/java-full-stack?utm_source=chatgpt&utm_medium=paid",
      "props": { "referrer": "https://chatgpt.com/", "utm_source": "chatgpt", "utm_medium": "paid", "utm_campaign": "java-dec", "hasOppref": true } },
    { "eventId": "1c7a…", "type": "course_cta_clicked", "ts": "2026-12-10T04:33:10Z", "path": "/courses/java-full-stack", "props": { "label": "Enquire now", "course": "java_full_stack" } },
    { "eventId": "2d8b…", "type": "form_started", "ts": "2026-12-10T04:33:15Z", "path": "/courses/java-full-stack", "props": { "formId": "course", "course": "java_full_stack" } },
    { "eventId": "3e9c…", "type": "otp_requested", "ts": "2026-12-10T04:34:00Z", "path": "/courses/java-full-stack", "props": { "formId": "course" } }
  ]
}
```
→ `202 { "accepted": 4, "duplicates": 0 }`

---

## 12. Testing the integration

1. **Test key:** use the tracking test key for E7–E9 while developing. That data is kept 7 days and never appears in reports.
2. **Enquiry with attribution:** submit each form with the `attribution` object. In the LMS lead, *Lead details* shows the acquisition channel (PR C UI). Until then, ask the LMS team to confirm `attribution.channel` on the lead.
3. **Consent off:** decline advertising, submit, and check in the browser Network tab that the request has `adMeasurement: false` and **no** `openai` block, and that no request goes to `bzr.openai.com`.
4. **Consent on:** accept advertising, open a landing URL such as `/courses/java-full-stack?oppref=gAAAA+b/12=_x-y~z&utm_source=chatgpt&utm_medium=paid`, browse to another page, submit, and check `openai.oppref` is `gAAAA+b/12=_x-y~z` byte for byte (the `+` must not become a space).
5. **Consent given late:** land with `?oppref=…` while advertising is off, turn it on on the same page, submit: `openai.oppref` is sent. Reload with advertising off: nothing is stored.
6. **Repeat enquiry:** submit twice with the same phone; the second answers `200` with `isExisting: true`.
7. **Withdrawal:** withdraw consent on the site; `localStorage` no longer holds `cb_openai_click`, and the website server calls E8 and gets `200 { ok: true }`.
8. **Events:** send each funnel type once with the test key and expect `202` with `accepted` equal to the number sent. Send `lead_created` and expect `400`.
9. **No OpenAI Pixel:** the Network tab shows no request to `bzrcdn.openai.com` or `bzr.openai.com` from the browser, on any page.

The LMS sends `lead_created` to OpenAI in **validation-only mode** first (PR B). Nothing reaches OpenAI's reporting until the owner switches live delivery on.

---

## 13. Open items

- Course keys for the new courses are created by the LMS admin under Website → Courses (§10).
- Resolved (December 2026): the landing-URL parameter is `oppref` (OpenAI help article). Automatic advanced matching does not apply, because the Pixel is not loaded.
