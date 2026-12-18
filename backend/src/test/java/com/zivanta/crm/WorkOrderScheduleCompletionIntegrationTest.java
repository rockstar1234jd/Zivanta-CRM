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
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
@ActiveProfiles("test")
class WorkOrderScheduleCompletionIntegrationTest {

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

    private final UUID companyAId = UUID.fromString("44444444-4444-4444-4444-444444444444");
    private final UUID adminAId = UUID.fromString("44440001-0000-0000-0000-000000000001");
    private final UUID companyBId = UUID.fromString("55555555-5555-5555-5555-555555555555");
    private final UUID adminBId = UUID.fromString("55550001-0000-0000-0000-000000000001");
    private final String emailA = "wo-admin-a@test.local";
    private final String emailB = "wo-admin-b@test.local";
    private final String password = "WoPassword@123";
    private UUID clientAId;

    @BeforeEach
    void setup() {
        if (companyRepository.findById(companyAId).isEmpty()) {
            seedCompany(companyAId, "WO_CO_A", "Zivanta Test Ops A", adminAId, emailA);
            seedCompany(companyBId, "WO_CO_B", "Zivanta Test Ops B", adminBId, emailB);
            ClientDto c = clientService.create(companyAId, adminAId, new ClientCreateRequest(
                    null, "Infra Client Alpha", "07TESTA1234F1Z5", "07", null,
                    List.of(new ContactInput(null, "Ops Head", "Manager", "ops@alpha.local", "9111111111", true)),
                    List.of()
            ));
            clientAId = c.id();
        } else {
            clientAId = clientService.list(companyAId, null, null, 0, 1).items().get(0).id();
        }
    }

    private void seedCompany(UUID cid, String code, String name, UUID uid, String email) {
        CompanyEntity c = new CompanyEntity();
        c.setId(cid);
        c.setCode(code);
        c.setLegalName(name);
        companyRepository.save(c);

        CompanySettingsEntity s = new CompanySettingsEntity();
        s.setCompanyId(cid);
        s.setStateCode("07");
        s.setEmail(email);
        settingsRepository.save(s);

        RoleEntity r = roleRepository.findByCode("ADMIN").orElseThrow();
        UserEntity u = new UserEntity();
        u.setId(uid);
        u.setCompanyId(cid);
        u.setEmail(email);
        u.setFullName(name + " Admin");
        u.setPasswordHash(passwordEncoder.encode(password));
        u.setRoles(Set.of(r));
        userRepository.save(u);
    }

    private MockHttpSession login(String email) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/auth/login")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("email", email, "password", password))))
                .andExpect(status().isOk())
                .andReturn();
        return (MockHttpSession) res.getRequest().getSession(false);
    }

    @Test
    void idempotentConversionPrivateAttachmentScheduleRescheduleAndPartialCompletion() throws Exception {
        MockHttpSession sessionA = login(emailA);
        MockHttpSession sessionB = login(emailB);

        // 1. Create quote, issue, accept
        Map<String, Object> quoteReq = Map.of(
                "clientId", clientAId,
                "serviceTitle", "Pressure & Torque Calibration",
                "quoteDate", "2026-11-10",
                "taxMode", "INTRA_STATE",
                "siteVisitTaxable", false,
                "discountAmount", "0.00",
                "siteVisitCharges", "0.00",
                "items", List.of(Map.of(
                        "description", "Hydraulic Torque Wrench", "qty", "4", "unitRate", "1000.00", "gstRate", "18"))
        );
        MvcResult draftRes = mockMvc.perform(post("/api/v1/quotations")
                        .session(sessionA).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(quoteReq)))
                .andExpect(status().isCreated())
                .andReturn();
        UUID quoteId = UUID.fromString(objectMapper.readTree(draftRes.getResponse().getContentAsString()).get("id").asText());

        // Cannot convert unaccepted DRAFT quotation
        mockMvc.perform(post("/api/v1/quotations/" + quoteId + "/convert")
                        .session(sessionA).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isConflict());

        mockMvc.perform(post("/api/v1/quotations/" + quoteId + "/issue").session(sessionA).with(csrf()))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/quotations/" + quoteId + "/accept").session(sessionA).with(csrf()))
                .andExpect(status().isOk());

        // Convert 1st time -> creates WO
        MvcResult wo1Res = mockMvc.perform(post("/api/v1/quotations/" + quoteId + "/convert")
                        .session(sessionA).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("jobType", "SERVICE", "dueDate", "2026-11-25"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("OPEN"))
                .andExpect(jsonPath("$.orderNumber").isNotEmpty())
                .andReturn();
        JsonNode wo1 = objectMapper.readTree(wo1Res.getResponse().getContentAsString());
        UUID woId = UUID.fromString(wo1.get("id").asText());
        UUID woItemId = UUID.fromString(wo1.get("items").get(0).get("id").asText());

        // Convert 2nd time -> idempotent same WO ID (1:1 rule)
        MvcResult wo2Res = mockMvc.perform(post("/api/v1/quotations/" + quoteId + "/convert")
                        .session(sessionA).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(objectMapper.readTree(wo2Res.getResponse().getContentAsString()).get("id").asText())
                .isEqualTo(woId.toString());

        // 2. Private attachment upload + tenant isolation
        byte[] sampleBytes = "%PDF-1.4 sample PO".getBytes(StandardCharsets.UTF_8);
        MockMultipartFile file = new MockMultipartFile("file", "client-po.pdf", "application/pdf", sampleBytes);
        MvcResult attRes = mockMvc.perform(multipart("/api/v1/attachments")
                        .file(file)
                        .param("entityType", "WORK_ORDER")
                        .param("entityId", woId.toString())
                        .session(sessionA).with(csrf()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.sha256").isNotEmpty())
                .andReturn();
        UUID attachmentId = UUID.fromString(objectMapper.readTree(attRes.getResponse().getContentAsString()).get("id").asText());

        // Download same company succeeds
        MvcResult dl = mockMvc.perform(get("/api/v1/attachments/" + attachmentId).session(sessionA))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(dl.getResponse().getContentAsByteArray()).isEqualTo(sampleBytes);

        // Cross-company download denied with 404
        mockMvc.perform(get("/api/v1/attachments/" + attachmentId).session(sessionB))
                .andExpect(status().isNotFound());

        // Attach Customer PO
        mockMvc.perform(post("/api/v1/work-orders/" + woId + "/purchase-orders")
                        .session(sessionA).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "poNumber", "PO/ALPHA/2026/88",
                                "poDate", "2026-11-11",
                                "poAmount", "4720.00",
                                "attachmentId", attachmentId
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.poNumber").value("PO/ALPHA/2026/88"));

        // 3. Schedule + Reschedule
        MvcResult schedRes = mockMvc.perform(post("/api/v1/schedules")
                        .session(sessionA).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "workOrderId", woId,
                                "scheduleType", "SITE_VISIT",
                                "plannedStart", "2026-11-15T09:00:00Z",
                                "plannedEnd", "2026-11-15T13:00:00Z",
                                "locationText", "Alpha Plant Noida"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode sched = objectMapper.readTree(schedRes.getResponse().getContentAsString());
        UUID schedId = UUID.fromString(sched.get("id").asText());
        long schedVer = sched.get("version").asLong();

        // Reschedule without reason fails (400)
        mockMvc.perform(patch("/api/v1/schedules/" + schedId)
                        .session(sessionA).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "version", schedVer,
                                "plannedStart", "2026-11-16T09:00:00Z",
                                "plannedEnd", "2026-11-16T13:00:00Z"
                        ))))
                .andExpect(status().isBadRequest());

        // Reschedule with reason succeeds & increments rescheduleCount
        mockMvc.perform(patch("/api/v1/schedules/" + schedId)
                        .session(sessionA).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "version", schedVer,
                                "plannedStart", "2026-11-16T09:00:00Z",
                                "plannedEnd", "2026-11-16T13:00:00Z",
                                "rescheduleReason", "Client plant shutdown shifted by 1 day"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rescheduleCount").value(1));

        // 4. Partial completion (2 of 4 units) -> PARTIALLY_COMPLETED
        mockMvc.perform(post("/api/v1/work-orders/" + woId + "/completions")
                        .session(sessionA).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "completionDate", "2026-11-16",
                                "checklist", List.of(Map.of("label", "Master reference verified", "done", true)),
                                "checklistPassed", false,
                                "notes", "First 2 wrenches calibrated",
                                "items", List.of(Map.of("workOrderItemId", woItemId, "qtyCompleted", "2.000"))
                        ))))
                .andExpect(status().isCreated());

        mockMvc.perform(get("/api/v1/work-orders/" + woId).session(sessionA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PARTIALLY_COMPLETED"));

        // Over-completion (> ordered 4) rejected
        mockMvc.perform(post("/api/v1/work-orders/" + woId + "/completions")
                        .session(sessionA).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "completionDate", "2026-11-17",
                                "checklistPassed", true,
                                "items", List.of(Map.of("workOrderItemId", woItemId, "qtyCompleted", "3.000"))
                        ))))
                .andExpect(status().isBadRequest());

        // Remaining 2 with checklistPassed=true -> COMPLETED
        mockMvc.perform(post("/api/v1/work-orders/" + woId + "/completions")
                        .session(sessionA).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "completionDate", "2026-11-17",
                                "checklist", List.of(Map.of("label", "Certificates signed", "done", true)),
                                "checklistPassed", true,
                                "notes", "Final 2 calibrated",
                                "items", List.of(Map.of("workOrderItemId", woItemId, "qtyCompleted", "2.000"))
                        ))))
                .andExpect(status().isCreated());

        mockMvc.perform(get("/api/v1/work-orders/" + woId).session(sessionA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"));
    }
}
