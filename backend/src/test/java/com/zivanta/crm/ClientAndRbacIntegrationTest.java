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
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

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
class ClientAndRbacIntegrationTest {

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

    private final UUID companyA = UUID.fromString("11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private final UUID companyB = UUID.fromString("22222222-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
    private final String adminEmail = "rbac-admin@test.local";
    private final String salesEmail = "rbac-sales@test.local";
    private final String opsEmail = "rbac-ops@test.local";
    private final String adminBEmail = "rbac-admin-b@test.local";
    private final String password = "StrongPassword@123";

    @BeforeEach
    void setup() {
        ensureCompany(companyA, "RBAC_A", "RBAC Co A");
        ensureCompany(companyB, "RBAC_B", "RBAC Co B");
        ensureUser(UUID.fromString("11110001-0000-0000-0000-000000000001"), companyA, adminEmail, "ADMIN");
        ensureUser(UUID.fromString("11110001-0000-0000-0000-000000000002"), companyA, salesEmail, "SALES");
        ensureUser(UUID.fromString("11110001-0000-0000-0000-000000000003"), companyA, opsEmail, "OPERATIONS");
        ensureUser(UUID.fromString("22220001-0000-0000-0000-000000000001"), companyB, adminBEmail, "ADMIN");
    }

    private void ensureCompany(UUID id, String code, String name) {
        if (companyRepository.findById(id).isEmpty()) {
            CompanyEntity c = new CompanyEntity();
            c.setId(id);
            c.setCode(code);
            c.setLegalName(name);
            companyRepository.save(c);

            CompanySettingsEntity s = new CompanySettingsEntity();
            s.setCompanyId(id);
            settingsRepository.save(s);
        }
    }

    private void ensureUser(UUID id, UUID companyId, String email, String roleCode) {
        if (userRepository.findByEmailIgnoreCase(email).isEmpty()) {
            RoleEntity r = roleRepository.findByCode(roleCode).orElseThrow();
            UserEntity u = new UserEntity();
            u.setId(id);
            u.setCompanyId(companyId);
            u.setEmail(email);
            u.setFullName(email);
            u.setPasswordHash(passwordEncoder.encode(password));
            u.setRoles(Set.of(r));
            userRepository.save(u);
        }
    }

    private MockHttpSession login(String email, String pwd) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/auth/login")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("email", email, "password", pwd))))
                .andExpect(status().isOk())
                .andReturn();
        return (MockHttpSession) res.getRequest().getSession(false);
    }

    @Test
    void rbacEnforcedOnSettingsUsersAndClients() throws Exception {
        MockHttpSession adminSession = login(adminEmail, password);
        MockHttpSession salesSession = login(salesEmail, password);
        MockHttpSession opsSession = login(opsEmail, password);
        MockHttpSession adminBSession = login(adminBEmail, password);

        // 1. SALES & OPERATIONS can read settings, but only ADMIN can update
        mockMvc.perform(get("/api/v1/settings/company").session(salesSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.legalName").value("RBAC Co A"));

        MvcResult settingsRes = mockMvc.perform(get("/api/v1/settings/company").session(adminSession))
                .andExpect(status().isOk())
                .andReturn();
        long settingsVersion = objectMapper.readTree(settingsRes.getResponse().getContentAsString()).get("version").asLong();

        Map<String, Object> validSettingsPatch = Map.ofEntries(
                Map.entry("version", settingsVersion),
                Map.entry("legalName", "RBAC Co A Updated"),
                Map.entry("tradeName", "RBAC A"),
                Map.entry("gstin", "07ABCDE1234F1Z5"),
                Map.entry("stateCode", "07"),
                Map.entry("addressLine", "Plot 10, Demo Park"),
                Map.entry("email", "contact@rbac-a.local"),
                Map.entry("phone", "+91 9000000009"),
                Map.entry("upiId", "demo@upi"),
                Map.entry("defaultTermsText", "Valid 30 days"),
                Map.entry("defaultPaymentTermsText", "70% advance, 30% on completion"),
                Map.entry("quoteValidityDays", 30),
                Map.entry("advancePct", new BigDecimal("70.00")),
                Map.entry("balancePct", new BigDecimal("30.00")),
                Map.entry("fyStartMonth", 4),
                Map.entry("siteVisitTaxable", false),
                Map.entry("roundingMode", "HALF_UP"),
                Map.entry("offlineSessionTtlHours", 168)
        );

        mockMvc.perform(patch("/api/v1/settings/company")
                        .session(salesSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validSettingsPatch)))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/v1/settings/company")
                        .session(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validSettingsPatch)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.legalName").value("RBAC Co A Updated"));

        // 2. User admin: SALES denied, ADMIN can create & cannot deactivate last ADMIN
        mockMvc.perform(get("/api/v1/users").session(salesSession))
                .andExpect(status().isForbidden());

        MvcResult createdUserRes = mockMvc.perform(post("/api/v1/users")
                        .session(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "new-tech@test.local",
                                "fullName", "New Technician",
                                "password", "Technician@1234",
                                "roles", List.of("OPERATIONS")
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.roles[0]").value("OPERATIONS"))
                .andReturn();

        JsonNode createdUser = objectMapper.readTree(createdUserRes.getResponse().getContentAsString());
        UUID createdUserId = UUID.fromString(createdUser.get("id").asText());

        // Company B cannot update Company A's user
        mockMvc.perform(patch("/api/v1/users/{id}", createdUserId)
                        .session(adminBSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "version", 0,
                                "fullName", "Hijacked",
                                "active", false,
                                "roles", List.of("OPERATIONS")
                        ))))
                .andExpect(status().isNotFound());

        // Last active ADMIN protection
        mockMvc.perform(patch("/api/v1/users/{id}", UUID.fromString("11110001-0000-0000-0000-000000000001"))
                        .session(adminSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "version", 0,
                                "fullName", "Admin",
                                "active", false,
                                "roles", List.of("ADMIN")
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LAST_ADMIN_PROTECTED"));

        // 3. OPERATIONS cannot create clients; SALES can create multi-contact/address & read timeline
        Map<String, Object> clientReq = Map.of(
                "name", "Delta Metrology Labs",
                "gstin", "07AAACD1234A1Z5",
                "stateCode", "07",
                "contacts", List.of(
                        Map.of("name", "Ananya", "designation", "QA Lead", "email", "ananya@delta.local", "phone", "9000000111", "isPrimary", true),
                        Map.of("name", "Vikram", "designation", "Purchase", "email", "vikram@delta.local", "phone", "9000000222", "isPrimary", false)
                ),
                "addresses", List.of(
                        Map.of("addressType", "BILLING", "line1", "Plot 12, Industrial Area", "city", "New Delhi", "state", "Delhi", "stateCode", "07", "pincode", "110020", "isDefault", true),
                        Map.of("addressType", "SERVICE", "line1", "Unit 3, Site Complex", "city", "Noida", "state", "UP", "stateCode", "09", "pincode", "201301", "isDefault", false)
                )
        );

        mockMvc.perform(post("/api/v1/clients")
                        .session(opsSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(clientReq)))
                .andExpect(status().isForbidden());

        MvcResult createdClientRes = mockMvc.perform(post("/api/v1/clients")
                        .session(salesSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(clientReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.contacts.length()").value(2))
                .andExpect(jsonPath("$.addresses.length()").value(2))
                .andReturn();

        UUID clientId = UUID.fromString(objectMapper.readTree(createdClientRes.getResponse().getContentAsString()).get("id").asText());

        mockMvc.perform(get("/api/v1/clients/{id}/timeline", clientId).session(opsSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].action").value("CLIENT_CREATED"));

        mockMvc.perform(get("/api/v1/clients/{id}/timeline", clientId).session(adminBSession))
                .andExpect(status().isNotFound());

        // 4. Dashboard reflects actual active client count
        mockMvc.perform(get("/api/v1/dashboard/summary").session(opsSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activeClients").value(1));

        // 5. Password change
        mockMvc.perform(post("/api/v1/auth/change-password")
                        .session(salesSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "currentPassword", "WrongPassword",
                                "newPassword", "UpdatedStrong@999"
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_CURRENT_PASSWORD"));

        mockMvc.perform(post("/api/v1/auth/change-password")
                        .session(salesSession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "currentPassword", password,
                                "newPassword", "UpdatedStrong@999"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changed").value(true));

        login(salesEmail, "UpdatedStrong@999");
    }
}
