# Uploaded Sales Call Recordings MCP

This source is the existing LMS SalesCallRecording collection, distinct from Callyzer and Outpero. The date filter uses **upload time** (inclusive IST dates, maximum 90 days), and counselor denotes recordedBy, not present lead owner. A current authorized non-archived lead and same-tenant counselor are required. No call initiation, transcription, reanalysis, backfill job, or new recording upload is performed; historical saved rows are already queryable.

## Release and scope

Review and pass all CI checks before deployment. Backup managed MCP state and previous image/container using the existing production release runbook. Upgrade just the gateway with the reviewed exact source. Then use:
```sh
python3 scripts/mcp-production.py scope-plan --email codebegun@gmail.com --domains sales_recordings
python3 scripts/mcp-production.py scope-apply --plan-id <reviewed-plan-id>
```
Scope preview validates the current shared LMS uploads volume; scope apply mounts only its sales-calls subdirectory read-only in the isolated gateway, with no LMS signing secret, upload write access, unrelated files, or provider API credentials. The DB role adds find on SalesCallRecording only. No old OAuth access/refresh token is expanded. Reconnect Production MCP and consent explicitly to the new scope.

The host installer fails closed if the active LMS does not use the reviewed shared volume or its directory changed. Do not relax these checks or change file permissions globally to force audio access. Roll back scope before rolling back the image; use the existing scope and upgrade journals and procedures.

## Verify with the authorized ChatGPT connector

1. List tools and check for codebegun_sales_recordings, codebegun_sales_recording_transcript, codebegun_sales_recording_analysis, codebegun_sales_recording_health and codebegun_sales_recording_audio.
2. List Bhavani U by exact full counselor name, startDate 2026-12-01, endDate 2026-12-22, limit 50; page using nextCursor until null. Compare against the 54 existing upload rows observed in the production read-only audit; count differences may reflect current authorization and subsequent uploads.
3. Check each row's transcript flags, retrieve individual transcripts with their returned recordId, page using nextOffset, and check health via the health tool. No paid processing.
4. Audio retrieval returns the complete supported recording only up to 8 MiB. Larger/unsupported files can still have a readable storage health result and saved transcript. Files must match the existing canonical upload path and declared size; shared paths, hardlinks and symlinks are rejected. Never expose raw storage paths or signed URLs.
5. Record counts, authorization denials and health outcomes without copying private transcripts or credentials into logs or PRs. Check existing LMS health and anonymous denial.
