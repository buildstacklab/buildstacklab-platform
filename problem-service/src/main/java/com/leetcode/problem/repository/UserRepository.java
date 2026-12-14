package com.leetcode.problem.repository;

import com.leetcode.problem.model.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface UserRepository extends JpaRepository<User, String> {
    Optional<User> findByEmail(String email);
    boolean existsByEmail(String email);
    Optional<User> findByBillingCustomerId(String billingCustomerId);
    Optional<User> findByBillingSubscriptionId(String billingSubscriptionId);
}
