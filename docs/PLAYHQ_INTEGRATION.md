# ACT PlayHQ integration proof of concept

Source: https://www.playhq.com/cricket-australia/org/new-south-wales/national-cricket-inclusion-championships-summer-202627/ncic-blind-and-low-vision-mixed/88e25a20

## Status
Public page retrieval failed via the available web tool and direct network request (DNS unavailable). No actual fixture or score was retrieved. PlayHQ documents an official public API requiring an integration client key; automated public website retrieval and reuse permissions remain unverified. Do not implement hidden endpoint access, bypass login or anti-bot controls. No background poller is enabled.

## Branch implementation
Manager-only, manually reviewed TSV import on the Matches page. It accepts verified competition data or an authorised export arranged in the shown columns, filters to ACT, validates the 2027 NCIC date window, stages new matches and verified final results, and writes only checked records via existing authenticated fixture access. Existing date/time/venue changes and possible duplicate opponents are flagged for manual review. No existing records are deleted; no notifications are sent. Existing notes are retained when a verified final result is appended. Results appear in the match notes, not a structured live scoreboard. Match URLs are optional, validated HTTPS PlayHQ game links; verify exact real link format before expanding. No database schema changes. No automated fetching, tournament creation, live scores or automatic run-sheet adjustment yet. Duplicate detection is conservative and rechecked per write; there is no DB uniqueness guarantee against simultaneous importers. Import is sequential and may partially succeed; the UI reports how many saved.

## Verification
Run node --test tests/playhq.test.js and npm run build. Use a disposable ACT staging workspace and separate manager/player accounts before production. Check a repeated import, simultaneous managers, changed fixtures, result amendments, screen reader announcements and mobile layout. Historical and live source fixtures must be compared against published official data once access is available. Do not deploy from the branch.

## Next step
Confirm permitted access with PlayHQ/Cricket Australia (one integration credential held server-side is acceptable if managers need none). Verify actual grade fixture, match identifier, result and visibility fields. Then design a source-ID mapping, pending change review, structured score storage and authorised scheduled refresh.

## Retrieval investigation (13 December 2026)
- Public competition URL, robots.txt and terms could not be opened using web retrieval. Local container could not resolve the host; no evidence of a PlayHQ-side block from those attempts.
- Added one-off GitHub Actions connectivity probe with a transparent user agent. It checks robots.txt, stops if unavailable/disallowed, then makes at most one competition GET; it does not follow redirects, log raw content, use private endpoints, or poll. An allowed robots path alone does not grant reuse rights.
- PlayHQ's official public API requires x-api-key and x-phq-tenant (ca), but not private bearer authentication. Ask Cricket ACT/association to request one Boundary integration client key, not credentials for managers. Public URL short ID 88e25a20 is not a verified API grade UUID. Official workflow: organisation -> season -> grade -> fixture -> public game summary. https://support.playhq.com/hc/en-us/articles/23949453276572-How-To-Use-PlayHQ-API-s
- PlayCricket public website exposes fixtures and full scorecards; exact NCIC grade page still unlocated. https://playcricket-support.zendesk.com/hc/en-us/articles/28289167489180-New-Viewing-fixtures-ladders-results-on-PlayCricket
- Association administrators can export regular-grade future fixtures as CSV (excludes past rounds and finals, and may not cover tournament grade types). https://support.playhq.com/hc/en-us/articles/23896821612060-How-to-download-a-grade-s-fixture-in-real-time
- No changes to manual matches, production, or database. No automated importer is enabled until a verified and permitted source is available.
