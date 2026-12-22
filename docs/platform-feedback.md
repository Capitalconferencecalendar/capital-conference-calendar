# Platform feedback: Development checkpoint

Feedback is available from the shared header on Discovery, Market Intel, and
Workspace after authentication. The modal does not navigate or reload the page.
The API derives the account from the verified server session, checks active
account access, and validates an optional Events 2.0 conference ID before a
service-only database function stores the report. The database provides
idempotency by `(user_id, request_id)` and limits each account to five reports
per ten minutes and twenty per day. Browser roles have no access to feedback
records, resolution status, or notification state.

## Notification dependency

The repository has Supabase Auth mail for verification and password recovery,
but no approved general-purpose outbound email service or founder recipient
configuration. Each stored feedback report has a protected notification record
with `pending_configuration` status. This preserves feedback but **does not send
an email**. Before early access, approve an existing transactional email sender
or another authorized mail transport, configure a server-only API credential,
verified sender address, and designated founder/support recipients, then add a
small queue consumer with retry/failure reporting. Delivery must occur only
after storage and must not make an otherwise successful submission appear to
fail. Do not put recipient addresses, credentials, or report text in URLs or
application logs.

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

The account/legal migrations and this feedback migration must be reviewed and
applied in order to an isolated Development database before authenticated
end-to-end testing. This checkpoint does not apply any hosted migration, enable
registration, or change Production.
