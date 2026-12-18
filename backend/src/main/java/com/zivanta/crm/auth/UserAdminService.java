package com.zivanta.crm.auth;

import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.common.ApiProblemException;
import com.zivanta.crm.security.RoleEntity;
import com.zivanta.crm.security.RoleRepository;
import com.zivanta.crm.security.UserEntity;
import com.zivanta.crm.security.UserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class UserAdminService {

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;

    public UserAdminService(
            UserRepository userRepository,
            RoleRepository roleRepository,
            PasswordEncoder passwordEncoder,
            AuditService auditService
    ) {
        this.userRepository = userRepository;
        this.roleRepository = roleRepository;
        this.passwordEncoder = passwordEncoder;
        this.auditService = auditService;
    }

    public record UserSummaryDto(
            UUID id,
            String email,
            String fullName,
            boolean active,
            Set<String> roles,
            long version,
            Instant createdAt
    ) {}

    public record CreateUserRequest(
            @NotBlank @Email @Size(max = 150) String email,
            @NotBlank @Size(max = 120) String fullName,
            @NotBlank @Size(min = 10, max = 100) String password,
            @NotEmpty Set<String> roles
    ) {}

    public record UpdateUserRequest(
            @NotNull Long version,
            @NotBlank @Size(max = 120) String fullName,
            boolean active,
            @NotEmpty Set<String> roles
    ) {}

    @Transactional(readOnly = true)
    public List<UserSummaryDto> list(UUID companyId) {
        return userRepository.findByCompanyIdOrderByFullNameAsc(companyId).stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional
    public UserSummaryDto create(UUID companyId, UUID actorUserId, @Valid CreateUserRequest req) {
        String normalizedEmail = req.email().trim().toLowerCase();
        if (userRepository.findByEmailIgnoreCase(normalizedEmail).isPresent()) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "EMAIL_ALREADY_EXISTS",
                    "A user with this email already exists");
        }

        Set<RoleEntity> roles = resolveRoles(req.roles());
        Instant now = Instant.now();
        UserEntity user = new UserEntity();
        user.setId(UUID.randomUUID());
        user.setCompanyId(companyId);
        user.setEmail(normalizedEmail);
        user.setFullName(req.fullName().trim());
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        user.setActive(true);
        user.setRoles(roles);
        user.setCreatedAt(now);
        user.setUpdatedAt(now);

        UserEntity saved = userRepository.saveAndFlush(user);
        auditService.record(companyId, actorUserId, "USER_CREATED", "USER", saved.getId(),
                Map.of("email", saved.getEmail(), "roles", roles.stream().map(RoleEntity::getCode).sorted().toList()));
        return toDto(saved);
    }

    @Transactional
    public UserSummaryDto update(UUID companyId, UUID actorUserId, UUID targetUserId, @Valid UpdateUserRequest req) {
        UserEntity user = userRepository.findByCompanyIdAndId(companyId, targetUserId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User not found"));

        if (!Objects.equals(user.getVersion(), req.version())) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "VERSION_CONFLICT",
                    "User record was modified elsewhere; refresh before saving.");
        }

        Set<RoleEntity> newRoles = resolveRoles(req.roles());
        boolean removingAdminOrDeactivating = (!req.active() || newRoles.stream().noneMatch(r -> "ADMIN".equals(r.getCode())));
        boolean wasActiveAdmin = user.isActive() && user.getRoles().stream().anyMatch(r -> "ADMIN".equals(r.getCode()));
        if (wasActiveAdmin && removingAdminOrDeactivating) {
            long activeAdmins = userRepository.findByCompanyIdOrderByFullNameAsc(companyId).stream()
                    .filter(u -> !u.getId().equals(targetUserId))
                    .filter(UserEntity::isActive)
                    .filter(u -> u.getRoles().stream().anyMatch(r -> "ADMIN".equals(r.getCode())))
                    .count();
            if (activeAdmins == 0) {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "LAST_ADMIN_PROTECTED",
                        "At least one active ADMIN user must remain in the company.");
            }
        }

        user.setFullName(req.fullName().trim());
        user.setActive(req.active());
        user.setRoles(newRoles);
        user.setUpdatedAt(Instant.now());

        UserEntity saved = userRepository.saveAndFlush(user);
        auditService.record(companyId, actorUserId, "USER_UPDATED", "USER", saved.getId(),
                Map.of("active", saved.isActive(), "roles", newRoles.stream().map(RoleEntity::getCode).sorted().toList()));
        return toDto(saved);
    }

    private Set<RoleEntity> resolveRoles(Set<String> codes) {
        Set<RoleEntity> roles = new HashSet<>();
        for (String code : codes) {
            RoleEntity role = roleRepository.findByCode(code.trim().toUpperCase())
                    .orElseThrow(() -> new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_ROLE",
                            "Unknown role: " + code));
            roles.add(role);
        }
        return roles;
    }

    private UserSummaryDto toDto(UserEntity u) {
        return new UserSummaryDto(
                u.getId(),
                u.getEmail(),
                u.getFullName(),
                u.isActive(),
                u.getRoles().stream().map(RoleEntity::getCode).collect(Collectors.toSet()),
                u.getVersion() == null ? 0L : u.getVersion(),
                u.getCreatedAt()
        );
    }
}
