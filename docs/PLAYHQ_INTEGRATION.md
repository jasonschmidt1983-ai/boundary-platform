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
