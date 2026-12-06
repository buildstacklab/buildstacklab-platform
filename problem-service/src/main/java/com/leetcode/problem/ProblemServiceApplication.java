package com.leetcode.problem;

import com.leetcode.problem.service.SandboxWorkerServer;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

import java.util.Arrays;

@SpringBootApplication
@EnableScheduling
public class ProblemServiceApplication {

    public static void main(String[] args) throws Exception {
        if (args != null && Arrays.asList(args).contains("--sandbox-worker")) {
            SandboxWorkerServer.startFromEnv();
            return;
        }
        SpringApplication.run(ProblemServiceApplication.class, args);
    }
}
