# Staff tasks and quarterly reviews, 10 December 2026

Stephen confirmed the Staurus Foods address as **52 Awolowo Road, Ikoyi, Lagos, Nigeria**, a three-month review of closed/inactive records, and the ability to delegate work to colleagues. The buyer notice draft now records that decision.

## Behaviour

- The private **Tasks and reviews** tab lists task owners, due dates, status and quarterly recurrence, with filters for assigned-to-me, open tasks and search. Counts and filters explicitly cover loaded records; older pages are loaded separately.
- Admin can create tasks and assign or reassign them to an existing active Editor or Admin. Assignment does not invite colleagues, grant access or change roles. Inactive accounts and Viewers are not eligible assignees. The initial eligible owner is determined from the live staff directory, not from invented people.
- An assignee can record progress and completion. Another Editor cannot act on that task. Admin retains oversight, reassignment and cancellation. Current role and assignment are checked by the database on every change.
- Tasks can be general reviews or linked from a buyer application, supplier application, buyer enquiry or supplier profile. Task due dates are independent of existing pipeline follow-up dates.
- Completing a quarterly task records the completion time and note, returns the recurring task to Open and sets the next due date three calendar months after the completion date. This is not a three-month automatic deletion rule. A one-off completed/cancelled task is closed.
- Original creation requests, assignment/progress changes, staff actor and versions are preserved in immutable history. Exact creation retries reuse the request reference; stale updates fail. Browser retry identity survives only while the current form remains open.
- No email, external reminder or colleague notification is sent. Staff use the private desk to see their work. Viewer access remains read-only; task ownership does not narrow or expand the existing shared staff visibility of commercial records.

## First operational review

The guarded commissioning workflow creates one real recurring task: **Review closed and inactive buyer and supplier applications**, assigned initially to Stephen's existing Admin account, due **10 March 2027**. It records the instruction to assess continuing need, record outcomes and delegate where appropriate. It does not mark any review as already performed. A stable request reference prevents duplicates on reruns.

Synthetic commissioning tasks and temporary role changes are rolled back before this one authorised operational task is created. A permission or rehearsal failure aborts the whole migration. The existing backup and protected preview route is reused without new paid infrastructure. Public supplier registration and the disabled buyer capture setting are checked separately.

## Validation and release position

Source tests cover Admin-only assignment, active-assignee validation, other-Editor denial, Viewer/disabled/anonymous restrictions, idempotence, stale versions, reassignment, quarterly completion, safe display, logout and atomic commissioning rollback. CI adds real PostgreSQL/PostgREST task flows, mobile/desktop Chromium and encrypted restore of 24 populated/supported tables including task history.

Source `406a3a2ca6078c781fa25c04d61417f84cd73804` passed full CI. Commissioning run 48608138455 applied the task migration and created the real quarterly review task. Its preview job stopped before upload because the deployer allowlist omitted `tasks.js`. The allowlist is corrected and the deployment test now derives application filenames from the actual builder, so a new screen cannot silently be missed by both a hard-coded fixture and the deployer. The separate preview-only workflow deployed the correction without rerunning database commissioning. Source `79d0fc3458ef4c57660374cb225f54f189aa06a5` passed [full CI 48609379868](https://github.com/bienosie/staurus-foods/actions/runs/48609379868) and [static checks 48609379796](https://github.com/bienosie/staurus-foods/actions/runs/48609379796). [Preview run 48609380387](https://github.com/bienosie/staurus-foods/actions/runs/48609380387) passed authenticated HTTP access, anonymous denial, security headers and exact-byte checks at 17:55 UTC.

The [new protected Trading desk](https://preview.staurusfoods.com/crm-79d0fc3458ef4c57660374cb225f54f189aa06a5/) includes Tasks and reviews. The actual quarterly review task is `52e28e22-3ad2-42a7-aef5-b835b1dcdfa6`, open and initially due 10 March 2027. The prior previews remain available. [Structured evidence](evidence/staff-task-delegation-2026-12-10.json) distinguishes the live task, rolled-back synthetic checks, initial stopped upload and successful correction.

The fresh pre-migration encrypted archive was 549,893 bytes, checksum-verified after upload. The current source passed 79 Node tests, 74 CRM Python tests, 42 site/PHP tests, real task HTTP integration, browser checks and encrypted restore of 24 disposable tables. The owner did not repeat a local restore or signed-in task walkthrough in this increment. Incremental service cost is USD 0. Public buyer notice publication, form activation and the signed-in hosted buyer walkthrough remain separate work.
