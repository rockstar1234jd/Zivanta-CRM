package com.zivanta.crm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
class LeadIntegrationReportAndNonGstTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16.8-alpine");

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;
    @Autowired CompanyRepository companyRepository;
    @Autowired CompanySettingsRepository settingsRepository;
    @Autowired RoleRepository roleRepository;
    @Autowired UserRepository userRepository;
    @Autowired PasswordEncoder passwordEncoder;

    private final UUID companyId = UUID.fromString("77777777-7777-7777-7777-777777777777");
    private final UUID adminId = UUID.fromString("77770001-0000-0000-0000-000000000001");
    private final String adminEmail = "lead-admin@test.local";
    private final String password = "LeadPassword@123";

    @BeforeEach
    void setup() {
        if (companyRepository.findById(companyId).isEmpty()) {
            CompanyEntity c = new CompanyEntity();
            c.setId(companyId);
            c.setCode("LEAD_CO");
            c.setLegalName("Zivanta Lead Test Co");
            companyRepository.save(c);

            CompanySettingsEntity s = new CompanySettingsEntity();
            s.setCompanyId(companyId);
            s.setStateCode("07");
            s.setEmail("leads@test.local");
            settingsRepository.save(s);

            RoleEntity r = roleRepository.findByCode("ADMIN").orElseThrow();
            UserEntity u = new UserEntity();
            u.setId(adminId);
            u.setCompanyId(companyId);
            u.setEmail(adminEmail);
            u.setFullName("Lead Admin");
            u.setPasswordHash(passwordEncoder.encode(password));
            u.setRoles(Set.of(r));
            userRepository.save(u);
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
    void leadsMeetingsLostReasonWebhooksCsvImportNonGstBillingAndCompleteReport() throws Exception {
        MockHttpSession session = login();

        // 1. Lead lifecycle: Create -> Call -> Schedule Meeting -> Promote to Client
        MvcResult leadRes = mockMvc.perform(post("/api/v1/leads")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "title", "Pressure Calibration Enquiry",
                                "companyName", "Zenith Hydraulics Pvt Ltd",
                                "contactName", "Ramesh Verma",
                                "contactPhone", "+919876543210",
                                "contactEmail", "ramesh@zenith.test",
                                "source", "JUSTDIAL",
                                "estimatedValueInr", "15000.00"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.stage").value("NEW_LEAD"))
                .andReturn();
        JsonNode leadJson = objectMapper.readTree(leadRes.getResponse().getContentAsString());
        UUID leadId = UUID.fromString(leadJson.get("id").asText());

        // WhatsApp activity advances NEW_LEAD -> CONTACTED
        mockMvc.perform(post("/api/v1/leads/" + leadId + "/activities")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "activityType", "WHATSAPP",
                                "subject", "Shared calibration catalog on WhatsApp"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.stage").value("CONTACTED"));

        // Meeting activity advances CONTACTED -> MEETING_SCHEDULED
        MvcResult meetRes = mockMvc.perform(post("/api/v1/leads/" + leadId + "/activities")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "activityType", "MEETING",
                                "subject", "Plant Gauge Scope Discussion",
                                "scheduledAt", "2026-12-25T10:30:00Z",
                                "meetingLocation", "Google Meet"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.stage").value("MEETING_SCHEDULED"))
                .andReturn();
        long ver = objectMapper.readTree(meetRes.getResponse().getContentAsString()).get("version").asLong();

        // CLOSED_LOST without reason fails (400)
        mockMvc.perform(patch("/api/v1/leads/" + leadId)
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "version", ver,
                                "stage", "CLOSED_LOST"
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LOST_REASON_REQUIRED"));

        // Second lead marked CLOSED_LOST WITH reason succeeds
        MvcResult lostLead = mockMvc.perform(post("/api/v1/leads")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "title", "Competitor Price Check",
                                "contactName", "Suresh",
                                "source", "META_ADS"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode lostNode = objectMapper.readTree(lostLead.getResponse().getContentAsString());
        mockMvc.perform(patch("/api/v1/leads/" + lostNode.get("id").asText())
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "version", lostNode.get("version").asLong(),
                                "stage", "CLOSED_LOST",
                                "lostReason", "Customer selected lower local vendor quote"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stage").value("CLOSED_LOST"))
                .andExpect(jsonPath("$.lostReason").value("Customer selected lower local vendor quote"));

        // Promote lead #1 to client
        MvcResult promoted = mockMvc.perform(post("/api/v1/leads/" + leadId + "/promote-client")
                        .session(session).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.clientId").isNotEmpty())
                .andReturn();
        UUID clientId = UUID.fromString(objectMapper.readTree(promoted.getResponse().getContentAsString()).get("clientId").asText());

        // 2. Integration Webhook: Disabled rejected (403), Enabled accepted & deduplicated
        JsonNode configs = objectMapper.readTree(mockMvc.perform(get("/api/v1/integrations/configs").session(session))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        String justdialToken = "";
        for (JsonNode cfg : configs) {
            if ("JUSTDIAL".equals(cfg.get("provider").asText())) {
                justdialToken = cfg.get("webhookToken").asText();
            }
        }
        assertThat(justdialToken).startsWith("zv_");

        // Disabled -> 403
        mockMvc.perform(post("/api/v1/integrations/webhooks/JUSTDIAL")
                        .header("X-Webhook-Token", justdialToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "leadid", "JD-9001", "name", "Vikram Singh", "mobile", "9988776655", "category", "Lab Calibration"))))
                .andExpect(status().isForbidden());

        // Enable JUSTDIAL
        mockMvc.perform(patch("/api/v1/integrations/configs/JUSTDIAL")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("enabled", true, "rotateToken", false))))
                .andExpect(status().isOk());

        // Webhook ingests & deduplicates
        MvcResult wh1 = mockMvc.perform(post("/api/v1/integrations/webhooks/JUSTDIAL")
                        .header("X-Webhook-Token", justdialToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "leadid", "JD-9001", "name", "Vikram Singh", "mobile", "9988776655", "category", "Lab Calibration"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accepted").value(true))
                .andReturn();
        String whLeadId1 = objectMapper.readTree(wh1.getResponse().getContentAsString()).get("leadId").asText();

        MvcResult wh2 = mockMvc.perform(post("/api/v1/integrations/webhooks/JUSTDIAL")
                        .header("X-Webhook-Token", justdialToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "leadid", "JD-9001", "name", "Vikram Singh", "mobile", "9988776655", "category", "Lab Calibration"))))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(objectMapper.readTree(wh2.getResponse().getContentAsString()).get("leadId").asText()).isEqualTo(whLeadId1);

        // 3. CSV Import (Customer DB + Leads) & Export
        String clientCsv = "Client Name,GSTIN,State Code,Primary Contact,Email,Phone\nCSV Precision Co,07AAACC1234A1Z5,07,Anita,anita@csv.test,9123456780\n";
        mockMvc.perform(multipart("/api/v1/integrations/import/clients")
                        .file(new MockMultipartFile("file", "clients.csv", "text/csv", clientCsv.getBytes(StandardCharsets.UTF_8)))
                        .session(session).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.createdCount").value(1));

        byte[] exportedCsv = mockMvc.perform(get("/api/v1/integrations/export/clients.csv").session(session))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        assertThat(new String(exportedCsv, StandardCharsets.UTF_8)).contains("Zenith Hydraulics Pvt Ltd", "CSV Precision Co");

        // 4. NON_GST Quotation + NON_GST Invoice + PDF
        MvcResult nonGstQuote = mockMvc.perform(post("/api/v1/quotations")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "clientId", clientId,
                                "serviceTitle", "Non-GST Consultation",
                                "quoteDate", "2026-12-23",
                                "taxMode", "NON_GST",
                                "siteVisitTaxable", true,
                                "siteVisitCharges", "200.00",
                                "items", List.of(Map.of(
                                        "description", "Field Audit", "qty", "2", "unitRate", "500.00", "gstRate", "18"))
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.taxMode").value("NON_GST"))
                .andExpect(jsonPath("$.cgstAmount").value("0.00"))
                .andExpect(jsonPath("$.totalAmount").value("1200.00"))
                .andReturn();
        UUID qId = UUID.fromString(objectMapper.readTree(nonGstQuote.getResponse().getContentAsString()).get("id").asText());

        mockMvc.perform(post("/api/v1/quotations/" + qId + "/issue").session(session).with(csrf())).andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/quotations/" + qId + "/accept").session(session).with(csrf())).andExpect(status().isOk());

        MvcResult woRes = mockMvc.perform(post("/api/v1/quotations/" + qId + "/convert")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andReturn();
        UUID woId = UUID.fromString(objectMapper.readTree(woRes.getResponse().getContentAsString()).get("id").asText());

        MvcResult nonGstInv = mockMvc.perform(post("/api/v1/invoices")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "workOrderId", woId,
                                "taxMode", "NON_GST"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.taxMode").value("NON_GST"))
                .andExpect(jsonPath("$.totalAmount").value("1200.00"))
                .andReturn();
        UUID invId = UUID.fromString(objectMapper.readTree(nonGstInv.getResponse().getContentAsString()).get("id").asText());

        mockMvc.perform(post("/api/v1/invoices/" + invId + "/finalize").session(session).with(csrf()))
                .andExpect(status().isOk());
        byte[] nonGstPdf = mockMvc.perform(get("/api/v1/invoices/" + invId + "/pdf").session(session))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        assertThat(new String(nonGstPdf, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");

        // 5. Complete Report + 11-stage Pipeline check
        mockMvc.perform(get("/api/v1/reports/complete").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalLeads").value(3))
                .andExpect(jsonPath("$.closedLostLeads").value(1))
                .andExpect(jsonPath("$.totalInvoicesNonGst").value(1));

        byte[] reportCsv = mockMvc.perform(get("/api/v1/reports/complete.csv").session(session))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        assertThat(new String(reportCsv, StandardCharsets.UTF_8)).contains("Zenith Hydraulics Pvt Ltd", "NON_GST", "Vikram Singh");
    }
}
