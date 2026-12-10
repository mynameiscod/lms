# Landing page leads API (apply.codebegun.com)

For the team that runs CodeBegun's Meta ads and landing pages. One call per form submission puts the lead straight into the CodeBegun CRM, where it is assigned to a counsellor automatically.

## Endpoint

```
POST https://platform.codebegun.com/api/v1/public/codebegun/landing-page-leads
Content-Type: application/json
```

No API key or login is needed. CORS allows calls straight from the browser.

## When to call it

Call it **once**, when the visitor clicks the final submit button on the last step, after the consent box is ticked. Don't call it on each step.

## Request body

```json
{
  "page": "apply",
  "name": "Ravi Kumar",
  "phone": "9876543210",
  "year": "2026",
  "branch": "CSE / IT",
  "budget": "₹35,000 to ₹45,000",
  "mode": "Live online",
  "consent": true,
  "honeypot": "",
  "utm_source": "meta",
  "utm_medium": "paid_social",
  "utm_campaign": "<campaign name>",
  "utm_content": "<ad name>",
  "utm_term": "<ad set name>",
  "pageUrl": "https://apply.codebegun.com/?utm_source=...",
  "fbp": "<_fbp cookie>",
  "fbc": "<_fbc cookie>",
  "fbclid": "<fbclid from the URL>",
  "metaEventId": "<same eventID as the Pixel Lead event>"
}
```

| Field | Required | Notes |
|---|---|---|
| `page` | Yes | `"apply"` for apply.codebegun.com. A new landing page uses its own short name (lowercase letters, digits, dashes), and its leads get their own source in the CRM |
| `name` | Yes | Full name |
| `phone` | Yes | 10-digit Indian mobile; `+91` in front is fine |
| `consent` | Yes | `true` |
| `honeypot` | Yes | Send the hidden field's value as it is. A filled honeypot is treated as a bot: you get a normal success reply and nothing is saved |
| `year`, `branch`, `budget`, `mode` | Please send | One of the values below, exactly as on the form |
| `utm_*` | Recommended | Copied from the page URL. Please put UTM tags on every ad |
| `pageUrl` | Recommended | The full page URL |
| `fbp`, `fbc`, `fbclid`, `metaEventId` | Recommended | Used to send the lead back to Meta (Conversions API). Use the same eventID in the Pixel `Lead` event and in `metaEventId` |
| `test` | Optional | `true` = check everything and reply as usual, but save nothing. Use it while building |

### Option values

- **year:** `Before 2025` · `2025` · `2026` · `2027` · `2028 or later`
- **branch:** `CSE / IT` · `MCA / BCA / B.Sc CS` · `ECE` · `EEE` · `Mechanical / Civil` · `Other engineering` · `Non-engineering`
- **budget:** `Up to ₹35,000` · `₹35,000 to ₹45,000` · `Above ₹45,000` · `I need instalment options` · `I'd like to discuss the cost`
- **mode:** `In person in Hyderabad` · `Live online`

Please tell us before changing these labels. A changed label is still saved, but the CRM cannot use it to prioritise the lead until we add it.

## Example

```js
const res = await fetch('https://platform.codebegun.com/api/v1/public/codebegun/landing-page-leads', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload),
});
const data = await res.json(); // { success, message, isExisting }
```

## Responses

Every response is `{ "success": true|false, "message": "..." }`. `message` can be shown to the visitor as it is.

| Status | Meaning | What the page should do |
|---|---|---|
| 201 | New lead created | Show the thank-you screen and fire the Pixel `Lead` event |
| 200 | This number is already in the CRM; its counsellor is notified | Show the thank-you screen |
| 400 | A check failed: `Please enter your name.` · `Enter a valid 10-digit mobile number.` · `Please tick the box to agree to be contacted.` | Show `message`, keep the form open |
| 429 | Too many submissions from one network (60 per 10 minutes) | Show `message` |
| 500 | Server problem | Ask the visitor to try again |

## What happens in the CRM

- The lead is created with source **Apply page** (one source per `page`), in the New Lead stage.
- Answers are saved on the lead: Year of graduation, Highest qualification, Mode, Budget (instalments / discuss the cost) or Budget range (amounts), WhatsApp consent, and the campaign, ad set and ad.
- Priority is set automatically: 2026/2027 with CSE/IT or MCA/BCA/B.Sc CS is Hot; ECE, EEE, Mechanical/Civil or 2025 is Warm; other years or branches are Cold.
- It is assigned to a counsellor by round robin, who is alerted to call.
- The same number again never creates a second lead: the existing lead is marked "Enquired again" and any missing answers are filled in.
