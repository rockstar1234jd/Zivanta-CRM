package com.zivanta.crm.config;

import org.junit.jupiter.api.Test;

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
