# Platform feedback: Development checkpoint

Feedback is available from the shared header on Discovery, Market Intel, and
Workspace after authentication. The modal does not navigate or reload the page.
The API derives the account from the verified server session, checks active
account access, and validates an optional Events 2.0 conference ID before a
service-only database function stores the report. The database provides
idempotency by `(user_id, request_id)` and limits each account to five reports
per ten minutes and twenty per day. Browser roles have no access to feedback
records, resolution status, or notification state.

## Development notification delivery

After the submission transaction, Next.js `after()` runs the server-only worker
without waiting for delivery in the HTTP response. No new queue or DB grants.
Missing configuration leaves the row at `pending_configuration`. Configuration
alone does not send the backlog. See [transactional email](transactional-email.md).

The worker conditionally updates the existing status and attempt count to claim
one report. A pending lease expires after 90 seconds. Timeouts, transport
failures, 408, 429 and 5xx are retried after 2 then 8 seconds, with a five-second
provider timeout. Other HTTP errors fail immediately. `sent` means the provider
returned an ID, not inbox receipt. `failed` stores only a fixed error code.
No raw error payload, message, URL, credential or recipient belongs in logs.

For an interrupted function, failed send or previously unconfigured submission:

1. In Development SQL Editor, inspect only feedback_id, delivery_status,
   attempts, last_attempt_at and last_error_code from public.platform_feedback_notification.
   Check Resend for prior acceptance. Confirm recipient approval and correct
   the cause before retrying. Do not edit queue rows to force delivery.
2. In a trusted operator environment with the same Development-only server
   variables and SUPABASE_SECRET_KEY, run Node 24:
   `node --experimental-strip-types scripts/retry-feedback.mjs FEEDBACK_UUID`.
   Never put keys in command arguments. This is a single explicitly authorized
   retry, not an unauthenticated HTTP endpoint. Sent rows and live leases are
   skipped. A terminated process can leave a stale row; there is no unattended
   scheduled sweeper. Inspect stale rows during test runs.
3. Retries reuse the same Resend idempotency key. A changed recipient or
   profile can cause a provider conflict; reconcile rather than changing the
   key. Sending stops at 23 hours from submission, inside the provider's
   24-hour window. Reconcile old rows manually against provider records.

## Privacy and account closure

The current Privacy Policy draft refers to feedback and communications, but it
does not specify a retention period for substantive feedback. The owner and
counsel must decide retention, contact-permission wording, recipient disclosure,
and account-closure deletion or anonymization. The feedback table's foreign key
currently prevents hard-deleting an account while attributed reports remain;
there is no completed account-closure workflow. The 90-day website-activity
retention rule does not automatically apply to feedback text. No screenshots,
IP addresses, user agents, passwords, or calendar tokens are collected by this
feature.

No mail setting changes the registration or legal approval gates.
