# Website → Meta tracking and lead routing: what the website needs to change

**For:** the codebegun.com website team (Next.js)
**From:** the LMS / CRM team
**Date:** 1 December 2026
**Status:** LMS side is built (switch stays off until the website ships this). Website side to do.

---

## 1. Why this matters

Since about **15 November 2026**, Meta has received almost no signal from the website:

| Meta dataset 3992396237707645 | 3–14 Nov | 15 Nov onward |
|---|---|---|
| Pixel `Lead` events | 2–36 a day (about 165 total) | **0 every day** |
| `PageView` events | about 1,500 a day | about 10–50 a day |

Four of the five ad sets now spending (about ₹53,000 of ₹71,000 in the last 28 days) optimise for that website `Lead` event. Since 15 November they have run with **no conversion signal**, so Meta cannot tell which ads bring enquiries.

The live site has two causes:

1. **The pixel waits for advertising consent, and that consent only lasts 30 minutes.** Consent is kept in `sessionStorage` (`cb:rp:measurement-consent:v2`) and expires after 30 minutes. When none is stored, nothing fires. Most visitors never give it.
2. **Course enquiries go to RevenuePilot (`revenuepilot.codebegun.com`), not the LMS.** That happens while `NEXT_PUBLIC_REVENUEPILOT_ENABLED` is on, which is the default. Counsellors work leads in the LMS CRM, and the LMS is what reports each lead's stages back to Meta.

**Decision (owner, 1 Dec 2026): the LMS owns website leads.**

---

## 2. Changes, in priority order

### Change 1: send every enquiry form to the LMS

Set `NEXT_PUBLIC_REVENUEPILOT_ENABLED=false`, or remove the RevenuePilot routing, so each form posts to the LMS:

| Form | Endpoint (`https://platform.codebegun.com/api/v1/public/...`) |
|---|---|
| Course callback (with WhatsApp OTP) | `POST codebegun/otp/send`, `POST codebegun/otp/verify`, then `POST codebegun/course-lead` |
| Contact / simple enquiry | `POST codebegun/website-lead` |
| Book a demo | `POST demo/codebegun/book` |

These endpoints already exist and are live. Their fields and responses are unchanged, apart from the extra fields in Change 3.

### Change 2: make the consent choice last, and ask clearly

- Keep the visitor's choice for **180 days**, in `localStorage` or a first-party cookie, not 30 minutes in `sessionStorage`.
- Show the banner on the first visit, with **Accept** and **Reject** given equal weight. A visitor must be able to change their choice later (a footer link is enough).
- On **Accept**: load the pixel and fire `PageView` straight away, then on every page change.
- On **Reject**, or with no choice yet: do not load the pixel.
- Keep the existing `fbq('consent', 'grant' | 'revoke')` call when the choice changes.

Check the banner wording and the privacy policy page with the owner. That's a business decision, not a technical one.

### Change 3: send Meta data with every form submit

Add these fields to the JSON body of **every** call in Change 1 (the final submit call only, not the OTP calls):

| Field | Value | When |
|---|---|---|
| `adConsent` | `true` or `false`: the visitor's current advertising choice | Always |
| `fbp` | Value of the `_fbp` cookie, e.g. `fb.1.1764000000000.1234567890` | When the cookie exists |
| `fbc` | Value of the `_fbc` cookie, e.g. `fb.1.1764000000000.IwAR...` | When the cookie exists |
| `fbclid` | The `fbclid` from the visitor's landing URL (see below) | When there was one |
| `leadEventId` | A new random id for this submit, e.g. `lead_` + `crypto.randomUUID()` (the older name `metaEventId` is still read) | Always |
| `pageUrl` | `window.location.href` of the page the form is on | Always (course-lead and book already send it) |

**Keeping `fbclid`:** visitors from a Meta ad land on a URL with `?fbclid=...`, then often browse before enquiring. On the first page load, if the URL has `fbclid`, save it with the time it was captured, and send it with any form submitted in the next 7 days. The pixel stores this as the `_fbc` cookie when consent is given. Sending `fbclid` covers visitors who enquire before the pixel has loaded.

The LMS reads the visitor's IP address and browser from the request itself. **Do not hash anything**: the LMS hashes phone and email before anything reaches Meta.

Example `course-lead` body:

```json
{
  "course": "java_full_stack",
  "name": "Priya Sharma",
  "email": "priya@example.com",
  "phone": "9876512345",
  "degree": "B.Tech",
  "designation": "Student",
  "graduationYear": 2025,
  "verificationToken": "…from otp/verify…",
  "pageUrl": "https://www.codebegun.com/courses/java-full-stack?utm_source=facebook",
  "utm_source": "facebook", "utm_medium": "paid", "utm_campaign": "leads-ap-ts",
  "adConsent": true,
  "fbp": "fb.1.1764000000000.1234567890",
  "fbc": "fb.1.1764000000000.IwAR_abc123",
  "fbclid": "IwAR_abc123",
  "leadEventId": "lead_6f1c2a9e-4b7d-4c1e-9a55-2f0f3c7e8d11"
}
```

### Change 4: fire the pixel `Lead` with the same event id

After the LMS answers **201 or 200** (a new lead or a repeat enquiry), and only if the visitor accepted advertising:

```js
fbq('track', 'Lead', { content_name: courseName }, { eventID: leadEventId });
```

Use the same `leadEventId` you sent in Change 3. The LMS sends its own server-side `Lead` with that id, so Meta counts **one** lead, not two. If the website also sends a server-side `Lead` (Conversions API), use the same id as its `event_id` with `event_name: "Lead"`. The server copy still arrives when an ad blocker stops the browser copy.

Don't fire `Lead` when the request fails (4xx/5xx) or for the OTP steps.

---

## 3. What the LMS does with it (already built)

- It stores `fbp`, `fbc`, IP, browser, page and consent on the lead.
- New lead: if the visitor gave consent, it sends Meta a server-side `Lead` event with `event_id = leadEventId`, plus hashed phone and email.
- As counsellors move the lead (Contacting, Connected, Qualified Lead, Demo, Seat Reserved, Enrolled, Lost), it sends each stage once, matched by the same browser IDs. The marketing team can then optimise website campaigns on a real stage such as "Qualified Lead" or "Demo".
- Visitors who rejected advertising cookies are not sent (an admin setting on the LMS **Meta sync** page).
- Forms without these fields keep working exactly as before. Nothing breaks if the website ships before or after the LMS switch is turned on.

---

## 4. How to test before going live

1. **Consent:** in a fresh browser, accept advertising, close the tab and come back the next day. The pixel should still fire without asking again. Check with Meta Pixel Helper (a Chrome extension).
2. **Fields:** submit each form and check in the browser Network tab that the request body has `adConsent`, `fbp`, `fbc`/`fbclid`, `leadEventId` and `pageUrl`.
3. **Deduplication:** the LMS team switches the **Meta sync** page to *Test* mode and gives you the test event code. Submit a form. Events Manager → dataset → **Test events** should show one `Lead` received from both Browser and Server, marked *Deduplicated*.
4. **Routing:** the enquiry appears in the LMS Leads screen within a few seconds, with source *website*.
5. **Rejected consent:** with advertising rejected, the form still submits, no pixel loads, and the LMS lead shows no Meta event sent.

Tell the LMS team when this is live. They will then turn on *Also send website leads* on the Meta sync page.

## 5. Questions

Ask the LMS / CRM team about the endpoints and what the LMS stores. Ask the owner about banner wording and the privacy policy.
