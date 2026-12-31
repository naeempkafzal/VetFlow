# VetFlow client UAT and sign-off

**Purpose:** verify the deployed build against clinic-approved test data before any production records are entered. Do not use real patient/owner data in staging. Test payment actions with non-settling test entries only.

## Test record

| Field | Value |
|---|---|
| Client / clinic |  |
| Environment and URL |  |
| Release / commit |  |
| Configured `AUTH_MODE` |  |
| Browser / device |  |
| Tester |  |
| Test date and timezone |  |

For each row mark exactly one: **Pass [ ]  Fail [ ]  Blocked [ ]**. Record a test record ID or short evidence, not personal data.

## UAT cases

| # | Workflow and steps | Expected result | Result / evidence |
|---|---|---|---|
| 1 | **Individual login/session (`required`):** use a designated test operator account; try one incorrect password, then the correct credentials; refresh, use browser Back/Forward, and sign out. | Wrong credentials give a generic failure; valid login creates a session; identity/role label is shown; refresh retains the session; logout rejects the old cookie; cookie is Secure, HttpOnly and SameSite=Lax on HTTPS. No password or token appears in the UI or URL. Pass [ ] Fail [ ] Blocked [ ] |  |
| 2 | **Authentication mode/tradeoff:** confirm deployed `AUTH_MODE`. In `required`, verify anonymous `/api/records` is rejected. In `optional`, verify it is reachable without login and stop if that exposure was not explicitly approved. In `token`, test only the shared pilot credential and record that operators are not individually distinguishable. | Observed behavior matches the server configuration. `optional` is anonymous API access, not privacy-preserving optional sign-in. Pass [ ] Fail [ ] Blocked [ ] |  |
| 3 | **Role label limitations:** sign in with test accounts carrying different role labels and confirm the shown label. Do not use live-sensitive data for this comparison. | Labels are stored/displayed only; access is currently the same for all authenticated roles. Client does not infer that billing, read-only or other role permissions are enforced. Pass [ ] Fail [ ] Blocked [ ] |  |
| 4 | **Owner and animal records:** create an owner, add two animals, edit one record, search by name, open visit history. | Owner/animal links and edits persist after refresh; search returns the intended record; required-field errors are clear. Pass [ ] Fail [ ] Blocked [ ] |  |
| 5 | **Appointments:** book a normal appointment and a home visit; create an overlapping appointment; use the conflict warning and only proceed if authorized. | Dates, durations and modes display correctly; conflict is warned; save/cancel behavior is clear. Pass [ ] Fail [ ] Blocked [ ] |  |
| 6 | **Vaccinations:** record a vaccine using a protocol and verify next-due date; inspect due/overdue status. | Vaccine, administered date, administrator and due date persist and display as expected. Confirm medical schedule with clinic policy; software output is not clinical advice. Pass [ ] Fail [ ] Blocked [ ] |  |
| 7 | **Billing:** create an invoice with multiple lines; record a partial payment, then a second payment in the test ledger; print/share receipt; void only if policy permits. | Totals, balance and status reconcile; duplicate payment is not created; receipt carries only configured clinic identity/payment details. Pass [ ] Fail [ ] Blocked [ ] |  |
| 8 | **Inventory:** create a test item; link it to an invoice line with a conversion factor; verify stock deduction once; attempt an over-deduction. | Quantity conversion is correct; repeated save does not double-deduct; insufficient stock is rejected or visibly handled. Pass [ ] Fail [ ] Blocked [ ] |  |
| 9 | **Outbreaks:** add a staging-only outbreak record, filter by status/locality/date, preview advisory text. | Record and filters behave correctly; advisory is labelled as informational and is not represented as verified public-health data. Pass [ ] Fail [ ] Blocked [ ] |  |
| 10 | **Analytics:** compare a selected month’s billed, collected and outstanding amounts against the test ledger; export CSV. | Totals match the documented ledger rules; date range and CSV are usable. Pass [ ] Fail [ ] Blocked [ ] |  |
| 11 | **Language / responsive / errors:** inspect English and Urdu/RTL pages on desktop and mobile; submit invalid form data; test a failed network request. | Navigation, labels, loading/error/empty states are understandable; no false success message; no clipped essential controls. Pass [ ] Fail [ ] Blocked [ ] |  |
| 12 | **Backup / recovery evidence:** review the latest successful backup timestamp, checksum, storage access policy, and most recent restore-drill evidence. | Client/operator knows the recovery point and restoration owner; no production restore is performed as part of UAT. Pass [ ] Fail [ ] Blocked [ ] |  |

Do not intentionally exhaust login attempts on the live deployment. The automated integration suite checks the HTTP 429/`Retry-After` throttle in an isolated database. For an approved staging-only check, confirm lockout duration and recovery procedure before testing.

## Defects and exclusions

| ID | Description / impact | Severity | Owner | Due date | Retest result |
|---|---|---|---|---|---|
|  |  |  |  |  |  |

## Acceptance

- [ ] All critical workflows passed, or remaining failures are explicitly accepted below.
- [ ] Clinic name, payment/contact details, operator access and production origin have been checked.
- [ ] Clinical wording and local operating policy have been reviewed by the clinic's responsible veterinarian.
- [ ] Backup schedule, restore owner, and proposed/approved RPO/RTO have been reviewed.
- [ ] Authentication mode and its tradeoff are explicitly accepted: `required` accounts recommended; `optional` permits anonymous data access; `token` shares one credential.
- [ ] The client understands roles are labels only; route-level role permissions, MFA, UI account administration, and per-operator audit events are not implemented.
- [ ] Account reset/disable process and responsible operator are known, if account mode is selected.

**Decision:** [ ] Accept for controlled launch  [ ] Accept with listed conditions  [ ] Reject / retest required

**Conditions / exclusions:**

| Signatory | Name and title | Signature | Date |
|---|---|---|---|
| Client representative |  |  |  |
| VetFlow release lead |  |  |  |

A signature records acceptance of this tested build and listed scope only; it is not a warranty of clinical outcomes or an authorization to import unverified production data.
