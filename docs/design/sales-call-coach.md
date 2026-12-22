# Sales Call Coach: Phase 1 design

Status: DESIGN for owner review. Nothing is built yet.
Date: 22 Dec 2026

## 1. What we want

A counsellor uploads a call recording. A few minutes later the lead page shows:

- **the one thing to practise** from this call,
- **"Say this instead" cards.** Each card has the moment from the call, why it was weak, and the better line to use, written the way our counsellors actually speak.
- **wrong information alerts.** Example: the counsellor quoted a fee or offer that does not match what we actually charge or offer.
- **a checklist** of the call steps CodeBegun expects, each marked done, partly done or missed.

All advice comes from **our own sales playbook**, which the admin writes, not from generic sales advice.

## 2. What exists today (checked 22 Dec 2026)

| | |
|---|---|
| Upload | "Call recording" card on the lead page (LeadDetailV2 and V3) → `POST /api/v1/sales-call-recordings` |
| Code | `server/src/services/salesCallRecordingService.ts`, `controllers/salesCallRecordingController.ts`, `models/SalesCallRecording.ts`, `client/src/components/leads/SalesCallRecordingCard.tsx` |
| Speech to text | OpenAI `whisper-1` with `language=en` **forced** |
| Analysis | `gpt-4o-mini`, one generic prompt that gives 6 scores, 3 tips and key moments. It calls OpenAI directly, not `aiGateway`, so it is **not counted in AI usage or the AI budget** |
| Storage | `uploads/sales-calls/` on the `lms_uploads_data` volume (1.77 GB so far) |
| Usage | 686 calls analysed. **589 in the last 30 days**, from 9 counsellors. Average call is about 2.5 minutes |
| Average score (last 30 days) | Between 30 (Sunil) and 52 (Laxman). Ramanamma uploads the most (256) |

Problems seen in today's real calls:

1. **The tips are generic.** Three different calls on 22 Dec got almost the same 3 tips ("ask more open-ended questions", "stronger closing"). On a "fees are a bit high" call the advice was only "provide value justification". It never says what to say.
2. **Telugu and Hindi are lost.** Forcing English turns Telugu speech into rough English ("Ramani Code Beginning Institute"). The tone and the exact words, which are what coaching needs, are gone before the AI reads the call.
3. **The AI knows nothing about CodeBegun.** It doesn't know our courses, fees, offers, the right answers to objections, or what counsellors must never promise. So it can't tell whether something said was wrong.
4. **Calls can get stuck.** Processing starts in the background straight after upload. If the server restarts mid-way, the call stays in "processing" for good, and nothing retries it.

## 3. Phase 1 scope

### A. Sales Playbook (new admin page)

A page at **CRM → Sales Playbook**, for people with `manage_leads`. There is one playbook per institute, and every save creates a new version.

| Section | What the admin writes | Example |
|---|---|---|
| About us | 3–5 lines the coach can rely on | Institute, location, placement record wording that is allowed |
| Courses | Name, duration, fee, EMI options, who it suits | Java Full Stack, 6 months, ₹X, EMI ₹Y × 6 |
| Current offers | Offer text and valid-until date. Expired offers are ignored automatically | Referral ₹1,500 per friend who joins and pays in full |
| Call steps | An ordered list of what every call should do | 1. Greet, give your name and the reason for the call → 2. Confirm background → 3. Find their goal → 4. Link the course to the goal → 5. Handle concerns → 6. Fix a next step with a date and time |
| Objections | Objection → our recommended answer → what never to say | "Fees are high" → talk about the job outcome and EMI before any discount → never offer a discount on the first ask |
| Never say | Promises we must not make | "100% placement guarantee", "job in 3 months" |
| Tone | Short rules | Use the student's name, speak in the language the student uses, don't talk over them |

**Starter content.** When the playbook is first opened, it comes pre-filled with the call steps above and the objections we see most often. A **"Find common objections in past calls"** button reads the summaries of the last 200 analysed calls and drafts objection rows. The admin edits them before saving, and nothing is used until the admin saves.

### B. Coach analysis v2

The same upload and the same card, with a new analysis behind them.

**1. Speech to text in the spoken language.**
- Stop forcing `language=en`. Let the model detect the language.
- Switch to OpenAI's newer transcription model (`gpt-4o-transcribe`), which handles Indian languages better than `whisper-1`.
- Pass a vocabulary hint built from the playbook (course names, "CodeBegun", city names) so names are spelled right.
- Keep the original-language transcript.
- If a file is over the 25 MB speech-to-text limit, convert it to small mono audio first. *Check during build: is ffmpeg in the server image?* If it isn't, add it.

**2. The coach reads the original transcript together with the playbook and returns JSON:**

```jsonc
{
  "language": "Telugu + English",
  "callType": "first_call | after_demo | fee_discussion | follow_up | other",
  "summary": "3-4 sentences in English",
  "scores": { "opening": 0, "needsDiscovery": 0, "productKnowledge": 0,
              "objectionHandling": 0, "closingAttempt": 0, "professionalism": 0 },
  "qualityScore": 0,
  "topTip": "The ONE thing to practise, one sentence",
  "strengths": [ { "quote": "...", "why": "..." } ],          // up to 2
  "moments": [                                                 // up to 4, the most important first
    { "kind": "objection | missed_question | weak_close | wrong_info | tone | talked_over",
      "leadSaid": "fees konchem ekkuva undi",                  // as spoken, in Roman script
      "agentSaid": "how much can you pay?",
      "why": "Went straight to price, so the fee looks negotiable",
      "betterLine": "Fees chusthe ekkuva anipisthundi, kani…",  // in the counsellor's own language
      "betterLineEnglish": "I understand. Before the fee, let me show what you get…",
      "playbookRef": "Objection: Fees are high" }
  ],
  "playbookSteps": [ { "step": "Fix a next step", "status": "done | partly | missed", "note": "..." } ],
  "wrongInfo": [ { "said": "fee is ₹25,000", "correct": "Java Full Stack is ₹X per playbook" } ],
  "nextCall": "What to say first on the next call with this lead",
  "leadInterest": "high | medium | low | unknown",
  "objectionsRaised": ["fees", "parents"]
}
```

**3. Rules the coach must follow.** These go in the prompt and are checked in code.
- Quote only words that are in the transcript. A quote that cannot be found in the transcript (after loose matching) is dropped.
- A better line may use only facts from the playbook: no fees, offers or promises the playbook does not contain.
- A "wrong info" alert is raised only when the transcript clearly states a fee, offer or promise that contradicts the playbook.
- The transcript doesn't record who is speaking. The coach works out who the counsellor is from context, and the card says "AI may mix up who said what" in small text.
- Calls with almost no speech (under 20 seconds or under 15 words) get a short "not enough was said" note and no score.

**4. Model.**
- Route the call through `aiGateway.aiComplete` so it is counted in AI usage and the institute's AI budget, and falls back to the other provider when one fails.
- Prefer Claude Sonnet, set by a new setting `SALES_COACH_MODEL`.
- gpt-4o-mini is too weak to do grounded, line-by-line coaching in Telugu.

**5. Reliability.**
- A 5-minute job picks up recordings stuck in "uploaded" or "processing" for more than 15 minutes and retries them, up to 3 tries.
- "Out of credits" and "rate limited" errors wait and retry without using up a try, the same rule Outpero call analysis already uses.

### C. Lead page card

The existing `SalesCallRecordingCard` gets a new layout when the analysis is version 2:

1. **Header:** score, call type, language, and **"Practise this: <topTip>"**.
2. **Red box when wrongInfo is non-empty:** "You said ₹25,000. Playbook says ₹X."
3. **"Say this instead" cards.** Each card shows what the lead said, what the counsellor said, why it was weak, and the **better line** in the counsellor's language, with English underneath. Each card has a **Copy** button, a **jump-to** link that plays the audio near that moment (when the transcript has timestamps), and 👍 / 👎 buttons ("useful" / "wrong").
4. **Call steps checklist:** ✔ / ◐ / ✘ against the playbook steps.
5. **What went well:** up to 2 points.
6. **Next call:** the opening line to use.
7. **Transcript:** collapsed, in the original language. A **Translate to English** button translates on demand, which saves cost on every call.

Calls analysed with the old version keep the old layout. A **"Re-coach with playbook"** button (the existing re-analyse route) runs version 2 on an old call.

## 4. Data changes

**New model `SalesPlaybook`**, one per tenant:
- `tenantId`, `version`, `about`
- `courses[{name, duration, fee, emi, suits}]`
- `offers[{text, validUntil}]`
- `steps[{name, detail}]`
- `objections[{objection, answer, avoid}]`
- `neverSay[]`, `tone[]`
- `updatedBy`, `updatedAt`

Every save also keeps a copy of that version (`SalesPlaybookVersion`), so we can see which playbook a call was judged against.

**`SalesCallRecording.analysis`.** Only new fields are added, and the old ones stay, so old calls still display:
- `version: 1 | 2`, `playbookVersion`, `language`, `callType`
- `transcriptOriginal`, `transcriptEnglish` (filled on demand)
- `topTip`, `strengths[]`, `moments[]`, `playbookSteps[]`, `wrongInfo[]`, `nextCall`, `objectionsRaised[]`
- `feedback[{momentIndex, useful: boolean, by, at}]`
- `attempts`, `retryAt`

No migration. Old documents keep `version` empty, which is read as 1.

## 5. API

| Method | Path | Who |
|---|---|---|
| GET / PUT | `/api/v1/sales-playbook` | GET: anyone with lead access. PUT: `manage_leads` |
| POST | `/api/v1/sales-playbook/suggest-objections` | `manage_leads`. Returns a draft and does not save it |
| POST | `/api/v1/sales-call-recordings/:id/feedback` | Lead access. Body: `{momentIndex, useful}` |
| POST | `/api/v1/sales-call-recordings/:id/translate` | Lead access. Fills `transcriptEnglish` once |
| POST | `/api/v1/sales-call-recordings/:id/reanalyze` | Existing route. Runs v2 when the switch is on |

**Switch.** A setting, **Sales coach v2: off / on**, off by default. While it is off, everything works exactly as today.

## 6. Rollout

1. Deploy with the switch off. Admin fills in the playbook.
2. **Side-by-side test:** run v2 on 20 past calls (a mix of Telugu, Hindi and English, all 9 counsellors). The owner and a sales lead read them next to the old results. Points to check:
   - Is the Telugu transcript usable?
   - Are the better lines things our counsellors would actually say?
   - Are any wrong-info alerts false?
3. Fix the prompt, then turn the switch on. New uploads use v2.
4. After 2 weeks, review the 👍/👎 counts and tune the prompt.

## 7. Cost (rough, in ₹)

At today's volume of about 590 calls a month, 2.5 minutes each (about 1,500 minutes):

| Item | ₹ / month |
|---|---|
| Speech to text (`gpt-4o-transcribe`) | ~₹800 |
| Coach (Claude Sonnet, playbook + transcript in, about 1.5k tokens out) | ~₹2,000–2,500 |
| Translate button (only when clicked) | small |
| **Total** | **~₹3,000 / month**, about ₹5 per call |

That is more than the ₹1,500–2,500 I quoted earlier, because the stronger model and the longer playbook prompt cost more per call. Using the cheaper Claude Haiku for the coach brings the total to about ₹1,200 a month, but the coaching would be noticeably weaker. I'd start with Sonnet and measure.

## 8. Not in Phase 1 (Phase 2)

- Marking great calls as **model calls** that the coach compares against
- **Per-counsellor scorecard** and weekly trends, a team view for managers, and a "My calls" page for counsellors
- **Automatic coaching** of Callyzer and Outpero calls without upload. This needs Callyzer moved off the sandbox: no calls have arrived since 7 Dec.
- Speaker separation (who said what) and a talk/listen ratio

## 9. Decisions for the owner

1. **Better-line language.** The options are Telugu written in English letters ("Tenglish", as counsellors type on WhatsApp), Telugu script, or English only. *Suggest: Tenglish, with English underneath.*
2. **Who sees the coaching.** Only the counsellor who made the call and admins, or anyone who can open the lead (as today)? *Suggest: as today, because managers coach from the lead page.*
3. **Model.** Sonnet at about ₹3,000 a month, or Haiku at about ₹1,200 a month. *Suggest: Sonnet.*
4. **Who writes the first playbook.** The owner, a sales lead, or a draft from me built from the 678 past calls for you to correct. *Suggest: I draft it and you correct it.*

## 10. Tests

- Integration:
  - playbook save and versioning
  - v2 analysis with a stubbed AI, where an invented quote is dropped and a fee not in the playbook is never offered
  - an old v1 document still displays
  - the stuck-recording sweep retries, and a credit error doesn't use up a try
  - feedback and translate routes are guarded by lead access (the campaign-limited user case)
- The existing `salesCallPlay.int.test.ts` keeps passing.
- Client: tsc and `eslint --quiet` clean.

Build estimate: about 3–4 days, plus the side-by-side test.
