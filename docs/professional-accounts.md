# Professional accounts (Development)

## Launch conditions

Registration is fail-closed until `CCC_LEGAL_APPROVED=true` and
`CCC_REGISTRATION_ENABLED=true` are explicitly set, in addition to
`CCC_TERMS_URL`, `CCC_TERMS_VERSION`, `CCC_TERMS_APPROVED_SHA256`,
`CCC_PRIVACY_URL`, `CCC_PRIVACY_VERSION`, and
`CCC_PRIVACY_APPROVED_SHA256`. The URL paths must be `/legal/terms` and
`/legal/privacy` on the configured `NEXT_PUBLIC_CALENDAR_ORIGIN` HTTPS origin.
Only Version `1.0` is bundled in this checkpoint. The SHA-256 values must match
the exact reviewed document bytes. Leave both release switches unset while the
bundled files are drafts. Setting URLs or versions alone never opens signup.
Legal approval may permit existing users to accept documents while registration
remains closed; registration has its own founder-controlled switch.
Do not use the existing information disclaimer as a substitute. Confirm email
verification is enabled in Supabase Auth before opening registration. A signup
that receives an immediate authenticated session is refused by the application.

The existing Airtable access-request records remain untouched. While legal
documents are unavailable, the existing request form stays visible. When all
four values are set, the landing-page invitation links to account creation.
Remove or change the legacy beta-code entry separately when launch messaging
is approved; it is not an account authorization mechanism.

Existing users are backfilled with `legacy_access = true` to avoid inventing
legal acceptance or interrupting their workspace. When approved documents are
available, the Account page asks them to accept. New users require a server-
completed registration record and email verification before workspace access.
The latest legal versions and timestamps are stored in `account_access`;
append-only `account_legal_acceptances` rows preserve each version and exact
SHA-256 document reference. Timestamps come from the database clock. Clients
have no insert or update permission on either table.

Leave the release switches unset in hosted Development until the documents
and version identifiers are approved. Existing verified users keep their
Schedules, Lists, Saved Filter Sets, subscriptions, and activity history.
They can sign in, complete missing professional profile fields on the dedicated
Account page, and accept the approved documents there when available.
Acceptance replaces legacy access without recreating workspace data. A
suspended account remains suspended.

## Hosted Development migration sequence

1. Confirm the target is Development project `knljnlsxsejlnfrfecbe` and that
   migrations through `20261222000000` are present. Check whether the account
   migration is already applied before executing SQL.
2. Review and apply `20261223000000_open_professional_accounts.sql` followed by
   `20261224000000_account_legal_acceptance_history.sql` to
   Development only. It backfills existing Auth users as legacy accounts,
   extends profiles, creates protected legal/status records, and gates
   workspace and token-feed access. It does not delete user or activity data.
3. Verify migration history and run `07_open_accounts.test.sql` in an isolated
   transaction. Keep registration disabled during this step.
4. Confirm Supabase Auth email confirmation and the tester gate. Deploy the
   reviewed branch to `ccc-development` only after database and build checks.
5. Replace draft metadata with approved effective dates, obtain attorney and
   founder approval, and configure the legal values and release switches only
   afterward. Recompute hashes whenever document bytes change. Then run
   the complete hosted signup and acceptance checks before opening registration.

## Hosted validation checklist

- Confirm a direct Supabase Auth signup without a server-completed CCC
  registration record cannot access protected pages, APIs, or workspace rows.
  Confirm signed-out and unallowlisted requests are denied. A direct Auth
  identity alone must not grant CCC access.
- Verify email confirmation, server-side professional-field and LinkedIn
  rules, and that incomplete signup cannot gain workspace access.
- Verify profile editing, password recovery, cross-account isolation, legal
  versions and database-generated acceptance timestamps.
- Suspend and reinstate a disposable account. Test existing sessions, RLS
  reads/writes, Schedule/List/Filtered View feeds, and calendar links. Confirm
  retained workspace data and stable subscription URLs after reinstatement.
- Verify the signed-in silver initials monogram on working pages and the
  dedicated Account page. The current local tester reports incomplete account
  setup before the hosted migration, so this visual check remains open.

## Outstanding tooling and release checks

Targeted ESLint on the account files produced no output after more than a
minute and was stopped. TypeScript, focused registration tests, a production-
style webpack build, and rolled-back PostgreSQL account tests passed. Diagnose
the ESLint stall separately; it is not evidence of a code failure.

The Account page offers newer approved versions when the stored version differs,
but changing the configured versions does not automatically block an already
active account until it accepts them. Define and verify a legal-version upgrade
enforcement process before a document revision is launched.

## Founder suspension and reinstatement

Use the Development Supabase SQL Editor with a privileged operator account.
Confirm the target user and project before running either statement. Do not
put these operations in a public client or use a user-supplied ID without
checking the email. The status trigger records the transition time.

```sql
select u.id, u.email, a.status
from auth.users u join public.account_access a on a.user_id = u.id
where lower(u.email) = lower('USER_EMAIL_HERE');
```

```sql
update public.account_access a set status = 'suspended'
from auth.users u
where a.user_id = u.id and lower(u.email) = lower('USER_EMAIL_HERE')
returning a.user_id, a.status, a.status_changed_at;
```

Use `status = 'active'` in the same statement to reinstate. A suspension blocks
RLS-protected workspace reads/writes, authenticated pages and APIs, Schedule,
List, and Filtered View calendar retrieval, and calendar-event tracking links.
The account's records and subscription URLs are retained. Previously
downloaded calendar entries cannot be remotely erased.

## Review before hosted deployment

Apply `20261223000000_open_professional_accounts.sql` only to Development
after schema review. Verify the Development project's email-confirmation
setting and tester gate before hosted validation. A fail-closed Development
deployment may proceed without approved legal documents; keep all four legal
variables unset and do not claim registration is open. Complete end-to-end
signup only after the approved documents and versions are configured. Never
copy Development secrets to the client or Production. The existing calendar-
token access-log issue remains a separate early-access release blocker.
