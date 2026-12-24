package com.waitless.backend.config;

import com.waitless.backend.repository.ProviderAccountRepository;
import java.util.Arrays;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
public class SecurityConfiguration {
    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public UserDetailsService userDetailsService(ProviderAccountRepository accounts) {
        return email -> accounts.findByEmailIgnoreCase(email)
                .map(account -> User.withUsername(account.getEmail())
                        .password(account.getPasswordHash())
                        .roles("PROVIDER")
                        .build())
                .orElseThrow(() -> new UsernameNotFoundException("Provider account not found"));
    }

    @Bean
    public AuthenticationManager authenticationManager(
            AuthenticationConfiguration configuration) throws Exception {
        return configuration.getAuthenticationManager();
    }

    @Bean
    public SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource(
            @Value("${waitless.cors.allowed-origins:http://localhost:5173}") String allowedOriginsProperty) {
        CorsConfiguration configuration = new CorsConfiguration();
        List<String> origins = Arrays.stream(allowedOriginsProperty.split(","))
                .map(String::trim)
                .filter(origin -> !origin.isEmpty())
                .toList();
        configuration.setAllowedOrigins(origins.isEmpty() ? List.of("http://localhost:5173") : origins);
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("Content-Type", "X-CSRF-TOKEN"));
        configuration.setAllowCredentials(true);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", configuration);
        return source;
    }

    @Bean
    public SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            SecurityContextRepository securityContextRepository) throws Exception {
        http
                .cors(Customizer.withDefaults())
                .csrf(Customizer.withDefaults())
                .securityContext(context -> context
                        .securityContextRepository(securityContextRepository))
                .authorizeHttpRequests(authorize -> authorize
                        .requestMatchers("/error").permitAll()
                        .requestMatchers(HttpMethod.GET, "/googlea55eccd997851163.html").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/services", "/api/auth/me", "/api/auth/csrf").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/auth/register", "/api/auth/login").permitAll()
                        .requestMatchers("/api/auth/logout").authenticated()
                        .requestMatchers("/api/auth/account/**").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/services/mine", "/api/services/ml-metrics").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/services/*/ai-wait-estimate").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/services/*/provider-insights").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/services/*/visit-insights").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/services").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/services/*/queue").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/services/*/facilities").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/services/*/camera-crowd-detect").authenticated()
                        .requestMatchers(HttpMethod.DELETE, "/api/services/*/queue/*").authenticated()
                        .requestMatchers(HttpMethod.DELETE, "/api/services/*/facilities/*").authenticated()
                        .requestMatchers(HttpMethod.PATCH, "/api/services/**").authenticated()
                        .requestMatchers(HttpMethod.PUT, "/api/services/**").authenticated()
                        .anyRequest().denyAll())
                .formLogin(form -> form.disable())
                .httpBasic(basic -> basic.disable())
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint((request, response, exception) ->
                                response.sendError(401)))
                .logout(logout -> logout
                        .logoutUrl("/api/auth/logout")
                        .logoutSuccessHandler((request, response, authentication) ->
                                response.setStatus(204))
                        .permitAll());

        return http.build();
    }
}
