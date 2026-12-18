package com.zivanta.crm.company;

import com.zivanta.crm.company.CompanySettingsService.CompanySettingsDto;
import com.zivanta.crm.company.CompanySettingsService.CompanySettingsUpdateRequest;
import com.zivanta.crm.security.UserPrincipal;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/settings/company")
public class CompanySettingsController {

    private final CompanySettingsService service;

    public CompanySettingsController(CompanySettingsService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public CompanySettingsDto get(@AuthenticationPrincipal UserPrincipal principal) {
        return service.get(principal.getCompanyId());
    }

    @PatchMapping
    @PreAuthorize("hasRole('ADMIN')")
    public CompanySettingsDto update(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody CompanySettingsUpdateRequest request
    ) {
        return service.update(principal.getCompanyId(), principal.getUserId(), request);
    }
}
