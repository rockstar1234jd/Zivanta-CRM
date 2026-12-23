package com.zivanta.crm.lead;

import com.zivanta.crm.lead.LeadDtos.LeadActivityCreateRequest;
import com.zivanta.crm.lead.LeadDtos.LeadCreateRequest;
import com.zivanta.crm.lead.LeadDtos.LeadDto;
import com.zivanta.crm.lead.LeadDtos.LeadUpdateRequest;
import com.zivanta.crm.security.UserPrincipal;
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

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/leads")
public class LeadController {

    private final LeadService leadService;

    public LeadController(LeadService leadService) {
        this.leadService = leadService;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public List<LeadDto> list(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) LeadStage stage,
            @RequestParam(required = false) LeadSource source,
            @RequestParam(required = false) String search
    ) {
        return leadService.list(principal.getCompanyId(), stage, source, search);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public LeadDto get(@AuthenticationPrincipal UserPrincipal principal, @PathVariable UUID id) {
        return leadService.get(principal.getCompanyId(), id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN','SALES')")
    public LeadDto create(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody LeadCreateRequest req
    ) {
        return leadService.create(principal.getCompanyId(), principal.getUserId(), req);
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','SALES')")
    public LeadDto update(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody LeadUpdateRequest req
    ) {
        return leadService.update(principal.getCompanyId(), principal.getUserId(), id, req);
    }

    @PostMapping("/{id}/activities")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS')")
    public LeadDto addActivity(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody LeadActivityCreateRequest req
    ) {
        return leadService.addActivity(principal.getCompanyId(), principal.getUserId(), id, req);
    }

    @PostMapping("/{id}/promote-client")
    @PreAuthorize("hasAnyRole('ADMIN','SALES')")
    public LeadDto promoteToClient(@AuthenticationPrincipal UserPrincipal principal, @PathVariable UUID id) {
        return leadService.promoteToClient(principal.getCompanyId(), principal.getUserId(), id);
    }
}
