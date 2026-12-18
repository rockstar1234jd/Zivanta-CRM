package com.zivanta.crm.sync;

import com.zivanta.crm.security.UserPrincipal;
import com.zivanta.crm.sync.SyncDtos.SyncPullResponse;
import com.zivanta.crm.sync.SyncDtos.SyncPushRequest;
import com.zivanta.crm.sync.SyncDtos.SyncPushResponse;
import com.zivanta.crm.sync.SyncDtos.SyncStatusResponse;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/sync")
public class SyncController {

    private final SyncService syncService;

    public SyncController(SyncService syncService) {
        this.syncService = syncService;
    }

    @PostMapping("/push")
    public SyncPushResponse push(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody SyncPushRequest request
    ) {
        return syncService.push(principal.getCompanyId(), principal.getUserId(), principal.getRoleCodes(), request);
    }

    @GetMapping("/pull")
    public SyncPullResponse pull(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(defaultValue = "0") long cursor,
            @RequestParam(defaultValue = "100") int limit
    ) {
        return syncService.pull(principal.getCompanyId(), cursor, limit);
    }

    @GetMapping("/status")
    public SyncStatusResponse status(@AuthenticationPrincipal UserPrincipal principal) {
        return syncService.status(principal.getCompanyId());
    }
}
