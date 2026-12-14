# Accommodation room allocations — agreed design, after security release gate

Scope: Boundary ACT only. This is a design specification, not yet a deployed feature. Do not enter real room allocations until the security gate and room-specific tests pass.

## Permissions
- Admin: create, edit, delete accommodation blocks/rooms, set configurable capacity and assign/move people. Require MFA for administrative writes.
- Manager and coach: read all room allocations in their current workspace; no editing. Admin and manager see every actual hotel room number. Coaches see actual numbers only for their own published room.
- Captain, vice-captain, player, support and any other member: only the room(s) to which their own current account is assigned, the actual number of their own published room, and names of people sharing that room. Never expose an unassigned room or a list of other rooms, occupancy counts, or other occupants.
- Unassigned, revoked, anonymous, and other-workspace accounts: no access. No new rights to flights, private itineraries, contacts, or other private records are implied.
- Current membership and database-enforced row policies determine visibility; do not rely on hidden UI.

## Proposed workflow
Create accommodation stay with dates, then rooms with an administrator-defined capacity (single, twin, triple, or larger). Capacity is not hard-coded to two. Admin can assign or move current members, increase/decrease capacity subject to existing occupancy, see vacant spots and unallocated members, and explicitly confirm publication. Reject over-capacity, overlapping room assignments for the same person, duplicate assignments and cross-workspace assignment. Room/occupancy changes must commit atomically with audit metadata. No automatic room matching or assignment based on sensitive characteristics. Use generic room labels separately from optional actual hotel room numbers. Actual numbers are entered by admin, visible to admin and manager for all rooms and to occupants of their own published room, and can be left blank until check-in. Never enter access codes, booking references, medical or payment details. Room assignments and roommates never enter persistent caches, public calendar exports, generic announcements, or notifications. Do not copy real names/room details into CI logs.

## Acceptance tests before release
Admin MFA writes; manager/coach read only; each shared room occupant sees only their own room and roommates; unassigned and revoked accounts see nothing; another workspace cannot read; over-capacity and duplicate writes rollback; capacity reduction below occupancy rejected; simultaneous allocation edits cannot overbook; no draft disclosure before publication; generic notifications; offline/back/idle clears data; audit and retention; accessible labelled controls and spoken room list. Use real Auth-issued synthetic sessions and no-cost local Supabase. This feature follows security hardening, not the other way around. No new hosted resource or production mutation.

Additional acceptance checks: occupant receives only their own number; moving a member removes former number from new server responses; a coach assigned to a published room sees only that room's number; withdrawing publication removes occupant number access; speech includes the number only when returned by the authorised server response.
