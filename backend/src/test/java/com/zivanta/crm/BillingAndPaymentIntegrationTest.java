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
class BillingAndPaymentIntegrationTest {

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

    private final UUID companyId = UUID.fromString("66666666-6666-6666-6666-666666666666");
    private final UUID adminId = UUID.fromString("66660001-0000-0000-0000-000000000001");
    private final String adminEmail = "billing-admin@test.local";
    private final String password = "BillingPassword@123";
    private UUID clientId;

    @BeforeEach
    void setup() {
        if (companyRepository.findById(companyId).isEmpty()) {
            CompanyEntity c = new CompanyEntity();
            c.setId(companyId);
            c.setCode("BILL_CO");
            c.setLegalName("Zivanta Billing Test Co");
            companyRepository.save(c);

            CompanySettingsEntity s = new CompanySettingsEntity();
            s.setCompanyId(companyId);
            s.setStateCode("07");
            s.setEmail("billing@test.local");
            settingsRepository.save(s);

            RoleEntity r = roleRepository.findByCode("ADMIN").orElseThrow();
            UserEntity u = new UserEntity();
            u.setId(adminId);
            u.setCompanyId(companyId);
            u.setEmail(adminEmail);
            u.setFullName("Billing Admin");
            u.setPasswordHash(passwordEncoder.encode(password));
            u.setRoles(Set.of(r));
            userRepository.save(u);

            ClientDto client = clientService.create(companyId, adminId, new ClientCreateRequest(
                    null, "Original Billed Client", null, "07", null,
                    List.of(new ContactInput(null, "Finance Lead", "CFO", "fin@client.local", "9222222222", true)),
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
    void fullWorkflowAdvanceAllocationOverAllocationConcurrencySnapshotAndSync() throws Exception {
        MockHttpSession session = login();

        // 1. A02 fixture: 2 x 450 = 900 + 81 CGST + 81 SGST + 500 = 1562.00
        MvcResult qRes = mockMvc.perform(post("/api/v1/quotations")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "clientId", clientId,
                                "serviceTitle", "Calibration & Test Bench",
                                "quoteDate", "2026-11-05",
                                "taxMode", "INTRA_STATE",
                                "siteVisitTaxable", false,
                                "discountAmount", "0.00",
                                "siteVisitCharges", "500.00",
                                "items", List.of(Map.of(
                                        "description", "Pressure Gauge", "qty", "2", "unitRate", "450.00", "gstRate", "18"))
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.totalAmount").value("1562.00"))
                .andReturn();
        UUID quoteId = UUID.fromString(objectMapper.readTree(qRes.getResponse().getContentAsString()).get("id").asText());

        mockMvc.perform(post("/api/v1/quotations/" + quoteId + "/issue").session(session).with(csrf())).andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/quotations/" + quoteId + "/accept").session(session).with(csrf())).andExpect(status().isOk());

        MvcResult woRes = mockMvc.perform(post("/api/v1/quotations/" + quoteId + "/convert")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode wo = objectMapper.readTree(woRes.getResponse().getContentAsString());
        UUID woId = UUID.fromString(wo.get("id").asText());
        UUID woItemId = UUID.fromString(wo.get("items").get(0).get("id").asText());

        // 2. A15: Record advance payment BEFORE invoice exists (₹1000.00)
        MvcResult advRes = mockMvc.perform(post("/api/v1/payments")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "clientId", clientId,
                                "workOrderId", woId,
                                "amount", "1000.00",
                                "paymentDate", "2026-11-06",
                                "method", "UPI",
                                "referenceNo", "UPI-ADV-001",
                                "advance", true
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.unallocatedAmount").value("1000.00"))
                .andReturn();
        UUID advPaymentId = UUID.fromString(objectMapper.readTree(advRes.getResponse().getContentAsString()).get("id").asText());

        // 3. Complete work order
        mockMvc.perform(post("/api/v1/work-orders/" + woId + "/completions")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "completionDate", "2026-11-12",
                                "checklistPassed", true,
                                "items", List.of(Map.of("workOrderItemId", woItemId, "qtyCompleted", "2.000"))
                        ))))
                .andExpect(status().isCreated());

        // 4. Create invoice draft from completed WO
        MvcResult invDraftRes = mockMvc.perform(post("/api/v1/invoices")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "workOrderId", woId,
                                "invoiceDate", "2026-11-12",
                                "dueDate", "2026-12-30"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.totalAmount").value("1562.00"))
                .andReturn();
        UUID invoiceId = UUID.fromString(objectMapper.readTree(invDraftRes.getResponse().getContentAsString()).get("id").asText());

        // 5. A10: Simultaneous finalize calls -> exactly 1 ISSUED, 1 conflict (409)
        ExecutorService pool = Executors.newFixedThreadPool(2);
        Callable<Integer> finalizeTask = () -> mockMvc.perform(
                        post("/api/v1/invoices/" + invoiceId + "/finalize").session(session).with(csrf()))
                .andReturn().getResponse().getStatus();
        List<Future<Integer>> results = pool.invokeAll(List.of(finalizeTask, finalizeTask));
        pool.shutdown();
        List<Integer> codes = List.of(results.get(0).get(), results.get(1).get());
        assertThat(codes).containsExactlyInAnyOrder(200, 409);

        MvcResult issuedInvRes = mockMvc.perform(get("/api/v1/invoices/" + invoiceId).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ISSUED"))
                .andExpect(jsonPath("$.derivedPaymentStatus").value("UNPAID"))
                .andExpect(jsonPath("$.invoiceNumber").isNotEmpty())
                .andReturn();
        String issuedNumber = objectMapper.readTree(issuedInvRes.getResponse().getContentAsString()).get("invoiceNumber").asText();
        assertThat(issuedNumber).startsWith("ZTSS/INV/");

        // 6. A16: Rename client AFTER finalize; issued snapshot & PDF remain immutable
        JsonNode clientJson = objectMapper.readTree(mockMvc.perform(get("/api/v1/clients/" + clientId).session(session))
                .andReturn().getResponse().getContentAsString());
        mockMvc.perform(patch("/api/v1/clients/" + clientId)
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "version", clientJson.get("version").asLong(),
                                "name", "Renamed Client Later",
                                "stateCode", "07"
                        ))))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/invoices/" + invoiceId).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.issuedSnapshot.clientName").value("Original Billed Client"));

        byte[] pdfBytes = mockMvc.perform(get("/api/v1/invoices/" + invoiceId + "/pdf").session(session))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        assertThat(new String(pdfBytes, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");

        // 7. Allocate ₹1000 advance -> PARTIAL, balanceDue 562.00
        mockMvc.perform(post("/api/v1/payments/" + advPaymentId + "/allocate")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", invoiceId,
                                "allocatedAmount", "1000.00"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unallocatedAmount").value("0.00"));

        mockMvc.perform(get("/api/v1/invoices/" + invoiceId).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.derivedPaymentStatus").value("PARTIAL"))
                .andExpect(jsonPath("$.paidAmount").value("1000.00"))
                .andExpect(jsonPath("$.balanceDue").value("562.00"));

        // Over-allocation check from exhausted payment -> 409 Conflict
        mockMvc.perform(post("/api/v1/payments/" + advPaymentId + "/allocate")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", invoiceId,
                                "allocatedAmount", "100.00"
                        ))))
                .andExpect(status().isConflict());

        // Record & allocate remaining ₹562.00 -> PAID
        mockMvc.perform(post("/api/v1/payments")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "clientId", clientId,
                                "workOrderId", woId,
                                "amount", "562.00",
                                "paymentDate", "2026-11-14",
                                "method", "NEFT_RTGS",
                                "referenceNo", "NEFT-BAL-002",
                                "advance", false,
                                "allocateInvoiceId", invoiceId
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.unallocatedAmount").value("0.00"));

        mockMvc.perform(get("/api/v1/invoices/" + invoiceId).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.derivedPaymentStatus").value("PAID"))
                .andExpect(jsonPath("$.balanceDue").value("0.00"));

        // 8. Dashboard & Pipeline verification
        mockMvc.perform(get("/api/v1/dashboard/summary").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.billedTotalInr").value("1562.00"))
                .andExpect(jsonPath("$.receivedTotalInr").value("1562.00"))
                .andExpect(jsonPath("$.outstandingTotalInr").value("0.00"));

        mockMvc.perform(get("/api/v1/pipeline").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.entityId == '" + invoiceId + "')].stage").value("PAYMENT_STATUS"))
                .andExpect(jsonPath("$[?(@.entityId == '" + invoiceId + "')].status").value("PAID"));

        // 9. Sync rejects INVOICE FINALIZE offline mutation
        mockMvc.perform(post("/api/v1/sync/push")
                        .session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "deviceId", "dev-1",
                                "operations", List.of(Map.of(
                                        "operationId", UUID.randomUUID(),
                                        "entityType", "INVOICE",
                                        "entityId", invoiceId,
                                        "action", "FINALIZE",
                                        "payload", Map.of()
                                ))
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("REJECTED"))
                .andExpect(jsonPath("$.results[0].errorCode").value("ONLINE_REQUIRED_ACTION"));
    }
}
