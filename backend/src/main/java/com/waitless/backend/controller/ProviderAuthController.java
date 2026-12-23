package com.waitless.backend.controller;

import com.waitless.backend.model.ProviderAccount;
import com.waitless.backend.model.ServiceListing;
import com.waitless.backend.repository.ProviderAccountRepository;
import com.waitless.backend.repository.ServiceListingRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.util.List;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.AuthenticationServiceException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextHolderStrategy;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/auth")
public class ProviderAuthController {
    private final ProviderAccountRepository accounts;
    private final ServiceListingRepository services;
    private final PasswordEncoder passwordEncoder;
    private final AuthenticationManager authenticationManager;
    private final SecurityContextRepository securityContextRepository;
    private final SecurityContextHolderStrategy contextHolderStrategy =
            SecurityContextHolder.getContextHolderStrategy();

    public ProviderAuthController(
            ProviderAccountRepository accounts,
            ServiceListingRepository services,
            PasswordEncoder passwordEncoder,
            AuthenticationManager authenticationManager,
            SecurityContextRepository securityContextRepository) {
        this.accounts = accounts;
        this.services = services;
        this.passwordEncoder = passwordEncoder;
        this.authenticationManager = authenticationManager;
        this.securityContextRepository = securityContextRepository;
    }

    @GetMapping("/csrf")
    public CsrfToken csrf(CsrfToken csrfToken) {
        return csrfToken;
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public AccountResponse register(@Valid @RequestBody RegisterRequest request) {
        String email = request.email().trim().toLowerCase();
        if (accounts.existsByEmailIgnoreCase(email)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "An account with this email already exists.");
        }

        accounts.save(new ProviderAccount(email, passwordEncoder.encode(request.password())));
        return new AccountResponse(false, email);
    }

    @PostMapping("/login")
    public AccountResponse login(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest servletRequest,
            HttpServletResponse servletResponse) {
        Authentication authentication;
        try {
            authentication = authenticationManager.authenticate(
                    UsernamePasswordAuthenticationToken.unauthenticated(
                            request.email().trim().toLowerCase(), request.password()));
        } catch (AuthenticationException exception) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,
                    "Email or password is incorrect.");
        }

        SecurityContext context = contextHolderStrategy.createEmptyContext();
        context.setAuthentication(authentication);
        contextHolderStrategy.setContext(context);
        securityContextRepository.saveContext(context, servletRequest, servletResponse);
        return new AccountResponse(true, authentication.getName());
    }

    @GetMapping("/me")
    public AccountResponse currentAccount(Authentication authentication) {
        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            return new AccountResponse(false, null);
        }
        return new AccountResponse(true, authentication.getName());
    }

    @PatchMapping("/account/email")
    @Transactional
    public AccountResponse changeEmail(
            @Valid @RequestBody ChangeEmailRequest request,
            Authentication authentication,
            HttpServletRequest servletRequest,
            HttpServletResponse servletResponse) {
        ProviderAccount account = authenticatedAccount(authentication);
        verifyCurrentPassword(account, request.currentPassword());

        String newEmail = request.newEmail().trim().toLowerCase();
        if (!newEmail.equalsIgnoreCase(account.getEmail()) && accounts.existsByEmailIgnoreCase(newEmail)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "An account with this email already exists.");
        }

        account.setEmail(newEmail);
        accounts.save(account);
        refreshAuthentication(newEmail, request.currentPassword(), servletRequest, servletResponse);
        return new AccountResponse(true, newEmail);
    }

    @PatchMapping("/account/password")
    @Transactional
    public AccountResponse changePassword(
            @Valid @RequestBody ChangePasswordRequest request,
            Authentication authentication,
            HttpServletRequest servletRequest,
            HttpServletResponse servletResponse) {
        ProviderAccount account = authenticatedAccount(authentication);
        verifyCurrentPassword(account, request.currentPassword());

        account.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        accounts.save(account);
        refreshAuthentication(account.getEmail(), request.newPassword(), servletRequest, servletResponse);
        return new AccountResponse(true, account.getEmail());
    }

    @DeleteMapping("/account")
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteAccount(
            @Valid @RequestBody DeleteAccountRequest request,
            Authentication authentication,
            HttpServletRequest servletRequest) {
        ProviderAccount account = authenticatedAccount(authentication);
        verifyCurrentPassword(account, request.currentPassword());

        List<ServiceListing> ownedListings =
                services.findByProvider_IdOrderByWaitingTimeMinutesAsc(account.getId());
        if (!ownedListings.isEmpty()) {
            services.deleteAll(ownedListings);
            services.flush();
        }
        accounts.delete(account);
        contextHolderStrategy.clearContext();
        HttpSession session = servletRequest.getSession(false);
        if (session != null) {
            session.invalidate();
        }
    }

    private ProviderAccount authenticatedAccount(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        return accounts.findByEmailIgnoreCase(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    }

    private void verifyCurrentPassword(ProviderAccount account, String currentPassword) {
        if (!passwordEncoder.matches(currentPassword, account.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,
                    "Your current password is incorrect.");
        }
    }

    private void refreshAuthentication(
            String email,
            String password,
            HttpServletRequest servletRequest,
            HttpServletResponse servletResponse) {
        Authentication authentication = authenticationManager.authenticate(
                UsernamePasswordAuthenticationToken.unauthenticated(email, password));
        SecurityContext context = contextHolderStrategy.createEmptyContext();
        context.setAuthentication(authentication);
        contextHolderStrategy.setContext(context);
        securityContextRepository.saveContext(context, servletRequest, servletResponse);
    }

    public record RegisterRequest(
            @NotBlank @Email @Size(max = 254) String email,
            @NotBlank @Size(min = 8, max = 72) String password) {
    }

    public record LoginRequest(
            @NotBlank @Email @Size(max = 254) String email,
            @NotBlank String password) {
    }

    public record ChangeEmailRequest(
            @NotBlank String currentPassword,
            @NotBlank @Email @Size(max = 254) String newEmail) {
    }

    public record ChangePasswordRequest(
            @NotBlank String currentPassword,
            @NotBlank @Size(min = 8, max = 72) String newPassword) {
    }

    public record DeleteAccountRequest(@NotBlank String currentPassword) {
    }

    public record AccountResponse(boolean authenticated, String email) {
    }
}
