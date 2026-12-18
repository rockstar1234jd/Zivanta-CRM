package com.zivanta.crm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zivanta.crm.client.ClientDtos.ClientCreateRequest;
import com.zivanta.crm.client.ClientDtos.ClientDto;
import com.zivanta.crm.client.ClientDtos.ContactInput;
import com.zivanta.crm.client.ClientService;
import com.zivanta.crm.company.CompanyEntity;
import com.zivanta.crm.company.CompanyRepository;
import com.zivanta.crm.company.CompanySettingsEntity;
import com.zivanta.crm.company.CompanySettingsRepository;
import com.zivanta.crm.security.RoleEntity;
import com.zivanta.crm.security.RoleRepository;
import com.zivanta.crm.security.UserEntity;
import com.zivanta.crm.security.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
@ActiveProfiles("test")
class QuotationIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16.8-alpine");

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;
    @Autowired CompanyRepository companyRepository;
    @Autowired CompanySettingsRepository settingsRepository;
    @Autowired RoleRepository roleRepository;
    @Autowired UserRepository userRepository;
    @Autowired ClientService clientService;
    @Autowired PasswordEncoder passwordEncoder;

    private final UUID companyId = UUID.fromString("33333333-3333-3333-3333-333333333333");
    private final UUID adminId = UUID.fromString("33330001-0000-0000-0000-000000000001");
    private final String adminEmail = "quote-admin@test.local";
    private final String password = "QuotePassword@123";
    private UUID clientId;

    @BeforeEach
    void setup() {
        if (companyRepository.findById(companyId).isEmpty()) {
            CompanyEntity c = new CompanyEntity();
            c.setId(companyId);
            c.setCode("QUOTE_CO");
            c.setLegalName("Zivanta Test Calibration Co");
            companyRepository.save(c);

            CompanySettingsEntity s = new CompanySettingsEntity();
            s.setCompanyId(companyId);
            s.setStateCode("07");
            s.setEmail("quote@test.local");
            settingsRepository.save(s);

            RoleEntity r = roleRepository.findByCode("ADMIN").orElseThrow();
            UserEntity u = new UserEntity();
            u.setId(adminId);
            u.setCompanyId(companyId);
            u.setEmail(adminEmail);
            u.setFullName("Quote Admin");
            u.setPasswordHash(passwordEncoder.encode(password));
            u.setRoles(Set.of(r));
            userRepository.save(u);

            ClientDto client = clientService.create(companyId, adminId, new ClientCreateRequest(
                    null, "Original Client Name", null, "07", null,
                    List.of(new ContactInput(null, "Mr. Test", "Engineer", "client@test.local", "9000000000", true)),
                    List.of()
            ));
            clientId = client.id();
        } else {
            clientId = clientService.list(companyId, null, null, 0, 1).items().get(0).id();
        }
    }

    private MockHttpSession login() throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/auth/login")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("email", adminEmail, "password", password))))
                .andExpect(status().isOk())
                .andReturn();
        return (MockHttpSession) res.getRequest().getSession(false);
    }

    @Test
    void sampleFixtureIssueSnapshotImmutabilityRevisionAndPdf() throws Exception {
        MockHttpSession session = login();

        // Reject tampered expectedTotal
        Map<String, Object> tampered = Map.of(
                "clientId", clientId,
                "serviceTitle", "Instrument Calibration",
                "quoteDate", "2026-11-05",
                "taxMode", "INTRA_STATE",
                "siteVisitTaxable", false,
                "discountAmount", "0.00",
                "siteVisitCharges", "500.00",
                "expectedTotal", "1000.00",
                "items", List.of(Map.of(
                        "description", "Pressure Gauge", "qty", "2", "unitRate", "450.00", "gstRate", "18"))
        );
        mockMvc.perform(post("/api/v1/quotations")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(tampered)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("TOTAL_MISMATCH"));

        // Valid A02 fixture creation
        Map<String, Object> valid = Map.of(
                "clientId", clientId,
                "serviceTitle", "Instrument Calibration",
                "quoteDate", "2026-11-05",
                "taxMode", "INTRA_STATE",
                "siteVisitTaxable", false,
                "discountAmount", "0.00",
                "siteVisitCharges", "500.00",
                "preparedByName", "Demo Preparer",
                "items", List.of(Map.of(
                        "description", "Pressure Gauge", "qty", "2", "unitRate", "450.00", "gstRate", "18"))
        );
        MvcResult draftRes = mockMvc.perform(post("/api/v1/quotations")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(valid)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.totalAmount").value("1562.00"))
                .andExpect(jsonPath("$.advanceAmount").value("1093.40"))
                .andExpect(jsonPath("$.balanceAmount").value("468.60"))
                .andReturn();

        UUID quoteId = UUID.fromString(objectMapper.readTree(draftRes.getResponse().getContentAsString()).get("id").asText());

        // Draft PDF succeeds
        byte[] draftPdf = mockMvc.perform(get("/api/v1/quotations/{id}/pdf", quoteId).session(session))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        assertThat(new String(draftPdf, 0, 4, StandardCharsets.US_ASCII)).isEqualTo("%PDF");

        // Issue online -> assigns ZTSS/26-27/NNN, freezes snapshot; repeat issue is idempotent
        MvcResult issued1 = mockMvc.perform(post("/api/v1/quotations/{id}/issue", quoteId)
                        .session(session).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SENT"))
                .andReturn();
        JsonNode issued1Json = objectMapper.readTree(issued1.getResponse().getContentAsString());
        String allocatedQuoteNumber = issued1Json.get("quoteNumber").asText();
        String allocatedRefCode = issued1Json.get("referenceCode").asText();
        assertThat(allocatedQuoteNumber).matches("ZTSS/26-27/\\d{3,}");
        assertThat(allocatedRefCode).matches("ZTSS/IC/26-27/\\d{3,}");

        mockMvc.perform(post("/api/v1/quotations/{id}/issue", quoteId)
                        .session(session).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.quoteNumber").value(allocatedQuoteNumber));

        // Mutating client name after issuance must NOT alter issued snapshot
        ClientDto currentClient = clientService.get(companyId, clientId);
        mockMvc.perform(patch("/api/v1/clients/{id}", clientId)
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "version", currentClient.version(),
                                "name", "Renamed Client Later"
                        ))))
                .andExpect(status().isOk());

        MvcResult fetchedIssued = mockMvc.perform(get("/api/v1/quotations/{id}", quoteId).session(session))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode issuedNode = objectMapper.readTree(fetchedIssued.getResponse().getContentAsString());
        assertThat(issuedNode.get("issuedSnapshot").get("client").get("name").asText()).isEqualTo("Original Client Name");

        byte[] issuedPdf = mockMvc.perform(get("/api/v1/quotations/{id}/pdf", quoteId).session(session))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        assertThat(new String(issuedPdf, 0, 4, StandardCharsets.US_ASCII)).isEqualTo("%PDF");

        // Revise SENT quotation -> old SUPERSEDED, new DRAFT v2
        mockMvc.perform(post("/api/v1/quotations/{id}/revise", quoteId)
                        .session(session).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.revisionNo").value(2))
                .andExpect(jsonPath("$.parentQuotationId").value(quoteId.toString()));

        mockMvc.perform(get("/api/v1/quotations/{id}", quoteId).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SUPERSEDED"));
    }

    @Test
    void concurrentIssuanceAssignsUniqueNumbersAndSyncDraftWorks() throws Exception {
        MockHttpSession session = login();

        // Create 5 drafts via /sync/push and verify ISSUE via sync is blocked
        List<UUID> ids = new java.util.ArrayList<>();
        for (int i = 0; i < 5; i++) {
            UUID qId = UUID.randomUUID();
            ids.add(qId);
            Map<String, Object> op = Map.of(
                    "operationId", UUID.randomUUID(),
                    "entityType", "QUOTATION",
                    "entityId", qId,
                    "action", "CREATE",
                    "payload", Map.of(
                            "clientId", clientId,
                            "serviceTitle", "Concurrent Quote " + i,
                            "quoteDate", "2026-12-01",
                            "taxMode", "INTRA_STATE",
                            "items", List.of(Map.of(
                                    "description", "Pressure Gauge", "qty", "1", "unitRate", "500.00", "gstRate", "18"))
                    )
            );
            mockMvc.perform(post("/api/v1/sync/push")
                            .session(session).with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of("deviceId", "dev-1", "operations", List.of(op)))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.results[0].status").value("APPLIED"));
        }

        // Offline ISSUE via sync must be rejected (A11)
        Map<String, Object> illegalIssue = Map.of(
                "operationId", UUID.randomUUID(),
                "entityType", "QUOTATION",
                "entityId", ids.get(0),
                "action", "ISSUE",
                "payload", Map.of()
        );
        mockMvc.perform(post("/api/v1/sync/push")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("deviceId", "dev-1", "operations", List.of(illegalIssue)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("REJECTED"));

        // Concurrent issue (A10)
        ExecutorService pool = Executors.newFixedThreadPool(5);
        List<Callable<String>> calls = ids.stream().map(id -> (Callable<String>) () -> {
            MvcResult res = mockMvc.perform(post("/api/v1/quotations/{id}/issue", id)
                            .session(session).with(csrf()))
                    .andExpect(status().isOk())
                    .andReturn();
            return objectMapper.readTree(res.getResponse().getContentAsString()).get("quoteNumber").asText();
        }).toList();

        List<Future<String>> futures = pool.invokeAll(calls);
        pool.shutdown();
        Set<String> numbers = new HashSet<>();
        for (Future<String> f : futures) {
            numbers.add(f.get());
        }
        assertThat(numbers).hasSize(5);
    }
}
