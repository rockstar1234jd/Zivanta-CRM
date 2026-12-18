package com.zivanta.crm.auth;

import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.common.ApiProblemException;
import com.zivanta.crm.company.CompanyEntity;
import com.zivanta.crm.company.CompanyRepository;
import com.zivanta.crm.company.CompanySettingsEntity;
import com.zivanta.crm.company.CompanySettingsRepository;
import com.zivanta.crm.security.LoginRateLimiter;
import com.zivanta.crm.security.UserEntity;
import com.zivanta.crm.security.UserPrincipal;
import com.zivanta.crm.security.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final AuthenticationManager authenticationManager;
    private final SecurityContextRepository securityContextRepository;
    private final LoginRateLimiter loginRateLimiter;
    private final CompanyRepository companyRepository;
    private final CompanySettingsRepository companySettingsRepository;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;

    public AuthController(
            AuthenticationManager authenticationManager,
            SecurityContextRepository securityContextRepository,
            LoginRateLimiter loginRateLimiter,
            CompanyRepository companyRepository,
            CompanySettingsRepository companySettingsRepository,
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            AuditService auditService
    ) {
        this.authenticationManager = authenticationManager;
        this.securityContextRepository = securityContextRepository;
        this.loginRateLimiter = loginRateLimiter;
        this.companyRepository = companyRepository;
        this.companySettingsRepository = companySettingsRepository;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.auditService = auditService;
    }

    public record LoginRequest(
            @NotBlank @Email String email,
            @NotBlank String password
    ) {}

    public record OfflinePolicyDto(int maxOfflineHours) {}

    public record AuthMeResponse(
            UUID userId,
            UUID companyId,
            String companyName,
            String email,
            String fullName,
            Set<String> roles,
            OfflinePolicyDto offlinePolicy
    ) {}

    @GetMapping("/csrf")
    public Map<String, String> csrf(CsrfToken token) {
        return Map.of("token", token.getToken(), "headerName", token.getHeaderName());
    }

    @PostMapping("/login")
    public AuthMeResponse login(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        String key = request.email().trim().toLowerCase() + "|" + httpRequest.getRemoteAddr();
        if (loginRateLimiter.isBlocked(key)) {
            throw new ApiProblemException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED",
                    "Too many failed login attempts. Please try again later.");
        }

        try {
            Authentication auth = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(request.email().trim(), request.password())
            );
            loginRateLimiter.recordSuccess(key);

            SecurityContext context = SecurityContextHolder.createEmptyContext();
            context.setAuthentication(auth);
            SecurityContextHolder.setContext(context);
            securityContextRepository.saveContext(context, httpRequest, httpResponse);

            UserPrincipal principal = (UserPrincipal) auth.getPrincipal();
            auditService.record(principal.getCompanyId(), principal.getUserId(),
                    "USER_LOGIN", "USER", principal.getUserId(), Map.of());
            return buildMeResponse(principal);
        } catch (AuthenticationException ex) {
            loginRateLimiter.recordFailure(key);
            throw new ApiProblemException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Invalid email or password");
        }
    }

    @PostMapping("/logout")
    public Map<String, Boolean> logout(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        SecurityContextHolder.clearContext();
        return Map.of("loggedOut", true);
    }

    public record ChangePasswordRequest(
            @NotBlank String currentPassword,
            @NotBlank @Size(min = 10, max = 100) String newPassword
    ) {}

    @GetMapping("/me")
    public AuthMeResponse me(@AuthenticationPrincipal UserPrincipal principal) {
        if (principal == null) {
            throw new ApiProblemException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "Authentication required");
        }
        return buildMeResponse(principal);
    }

    @PostMapping("/change-password")
    public Map<String, Boolean> changePassword(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody ChangePasswordRequest request
    ) {
        UserEntity user = userRepository.findByCompanyIdAndId(principal.getCompanyId(), principal.getUserId())
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User not found"));
        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_CURRENT_PASSWORD",
                    "Current password is incorrect");
        }
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        user.setUpdatedAt(java.time.Instant.now());
        userRepository.save(user);
        auditService.record(principal.getCompanyId(), principal.getUserId(),
                "PASSWORD_CHANGED", "USER", principal.getUserId(), Map.of());
        return Map.of("changed", true);
    }

    private AuthMeResponse buildMeResponse(UserPrincipal principal) {
        String companyName = companyRepository.findById(principal.getCompanyId())
                .map(CompanyEntity::getLegalName)
                .orElse("Company");
        int maxOfflineHours = companySettingsRepository.findById(principal.getCompanyId())
                .map(CompanySettingsEntity::getOfflineSessionTtlHours)
                .orElse(168);

        return new AuthMeResponse(
                principal.getUserId(),
                principal.getCompanyId(),
                companyName,
                principal.getEmail(),
                principal.getFullName(),
                principal.getRoleCodes(),
                new OfflinePolicyDto(maxOfflineHours)
        );
    }
}
