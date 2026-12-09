# Website forms API: Internship, Campus2Career, Academic Projects

For the website team. Three forms on www.codebegun.com send their details to the CodeBegun LMS, where the team sees them in **Website Requests** (one tab per form) and calls the student.

| Form on the website | Page | API |
|---|---|---|
| Start your internship | `/internship-program` | `POST /internship-applications` |
| Request a callback (Campus2Career) | `/campus2career/<course>` | `POST /campus2career-enquiries` |
| Tell us about your project | `/academic-projects` | `POST /project-enquiries` |

- **Base URL:** `https://platform.codebegun.com/api/v1/public/codebegun`
- **Format:** JSON body, header `Content-Type: application/json`. No login or API key.
- **Allowed sites:** `https://codebegun.com` and `https://www.codebegun.com` (CORS).
- **Every response:** `{ "success": true|false, "message": "...", "data": { ... } }`. The `message` is written for the visitor; you can show it as it is.

These work the same way as the existing "Join our team" (`/job-applications`) and "Hire from us" (`/hiring-requests`) APIs, which do not change.

---

## 1. Internship: `POST /internship-applications`

| Field | Required | Rules |
|---|---|---|
| `name` | yes | Full name, 2–100 characters |
| `phone` | yes | 10-digit Indian mobile, starting 6–9. `+91`, `91`, `0` and spaces are accepted: send what the visitor typed |
| `email` | yes | A valid email, up to 150 characters |
| `college` | yes | 2–150 characters |
| `course` | yes | The course picked in the dropdown, up to 100 characters (send its label, e.g. `"Java Full Stack"`) |
| `yearOfStudy` | yes | The year picked, up to 40 characters (e.g. `"3rd year"`) |
| `mode` | yes | `"online"` or `"offline"`. The radio's label also works (`"Online (recorded) · ₹3,999"`) |
| `pageUrl` | no | The page address, up to 500 characters |
| `website` | no | Hidden anti-spam field: keep it in the form, hidden and empty (see below) |

```json
{
  "name": "Ravi Kumar",
  "phone": "9876543210",
  "email": "ravi@example.com",
  "college": "JNTU Hyderabad",
  "course": "Java Full Stack",
  "yearOfStudy": "3rd year",
  "mode": "online",
  "pageUrl": "https://www.codebegun.com/internship-program",
  "website": ""
}
```

## 2. Campus2Career: `POST /campus2career-enquiries`

| Field | Required | Rules |
|---|---|---|
| `name` | yes | Full name, 2–100 characters |
| `phone` | yes | 10-digit Indian mobile (same as above) |
| `email` | yes | A valid email |
| `college` | yes | 2–150 characters |
| `yearOfStudy` | yes | Up to 40 characters |
| `course` | yes | The course picked, up to 100 characters. The dropdown label is fine: `"Agentic AI · ₹9,999"` |
| `pageUrl` | no | The course page address, so the team sees which course page it came from |
| `website` | no | Hidden anti-spam field |

```json
{
  "name": "Sita Devi",
  "phone": "+91 98765 43211",
  "email": "sita@example.com",
  "college": "CBIT",
  "yearOfStudy": "2nd year",
  "course": "Agentic AI · ₹9,999",
  "pageUrl": "https://www.codebegun.com/campus2career/agentic-ai",
  "website": ""
}
```

## 3. Academic Projects: `POST /project-enquiries`

| Field | Required | Rules |
|---|---|---|
| `name` | yes | Full name, 2–100 characters |
| `phone` | yes | 10-digit Indian mobile (same as above) |
| `degree` | yes | The degree picked, up to 60 characters (e.g. `"B.Tech"`) |
| `domain` | yes | The domain picked, up to 80 characters (e.g. `"Machine Learning"`) |
| `college` | no | Up to 150 characters |
| `projectIdea` | no | "Your project idea", up to 3000 characters |
| `pageUrl` | no | The page address |
| `website` | no | Hidden anti-spam field |

```json
{
  "name": "Arjun Rao",
  "phone": "9876543212",
  "degree": "B.Tech",
  "domain": "Machine Learning",
  "college": "VNR VJIET",
  "projectIdea": "Crop disease detection from leaf images",
  "pageUrl": "https://www.codebegun.com/academic-projects",
  "website": ""
}
```

**This form opens WhatsApp today.** Keep that if you like: call this API first (so the team has the enquiry even if the visitor never presses Send in WhatsApp), then open WhatsApp.

---

## Responses (all three)

**Saved — `201`:**
```json
{ "success": true, "message": "Thanks! We received your details.", "data": { "id": "6b19…" } }
```
Show a thank-you message. Clear the form.

**Something is wrong in the form — `400`:** each problem field is listed with a message for the visitor. Show each message under its field.
```json
{
  "success": false, "message": "Please check the form.", "code": "validation_error",
  "data": { "fields": { "phone": "Enter a valid 10-digit mobile number.", "mode": "Choose online or offline." } }
}
```

| Status | `code` | Meaning | What to show |
|---|---|---|---|
| 201 | — | Saved | Thank-you message |
| 400 | `validation_error` | One or more fields are missing or wrong (`data.fields`) | The message under each field |
| 429 | `rate_limited` | Too many tries from this network (the `Retry-After` header says how many seconds) | The `message` ("Please try again in a few minutes.") |
| 404 | `not_found` | The address is wrong (check the base URL) | A general error |
| 500 | `server_error` | Our side failed | "Something went wrong. Please call us on +91 63010 99587." |

## Good to know

- **Pressing the button twice is safe.** The same form with the same details within 10 minutes is saved once; the second call returns the same `id`.
- **Limit:** 20 tries an hour from one network address, for each form. It is higher than "Join our team" (5) because students at one college often share one network.
- **Anti-spam field:** add a hidden input named `website` to each form (hidden with CSS, `tabindex="-1"`, `autocomplete="off"`) and send its value. People never fill it; bots do. When it has text, the API answers `201` but saves nothing.
- **Testing without creating entries:** add `"test": true` to the body. Every check runs and the response is the same, but nothing is saved and nobody gets an alert: `"data": { "id": "test", "test": true }`. Remove it before going live.
- **Extra fields** you send are ignored.
- **What happens after a submission:** the entry appears in the LMS under Website Requests → Internship / Campus2Career / Academic Projects, and the team gets an email and an LMS alert.

## Quick test from a terminal

```bash
curl -s -X POST https://platform.codebegun.com/api/v1/public/codebegun/internship-applications \
  -H "Content-Type: application/json" \
  -d '{"name":"Test Student","phone":"9876543210","email":"test@example.com","college":"Test College","course":"Java Full Stack","yearOfStudy":"3rd year","mode":"online","test":true}'
```
Expected: `{"success":true,"message":"Thanks! We received your details.","data":{"id":"test","test":true}}`
