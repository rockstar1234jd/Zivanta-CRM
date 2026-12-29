package com.zivanta.crm.quotation;

import com.zivanta.crm.common.PageResponse;
import com.zivanta.crm.quotation.QuotationDtos.QuotationDraftRequest;
import com.zivanta.crm.quotation.QuotationDtos.QuotationDto;
import com.zivanta.crm.quotation.QuotationDtos.QuotationUpdateRequest;
import com.zivanta.crm.quotation.QuotationDtos.RejectQuotationRequest;
import com.zivanta.crm.security.UserPrincipal;
import jakarta.validation.Valid;
import org.springframework.http.ContentDisposition;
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
@RequestMapping("/api/v1/quotations")
public class QuotationController {

    private final QuotationService quotationService;
    private final QuotationPdfService pdfService;

    public QuotationController(QuotationService quotationService, QuotationPdfService pdfService) {
        this.quotationService = quotationService;
        this.pdfService = pdfService;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public PageResponse<QuotationDto> list(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) QuotationStatus status,
            @RequestParam(required = false) UUID clientId,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        return quotationService.list(principal.getCompanyId(), status, clientId, search, page, size);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public QuotationDto get(@AuthenticationPrincipal UserPrincipal principal, @PathVariable UUID id) {
        return quotationService.get(principal.getCompanyId(), id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN','SALES')")
    public QuotationDto createDraft(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody QuotationDraftRequest request
    ) {
        return quotationService.createDraft(principal.getCompanyId(), principal.getUserId(), request);
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','SALES')")
    public QuotationDto updateDraft(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody QuotationUpdateRequest request
    ) {
        return quotationService.updateDraft(principal.getCompanyId(), principal.getUserId(), id, request);
    }

    @PostMapping("/{id}/issue")
    @PreAuthorize("hasAnyRole('ADMIN','SALES')")
    public QuotationDto issue(@AuthenticationPrincipal UserPrincipal principal, @PathVariable UUID id) {
        return quotationService.issue(principal.getCompanyId(), principal.getUserId(), id);
    }

    @PostMapping("/{id}/accept")
    @PreAuthorize("hasAnyRole('ADMIN','SALES')")
    public QuotationDto accept(@AuthenticationPrincipal UserPrincipal principal, @PathVariable UUID id) {
        return quotationService.accept(principal.getCompanyId(), principal.getUserId(), id);
    }

    @PostMapping("/{id}/reject")
    @PreAuthorize("hasAnyRole('ADMIN','SALES')")
    public QuotationDto reject(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @RequestBody(required = false) RejectQuotationRequest request
    ) {
        return quotationService.reject(principal.getCompanyId(), principal.getUserId(), id,
                request != null ? request.reason() : null);
    }

    @PostMapping("/{id}/revise")
    @PreAuthorize("hasAnyRole('ADMIN','SALES')")
    public QuotationDto revise(@AuthenticationPrincipal UserPrincipal principal, @PathVariable UUID id) {
        return quotationService.revise(principal.getCompanyId(), principal.getUserId(), id);
    }

    @GetMapping(value = "/{id}/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public ResponseEntity<byte[]> pdf(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @RequestParam(defaultValue = "true") boolean includeSignatory
    ) {
        QuotationDto q = quotationService.get(principal.getCompanyId(), id);
        byte[] bytes = pdfService.renderPdf(principal.getCompanyId(), id, includeSignatory);
        String safeName = (q.quoteNumber() != null ? q.quoteNumber() : "DRAFT-" + id.toString().substring(0, 8))
                .replaceAll("[^a-zA-Z0-9._-]", "_") + ".pdf";
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline().filename(safeName).build().toString())
                .body(bytes);
    }
}
