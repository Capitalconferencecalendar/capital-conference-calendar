# Calendar link engagement (Development)

Only account-owned Schedule, List, and Filtered View feeds receive first-party
links. The anonymous `/api/ics` feed does not. An opaque link identifies the
originating subscription, approved conference, and destination. It contains no
account ID, email, or calendar retrieval token. The link ID is reused on later
feed retrievals and after List or Filter Set renaming.

The redirect resolves the **current** approved Events 2.0 record. CCC profile
links go to Discovery; official-site links use only the current event website
after URL validation. No registration link is generated. Revoking or deleting
the originating subscription makes both link types return 404, even in a
previously downloaded calendar. The link registry and engagement history remain
for attribution; deleting the CCC account removes its linked records.

Successful redirects generate one raw request record and update one daily
aggregate. `likely_human` is a heuristic for browser-like navigation, **not**
proof that the subscription owner clicked. Other requests are
`automated_or_unknown`. No IP address, user-agent, referrer, email, or device
fingerprint is stored by this feature. Tracking failures do not block a valid
redirect. The existing Vercel calendar-token request-log issue remains separate.

Raw requests are deleted after 90 days and daily aggregates after 12 months by
the `ccc-calendar-link-retention` Supabase Cron job at 03:15 UTC each day. The
job and its last successful run must be verified in hosted Development before
early-access use. The small registry itself is retained to preserve stable link
IDs and historical feed attribution; unique `(feed type, feed ID, event ID,
destination)` keys prevent duplicate rows on calendar refresh.

Before early access, update the user-facing privacy disclosure to explain that
calendar links redirect through CCC, requests are attributed to the originating
subscription/account rather than necessarily its owner, automated requests may
be counted separately, and the 90-day/12-month retention periods. Review the
wording with the business owner before publishing it.
