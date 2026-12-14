package com.leetcode.problem.service;

import com.leetcode.problem.dto.AuthResponse;
import com.leetcode.problem.dto.LoginRequest;
import com.leetcode.problem.dto.SignUpRequest;
import com.leetcode.problem.dto.UserDto;
import com.leetcode.problem.model.User;
import com.leetcode.problem.model.UserRole;
import com.leetcode.problem.repository.UserRepository;
import com.leetcode.problem.security.JwtTokenProvider;
import com.leetcode.problem.security.SecurityUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;

@Service
@Transactional
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider jwtTokenProvider;
    private final int freeMonthlyAiLimit;

    public AuthService(UserRepository userRepository,
                       PasswordEncoder passwordEncoder,
                       JwtTokenProvider jwtTokenProvider,
                       @Value("${billing.free-monthly-ai-limit:20}") int freeMonthlyAiLimit) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtTokenProvider = jwtTokenProvider;
        this.freeMonthlyAiLimit = freeMonthlyAiLimit;
    }

    public AuthResponse signup(SignUpRequest request) {
        String normalizedEmail = request.getEmail().trim().toLowerCase();

        if (userRepository.existsByEmail(normalizedEmail)) {
            throw new IllegalArgumentException("An account with this email address already exists.");
        }

        String userId = "usr_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        String hashedPassword = passwordEncoder.encode(request.getPassword().trim());

        User user = new User(
                userId,
                normalizedEmail,
                hashedPassword,
                request.getFullName().trim(),
                UserRole.LEARNER
        );

        User saved = userRepository.save(user);
        String token = issueToken(saved);
        return new AuthResponse(token, toDto(saved), "Account registered successfully.");
    }

    public AuthResponse login(LoginRequest request) {
        String normalizedEmail = request.getEmail().trim().toLowerCase();

        User user = userRepository.findByEmail(normalizedEmail)
                .orElseThrow(() -> new BadCredentialsException("Invalid email or password."));

        if (!passwordEncoder.matches(request.getPassword(), user.getPasswordHash())) {
            throw new BadCredentialsException("Invalid email or password.");
        }

        String token = issueToken(user);
        return new AuthResponse(token, toDto(user), "Logged in successfully.");
    }

    @Transactional(readOnly = true)
    public UserDto getCurrentUser(String token) {
        User user = validateAndLoadUser(token);
        return toDto(user);
    }

    @Transactional(readOnly = true)
    public AuthResponse refreshToken(String token) {
        User user = validateAndLoadUser(token);
        return new AuthResponse(issueToken(user), toDto(user), "Token refreshed successfully.");
    }

    public void logoutCurrentUser() {
        String currentUserId = SecurityUtils.requireCurrentUserId();
        userRepository.findById(currentUserId).ifPresent(user -> {
            user.incrementTokenVersion();
            userRepository.save(user);
            log.info("AUDIT logout: userId={} tokenVersion={}", user.getId(), user.getTokenVersion());
        });
    }

    @Transactional(readOnly = true)
    public List<UserDto> listAllUsers() {
        return userRepository.findAll().stream().map(this::toDto).toList();
    }

    public UserDto updateUserRole(String targetUserId, String rawRole) {
        if (rawRole == null || rawRole.isBlank()) {
            throw new IllegalArgumentException("Role is required");
        }
        UserRole nextRole;
        try {
            nextRole = UserRole.valueOf(rawRole.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Invalid role: " + rawRole);
        }

        User target = userRepository.findById(targetUserId)
                .orElseThrow(() -> new NoSuchElementException("User account not found: " + targetUserId));
        UserRole previousRole = target.getRole();
        target.setRole(nextRole);
        target.incrementTokenVersion();
        User saved = userRepository.save(target);

        log.info("AUDIT role_change: actor={} targetUserId={} oldRole={} newRole={} tokenVersion={}",
                SecurityUtils.getCurrentUserId(), saved.getId(), previousRole, nextRole, saved.getTokenVersion());
        return toDto(saved);
    }

    private User validateAndLoadUser(String token) {
        if (!jwtTokenProvider.validateToken(token)) {
            throw new BadCredentialsException("Invalid or expired session token.");
        }
        String userId = jwtTokenProvider.extractUserId(token);
        int tokenVer = jwtTokenProvider.extractTokenVersion(token);
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new BadCredentialsException("User account no longer exists."));
        if (user.getTokenVersion() != tokenVer) {
            throw new BadCredentialsException("Session token has been revoked.");
        }
        return user;
    }

    private String issueToken(User user) {
        return jwtTokenProvider.generateToken(
                user.getId(),
                user.getEmail(),
                user.getRole().name(),
                user.getTokenVersion()
        );
    }

    public UserDto toDto(User user) {
        String plan = user.getPlan() != null ? user.getPlan() : "FREE";
        int limit = "PRO".equalsIgnoreCase(plan) ? -1 : freeMonthlyAiLimit;
        return new UserDto(
                user.getId(),
                user.getEmail(),
                user.getFullName(),
                user.getRole().name(),
                user.getAvatarUrl(),
                plan,
                user.getAiLessonsUsed(),
                limit
        );
    }
}
