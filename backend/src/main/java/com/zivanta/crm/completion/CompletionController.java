package com.zivanta.crm.completion;

import com.zivanta.crm.completion.CompletionDtos.CompletionDto;
import com.zivanta.crm.completion.CompletionDtos.CreateCompletionRequest;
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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/work-orders/{workOrderId}/completions")
public class CompletionController {

    private final CompletionService completionService;

    public CompletionController(CompletionService completionService) {
        this.completionService = completionService;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public List<CompletionDto> list(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID workOrderId
    ) {
        return completionService.listForWorkOrder(principal.getCompanyId(), workOrderId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN','OPERATIONS')")
    public CompletionDto record(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID workOrderId,
            @Valid @RequestBody CreateCompletionRequest request
    ) {
        return completionService.record(principal.getCompanyId(), principal.getUserId(), workOrderId, request);
    }
}
