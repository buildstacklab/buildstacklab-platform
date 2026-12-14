package com.leetcode.problem.repository;

import com.leetcode.problem.dto.SavedWhiteboardSummaryDto;
import com.leetcode.problem.model.SavedWhiteboardLesson;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface SavedWhiteboardLessonRepository extends JpaRepository<SavedWhiteboardLesson, String> {

    @Query("""
            SELECT new com.leetcode.problem.dto.SavedWhiteboardSummaryDto(
                s.id, s.courseId, s.documentId, s.problemId, s.sourceType,
                s.title, s.topic, s.stepCount, s.estimatedMinutes,
                s.thumbnailDataUrl, s.createdAt, s.updatedAt
            )
            FROM SavedWhiteboardLesson s
            WHERE s.userId = :userId
              AND (:hasDocumentId = false OR s.documentId = :documentId)
              AND (:hasProblemId = false OR s.problemId = :problemId)
              AND (:hasSourceType = false OR s.sourceType = :sourceType)
            ORDER BY s.updatedAt DESC
            """)
    List<SavedWhiteboardSummaryDto> findSummariesFiltered(
            @Param("userId") String userId,
            @Param("hasDocumentId") boolean hasDocumentId,
            @Param("documentId") String documentId,
            @Param("hasProblemId") boolean hasProblemId,
            @Param("problemId") String problemId,
            @Param("hasSourceType") boolean hasSourceType,
            @Param("sourceType") String sourceType);

    Optional<SavedWhiteboardLesson> findByIdAndUserId(String id, String userId);

    Optional<SavedWhiteboardLesson> findByShareTokenAndIsPublicTrue(String shareToken);

    long deleteByIdAndUserId(String id, String userId);
}
