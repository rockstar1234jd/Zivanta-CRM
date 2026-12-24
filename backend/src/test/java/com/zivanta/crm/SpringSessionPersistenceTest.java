package com.zivanta.crm;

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
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.autoconfigure.exclude=")
class SpringSessionPersistenceTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16.8-alpine");

    @Autowired TestRestTemplate restTemplate;
    @Autowired CompanyRepository companyRepository;
    @Autowired CompanySettingsRepository settingsRepository;
    @Autowired RoleRepository roleRepository;
    @Autowired UserRepository userRepository;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired JdbcTemplate jdbcTemplate;

    private final UUID companyId = UUID.fromString("88888888-8888-8888-8888-888888888888");
    private final UUID userId = UUID.fromString("88880001-0000-0000-0000-000000000001");

    @BeforeEach
    void setup() {
        if (companyRepository.findById(companyId).isEmpty()) {
            CompanyEntity c = new CompanyEntity();
            c.setId(companyId);
            c.setCode("SESS_CO");
            c.setLegalName("Session Test Co");
            companyRepository.save(c);

            CompanySettingsEntity s = new CompanySettingsEntity();
            s.setCompanyId(companyId);
            settingsRepository.save(s);

            RoleEntity r = roleRepository.findByCode("ADMIN").orElseThrow();
            UserEntity u = new UserEntity();
            u.setId(userId);
            u.setCompanyId(companyId);
            u.setEmail("session-admin@test.local");
            u.setFullName("Session Admin");
            u.setPasswordHash(passwordEncoder.encode("SessionPass@123"));
            u.setRoles(Set.of(r));
            userRepository.save(u);
        }
    }

    @Test
    void loginPersistsSessionInPostgreSqlAndAuthenticatesFollowUpRequest() {
        ResponseEntity<Map> csrfResp = restTemplate.getForEntity("/api/v1/auth/csrf", Map.class);
        assertThat(csrfResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<String> csrfCookies = csrfResp.getHeaders().get(HttpHeaders.SET_COOKIE);
        assertThat(csrfCookies).isNotEmpty();

        String xsrfCookie = csrfCookies.stream()
                .filter(c -> c.startsWith("XSRF-TOKEN="))
                .findFirst()
                .orElseThrow();
        String xsrfToken = xsrfCookie.substring("XSRF-TOKEN=".length()).split(";")[0];

        HttpHeaders loginHeaders = new HttpHeaders();
        loginHeaders.setContentType(MediaType.APPLICATION_JSON);
        loginHeaders.add(HttpHeaders.COOKIE, "XSRF-TOKEN=" + xsrfToken);
        loginHeaders.add("X-XSRF-TOKEN", xsrfToken);

        ResponseEntity<Map> loginResp = restTemplate.postForEntity(
                "/api/v1/auth/login",
                new HttpEntity<>(Map.of("email", "session-admin@test.local", "password", "SessionPass@123"), loginHeaders),
                Map.class
        );
        assertThat(loginResp.getStatusCode()).isEqualTo(HttpStatus.OK);

        String sessionCookie = loginResp.getHeaders().getOrEmpty(HttpHeaders.SET_COOKIE).stream()
                .filter(c -> c.startsWith("ZIVANTA_SESSION="))
                .findFirst()
                .orElseThrow();
        String sessionCookiePair = sessionCookie.split(";")[0];

        Integer persistedRows = jdbcTemplate.queryForObject(
                "SELECT count(*) FROM SPRING_SESSION WHERE PRINCIPAL_NAME = ?",
                Integer.class,
                "session-admin@test.local"
        );
        assertThat(persistedRows).isGreaterThanOrEqualTo(1);

        HttpHeaders meHeaders = new HttpHeaders();
        meHeaders.add(HttpHeaders.COOKIE, sessionCookiePair);
        ResponseEntity<Map> meResp = restTemplate.exchange(
                "/api/v1/auth/me",
                HttpMethod.GET,
                new HttpEntity<>(meHeaders),
                Map.class
        );
        assertThat(meResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(meResp.getBody()).containsEntry("email", "session-admin@test.local");
    }
}
