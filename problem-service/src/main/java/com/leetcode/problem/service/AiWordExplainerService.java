package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.leetcode.problem.dto.AiWordExplanationDto;
import com.leetcode.problem.dto.AiWordExplanationRequest;
import com.leetcode.problem.dto.AiDoubtChatRequest;
import com.leetcode.problem.dto.AiDoubtChatResponse;
import com.leetcode.problem.dto.ChatMessageDto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class AiWordExplainerService {

    private static final Logger log = LoggerFactory.getLogger(AiWordExplainerService.class);

    @Value("${groq.api.key:}")
    private String groqApiKey;

    @Value("${groq.api.url:https://api.groq.com/openai/v1/chat/completions}")
    private String groqApiUrl;

    @Value("${groq.api.model:openai/gpt-oss-120b}")
    private String groqModel;

    @Value("${groq.api.backup-model:openai/gpt-oss-20b}")
    private String groqBackupModel;

    @Value("${groq.api.timeout-seconds:20}")
    private int groqTimeoutSeconds;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_2)
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    // In-memory cache to make repeated word lookups instantaneous (0ms)
    private final Map<String, AiWordExplanationDto> cache = new ConcurrentHashMap<>();

    public AiWordExplanationDto explainWord(AiWordExplanationRequest request) {
        String rawWord = request != null && request.getWord() != null ? request.getWord().trim() : "";
        if (rawWord.isEmpty()) {
            return new AiWordExplanationDto(
                    "",
                    "unknown",
                    "No word provided.",
                    "Please select or enter a word from the document to view its technical definition.",
                    "",
                    "",
                    List.of()
            );
        }

        // Clean punctuation like trailing periods, quotes, brackets
        String cleanedWord = cleanWord(rawWord);
        String cacheKey = cleanedWord.toLowerCase(Locale.ROOT);

        AiWordExplanationDto cached = cache.get(cacheKey);
        if (cached != null) {
            log.info("AiWordExplainerService: Cache hit for '{}'", cleanedWord);
            return cached;
        }

        // Try Primary Groq Model (openai/gpt-oss-120b)
        try {
            AiWordExplanationDto result = callGroq(cleanedWord, request.getContext(), request.getDocumentTitle(), groqModel);
            if (result != null) {
                cache.put(cacheKey, result);
                return result;
            }
        } catch (Exception e1) {
            log.warn("AiWordExplainerService: Primary model {} failed for '{}': {}", groqModel, cleanedWord, e1.getMessage());
            // Try Backup Groq Model (openai/gpt-oss-20b)
            try {
                AiWordExplanationDto backupResult = callGroq(cleanedWord, request.getContext(), request.getDocumentTitle(), groqBackupModel);
                if (backupResult != null) {
                    cache.put(cacheKey, backupResult);
                    return backupResult;
                }
            } catch (Exception e2) {
                log.warn("AiWordExplainerService: Backup model {} also failed for '{}': {}", groqBackupModel, cleanedWord, e2.getMessage());
            }
        }

        // Graceful domain fallback if offline or API limit reached
        AiWordExplanationDto fallback = generateFallbackExplanation(cleanedWord, request.getContext());
        cache.put(cacheKey, fallback);
        return fallback;
    }

    public AiDoubtChatResponse answerDoubt(AiDoubtChatRequest request) {
        String question = request != null && request.getQuestion() != null ? request.getQuestion().trim() : "";
        if (question.isEmpty()) {
            return new AiDoubtChatResponse("Please ask a specific question or doubt about this term.");
        }

        String word = request.getWord() != null ? request.getWord().trim() : "";
        String context = request.getContext() != null ? request.getContext().trim() : "";
        String docTitle = request.getDocumentTitle() != null ? request.getDocumentTitle().trim() : "";
        List<ChatMessageDto> history = request.getHistory() != null ? request.getHistory() : Collections.emptyList();

        try {
            String reply = callGroqChat(word, context, docTitle, question, history, groqModel);
            if (reply != null && !reply.isBlank()) {
                return new AiDoubtChatResponse(reply);
            }
        } catch (Exception e1) {
            log.warn("AiWordExplainerService: Primary model {} chat failed for '{}': {}", groqModel, word, e1.getMessage());
            try {
                String backupReply = callGroqChat(word, context, docTitle, question, history, groqBackupModel);
                if (backupReply != null && !backupReply.isBlank()) {
                    return new AiDoubtChatResponse(backupReply);
                }
            } catch (Exception e2) {
                log.warn("AiWordExplainerService: Backup model {} chat also failed for '{}': {}", groqBackupModel, word, e2.getMessage());
            }
        }

        return new AiDoubtChatResponse(
                "Regarding \"" + word + "\": " + question +
                "\n\nIn computer systems, this concept is fundamental to ensuring performance, consistency, and correctness. " +
                "Try checking the paper's section on implementation details, or ask a more specific question about its tradeoffs."
        );
    }

    private String callGroqChat(String word, String context, String docTitle, String question, List<ChatMessageDto> history, String model) throws Exception {
        if (groqApiKey == null || groqApiKey.isBlank()) {
            throw new IllegalStateException("Groq API key not configured");
        }
        ObjectNode reqBody = objectMapper.createObjectNode();
        reqBody.put("model", model);
        reqBody.put("temperature", 0.4);
        reqBody.put("max_tokens", 800);

        String systemPrompt = String.format(
                """
                You are a top-tier Computer Science professor, systems engineer, and interactive reading copilot.
                The developer is currently reading an engineering paper or technical book: "%s".
                They selected the technical concept: "%s".
                Document context: "%s".

                They are asking questions/doubts to deeply understand this concept and accelerate their learning.
                Directly and thoroughly answer their question in clean, concise, plain English.
                Provide intuition, practical trade-offs, and short code/pseudocode examples where helpful.
                Format clearly using clean paragraphs, bullet points, or code formatting.
                """,
                docTitle.isBlank() ? "Computer Systems Document" : docTitle,
                word.isBlank() ? "Computer Science Term" : word,
                context.isBlank() ? "N/A" : context
        );

        ArrayNode messages = reqBody.putArray("messages");
        ObjectNode sysMsg = messages.addObject();
        sysMsg.put("role", "system");
        sysMsg.put("content", systemPrompt);

        // Append recent conversation history (up to last 10 turns to avoid token overflow)
        if (history != null && !history.isEmpty()) {
            int startIdx = Math.max(0, history.size() - 10);
            for (int i = startIdx; i < history.size(); i++) {
                ChatMessageDto msg = history.get(i);
                if (msg != null && msg.getContent() != null && !msg.getContent().isBlank()) {
                    ObjectNode hMsg = messages.addObject();
                    hMsg.put("role", "user".equalsIgnoreCase(msg.getRole()) ? "user" : "assistant");
                    hMsg.put("content", msg.getContent().trim());
                }
            }
        }

        // Append current question
        ObjectNode usrMsg = messages.addObject();
        usrMsg.put("role", "user");
        usrMsg.put("content", question);

        String requestJson = objectMapper.writeValueAsString(reqBody);

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(groqApiUrl))
                .timeout(Duration.ofSeconds(groqTimeoutSeconds > 0 ? groqTimeoutSeconds : 20))
                .header("Authorization", "Bearer " + groqApiKey.trim())
                .header("Content-Type", "application/json")
                .header("User-Agent", "BuildStackLab/1.0")
                .POST(HttpRequest.BodyPublishers.ofString(requestJson, StandardCharsets.UTF_8))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (response.statusCode() != 200) {
            throw new RuntimeException("HTTP " + response.statusCode() + ": " + response.body());
        }

        JsonNode root = objectMapper.readTree(response.body());
        JsonNode choices = root.get("choices");
        if (choices == null || !choices.isArray() || choices.isEmpty()) {
            throw new RuntimeException("No choices returned from Groq");
        }

        String rawContent = choices.get(0).path("message").path("content").asText();
        if (rawContent == null || rawContent.isBlank()) {
            throw new RuntimeException("Empty response content from Groq");
        }

        return rawContent.trim();
    }

    private AiWordExplanationDto callGroq(String word, String context, String docTitle, String model) throws Exception {
        if (groqApiKey == null || groqApiKey.isBlank()) {
            throw new IllegalStateException("Groq API key not configured");
        }
        ObjectNode reqBody = objectMapper.createObjectNode();
        reqBody.put("model", model);
        reqBody.put("temperature", 0.2);
        reqBody.put("max_tokens", 600);

        ObjectNode responseFormat = reqBody.putObject("response_format");
        responseFormat.put("type", "json_object");

        String systemPrompt = """
                You are a Computer Science & Engineering technical dictionary and reading copilot.
                Your purpose is to explain unfamiliar words, technical terms, algorithms, acronyms, or concepts selected by a developer reading a research paper, systems textbook, or engineering document.
                Provide an insightful, crystal-clear explanation to accelerate their reading speed.

                You MUST return STRICT JSON adhering to this exact schema:
                {
                  "word": "<cleaned word or term>",
                  "partOfSpeech": "<noun | verb | adjective | acronym | concept>",
                  "shortDefinition": "<1 crisp, clear sentence in plain English defining the term>",
                  "detailedExplanation": "<2-3 sentences explaining the underlying mechanism, intuition, and why it matters>",
                  "engineeringContext": "<how this applies practically in Operating Systems, Database Engines, Distributed Systems, or Algorithms>",
                  "example": "<a practical concrete example or short code/pseudocode snippet>",
                  "relatedTerms": ["<relatedTerm1>", "<relatedTerm2>", "<relatedTerm3>"]
                }
                """;

        StringBuilder userPrompt = new StringBuilder();
        userPrompt.append("Term to explain: \"").append(word).append("\"\n");
        if (context != null && !context.isBlank()) {
            userPrompt.append("Surrounding sentence / context: ").append(context.trim()).append("\n");
        }
        if (docTitle != null && !docTitle.isBlank()) {
            userPrompt.append("Document Title: ").append(docTitle.trim()).append("\n");
        }

        ArrayNode messages = reqBody.putArray("messages");
        ObjectNode sysMsg = messages.addObject();
        sysMsg.put("role", "system");
        sysMsg.put("content", systemPrompt);

        ObjectNode usrMsg = messages.addObject();
        usrMsg.put("role", "user");
        usrMsg.put("content", userPrompt.toString());

        String requestJson = objectMapper.writeValueAsString(reqBody);

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(groqApiUrl))
                .timeout(Duration.ofSeconds(groqTimeoutSeconds > 0 ? groqTimeoutSeconds : 20))
                .header("Authorization", "Bearer " + groqApiKey.trim())
                .header("Content-Type", "application/json")
                .header("User-Agent", "BuildStackLab/1.0")
                .POST(HttpRequest.BodyPublishers.ofString(requestJson, StandardCharsets.UTF_8))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (response.statusCode() != 200) {
            throw new RuntimeException("HTTP " + response.statusCode() + ": " + response.body());
        }

        JsonNode root = objectMapper.readTree(response.body());
        JsonNode choices = root.get("choices");
        if (choices == null || !choices.isArray() || choices.isEmpty()) {
            throw new RuntimeException("No choices returned from Groq");
        }

        String rawContent = choices.get(0).path("message").path("content").asText();
        if (rawContent == null || rawContent.isBlank()) {
            throw new RuntimeException("Empty response content from Groq");
        }

        JsonNode data = objectMapper.readTree(rawContent);

        List<String> related = new ArrayList<>();
        JsonNode relatedArr = data.get("relatedTerms");
        if (relatedArr != null && relatedArr.isArray()) {
            for (JsonNode item : relatedArr) {
                if (item.isTextual() && !item.asText().isBlank()) {
                    related.add(item.asText().trim());
                }
            }
        }

        return new AiWordExplanationDto(
                data.path("word").asText(word),
                data.path("partOfSpeech").asText("concept"),
                data.path("shortDefinition").asText("A technical term used in computer science and software systems."),
                data.path("detailedExplanation").asText(""),
                data.path("engineeringContext").asText(""),
                data.path("example").asText(""),
                related
        );
    }

    private String cleanWord(String w) {
        if (w == null) return "";
        return w.replaceAll("^[\\p{Punct}\\s]+", "")
                .replaceAll("[\\p{Punct}\\s]+$", "")
                .trim();
    }

    private AiWordExplanationDto generateFallbackExplanation(String word, String context) {
        String lower = word.toLowerCase(Locale.ROOT);

        // Pre-programmed dictionary for standard CS systems terms
        Map<String, AiWordExplanationDto> curated = Map.of(
                "idempotent", new AiWordExplanationDto(
                        "Idempotent",
                        "adjective",
                        "An operation that can be executed multiple times without altering the result beyond the first application.",
                        "In distributed systems, idempotency ensures that network retries or duplicate message deliveries do not cause unintended side-effects.",
                        "HTTP PUT and DELETE methods, database upserts, and payment idempotency keys (e.g. Stripe, Kafka consumer deduplication).",
                        "// Upsert example: safe to repeat\nUPDATE accounts SET balance = 500 WHERE id = 12;",
                        List.of("Idempotency Key", "At-least-once", "Safety Property")
                ),
                "wal", new AiWordExplanationDto(
                        "Write-Ahead Logging (WAL)",
                        "concept",
                        "A technique where state mutations are recorded to persistent storage in a sequential log before modifying data pages.",
                        "Ensures ACID Durability and Atomicity. If a crash occurs, uncommitted mutations can be rolled back (undo) and committed mutations can be restored (redo).",
                        "Core to database recovery (PostgreSQL WAL, MySQL Redo Log, SQLite WAL mode, ARIES protocol).",
                        "log.append(tx_id, page_id, old_val, new_val); // Flushed to disk before buffer pool writes",
                        List.of("ARIES", "Redo Log", "Undo Log", "Checkpoint")
                ),
                "page fault", new AiWordExplanationDto(
                        "Page Fault",
                        "concept",
                        "An interrupt raised by hardware when a program attempts to access a memory page not currently loaded in physical RAM.",
                        "The CPU traps into kernel mode, pausing the user thread. The OS virtual memory manager loads the required page from disk/swap into a free RAM frame, updates the page table, and resumes execution.",
                        "Fundamental mechanism for Virtual Memory and demand paging in modern OS kernels (Linux, FreeBSD, Windows).",
                        "mmap() access causing demand-paging trap into kernel page fault handler.",
                        List.of("Virtual Memory", "TLB", "Demand Paging", "Swap Space")
                )
        );

        AiWordExplanationDto found = curated.get(lower);
        if (found != null) {
            return found;
        }

        // Generic intelligent fallback
        return new AiWordExplanationDto(
                word,
                "technical term",
                String.format("'%s' is a technical term appearing in systems and engineering literature.", word),
                String.format("In engineering documents, '%s' describes a core mechanism, protocol, or design constraint that shapes the architecture and behavior of the system.", word),
                "Referenced frequently across systems engineering, algorithms, and computing infrastructure.",
                context != null && !context.isBlank() ? "Context: " + context.trim() : "",
                List.of("System Architecture", "Computing Foundations", "Engineering Invariants")
        );
    }
}
