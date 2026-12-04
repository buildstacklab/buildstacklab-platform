package com.leetcode.problem.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Exposes the OpenAPI 3 specification (/v3/api-docs) and Swagger UI (/swagger-ui.html)
 * with JWT Bearer authentication metadata for TypeScript SDK generation and inspection.
 */
@Configuration
public class OpenApiConfig {

    public static final String BEARER_AUTH_SCHEME = "bearerAuth";

    @Bean
    public OpenAPI buildStackLabOpenAPI() {
        return new OpenAPI()
                .info(new Info()
                        .title("BuildStackLab Platform API")
                        .version("v1")
                        .description("REST API for courses, problems, submissions, code drafts, test cases, AI assistance, illustrations, and multi-track engineering labs (ALGORITHMS, SYSTEMS, DATABASE, SYS_DESIGN, SDK)."))
                .addSecurityItem(new SecurityRequirement().addList(BEARER_AUTH_SCHEME))
                .components(new Components().addSecuritySchemes(
                        BEARER_AUTH_SCHEME,
                        new SecurityScheme()
                                .type(SecurityScheme.Type.HTTP)
                                .scheme("bearer")
                                .bearerFormat("JWT")
                ));
    }
}
