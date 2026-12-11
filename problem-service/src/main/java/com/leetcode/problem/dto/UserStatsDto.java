package com.leetcode.problem.dto;

import java.util.HashSet;
import java.util.Set;

public class UserStatsDto {
    private String userId;
    private int totalProblems;
    private int solvedCount;
    private int easySolved;
    private int totalEasy;
    private int mediumSolved;
    private int totalMedium;
    private int hardSolved;
    private int totalHard;
    private int superHardSolved;
    private int totalSuperHard;
    private Set<String> solvedProblemIds = new HashSet<>();
    private Set<String> attemptedProblemIds = new HashSet<>();
    private int totalSubmissions;
    private int acceptedSubmissions;
    private double overallAcceptanceRate;

    public UserStatsDto() {
    }

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public int getTotalProblems() {
        return totalProblems;
    }

    public void setTotalProblems(int totalProblems) {
        this.totalProblems = totalProblems;
    }

    public int getSolvedCount() {
        return solvedCount;
    }

    public void setSolvedCount(int solvedCount) {
        this.solvedCount = solvedCount;
    }

    public int getEasySolved() {
        return easySolved;
    }

    public void setEasySolved(int easySolved) {
        this.easySolved = easySolved;
    }

    public int getTotalEasy() {
        return totalEasy;
    }

    public void setTotalEasy(int totalEasy) {
        this.totalEasy = totalEasy;
    }

    public int getMediumSolved() {
        return mediumSolved;
    }

    public void setMediumSolved(int mediumSolved) {
        this.mediumSolved = mediumSolved;
    }

    public int getTotalMedium() {
        return totalMedium;
    }

    public void setTotalMedium(int totalMedium) {
        this.totalMedium = totalMedium;
    }

    public int getHardSolved() {
        return hardSolved;
    }

    public void setHardSolved(int hardSolved) {
        this.hardSolved = hardSolved;
    }

    public int getTotalHard() {
        return totalHard;
    }

    public void setTotalHard(int totalHard) {
        this.totalHard = totalHard;
    }

    public int getSuperHardSolved() {
        return superHardSolved;
    }

    public void setSuperHardSolved(int superHardSolved) {
        this.superHardSolved = superHardSolved;
    }

    public int getTotalSuperHard() {
        return totalSuperHard;
    }

    public void setTotalSuperHard(int totalSuperHard) {
        this.totalSuperHard = totalSuperHard;
    }

    public Set<String> getSolvedProblemIds() {
        return solvedProblemIds;
    }

    public void setSolvedProblemIds(Set<String> solvedProblemIds) {
        this.solvedProblemIds = solvedProblemIds;
    }

    public Set<String> getAttemptedProblemIds() {
        return attemptedProblemIds;
    }

    public void setAttemptedProblemIds(Set<String> attemptedProblemIds) {
        this.attemptedProblemIds = attemptedProblemIds;
    }

    public int getTotalSubmissions() {
        return totalSubmissions;
    }

    public void setTotalSubmissions(int totalSubmissions) {
        this.totalSubmissions = totalSubmissions;
    }

    public int getAcceptedSubmissions() {
        return acceptedSubmissions;
    }

    public void setAcceptedSubmissions(int acceptedSubmissions) {
        this.acceptedSubmissions = acceptedSubmissions;
    }

    public double getOverallAcceptanceRate() {
        return overallAcceptanceRate;
    }

    public void setOverallAcceptanceRate(double overallAcceptanceRate) {
        this.overallAcceptanceRate = overallAcceptanceRate;
    }
}
