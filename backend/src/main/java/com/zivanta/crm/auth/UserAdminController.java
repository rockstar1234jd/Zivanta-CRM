package com.zivanta.crm.auth;

import com.zivanta.crm.auth.UserAdminService.CreateUserRequest;
import com.zivanta.crm.auth.UserAdminService.UpdateUserRequest;
import com.zivanta.crm.auth.UserAdminService.UserSummaryDto;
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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/users")
@PreAuthorize("hasRole('ADMIN')")
public class UserAdminController {

    private final UserAdminService userAdminService;

    public UserAdminController(UserAdminService userAdminService) {
        this.userAdminService = userAdminService;
    }

    @GetMapping
    public List<UserSummaryDto> list(@AuthenticationPrincipal UserPrincipal principal) {
        return userAdminService.list(principal.getCompanyId());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public UserSummaryDto create(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody CreateUserRequest request
    ) {
        return userAdminService.create(principal.getCompanyId(), principal.getUserId(), request);
    }

    @PatchMapping("/{id}")
    public UserSummaryDto update(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateUserRequest request
    ) {
        return userAdminService.update(principal.getCompanyId(), principal.getUserId(), id, request);
    }
}
