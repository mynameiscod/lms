# College Data

A store of college students' contact details, kept apart from CRM leads, for WhatsApp updates:
batch updates, new course launches, festival wishes. Each college is its own folder.

## Owner decisions (2026-12-09)

- Where lists come from varies (TPOs, events, lists given to us), so the safety limits are **on by default and strict**.
- Contacts are **not leads**. Replies never create a lead or start the bot. A person can click **Convert to lead**.
- **WhatsApp only.** No email, no SMS.
- Access is by role permissions the owner assigns: `view_college_data`, `manage_college_data`,
  `send_college_messages`, `export_college_data`. Tenant admins have all four.

## What is stored

- **College** (`datacolleges`): name, city, state, university, type, placement officer's name, phone and email, notes.
- **Contact** (`collegecontacts`): name, phone, email, college, branch, passout year, tags.
  - One contact per phone number per institute (matched on the last 10 digits). If the same number arrives again, the record is filled in, not duplicated, and the new source is added to its source list.
  - Each source is kept: where it came from ("got data from"), which upload, and when.
  - Opted out: date and reason (replied STOP, or marked by staff).
  - Lead link once converted.
  - **Contact history** (`touches`, last 50): WhatsApp sent (template, campaign, delivery status), replied, call, visit, note, converted to lead. The newest one is copied to `lastContact*` for the list and filters.
- **Upload** (`collegeimports`): method (Excel/CSV, paste, JSON, API), source, college, file name, counts (added, updated, duplicates in file, rejected), first 500 rejected rows with the reason, who and when. An upload can be **undone**: contacts it created are removed, unless they have since been messaged, converted or edited.
- **Settings and API keys** (`collegedataconfigs`): daily send limit, quiet days between messages to the same person, first-batch size, API keys (stored hashed).
- **WhatsApp send** (`collegecampaigns`): template and values, purpose, who (filter), schedule, first-batch size, progress. Each send also writes a normal WhatsApp broadcast row, so it appears in the Templates "Sent" history and its delivery report.

## Adding data

1. **Excel / CSV**: the file is read on the server (`xlsx`), and the columns are shown for matching.
2. **Paste**: copied straight from Excel or Google Sheets (tab-separated; commas also work).
3. **JSON**: an array of objects.
4. **API**: `POST /api/v1/public/college-data/contacts` with the header `X-Api-Key`. Body: `{ "college": "…", "source": "…", "contacts": [{ "name", "phone", "email", "branch", "passoutYear", "tags" }] }`, at most 1000 per call. Unknown colleges are created.

All four use the same column matching and the same import code. Phone numbers are cleaned (spaces, +91 and leading 0 removed), and need 10 digits. Passout year must be 1990–2040.

## Sending (WhatsApp)

- Pick an approved template, fill its values (`{name}` is replaced by the first name), and pick who: colleges, passout years, branches, sources, tags, uploads, and "not contacted in N days" or "never contacted".
- Opted-out contacts are always left out. So is anyone messaged in the last **quiet days** (default 7).
- **First batch**: by default the first 100 go out, then the send pauses so you can check delivered, read and blocked before sending the rest.
- **Daily limit** (default 1000 college messages per day for the institute). The rest carries on the next day automatically.
- **Schedule** for a date and time (IST), or send now. Pause, resume or cancel at any time.
- Purpose is update / wishes / hiring. Replies go to the WhatsApp inbox only (no bot, no lead).
- Expected cost is shown before sending (marketing template about ₹0.80–0.90 per message; Meta's current rate may differ).
- A reply of **STOP** (or "unsubscribe") opts the person out automatically.

## Last time we connected

Every contact shows its newest history entry ("12 days ago · WhatsApp · Diwali wishes · Read"). The full history is in the contact panel. Delivery status comes from the WhatsApp delivery log, and a reply from the WhatsApp inbox. If the person is also a lead, the lead's last contact date is shown too. Staff can log a call, visit or note by hand.

## Reports

Per college: contacts, opted out, messaged, read, replied, converted to lead, and later joined (a student with the same phone).

## Access

| Permission | Allows |
|---|---|
| view_college_data | See colleges, contacts, history and reports |
| manage_college_data | Add or edit colleges and contacts, import, undo an upload, log contact, convert to lead, settings, API keys |
| send_college_messages | Create, schedule, pause and cancel WhatsApp sends |
| export_college_data | Download contacts as CSV (every export is recorded) |

Menu: CRM & Growth → College Data. API module: `leads`.
