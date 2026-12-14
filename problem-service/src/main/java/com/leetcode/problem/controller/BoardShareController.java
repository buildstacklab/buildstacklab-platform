package com.leetcode.problem.controller;

import com.leetcode.problem.security.SecurityUtils;
import com.leetcode.problem.service.BoardShareService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.NoSuchElementException;

@RestController
@RequestMapping("/api/share")
public class BoardShareController {

    private final BoardShareService shareService;

    public BoardShareController(BoardShareService shareService) {
        this.shareService = shareService;
    }

    @GetMapping("/{type}/{id}/status")
    public ResponseEntity<BoardShareService.ShareStatusDto> getStatus(
            @PathVariable String type,
            @PathVariable String id) {
        return ResponseEntity.ok(shareService.getShareStatus(type, id, requireUserId()));
    }

    @PostMapping("/{type}/{id}")
    public ResponseEntity<BoardShareService.ShareStatusDto> enableShare(
            @PathVariable String type,
            @PathVariable String id) {
        return ResponseEntity.ok(shareService.enableShare(type, id, requireUserId()));
    }

    @DeleteMapping("/{type}/{id}")
    public ResponseEntity<BoardShareService.ShareStatusDto> revokeShare(
            @PathVariable String type,
            @PathVariable String id) {
        return ResponseEntity.ok(shareService.revokeShare(type, id, requireUserId()));
    }

    @GetMapping("/{token}")
    public ResponseEntity<BoardShareService.PublicSharedBoardDto> getPublicBoard(@PathVariable String token) {
        return ResponseEntity.ok(shareService.getPublicShare(token));
    }

    private String requireUserId() {
        String userId = SecurityUtils.getCurrentUserId();
        if (userId == null || userId.isBlank()) {
            throw new NoSuchElementException("Authenticated user not found");
        }
        return userId;
    }
}
