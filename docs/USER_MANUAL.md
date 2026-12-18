# Zivanta CRM User Manual

Zivanta CRM manages Zivanta Technical Solution and Services workflows from enquiry quotation through field service completion, billing, and INR payment settlement — including offline usage.

## 1. Roles
- **ADMIN**: Full workspace administration, company settings, user management, quotations, operations, and billing.
- **SALES**: Client directory, quotations, conversion to Work Orders, Customer POs, and provisional payment logging.
- **OPERATIONS**: Work Order execution, site/lab scheduling, rescheduling, photo/document attachments, and completion checklist verification.
- **ACCOUNTS**: Customer PO tracking, invoice drafts, official invoice finalization, payment allocation, and voiding.

## 2. End-to-End 6-Stage Delivery Lifecycle
1. **Stage 1 — Quotation Draft (`/Quotations`)**:
   - Create a draft quotation offline or online. Choose tax mode (`INTRA_STATE` CGST+SGST, `INTER_STATE` IGST, or `EXEMPT`), add calibration/service items, discount, and site visit charges.
   - Preview or download a **Draft Quotation PDF** (`DRAFT` watermark) at any time, even offline.
2. **Stage 2 — Quote Sent**:
   - While online, click **Issue Official Quote** to assign an official financial-year number (`ZTSS/{FY}/{seq}`) and freeze the snapshot.
3. **Stage 3 — Accepted / Order Open**:
   - Once the customer confirms, click **Accept** (`SENT` → `ACCEPTED`), then click **Convert to Work Order** (`ZTSS/WO/{FY}/{seq}`).
   - On **Work Orders**, record Customer PO numbers and attach signed PO PDFs or site photos (up to 15 MB; queued safely offline if signal drops).
4. **Stage 4 — Scheduled / In Progress (`/Schedule`)**:
   - Create Site Visit, Lab Slot (`WORK`), or Delivery schedules. Rescheduling a planned slot requires entering a reason and increments the reschedule counter.
5. **Stage 5 — Completed / To Bill (`/Work Orders`)**:
   - Record partial or full completed quantities against Work Order line items. Full completion (`COMPLETED`) requires 100% quantities and every checklist box checked.
6. **Stage 6 — Billed / Payments (`/Billing`)**:
   - Prepare a **Proposed Tax Invoice** draft from the Work Order. While online, click **Finalize & Issue** to assign `ZTSS/INV/{FY}/{seq}` and lock an immutable snapshot.
   - Record advance or final payments (`UPI`, `NEFT_RTGS`, `BANK_TRANSFER`, `CHEQUE`, `CASH`). Allocate unallocated advances to issued invoices; over-allocation is prevented automatically.

## 3. Working Offline & Resolving Conflicts
- **Offline Trusted Mode**: Creating clients, editing quotation drafts, updating Work Orders, scheduling visits, recording completions, drafting invoices, logging provisional payments, and queuing attachments all work offline in local IndexedDB.
- **Online-Only Guardrails**: Issuing official quotation numbers, accepting quotations, finalizing invoices, and allocating advances require an active online connection.
- **Sync Centre**: Inspect queued outbox operations, queued attachments, last synced timestamp, or resolve two-sided version conflicts by choosing Server Version or Merged Local changes.
- **Before Signing Out**: Always sync queued operations before signing out with local cache clearing to prevent losing unpushed offline edits.
