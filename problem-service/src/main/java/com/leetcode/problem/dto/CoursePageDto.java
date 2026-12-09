package com.leetcode.problem.dto;

import com.leetcode.problem.model.Course;
import java.util.List;

/**
 * Paginated course catalog payload with aggregated summary metrics for the active scope.
 */
public class CoursePageDto {

    private List<Course> items;
    private int page;
    private int size;
    private long totalItems;
    private int totalPages;
    private boolean hasMore;
    private long totalPdfs;
    private long totalAssignments;
    private long totalSolved;

    public CoursePageDto() {}

    public CoursePageDto(
            List<Course> items,
            int page,
            int size,
            long totalItems,
            int totalPages,
            boolean hasMore,
            long totalPdfs,
            long totalAssignments,
            long totalSolved) {
        this.items = items;
        this.page = page;
        this.size = size;
        this.totalItems = totalItems;
        this.totalPages = totalPages;
        this.hasMore = hasMore;
        this.totalPdfs = totalPdfs;
        this.totalAssignments = totalAssignments;
        this.totalSolved = totalSolved;
    }

    public List<Course> getItems() {
        return items;
    }

    public void setItems(List<Course> items) {
        this.items = items;
    }

    public int getPage() {
        return page;
    }

    public void setPage(int page) {
        this.page = page;
    }

    public int getSize() {
        return size;
    }

    public void setSize(int size) {
        this.size = size;
    }

    public long getTotalItems() {
        return totalItems;
    }

    public void setTotalItems(long totalItems) {
        this.totalItems = totalItems;
    }

    public int getTotalPages() {
        return totalPages;
    }

    public void setTotalPages(int totalPages) {
        this.totalPages = totalPages;
    }

    public boolean isHasMore() {
        return hasMore;
    }

    public void setHasMore(boolean hasMore) {
        this.hasMore = hasMore;
    }

    public long getTotalPdfs() {
        return totalPdfs;
    }

    public void setTotalPdfs(long totalPdfs) {
        this.totalPdfs = totalPdfs;
    }

    public long getTotalAssignments() {
        return totalAssignments;
    }

    public void setTotalAssignments(long totalAssignments) {
        this.totalAssignments = totalAssignments;
    }

    public long getTotalSolved() {
        return totalSolved;
    }

    public void setTotalSolved(long totalSolved) {
        this.totalSolved = totalSolved;
    }
}
