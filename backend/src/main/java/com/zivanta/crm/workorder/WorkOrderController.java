package com.zivanta.crm.workorder;

import com.zivanta.crm.common.PageResponse;
import com.zivanta.crm.security.UserPrincipal;
import com.zivanta.crm.workorder.WorkOrderDtos.ConvertQuotationRequest;
import com.zivanta.crm.workorder.WorkOrderDtos.CreatePurchaseOrderRequest;
import com.zivanta.crm.workorder.WorkOrderDtos.PurchaseOrderDto;
import com.zivanta.crm.workorder.WorkOrderDtos.UpdateWorkOrderRequest;
import com.zivanta.crm.workorder.WorkOrderDtos.WorkOrderDto;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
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
@RequestMapping("/api/v1")
public class WorkOrderController {

    private final WorkOrderService workOrderService;

    public WorkOrderController(WorkOrderService workOrderService) {
        this.workOrderService = workOrderService;
    }

    @PostMapping("/quotations/{id}/convert")
    @PreAuthorize("hasAnyRole('ADMIN','SALES')")
    public WorkOrderDto convert(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @RequestBody(required = false) @Valid ConvertQuotationRequest request
    ) {
        return workOrderService.convertFromQuotation(principal.getCompanyId(), principal.getUserId(), id, request);
    }

    @GetMapping("/work-orders")
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public PageResponse<WorkOrderDto> list(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) WorkOrderStatus status,
            @RequestParam(required = false) UUID clientId,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        return workOrderService.list(principal.getCompanyId(), status, clientId, search, page, size);
    }

    @GetMapping("/work-orders/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public WorkOrderDto get(@AuthenticationPrincipal UserPrincipal principal, @PathVariable UUID id) {
        return workOrderService.get(principal.getCompanyId(), id);
    }

    @PatchMapping("/work-orders/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS')")
    public WorkOrderDto update(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateWorkOrderRequest request
    ) {
        return workOrderService.update(principal.getCompanyId(), principal.getUserId(), id, request);
    }

    @PostMapping("/work-orders/{id}/purchase-orders")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN','SALES','ACCOUNTS')")
    public PurchaseOrderDto addPurchaseOrder(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody CreatePurchaseOrderRequest request
    ) {
        return workOrderService.addPurchaseOrder(principal.getCompanyId(), principal.getUserId(), id, request);
    }
}
