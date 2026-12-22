# Proposed legal documents: Development review

The supplied Terms and Privacy drafts are copied without substantive edits to
`legal/drafts/terms-v1.0.md` and `legal/drafts/privacy-v1.0.md`. They are not
approved for Production or binding acceptance. `/legal/terms` and
`/legal/privacy` display draft status, proposed Version 1.0, and an effective
date still to be established. The separate `/legal` conference disclaimer is
retained. `CCC_LOCAL_LEGAL_PREVIEW=true` permits only those two routes on
localhost for signed-out visual review; hosted tester gating is unchanged.

## Release and acceptance

The server requires `CCC_LEGAL_APPROVED=true`, matching approved document
SHA-256 hashes, Version `1.0`, and HTTPS legal URLs on
`NEXT_PUBLIC_CALENDAR_ORIGIN` before returning legal acceptance configuration.
`CCC_REGISTRATION_ENABLED=true` is separately required for new registration.
Neither switch is set by these changes. The existing login and recovery remain
available. After approval, the draft status/effective-date metadata must be
replaced and the approved hashes updated before either switch is configured.

The account migration must be applied to Development in order: `20261223`, then
`20261224`. The second migration adds append-only acceptance history with exact
document checksums and server timestamps. Existing account and workspace rows
are not deleted. Existing users can accept approved documents on Account;
historical rows remain after later version acceptance. Do not treat a draft
review as legal acceptance. No hosted migration is applied in this checkpoint.

## Privacy draft versus implementation

| Topic | Repository finding / pre-release check |
| --- | --- |
| Account activity | `website_activity` records the requested account-associated actions, broad search/filter categories, and current last activity/sign-in. It does not store unrestricted search text. |
| Calendar retrieval | Feed activity and daily counters are associated with subscription/account; retrieval is not proof of a human view or successful synchronization. |
| Calendar links | Opaque redirects attribute requests to the originating subscription/account, not necessarily the clicker. No IP, user agent, or referrer is stored in this feature. |
| Retention | Migrations define 90-day raw and 12-month daily retention for website and calendar-link events. Hosted Cron execution and last successful run still require confirmation. Feed retrieval registry/counters have separate retention; the draft does not promise they expire on the 90-day schedule. |
| Browser storage | Supabase SSR uses auth cookies. Discovery/Market preferences and saved feed UI use local storage; the Outlook handoff uses session storage for a feed URL. The policy describes these categories but should be reviewed for required consent controls before release. |
| Other analytics | No Microsoft Clarity or comparable third-party browser analytics integration was found in the repository. Hosting-level injection/integrations were not verified. |
| Hosting logs | Vercel token-bearing calendar request paths remain an unresolved early-access security issue. Provider log retention/access and Supabase Auth log retention were not independently verified here. |
| Closure/deletion | Contact requests and account suspension exist; no self-service account closure/deletion or completed operator closure workflow was found. The draft's closure promise needs an operational process before release. |
| Subscription revocation | Feed revocation blocks future retrieval but cannot erase entries already downloaded by external calendars, matching the draft. |
| Providers | Supabase, Vercel, Airtable, external calendar services, and official event sites process relevant data. Actual provider agreements and transfer disclosures require owner/legal review. |
| Marketing | The public weekly-briefing form currently reports success entirely in client state without persisting a subscription; no unsubscribe workflow was found. This conflicts with its existing on-page confirmation and needs separate correction before marketing use. Legal acknowledgment is not marketing consent. |
| Platform feedback | The isolated feedback implementation stores free-text reports, account ID, section, optional approved conference ID, contact permission, and internal status. The Privacy draft mentions feedback and communications, but counsel should confirm the purpose, recipients, retention period, deletion/closure handling, and whether contacting a user about feedback requires distinct consent wording. No email delivery is configured yet; reports remain durable in a protected notification queue. |
| Feedback retention and closure | No feedback retention period or account-closure disposition has been approved. The feedback table deliberately prevents hard deletion of an account while attributed reports remain; define a reviewed anonymization/deletion process before offering account closure. Do not silently apply the 90-day activity-retention rule to substantive feedback. |

Attorney review must address the draft text, effective date, privacy-rights
handling, any applicable nonessential-analytics consent controls, and provider
disclosures. This audit is an implementation comparison, not legal advice.
