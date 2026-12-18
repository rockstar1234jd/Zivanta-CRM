package com.zivanta.crm.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {
    @Bean
    public OpenAPI zivantaOpenApi() {
        return new OpenAPI().info(new Info()
                .title("Zivanta CRM API")
                .version("v1")
                .description("Offline-first modular monolith API for Zivanta Technical Solution and Services"));
    }
}
