package com.zivanta.crm.security;

import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.io.Serial;
import java.time.Instant;
import java.util.Collection;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

public class UserPrincipal implements UserDetails {
    @Serial
    private static final long serialVersionUID = 1L;
    private final UUID userId;
    private final UUID companyId;
    private final String email;
    private final String fullName;
    private final String passwordHash;
    private final boolean active;
    private final Instant lockedUntil;
    private final Set<String> roleCodes;
    private final Collection<? extends GrantedAuthority> authorities;

    public UserPrincipal(UserEntity user) {
        this.userId = user.getId();
        this.companyId = user.getCompanyId();
        this.email = user.getEmail();
        this.fullName = user.getFullName();
        this.passwordHash = user.getPasswordHash();
        this.active = user.isActive();
        this.lockedUntil = user.getLockedUntil();
        this.roleCodes = user.getRoles().stream()
                .map(RoleEntity::getCode)
                .collect(Collectors.toUnmodifiableSet());
        this.authorities = this.roleCodes.stream()
                .map(code -> new SimpleGrantedAuthority("ROLE_" + code))
                .collect(Collectors.toUnmodifiableSet());
    }

    public UUID getUserId() { return userId; }
    public UUID getCompanyId() { return companyId; }
    public String getEmail() { return email; }
    public String getFullName() { return fullName; }
    public Set<String> getRoleCodes() { return roleCodes; }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() { return authorities; }

    @Override
    public String getPassword() { return passwordHash; }

    @Override
    public String getUsername() { return email; }

    @Override
    public boolean isAccountNonExpired() { return true; }

    @Override
    public boolean isAccountNonLocked() {
        return lockedUntil == null || lockedUntil.isBefore(Instant.now());
    }

    @Override
    public boolean isCredentialsNonExpired() { return true; }

    @Override
    public boolean isEnabled() { return active; }
}
