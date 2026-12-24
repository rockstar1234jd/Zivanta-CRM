package com.zivanta.crm.config;

import org.junit.jupiter.api.Test;
import org.springframework.boot.SpringApplication;
import org.springframework.core.env.MapPropertySource;
import org.springframework.mock.env.MockEnvironment;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class DatabaseUrlEnvironmentPostProcessorTest {

    @Test
    void parsesNeonPostgresUrlWithEncodedCredentialsAndChannelBinding() {
        Map<String, Object> parsed = DatabaseUrlEnvironmentPostProcessor.parsePostgresUrl(
                "postgresql://zivanta_user:p%40ss%23word@ep-cool-leaf.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
        );

        assertThat(parsed.get("spring.datasource.url"))
                .isEqualTo("jdbc:postgresql://ep-cool-leaf.us-east-1.aws.neon.tech:5432/neondb?sslmode=require");
        assertThat(parsed.get("spring.datasource.username")).isEqualTo("zivanta_user");
        assertThat(parsed.get("spring.datasource.password")).isEqualTo("p@ss#word");
    }

    @Test
    void prefersDatabaseUrlUnpooledEvenWhenNeonPostgresHostIsSet() {
        MockEnvironment env = new MockEnvironment();
        env.getPropertySources().addLast(new MapPropertySource("env", Map.of(
                "POSTGRES_HOST", "ep-pooler.us-east-1.aws.neon.tech",
                "DATABASE_URL", "postgresql://pooled:p1@ep-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require",
                "DATABASE_URL_UNPOOLED", "postgresql://direct:p2@ep-direct.us-east-1.aws.neon.tech/neondb?sslmode=require"
        )));

        new DatabaseUrlEnvironmentPostProcessor().postProcessEnvironment(env, new SpringApplication());

        assertThat(env.getProperty("spring.datasource.url"))
                .isEqualTo("jdbc:postgresql://ep-direct.us-east-1.aws.neon.tech:5432/neondb?sslmode=require");
        assertThat(env.getProperty("spring.datasource.username")).isEqualTo("direct");
        assertThat(env.getProperty("spring.datasource.password")).isEqualTo("p2");
    }

    @Test
    void parsesShortPostgresSchemeWithExplicitPort() {
        Map<String, Object> parsed = DatabaseUrlEnvironmentPostProcessor.parsePostgresUrl(
                "postgres://dbuser:secret@db.internal:5433/zivanta_crm"
        );

        assertThat(parsed.get("spring.datasource.url"))
                .isEqualTo("jdbc:postgresql://db.internal:5433/zivanta_crm");
        assertThat(parsed.get("spring.datasource.username")).isEqualTo("dbuser");
        assertThat(parsed.get("spring.datasource.password")).isEqualTo("secret");
    }
}
