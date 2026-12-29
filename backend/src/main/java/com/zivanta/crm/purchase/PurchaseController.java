package com.zivanta.crm.purchase;

import com.zivanta.crm.purchase.PurchaseDtos.PurchaseBillDownload;
import com.zivanta.crm.purchase.PurchaseDtos.PurchaseCreateRequest;
import com.zivanta.crm.purchase.PurchaseDtos.PurchaseDto;
import com.zivanta.crm.purchase.PurchaseDtos.PurchaseListResponse;
import com.zivanta.crm.purchase.PurchaseDtos.PurchaseUpdateRequest;
import com.zivanta.crm.security.UserPrincipal;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/purchases")
public class PurchaseController {

    private final PurchaseService purchaseService;

    public PurchaseController(PurchaseService purchaseService) {
        this.purchaseService = purchaseService;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN','ACCOUNTS','OPERATIONS','SALES')")
    public PurchaseListResponse list(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) PurchaseBillType billType,
            @RequestParam(required = false) PurchasePaymentStatus paymentStatus,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) String search
    ) {
        return purchaseService.list(principal.getCompanyId(), billType, paymentStatus, from, to, search);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','ACCOUNTS','OPERATIONS','SALES')")
    public PurchaseDto get(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id
    ) {
        return purchaseService.get(principal.getCompanyId(), id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN','ACCOUNTS','OPERATIONS')")
    public PurchaseDto create(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody PurchaseCreateRequest request
    ) {
        return purchaseService.create(principal.getCompanyId(), principal.getUserId(), request);
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','ACCOUNTS','OPERATIONS')")
    public PurchaseDto update(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody PurchaseUpdateRequest request
    ) {
        return purchaseService.update(principal.getCompanyId(), principal.getUserId(), id, request);
    }

    @PostMapping(value = "/{id}/bill", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('ADMIN','ACCOUNTS','OPERATIONS')")
    public PurchaseDto uploadBill(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @RequestParam("file") MultipartFile file
    ) {
        return purchaseService.uploadBill(principal.getCompanyId(), principal.getUserId(), id, file);
    }

    @GetMapping("/{id}/bill")
    @PreAuthorize("hasAnyRole('ADMIN','ACCOUNTS','OPERATIONS','SALES')")
    public ResponseEntity<byte[]> viewBill(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id
    ) {
        PurchaseBillDownload bill = purchaseService.loadBill(principal.getCompanyId(), id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(bill.mimeType()))
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline().filename(bill.fileName()).build().toString())
                .body(bill.data());
    }

    @GetMapping(value = "/export.csv", produces = "text/csv")
    @PreAuthorize("hasAnyRole('ADMIN','ACCOUNTS','OPERATIONS','SALES')")
    public ResponseEntity<byte[]> exportCsv(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) PurchaseBillType billType,
            @RequestParam(required = false) PurchasePaymentStatus paymentStatus,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) String search
    ) {
        String csv = purchaseService.exportCsv(principal.getCompanyId(), billType, paymentStatus, from, to, search);
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename("zivanta-purchases.csv").build().toString())
                .body(csv.getBytes(StandardCharsets.UTF_8));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyRole('ADMIN','ACCOUNTS')")
    public void delete(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id
    ) {
        purchaseService.delete(principal.getCompanyId(), principal.getUserId(), id);
    }
}
