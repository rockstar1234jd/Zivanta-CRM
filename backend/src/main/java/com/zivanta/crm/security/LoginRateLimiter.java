package com.zivanta.crm.security;

import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class LoginRateLimiter {
    private static final int MAX_ATTEMPTS = 10;
    private static final Duration WINDOW = Duration.ofMinutes(15);

    private static final class AttemptWindow {
        int count;
        Instant windowStart;
    }

    private final Map<String, AttemptWindow> attempts = new ConcurrentHashMap<>();

    public boolean isBlocked(String key) {
        AttemptWindow w = attempts.get(key);
        if (w == null) {
            return false;
        }
        if (Instant.now().isAfter(w.windowStart.plus(WINDOW))) {
            attempts.remove(key);
            return false;
        }
        return w.count >= MAX_ATTEMPTS;
    }

    public void recordFailure(String key) {
        attempts.compute(key, (k, existing) -> {
            Instant now = Instant.now();
            if (existing == null || now.isAfter(existing.windowStart.plus(WINDOW))) {
                AttemptWindow fresh = new AttemptWindow();
                fresh.count = 1;
                fresh.windowStart = now;
                return fresh;
            }
            existing.count += 1;
            return existing;
        });
    }

    public void recordSuccess(String key) {
        attempts.remove(key);
    }
}
