package com.leetcode.problem.controller;

import com.leetcode.problem.dto.UserDto;
import com.leetcode.problem.service.AuthService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/admin/users")
@PreAuthorize("hasRole('ADMIN')")
public class AdminUserController {

    public record RoleUpdateRequest(String role) {}

    private final AuthService authService;

    public AdminUserController(AuthService authService) {
        this.authService = authService;
    }

    @GetMapping
    public ResponseEntity<List<UserDto>> listUsers() {
        return ResponseEntity.ok(authService.listAllUsers());
    }

    @PatchMapping("/{userId}/role")
    public ResponseEntity<UserDto> updateUserRole(
            @PathVariable String userId,
            @RequestBody RoleUpdateRequest request) {
        String role = request != null ? request.role() : null;
        return ResponseEntity.ok(authService.updateUserRole(userId, role));
    }
}
