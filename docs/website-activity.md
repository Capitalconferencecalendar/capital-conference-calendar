# Account-associated website activity (Development)

This stream records a small allowlist of signed-in product actions. A server
session supplies the account ID; the browser never supplies one. No passwords,
tokens, IP addresses, user agents, or search phrases are stored. Search and
filter events report only that a search occurred or a broad filter category.
An official-site event records the CCC account that initiated the link, not
confirmation that the external website loaded.

Raw events expire after 90 days. Daily per-account/action/category counts
expire after 12 months. A daily Supabase Cron job prunes both; the account's
last activity and last sign-in timestamps remain until account deletion.
Removing the account cascades its raw and daily activity. The job's first
successful hosted run must be verified before early access.

Navigation is deduplicated in five-minute buckets, search/filter use in
one-minute buckets, and detail/link openings in 30-second buckets. Database
mutations are emitted only after a successful write and are not deduplicated
across distinct writes. These are usage signals, not a complete audit log.
Analytics failures cannot block core actions, but a failed client request may
leave a gap in activity history.

Calendar retrieval and calendar link engagement remain in their existing
subscription-specific infrastructure, not in this website stream. The
user-facing privacy disclosure must cover account-associated product usage,
the broad search/filter categories, the distinction between link request and
external-site visit, and both retention periods before early access.
