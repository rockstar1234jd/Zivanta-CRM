package com.zivanta.crm.common;

import org.springframework.http.HttpStatus;

import java.util.Map;

public class ApiProblemException extends RuntimeException {
    private final HttpStatus status;
    private final String code;
    private final Map<String, Object> properties;

    public ApiProblemException(HttpStatus status, String code, String message) {
        this(status, code, message, Map.of());
    }

    public ApiProblemException(HttpStatus status, String code, String message, Map<String, Object> properties) {
        super(message);
        this.status = status;
        this.code = code;
        this.properties = properties == null ? Map.of() : properties;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getCode() {
        return code;
    }

    public Map<String, Object> getProperties() {
        return properties;
    }
}
