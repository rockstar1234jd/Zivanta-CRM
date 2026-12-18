package com.zivanta.crm.payment;

import com.zivanta.crm.payment.PaymentDtos.AllocatePaymentRequest;
import com.zivanta.crm.payment.PaymentDtos.PaymentDto;
import com.zivanta.crm.payment.PaymentDtos.RecordPaymentRequest;
import com.zivanta.crm.payment.PaymentDtos.VoidPaymentRequest;
import com.zivanta.crm.security.UserPrincipal;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/payments")
public class PaymentController {

    private final PaymentService paymentService;

    public PaymentController(PaymentService paymentService) {
        this.paymentService = paymentService;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public List<PaymentDto> list(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) UUID clientId,
            @RequestParam(required = false) PaymentStatus status
    ) {
        return paymentService.list(principal.getCompanyId(), clientId, status);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public PaymentDto get(@AuthenticationPrincipal UserPrincipal principal, @PathVariable UUID id) {
        return paymentService.get(principal.getCompanyId(), id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN','ACCOUNTS','SALES')")
    public PaymentDto record(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody RecordPaymentRequest req
    ) {
        return paymentService.record(principal.getCompanyId(), principal.getUserId(), req);
    }

    @PostMapping("/{id}/allocate")
    @PreAuthorize("hasAnyRole('ADMIN','ACCOUNTS')")
    public PaymentDto allocate(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody AllocatePaymentRequest req
    ) {
        return paymentService.allocate(principal.getCompanyId(), principal.getUserId(), id, req);
    }

    @PostMapping("/{id}/void")
    @PreAuthorize("hasAnyRole('ADMIN','ACCOUNTS')")
    public PaymentDto voidPayment(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody VoidPaymentRequest req
    ) {
        return paymentService.voidPayment(principal.getCompanyId(), principal.getUserId(), id, req);
    }
}
