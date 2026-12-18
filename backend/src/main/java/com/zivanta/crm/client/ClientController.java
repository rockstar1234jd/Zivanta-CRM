package com.zivanta.crm.client;

import com.zivanta.crm.client.ClientDtos.ClientArchiveRequest;
import com.zivanta.crm.client.ClientDtos.ClientCreateRequest;
import com.zivanta.crm.client.ClientDtos.ClientDto;
import com.zivanta.crm.client.ClientDtos.ClientTimelineEventDto;
import com.zivanta.crm.client.ClientDtos.ClientUpdateRequest;
import com.zivanta.crm.common.PageResponse;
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
@RequestMapping("/api/v1/clients")
public class ClientController {

    private final ClientService clientService;

    public ClientController(ClientService clientService) {
        this.clientService = clientService;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public PageResponse<ClientDto> list(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) ClientStatus status,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        return clientService.list(principal.getCompanyId(), status, search, page, size);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public ClientDto get(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id
    ) {
        return clientService.get(principal.getCompanyId(), id);
    }

    @GetMapping("/{id}/timeline")
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public List<ClientTimelineEventDto> timeline(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id
    ) {
        return clientService.timeline(principal.getCompanyId(), id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN','SALES')")
    public ClientDto create(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody ClientCreateRequest request
    ) {
        return clientService.create(principal.getCompanyId(), principal.getUserId(), request);
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','SALES')")
    public ClientDto update(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody ClientUpdateRequest request
    ) {
        return clientService.update(principal.getCompanyId(), principal.getUserId(), id, request);
    }

    @PostMapping("/{id}/archive")
    @PreAuthorize("hasAnyRole('ADMIN','SALES')")
    public ClientDto archive(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @RequestBody(required = false) ClientArchiveRequest request
    ) {
        Long version = request != null ? request.version() : null;
        return clientService.archive(principal.getCompanyId(), principal.getUserId(), id, version);
    }
}
