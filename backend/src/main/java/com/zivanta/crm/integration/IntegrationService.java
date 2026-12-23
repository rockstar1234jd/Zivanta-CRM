package com.zivanta.crm.integration;

import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.client.ClientDtos.AddressInput;
import com.zivanta.crm.client.ClientDtos.ClientCreateRequest;
import com.zivanta.crm.client.ClientDtos.ClientDto;
import com.zivanta.crm.client.ClientDtos.ContactInput;
import com.zivanta.crm.client.ClientEntity;
import com.zivanta.crm.client.ClientRepository;
import com.zivanta.crm.client.ClientService;
import com.zivanta.crm.common.ApiProblemException;
import com.zivanta.crm.integration.IntegrationDtos.CsvImportResult;
import com.zivanta.crm.integration.IntegrationDtos.IntegrationConfigDto;
import com.zivanta.crm.integration.IntegrationDtos.UpdateIntegrationRequest;
import com.zivanta.crm.integration.IntegrationDtos.WebhookIngestResponse;
import com.zivanta.crm.lead.LeadDtos.LeadCreateRequest;
import com.zivanta.crm.lead.LeadDtos.LeadDto;
import com.zivanta.crm.lead.LeadService;
import com.zivanta.crm.lead.LeadSource;
import com.zivanta.crm.lead.LeadStage;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class IntegrationService {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Set<String> SECRET_KEY_HINTS = Set.of("secret", "apikey", "token", "password", "verifytoken");

    private final IntegrationConfigRepository configRepository;
    private final LeadService leadService;
    private final ClientRepository clientRepository;
    private final ClientService clientService;
    private final AuditService auditService;

    public IntegrationService(
            IntegrationConfigRepository configRepository,
            LeadService leadService,
            ClientRepository clientRepository,
            ClientService clientService,
            AuditService auditService
    ) {
        this.configRepository = configRepository;
        this.leadService = leadService;
        this.clientRepository = clientRepository;
        this.clientService = clientService;
        this.auditService = auditService;
    }

    @Transactional
    public List<IntegrationConfigDto> listConfigs(UUID companyId) {
        for (IntegrationProvider provider : IntegrationProvider.values()) {
            if (configRepository.findByCompanyIdAndProvider(companyId, provider).isEmpty()) {
                IntegrationConfigEntity cfg = new IntegrationConfigEntity();
                cfg.setId(UUID.randomUUID());
                cfg.setCompanyId(companyId);
                cfg.setProvider(provider);
                cfg.setEnabled(false);
                cfg.setWebhookToken(generateToken());
                cfg.setConfigJson(Map.of());
                cfg.setUpdatedAt(Instant.now());
                configRepository.save(cfg);
            }
        }
        return configRepository.findByCompanyIdOrderByProviderAsc(companyId)
                .stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional
    public IntegrationConfigDto updateConfig(
            UUID companyId,
            UUID actorUserId,
            IntegrationProvider provider,
            UpdateIntegrationRequest req
    ) {
        listConfigs(companyId);
        IntegrationConfigEntity cfg = configRepository.findByCompanyIdAndProvider(companyId, provider)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "CONFIG_NOT_FOUND", "Integration not found"));

        cfg.setEnabled(req.enabled());
        if (req.config() != null) {
            Map<String, String> merged = new LinkedHashMap<>(cfg.getConfigJson());
            req.config().forEach((k, v) -> {
                if (v == null || v.isBlank()) {
                    merged.remove(k);
                } else if (!v.contains("••••")) {
                    merged.put(k, v.trim());
                }
            });
            cfg.setConfigJson(merged);
        }
        if (req.rotateToken()) {
            cfg.setWebhookToken(generateToken());
        }
        cfg.setUpdatedAt(Instant.now());
        configRepository.save(cfg);

        auditService.record(companyId, actorUserId, "INTEGRATION_CONFIG_UPDATED", "INTEGRATION", cfg.getId(),
                Map.of("provider", provider.name(), "enabled", req.enabled(), "rotated", req.rotateToken()));
        return toDto(cfg);
    }

    @Transactional
    public WebhookIngestResponse ingestWebhook(IntegrationProvider provider, String token, Map<String, Object> payload) {
        if (token == null || token.isBlank()) {
            throw new ApiProblemException(HttpStatus.UNAUTHORIZED, "MISSING_WEBHOOK_TOKEN", "Webhook token is required");
        }
        IntegrationConfigEntity cfg = configRepository.findByWebhookToken(token.trim())
                .orElseThrow(() -> new ApiProblemException(HttpStatus.UNAUTHORIZED, "INVALID_WEBHOOK_TOKEN", "Invalid webhook token"));
        if (cfg.getProvider() != provider) {
            throw new ApiProblemException(HttpStatus.FORBIDDEN, "PROVIDER_MISMATCH", "Token does not match provider " + provider);
        }
        if (!cfg.isEnabled()) {
            throw new ApiProblemException(HttpStatus.FORBIDDEN, "INTEGRATION_DISABLED", provider + " integration is disabled");
        }

        LeadCreateRequest parsed = mapProviderPayload(provider, payload);
        LeadDto created = leadService.create(cfg.getCompanyId(), null, parsed);

        cfg.setLastReceivedAt(Instant.now());
        cfg.setEventsReceived(cfg.getEventsReceived() + 1);
        cfg.setUpdatedAt(Instant.now());
        configRepository.save(cfg);

        auditService.record(cfg.getCompanyId(), null, "WEBHOOK_LEAD_INGESTED", "LEAD", created.id(),
                Map.of("provider", provider.name(), "leadNumber", created.leadNumber()));
        return new WebhookIngestResponse(true, created.id(), created.leadNumber(), provider.name());
    }

    @Transactional(readOnly = true)
    public byte[] exportClientsCsv(UUID companyId) {
        List<ClientEntity> list = clientRepository.findByCompanyIdAndStatusOrderByNameAsc(companyId, com.zivanta.crm.client.ClientStatus.ACTIVE);
        StringBuilder sb = new StringBuilder();
        sb.append('\uFEFF'); // UTF-8 BOM for Excel
        sb.append("Client Name,GSTIN,State Code,Status,Primary Contact,Email,Phone,Address,Notes\n");
        for (ClientEntity ce : list) {
            ClientDto full = clientService.get(companyId, ce.getId());
            var c = full.contacts().stream().filter(x -> x.isPrimary()).findFirst()
                    .orElse(full.contacts().isEmpty() ? null : full.contacts().get(0));
            var a = full.addresses().stream().filter(x -> x.isDefault()).findFirst()
                    .orElse(full.addresses().isEmpty() ? null : full.addresses().get(0));
            String addr = a == null ? "" : String.join(" ",
                    Arrays.asList(nonNull(a.line1()), nonNull(a.city()), nonNull(a.state()), nonNull(a.pincode()))).trim();
            sb.append(csv(full.name())).append(',')
              .append(csv(full.gstin())).append(',')
              .append(csv(full.stateCode())).append(',')
              .append(csv(full.status().name())).append(',')
              .append(csv(c == null ? "" : c.name())).append(',')
              .append(csv(c == null ? "" : c.email())).append(',')
              .append(csv(c == null ? "" : c.phone())).append(',')
              .append(csv(addr)).append(',')
              .append(csv(full.notes())).append('\n');
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    @Transactional
    public CsvImportResult importClientsCsv(UUID companyId, UUID actorUserId, MultipartFile file) {
        List<List<String>> rows = parseCsv(file);
        if (rows.size() < 2) {
            return new CsvImportResult(0, 0, 0, List.of("CSV file must include a header row and at least one data row."));
        }
        Map<String, Integer> header = indexHeader(rows.get(0));
        int created = 0;
        int skipped = 0;
        List<String> errors = new ArrayList<>();

        for (int i = 1; i < rows.size(); i++) {
            List<String> row = rows.get(i);
            String name = col(row, header, "name", "client name", "company", "company name");
            if (name == null || name.isBlank()) {
                skipped++;
                errors.add("Row " + (i + 1) + ": Missing Client Name");
                continue;
            }
            String gstin = col(row, header, "gstin");
            String stateCode = col(row, header, "state code", "statecode");
            String contactName = col(row, header, "primary contact", "contact name", "contact");
            String email = col(row, header, "email", "contact email");
            String phone = col(row, header, "phone", "mobile", "contact phone");
            String addressLine = col(row, header, "address", "line1");
            String notes = col(row, header, "notes");

            try {
                List<ContactInput> contacts = (contactName != null && !contactName.isBlank())
                        ? List.of(new ContactInput(null, contactName, "Primary Contact", blankToNull(email), blankToNull(phone), true))
                        : List.of();
                List<AddressInput> addresses = (addressLine != null && !addressLine.isBlank())
                        ? List.of(new AddressInput(null, "BOTH", addressLine, null, null, null, blankToNull(stateCode), null, true))
                        : List.of();
                clientService.create(companyId, actorUserId, new ClientCreateRequest(
                        null, name, blankToNull(gstin), blankToNull(stateCode), blankToNull(notes), contacts, addresses));
                created++;
            } catch (Exception ex) {
                skipped++;
                errors.add("Row " + (i + 1) + ": " + ex.getMessage());
            }
        }
        auditService.record(companyId, actorUserId, "CUSTOMER_DB_IMPORTED", "CLIENT", null,
                Map.of("created", created, "skipped", skipped));
        return new CsvImportResult(rows.size() - 1, created, skipped, errors);
    }

    @Transactional
    public CsvImportResult importLeadsCsv(UUID companyId, UUID actorUserId, LeadSource defaultSource, MultipartFile file) {
        List<List<String>> rows = parseCsv(file);
        if (rows.size() < 2) {
            return new CsvImportResult(0, 0, 0, List.of("CSV file must include a header row and at least one lead row."));
        }
        Map<String, Integer> header = indexHeader(rows.get(0));
        int created = 0;
        int skipped = 0;
        List<String> errors = new ArrayList<>();

        for (int i = 1; i < rows.size(); i++) {
            List<String> row = rows.get(i);
            String contactName = col(row, header, "contact name", "name", "sender_name", "full_name", "lead name");
            String companyName = col(row, header, "company", "company name", "organization");
            String phone = col(row, header, "phone", "mobile", "sender_mobile", "phone_number");
            String email = col(row, header, "email", "sender_email", "contact email");
            String title = col(row, header, "title", "requirement", "subject", "category", "service");
            String sourceStr = col(row, header, "source");
            String extRef = col(row, header, "external_ref", "leadid", "unique_query_id", "leadgen_id", "lead_id");

            if ((contactName == null || contactName.isBlank()) && (companyName == null || companyName.isBlank())) {
                skipped++;
                errors.add("Row " + (i + 1) + ": Missing contact/company name");
                continue;
            }
            LeadSource src = defaultSource != null ? defaultSource : parseSource(sourceStr);
            try {
                leadService.create(companyId, actorUserId, new LeadCreateRequest(
                        null,
                        (title == null || title.isBlank()) ? "Imported Enquiry — " + (companyName != null ? companyName : contactName) : title,
                        blankToNull(companyName),
                        (contactName == null || contactName.isBlank()) ? companyName : contactName,
                        blankToNull(phone),
                        blankToNull(email),
                        src,
                        LeadStage.NEW_LEAD,
                        null, null, null,
                        col(row, header, "notes", "query_message"),
                        blankToNull(extRef)
                ));
                created++;
            } catch (Exception ex) {
                skipped++;
                errors.add("Row " + (i + 1) + ": " + ex.getMessage());
            }
        }
        auditService.record(companyId, actorUserId, "LEADS_CSV_IMPORTED", "LEAD", null,
                Map.of("created", created, "skipped", skipped, "source", String.valueOf(defaultSource)));
        return new CsvImportResult(rows.size() - 1, created, skipped, errors);
    }

    private LeadCreateRequest mapProviderPayload(IntegrationProvider provider, Map<String, Object> raw) {
        LeadSource src = switch (provider) {
            case JUSTDIAL -> LeadSource.JUSTDIAL;
            case INDIAMART -> LeadSource.INDIAMART;
            case META_ADS -> LeadSource.META_ADS;
            case GOOGLE_ADS -> LeadSource.GOOGLE_ADS;
            case WHATSAPP -> LeadSource.WHATSAPP;
            case GMAIL -> LeadSource.EMAIL;
        };

        String extRef = firstStr(raw, "externalRef", "leadid", "UNIQUE_QUERY_ID", "leadgen_id", "lead_id", "id");
        String contactName = firstStr(raw, "contactName", "name", "SENDER_NAME", "full_name", "senderName");
        String phone = firstStr(raw, "contactPhone", "mobile", "phone", "SENDER_MOBILE", "phone_number");
        String email = firstStr(raw, "contactEmail", "email", "SENDER_EMAIL");
        String companyName = firstStr(raw, "companyName", "company", "SENDER_COMPANY", "city");
        String title = firstStr(raw, "title", "category", "SUBJECT", "ad_name", "campaign_name", "subject");
        String notes = firstStr(raw, "notes", "QUERY_MESSAGE", "message", "area");

        if (contactName == null || contactName.isBlank()) {
            contactName = (phone != null && !phone.isBlank()) ? phone : "Inbound Lead";
        }
        if (title == null || title.isBlank()) {
            title = src.name() + " Enquiry — " + contactName;
        }

        return new LeadCreateRequest(
                null, title, companyName, contactName, phone, email,
                src, LeadStage.NEW_LEAD, null, null, null, notes, extRef
        );
    }

    private IntegrationConfigDto toDto(IntegrationConfigEntity e) {
        Map<String, String> masked = new LinkedHashMap<>();
        e.getConfigJson().forEach((k, v) -> {
            String lower = k.toLowerCase(Locale.ROOT);
            boolean isSecret = SECRET_KEY_HINTS.stream().anyMatch(lower::contains);
            if (isSecret && v != null && v.length() > 4) {
                masked.put(k, "••••" + v.substring(v.length() - 4));
            } else {
                masked.put(k, v);
            }
        });
        String webhookUrl = "/api/v1/integrations/webhooks/" + e.getProvider().name();
        return new IntegrationConfigDto(
                e.getId(), e.getProvider(), e.isEnabled(), webhookUrl,
                e.getWebhookToken(), masked, e.getLastReceivedAt(), e.getEventsReceived(), e.getUpdatedAt()
        );
    }

    private List<List<String>> parseCsv(MultipartFile file) {
        List<List<String>> rows = new ArrayList<>();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (rows.isEmpty() && !line.isEmpty() && line.charAt(0) == '\uFEFF') {
                    line = line.substring(1);
                }
                if (line.isBlank()) continue;
                rows.add(parseCsvLine(line));
            }
        } catch (Exception ex) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_CSV", "Unable to parse uploaded CSV file");
        }
        return rows;
    }

    private List<String> parseCsvLine(String line) {
        List<String> fields = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        boolean inQuotes = false;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (inQuotes) {
                if (ch == '"') {
                    if (i + 1 < line.length() && line.charAt(i + 1) == '"') {
                        cur.append('"');
                        i++;
                    } else {
                        inQuotes = false;
                    }
                } else {
                    cur.append(ch);
                }
            } else if (ch == '"') {
                inQuotes = true;
            } else if (ch == ',') {
                fields.add(cur.toString().trim());
                cur.setLength(0);
            } else {
                cur.append(ch);
            }
        }
        fields.add(cur.toString().trim());
        return fields;
    }

    private Map<String, Integer> indexHeader(List<String> headerRow) {
        Map<String, Integer> map = new LinkedHashMap<>();
        for (int i = 0; i < headerRow.size(); i++) {
            map.put(headerRow.get(i).trim().toLowerCase(Locale.ROOT), i);
        }
        return map;
    }

    private String col(List<String> row, Map<String, Integer> header, String... aliases) {
        for (String a : aliases) {
            Integer idx = header.get(a);
            if (idx != null && idx < row.size()) {
                return blankToNull(row.get(idx));
            }
        }
        return null;
    }

    private LeadSource parseSource(String raw) {
        if (raw == null || raw.isBlank()) return LeadSource.DIRECT;
        try {
            return LeadSource.valueOf(raw.trim().toUpperCase(Locale.ROOT).replace(' ', '_'));
        } catch (IllegalArgumentException ex) {
            return LeadSource.OTHER;
        }
    }

    private String firstStr(Map<String, Object> raw, String... keys) {
        for (String k : keys) {
            Object val = raw.get(k);
            if (val != null && !String.valueOf(val).isBlank()) {
                return String.valueOf(val).trim();
            }
        }
        return null;
    }

    private String generateToken() {
        byte[] bytes = new byte[24];
        RANDOM.nextBytes(bytes);
        return "zv_" + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private String csv(String v) {
        String s = v == null ? "" : v;
        if (s.contains(",") || s.contains("\"") || s.contains("\n")) {
            return "\"" + s.replace("\"", "\"\"") + "\"";
        }
        return s;
    }

    private String nonNull(String s) {
        return s == null ? "" : s;
    }

    private String blankToNull(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }
}
