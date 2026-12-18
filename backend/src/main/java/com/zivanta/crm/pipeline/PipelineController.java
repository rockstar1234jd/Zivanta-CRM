package com.zivanta.crm.pipeline;

import com.zivanta.crm.security.UserPrincipal;
import com.zivanta.crm.workorder.WorkOrderDtos.PipelineCardDto;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/pipeline")
public class PipelineController {

    private final PipelineService pipelineService;

    public PipelineController(PipelineService pipelineService) {
        this.pipelineService = pipelineService;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public List<PipelineCardDto> pipeline(@AuthenticationPrincipal UserPrincipal principal) {
        return pipelineService.pipeline(principal.getCompanyId());
    }
}
