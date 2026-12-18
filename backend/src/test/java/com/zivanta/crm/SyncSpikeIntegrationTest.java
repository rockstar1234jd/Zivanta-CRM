package com.zivanta.crm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zivanta.crm.client.ClientRepository;
import com.zivanta.crm.company.CompanyEntity;
import com.zivanta.crm.company.CompanyRepository;
import com.zivanta.crm.company.CompanySettingsEntity;
import com.zivanta.crm.company.CompanySettingsRepository;
import com.zivanta.crm.security.RoleEntity;
import com.zivanta.crm.security.RoleRepository;
import com.zivanta.crm.security.UserEntity;
import com.zivanta.crm.security.UserRepository;
import jakarta.servlet.http.Cookie;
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

import java.util.ArrayList;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
@ActiveProfiles("test")
class SyncSpikeIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16.8-alpine");

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;
    @Autowired CompanyRepository companyRepository;
    @Autowired CompanySettingsRepository settingsRepository;
    @Autowired RoleRepository roleRepository;
    @Autowired UserRepository userRepository;
    @Autowired ClientRepository clientRepository;
    @Autowired PasswordEncoder passwordEncoder;

    private UUID companyAId;
    private UUID companyBId;
    private final String adminEmail = "admin-a@test.local";
    private final String opsEmail = "ops-a@test.local";
    private final String adminBEmail = "admin-b@test.local";
    private final String password = "TestPassword@123!";

    @BeforeEach
    void setupTenantsAndUsers() {
        companyAId = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
        companyBId = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
        ensureCompany(companyAId, "COMP_A", "Company A Test");
        ensureCompany(companyBId, "COMP_B", "Company B Test");

        ensureUser(UUID.fromString("aaaa0001-0000-0000-0000-000000000001"), companyAId, adminEmail, "ADMIN");
        ensureUser(UUID.fromString("aaaa0001-0000-0000-0000-000000000002"), companyAId, opsEmail, "OPERATIONS");
        ensureUser(UUID.fromString("bbbb0001-0000-0000-0000-000000000001"), companyBId, adminBEmail, "ADMIN");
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
            RoleEntity role = roleRepository.findByCode(roleCode).orElseThrow();
            UserEntity u = new UserEntity();
            u.setId(id);
            u.setCompanyId(companyId);
            u.setEmail(email);
            u.setFullName(email);
            u.setPasswordHash(passwordEncoder.encode(password));
            u.setRoles(Set.of(role));
            userRepository.save(u);
        }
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
    void unauthenticatedRequestsReturn401() throws Exception {
        mockMvc.perform(get("/api/v1/clients"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    void pushIdempotencyConflictResolutionAndTenantIsolation() throws Exception {
        MockHttpSession adminASession = login(adminEmail);
        MockHttpSession opsASession = login(opsEmail);
        MockHttpSession adminBSession = login(adminBEmail);

        UUID clientId = UUID.randomUUID();
        UUID createOpId = UUID.randomUUID();
        Map<String, Object> createOp = Map.of(
                "operationId", createOpId,
                "entityType", "CLIENT",
                "entityId", clientId,
                "action", "CREATE",
                "payload", Map.of(
                        "name", "Synthetic Gauge Works",
                        "stateCode", "07",
                        "notes", "Created offline"
                )
        );

        // 1. OPERATIONS role cannot mutate clients via sync
        mockMvc.perform(post("/api/v1/sync/push")
                        .session(opsASession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("deviceId", "ops-phone", "operations", List.of(createOp)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("FORBIDDEN"));

        // 2. ADMIN pushes CREATE
        mockMvc.perform(post("/api/v1/sync/push")
                        .session(adminASession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("deviceId", "phone-1", "operations", List.of(createOp)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("APPLIED"))
                .andExpect(jsonPath("$.results[0].replayed").value(false))
                .andExpect(jsonPath("$.results[0].serverVersion").value(0));

        // 3. Retry same operationId + payload -> replayed = true, no duplicate
        mockMvc.perform(post("/api/v1/sync/push")
                        .session(adminASession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("deviceId", "phone-1", "operations", List.of(createOp)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("APPLIED"))
                .andExpect(jsonPath("$.results[0].replayed").value(true));

        // 4. Reuse same operationId with different payload -> REJECTED
        Map<String, Object> tamperedOp = Map.of(
                "operationId", createOpId,
                "entityType", "CLIENT",
                "entityId", clientId,
                "action", "CREATE",
                "payload", Map.of("name", "Tampered Name")
        );
        mockMvc.perform(post("/api/v1/sync/push")
                        .session(adminASession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("deviceId", "phone-1", "operations", List.of(tamperedOp)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("REJECTED"))
                .andExpect(jsonPath("$.results[0].errorCode").value("IDEMPOTENCY_KEY_REUSE"));

        // 5. Cross-tenant isolation: Company B cannot read or pull Company A's client
        mockMvc.perform(get("/api/v1/clients/{id}", clientId).session(adminBSession))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/sync/pull?cursor=0&limit=50").session(adminBSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items").isEmpty());

        // 6. Device A updates version 0 -> 1
        Map<String, Object> updateA = Map.of(
                "operationId", UUID.randomUUID(),
                "entityType", "CLIENT",
                "entityId", clientId,
                "action", "UPDATE",
                "baseVersion", 0,
                "payload", Map.of("name", "Synthetic Gauge Works Updated-A", "stateCode", "07")
        );
        mockMvc.perform(post("/api/v1/sync/push")
                        .session(adminASession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("deviceId", "phone-1", "operations", List.of(updateA)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("APPLIED"))
                .andExpect(jsonPath("$.results[0].serverVersion").value(1));

        // 7. Device B pushes stale baseVersion=0 -> CONFLICT with canonical serverEntity
        Map<String, Object> staleUpdateB = Map.of(
                "operationId", UUID.randomUUID(),
                "entityType", "CLIENT",
                "entityId", clientId,
                "action", "UPDATE",
                "baseVersion", 0,
                "payload", Map.of("name", "Synthetic Gauge Works Stale-B", "stateCode", "07")
        );
        mockMvc.perform(post("/api/v1/sync/push")
                        .session(adminASession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("deviceId", "laptop-2", "operations", List.of(staleUpdateB)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("CONFLICT"))
                .andExpect(jsonPath("$.results[0].serverVersion").value(1))
                .andExpect(jsonPath("$.results[0].canonicalEntity.name").value("Synthetic Gauge Works Updated-A"));

        // 8. Resolve conflict with current baseVersion=1 -> APPLIED version 2
        Map<String, Object> resolveOp = Map.of(
                "operationId", UUID.randomUUID(),
                "entityType", "CLIENT",
                "entityId", clientId,
                "action", "RESOLVE_CONFLICT",
                "baseVersion", 1,
                "payload", Map.of("name", "Synthetic Gauge Works Merged", "stateCode", "07")
        );
        mockMvc.perform(post("/api/v1/sync/push")
                        .session(adminASession)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("deviceId", "laptop-2", "operations", List.of(resolveOp)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("APPLIED"))
                .andExpect(jsonPath("$.results[0].serverVersion").value(2));
    }

    @Test
    void concurrentWritesProduceGapFreeChangeFeedAndPaginateCleanly() throws Exception {
        MockHttpSession session = login(adminEmail);

        MvcResult statusBefore = mockMvc.perform(get("/api/v1/sync/status").session(session))
                .andExpect(status().isOk())
                .andReturn();
        long startCursor = objectMapper.readTree(statusBefore.getResponse().getContentAsString())
                .get("latestCursor").asLong();

        int count = 6;
        ExecutorService pool = Executors.newFixedThreadPool(4);
        List<Callable<Integer>> tasks = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            final int idx = i;
            tasks.add(() -> {
                Map<String, Object> op = Map.of(
                        "operationId", UUID.randomUUID(),
                        "entityType", "CLIENT",
                        "entityId", UUID.randomUUID(),
                        "action", "CREATE",
                        "payload", Map.of("name", "Concurrent Client " + idx)
                );
                MvcResult res = mockMvc.perform(post("/api/v1/sync/push")
                                .session(session)
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(objectMapper.writeValueAsString(Map.of("deviceId", "thread-" + idx, "operations", List.of(op)))))
                        .andReturn();
                return res.getResponse().getStatus();
            });
        }
        List<Future<Integer>> futures = pool.invokeAll(tasks);
        pool.shutdown();
        for (Future<Integer> f : futures) {
            assertThat(f.get()).isEqualTo(200);
        }

        // Pull with limit=2 across pages
        long cursor = startCursor;
        List<Long> seqs = new ArrayList<>();
        boolean hasMore = true;
        while (hasMore) {
            MvcResult pullRes = mockMvc.perform(get("/api/v1/sync/pull")
                            .param("cursor", String.valueOf(cursor))
                            .param("limit", "2")
                            .session(session))
                    .andExpect(status().isOk())
                    .andReturn();
            JsonNode root = objectMapper.readTree(pullRes.getResponse().getContentAsString());
            for (JsonNode item : root.get("items")) {
                seqs.add(item.get("seq").asLong());
            }
            cursor = root.get("nextCursor").asLong();
            hasMore = root.get("hasMore").asBoolean();
        }

        assertThat(seqs).hasSize(count);
        for (int i = 0; i < count; i++) {
            assertThat(seqs.get(i)).isEqualTo(startCursor + i + 1);
        }
    }
}
