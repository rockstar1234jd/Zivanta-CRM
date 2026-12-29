package com.zivanta.crm.billing;

import com.zivanta.crm.billing.BillingDtos.CreateInvoiceDraftRequest;
import com.zivanta.crm.billing.BillingDtos.InvoiceDto;
import com.zivanta.crm.billing.BillingDtos.UpdateInvoiceDraftRequest;
import com.zivanta.crm.billing.BillingDtos.VoidInvoiceRequest;
import com.zivanta.crm.common.PageResponse;
import com.zivanta.crm.security.UserPrincipal;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/invoices")
public class BillingController {

    private final BillingService billingService;
    private final InvoicePdfService pdfService;

    public BillingController(BillingService billingService, InvoicePdfService pdfService) {
        this.billingService = billingService;
        this.pdfService = pdfService;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public PageResponse<InvoiceDto> list(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) InvoiceStatus status,
            @RequestParam(required = false) UUID clientId,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        return billingService.list(principal.getCompanyId(), status, clientId, search, page, size);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public InvoiceDto get(@AuthenticationPrincipal UserPrincipal principal, @PathVariable UUID id) {
        return billingService.get(principal.getCompanyId(), id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN','ACCOUNTS','SALES')")
    public InvoiceDto createDraft(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody CreateInvoiceDraftRequest req
    ) {
        return billingService.createDraft(principal.getCompanyId(), principal.getUserId(), req);
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','ACCOUNTS')")
    public InvoiceDto updateDraft(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateInvoiceDraftRequest req
    ) {
        return billingService.updateDraft(principal.getCompanyId(), principal.getUserId(), id, req);
    }

    @PostMapping("/{id}/finalize")
    @PreAuthorize("hasAnyRole('ADMIN','ACCOUNTS')")
    public InvoiceDto finalizeInvoice(@AuthenticationPrincipal UserPrincipal principal, @PathVariable UUID id) {
        return billingService.finalizeInvoice(principal.getCompanyId(), principal.getUserId(), id);
    }

    @PostMapping("/{id}/void")
    @PreAuthorize("hasAnyRole('ADMIN','ACCOUNTS')")
    public InvoiceDto voidInvoice(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody VoidInvoiceRequest req
    ) {
        return billingService.voidInvoice(principal.getCompanyId(), principal.getUserId(), id, req);
    }

    @GetMapping("/{id}/pdf")
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public ResponseEntity<byte[]> pdf(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @RequestParam(defaultValue = "true") boolean includeSignatory
    ) {
        InvoiceDto inv = billingService.get(principal.getCompanyId(), id);
        byte[] bytes = pdfService.renderPdf(principal.getCompanyId(), id, includeSignatory);
        String filename = (inv.invoiceNumber() != null ? inv.invoiceNumber().replace('/', '_') : "INV_DRAFT_" + id.toString().substring(0, 8)) + ".pdf";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + filename + "\"")
                .contentType(MediaType.APPLICATION_PDF)
                .body(bytes);
    }
}
