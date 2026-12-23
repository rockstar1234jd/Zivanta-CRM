# Zivanta CRM User Manual

Zivanta CRM manages Zivanta Technical Solution and Services workflows from enquiry quotation through field service completion, billing, and INR payment settlement — including offline usage.

## 1. Roles
- **ADMIN**: Full workspace administration, company settings, user management, quotations, operations, and billing.
- **SALES**: Client directory, quotations, conversion to Work Orders, Customer POs, and provisional payment logging.
- **OPERATIONS**: Work Order execution, site/lab scheduling, rescheduling, photo/document attachments, and completion checklist verification.
- **ACCOUNTS**: Customer PO tracking, invoice drafts, official invoice finalization, payment allocation, and voiding.

## 2. End-to-End 11-Stage Sales & Delivery Lifecycle
1. **Stage 1 — New Lead / Add Client (`/Leads & Follow-ups`)**:
   - Capture incoming enquiries offline or online from `Direct`, `Existing Client`, `JustDial`, `IndiaMART`, `Meta Ads`, `Google Ads`, `WhatsApp`, `Email`, or `Referral`.
2. **Stage 2 — Contacted (`/Leads & Follow-ups`)**:
   - Initiate WhatsApp (`wa.me`) or Gmail (`mailto:`) outreach or log phone calls; outreach automatically appends to the lead's timeline and moves `NEW_LEAD` → `CONTACTED`.
3. **Stage 3 — Meeting / Discussion (`/Leads & Follow-ups`)**:
   - Schedule a date/time/location meeting (`MEETING_SCHEDULED`) and promote the enquiry directly into a Client record (`Promote to Client`).
4. **Stage 4 — Proposal / Quotation Sent (`/Quotations`)**:
   - Create a draft quotation offline or online. Choose tax mode (`INTRA_STATE` CGST+SGST, `INTER_STATE` IGST, `EXEMPT`, or `NON_GST` for 0% Bill of Supply), preview a **Draft Quotation PDF** (`DRAFT` watermark), and while online click **Issue Official Quote** (`ZTSS/{FY}/{seq}`).
5. **Stage 5 — Follow-up / Negotiation (`/Leads & Follow-ups` & `/11-Stage Pipeline`)**:
   - Track price/terms negotiations, schedule next follow-up reminders, and record vendor revisions if needed.
6. **Stage 6 — Order Status (Won / Closed Lost)**:
   - Record **Accept** (`SENT` → `ACCEPTED`) on won proposals, or mark **Closed Lost** (`CLOSED_LOST`) on unsuccessful deals — entering a mandatory lost reason for management analytics.
7. **Stage 7 — PO / Confirmation Awaited**:
   - Track verbally confirmed deals awaiting formal Customer PO, then convert won quotations 1:1 into Work Orders (`ZTSS/WO/{FY}/{seq}`) and attach signed Customer POs.
8. **Stage 8 — Work / Delivery Schedule (`/Schedule`)**:
   - Plan Site Visit, Lab Slot (`WORK`), or Delivery schedules. Rescheduling a planned slot requires entering a reason and increments the reschedule counter.
9. **Stage 9 — Work Completion (`/Work Orders`)**:
   - Record partial or full completed quantities and attach job evidence (up to 15 MB, queued offline if needed). Full completion (`COMPLETED`) requires 100% quantities and every checklist box checked.
10. **Stage 10 — Billing (`/Billing & Payments`)**:
    - Prepare either a **GST Tax Invoice** or a **NON-GST Bill of Supply** (`0%` tax mode). While online, click **Finalize & Issue** to assign `ZTSS/INV/{FY}/{seq}` and lock an immutable snapshot.
11. **Stage 11 — Payment Status (`/Billing & Payments`)**:
    - Record **Advance**, **Partial**, or **Complete** payments in INR (`UPI`, `NEFT_RTGS`, `BANK_TRANSFER`, `CHEQUE`, `CASH`) and allocate them cleanly to issued invoices without over-allocation.

## 3. Integrations, Customer Database CSV & Complete Reports
- **Integrations (`/Integrations`, `ADMIN`)**: Enable and copy authenticated webhook URLs (`X-Webhook-Token`) for **WhatsApp**, **Gmail**, **JustDial**, **IndiaMART**, **Meta Ads**, and **Google Ads**. Test or regenerate tokens anytime.
- **Customer Database CSV (`/Integrations`)**: Download the full Customer Database CSV, or bulk-import Clients and Leads via CSV upload.
- **Complete Report (`/Complete Report`)**: Filter by date range to review funnel conversion by source, closed-lost reasons, GST vs. NON-GST revenue, payment settlement totals, and download the full lifecycle report CSV.

## 3. Working Offline & Resolving Conflicts
- **Offline Trusted Mode**: Creating clients, editing quotation drafts, updating Work Orders, scheduling visits, recording completions, drafting invoices, logging provisional payments, and queuing attachments all work offline in local IndexedDB.
- **Online-Only Guardrails**: Issuing official quotation numbers, accepting quotations, finalizing invoices, and allocating advances require an active online connection.
- **Sync Centre**: Inspect queued outbox operations, queued attachments, last synced timestamp, or resolve two-sided version conflicts by choosing Server Version or Merged Local changes.
- **Before Signing Out**: Always sync queued operations before signing out with local cache clearing to prevent losing unpushed offline edits.
