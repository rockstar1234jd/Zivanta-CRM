package com.zivanta.crm.scheduling;

import com.zivanta.crm.scheduling.ScheduleDtos.ScheduleCreateRequest;
import com.zivanta.crm.scheduling.ScheduleDtos.ScheduleDto;
import com.zivanta.crm.scheduling.ScheduleDtos.ScheduleUpdateRequest;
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
@RequestMapping("/api/v1/schedules")
public class ScheduleController {

    private final ScheduleService scheduleService;

    public ScheduleController(ScheduleService scheduleService) {
        this.scheduleService = scheduleService;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public List<ScheduleDto> list(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) UUID workOrderId,
            @RequestParam(required = false) ScheduleStatus status
    ) {
        return scheduleService.list(principal.getCompanyId(), workOrderId, status);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS')")
    public ScheduleDto create(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody ScheduleCreateRequest request
    ) {
        return scheduleService.create(principal.getCompanyId(), principal.getUserId(), request);
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS')")
    public ScheduleDto update(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody ScheduleUpdateRequest request
    ) {
        return scheduleService.update(principal.getCompanyId(), principal.getUserId(), id, request);
    }
}
