package com.zivanta.crm;

import com.zivanta.crm.config.DevDataSeeder;
import com.zivanta.crm.security.UserEntity;
import com.zivanta.crm.security.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@Testcontainers
@ActiveProfiles("test")
@TestPropertySource(properties = "zivanta.seed.demo=true")
class DevDataSeederRepairTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16.8-alpine");

    @Autowired DevDataSeeder seeder;
    @Autowired UserRepository userRepository;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired JdbcTemplate jdbcTemplate;

    @Test
    void seedsAdminWithDefaultCredentialsAndRepairsBlankEmailRow() {
        UserEntity initial = userRepository.findById(DevDataSeeder.DEMO_ADMIN_ID).orElseThrow();
        assertThat(initial.getEmail()).isEqualTo("admin@zivanta.com");
        assertThat(passwordEncoder.matches("admin@123", initial.getPasswordHash())).isTrue();

        // Simulate earlier blank-email row from empty env default and verify re-running seeder repairs it cleanly
        jdbcTemplate.update("UPDATE users SET email = '' WHERE id = ?", DevDataSeeder.DEMO_ADMIN_ID);
        seeder.run();

        UserEntity repaired = userRepository.findById(DevDataSeeder.DEMO_ADMIN_ID).orElseThrow();
        assertThat(repaired.getEmail()).isEqualTo("admin@zivanta.com");
        assertThat(passwordEncoder.matches("admin@123", repaired.getPasswordHash())).isTrue();
    }
}
