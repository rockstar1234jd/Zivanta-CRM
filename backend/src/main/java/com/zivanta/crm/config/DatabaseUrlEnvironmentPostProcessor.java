package com.zivanta.crm.config;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.env.EnvironmentPostProcessor;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.util.StringUtils;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Converts cloud-style {@code DATABASE_URL} / {@code POSTGRES_URL} connection strings
 * (for example from Neon, Supabase, Render, or Railway) into Spring DataSource properties
 * when explicit {@code SPRING_DATASOURCE_URL} or {@code POSTGRES_HOST} values are not supplied.
 */
public class DatabaseUrlEnvironmentPostProcessor implements EnvironmentPostProcessor, Ordered {

    private static final String PROPERTY_SOURCE_NAME = "zivantaDatabaseUrlProperties";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        if (StringUtils.hasText(environment.getProperty("SPRING_DATASOURCE_URL"))
                || StringUtils.hasText(environment.getProperty("POSTGRES_HOST"))) {
            return;
        }

        String rawUrl = firstNonBlank(
                environment.getProperty("DATABASE_URL"),
                environment.getProperty("POSTGRES_URL"),
                environment.getProperty("POSTGRES_URL_NON_POOLING")
        );
        if (!StringUtils.hasText(rawUrl)) {
            return;
        }

        Map<String, Object> parsed = parsePostgresUrl(rawUrl.trim());
        if (!parsed.isEmpty()) {
            environment.getPropertySources().addFirst(new MapPropertySource(PROPERTY_SOURCE_NAME, parsed));
        }
    }

    static Map<String, Object> parsePostgresUrl(String rawUrl) {
        if (rawUrl.startsWith("jdbc:")) {
            return Map.of("spring.datasource.url", rawUrl);
        }
        if (!rawUrl.startsWith("postgres://") && !rawUrl.startsWith("postgresql://")) {
            return Map.of();
        }

        URI uri = URI.create(rawUrl);
        String host = uri.getHost();
        if (!StringUtils.hasText(host)) {
            return Map.of();
        }

        int port = uri.getPort() > 0 ? uri.getPort() : 5432;
        String dbName = uri.getPath() != null ? uri.getPath().replaceFirst("^/", "") : "";
        if (!StringUtils.hasText(dbName)) {
            dbName = "postgres";
        }

        String filteredQuery = filterQueryParams(uri.getRawQuery());
        String jdbcUrl = "jdbc:postgresql://" + host + ":" + port + "/" + dbName
                + (StringUtils.hasText(filteredQuery) ? "?" + filteredQuery : "");

        Map<String, Object> props = new LinkedHashMap<>();
        props.put("spring.datasource.url", jdbcUrl);

        String userInfo = uri.getRawUserInfo();
        if (StringUtils.hasText(userInfo)) {
            int colonIdx = userInfo.indexOf(':');
            if (colonIdx >= 0) {
                props.put("spring.datasource.username", urlDecode(userInfo.substring(0, colonIdx)));
                props.put("spring.datasource.password", urlDecode(userInfo.substring(colonIdx + 1)));
            } else {
                props.put("spring.datasource.username", urlDecode(userInfo));
            }
        }
        return props;
    }

    private static String filterQueryParams(String rawQuery) {
        if (!StringUtils.hasText(rawQuery)) {
            return "";
        }
        return Arrays.stream(rawQuery.split("&"))
                .filter(StringUtils::hasText)
                .filter(pair -> !pair.toLowerCase().startsWith("channel_binding="))
                .collect(Collectors.joining("&"));
    }

    private static String urlDecode(String value) {
        return URLDecoder.decode(value, StandardCharsets.UTF_8);
    }

    private static String firstNonBlank(String... candidates) {
        for (String candidate : candidates) {
            if (StringUtils.hasText(candidate)) {
                return candidate;
            }
        }
        return null;
    }

    @Override
    public int getOrder() {
        return Ordered.LOWEST_PRECEDENCE;
    }
}
