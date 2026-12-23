package com.zivanta.crm.integration;

import com.zivanta.crm.integration.IntegrationDtos.CsvImportResult;
import com.zivanta.crm.integration.IntegrationDtos.IntegrationConfigDto;
import com.zivanta.crm.integration.IntegrationDtos.UpdateIntegrationRequest;
import com.zivanta.crm.integration.IntegrationDtos.WebhookIngestResponse;
import com.zivanta.crm.lead.LeadSource;
import com.zivanta.crm.security.UserPrincipal;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/integrations")
public class IntegrationController {

    private final IntegrationService integrationService;

    public IntegrationController(IntegrationService integrationService) {
        this.integrationService = integrationService;
    }

    @GetMapping("/configs")
    @PreAuthorize("hasRole('ADMIN')")
    public List<IntegrationConfigDto> listConfigs(@AuthenticationPrincipal UserPrincipal principal) {
        return integrationService.listConfigs(principal.getCompanyId());
    }

    @PatchMapping("/configs/{provider}")
    @PreAuthorize("hasRole('ADMIN')")
    public IntegrationConfigDto updateConfig(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable IntegrationProvider provider,
            @RequestBody UpdateIntegrationRequest req
    ) {
        return integrationService.updateConfig(principal.getCompanyId(), principal.getUserId(), provider, req);
    }

    @PostMapping("/webhooks/{provider}")
    public WebhookIngestResponse ingestWebhook(
            @PathVariable IntegrationProvider provider,
            @RequestHeader(value = "X-Webhook-Token", required = false) String headerToken,
            @RequestParam(value = "token", required = false) String queryToken,
            @RequestBody Map<String, Object> payload
    ) {
        String token = (headerToken != null && !headerToken.isBlank()) ? headerToken : queryToken;
        return integrationService.ingestWebhook(provider, token, payload);
    }

    @GetMapping("/export/clients.csv")
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public ResponseEntity<byte[]> exportClientsCsv(@AuthenticationPrincipal UserPrincipal principal) {
        byte[] bytes = integrationService.exportClientsCsv(principal.getCompanyId());
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"zivanta-customer-database.csv\"")
                .contentType(MediaType.parseMediaType("text/csv; charset=utf-8"))
                .body(bytes);
    }

    @PostMapping(value = "/import/clients", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('ADMIN','SALES')")
    public CsvImportResult importClients(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam("file") MultipartFile file
    ) {
        return integrationService.importClientsCsv(principal.getCompanyId(), principal.getUserId(), file);
    }

    @PostMapping(value = "/import/leads", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('ADMIN','SALES')")
    public CsvImportResult importLeads(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) LeadSource source,
            @RequestParam("file") MultipartFile file
    ) {
        return integrationService.importLeadsCsv(principal.getCompanyId(), principal.getUserId(), source, file);
    }
}
