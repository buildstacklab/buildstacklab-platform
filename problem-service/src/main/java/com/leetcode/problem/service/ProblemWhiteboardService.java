package com.leetcode.problem.service;

import com.leetcode.problem.dto.ProblemWhiteboardDto;
import com.leetcode.problem.dto.ProblemWhiteboardRequest;
import com.leetcode.problem.model.ProblemWhiteboard;
import com.leetcode.problem.repository.ProblemWhiteboardRepository;
import com.leetcode.problem.security.SecurityUtils;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Service
@Transactional
public class ProblemWhiteboardService {

    private final ProblemWhiteboardRepository whiteboardRepository;

    public ProblemWhiteboardService(ProblemWhiteboardRepository whiteboardRepository) {
        this.whiteboardRepository = whiteboardRepository;
    }

    public ProblemWhiteboardDto saveWhiteboard(String problemId, ProblemWhiteboardRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        String data = request != null && request.getData() != null ? request.getData() : "";

        Optional<ProblemWhiteboard> existingOpt = whiteboardRepository.findByUserIdAndProblemId(userId, problemId);
        ProblemWhiteboard wb;
        if (existingOpt.isPresent()) {
            wb = existingOpt.get();
            wb.setData(data);
            wb.setUpdatedAt(Instant.now());
        } else {
            wb = new ProblemWhiteboard(
                    "wb_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16),
                    userId,
                    problemId,
                    data,
                    Instant.now()
            );
        }
        ProblemWhiteboard saved = whiteboardRepository.save(wb);
        return new ProblemWhiteboardDto(saved.getProblemId(), saved.getData(), saved.getUpdatedAt());
    }

    @Transactional(readOnly = true)
    public Optional<ProblemWhiteboardDto> getWhiteboard(String problemId) {
        String userId = SecurityUtils.getCurrentUserId();
        return whiteboardRepository.findByUserIdAndProblemId(userId, problemId)
                .map(wb -> new ProblemWhiteboardDto(wb.getProblemId(), wb.getData(), wb.getUpdatedAt()));
    }

    public void deleteWhiteboard(String problemId) {
        String userId = SecurityUtils.getCurrentUserId();
        whiteboardRepository.deleteByUserIdAndProblemId(userId, problemId);
    }
}
