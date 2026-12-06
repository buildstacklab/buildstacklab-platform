package com.leetcode.problem.security;

import com.leetcode.problem.model.User;
import com.leetcode.problem.repository.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Collections;
import java.util.List;
import java.util.Optional;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    public static final String AUTHENTICATED_USER_ID_ATTR = "AUTHENTICATED_USER_ID";
    private static final Logger log = LoggerFactory.getLogger(JwtAuthenticationFilter.class);

    private final JwtTokenProvider jwtTokenProvider;
    private final UserRepository userRepository;
    private final boolean verifyUserExists;

    public JwtAuthenticationFilter(JwtTokenProvider jwtTokenProvider, UserRepository userRepository) {
        this(jwtTokenProvider, userRepository, false);
    }

    @Autowired
    public JwtAuthenticationFilter(
            JwtTokenProvider jwtTokenProvider,
            UserRepository userRepository,
            @Value("${jwt.verify-user-exists:false}") boolean verifyUserExists) {
        this.jwtTokenProvider = jwtTokenProvider;
        this.userRepository = userRepository;
        this.verifyUserExists = verifyUserExists;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String authHeader = request.getHeader("Authorization");

        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            String token = authHeader.substring(7).trim();

            if (jwtTokenProvider.validateToken(token)) {
                String userId = jwtTokenProvider.extractUserId(token);
                String role = jwtTokenProvider.extractRole(token);
                int tokenVersion = jwtTokenProvider.extractTokenVersion(token);

                Optional<User> persistedOpt = userRepository.findById(userId);
                if (persistedOpt.isPresent()) {
                    User persisted = persistedOpt.get();
                    if (persisted.getTokenVersion() != tokenVersion) {
                        log.debug("Rejected revoked token for user {} (token ver={}, db ver={})",
                                userId, tokenVersion, persisted.getTokenVersion());
                        filterChain.doFilter(request, response);
                        return;
                    }
                    role = persisted.getRole() != null ? persisted.getRole().name() : role;
                } else if (verifyUserExists) {
                    log.debug("Rejected token for missing user {}", userId);
                    filterChain.doFilter(request, response);
                    return;
                }

                List<SimpleGrantedAuthority> authorities = Collections.singletonList(
                        new SimpleGrantedAuthority("ROLE_" + (role != null ? role.toUpperCase() : "LEARNER"))
                );

                UsernamePasswordAuthenticationToken authentication = new UsernamePasswordAuthenticationToken(
                        userId,
                        null,
                        authorities
                );
                authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));

                SecurityContextHolder.getContext().setAuthentication(authentication);
                request.setAttribute(AUTHENTICATED_USER_ID_ATTR, userId);
            }
        }

        filterChain.doFilter(request, response);
    }
}
