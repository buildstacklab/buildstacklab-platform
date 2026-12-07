package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class GroqChatClientTest {

    private final GroqChatClient client = new GroqChatClient(new ObjectMapper());

    @Test
    void setsMaxCompletionTokensAndReasoningEffortOnlyOnReasoningModels() {
        List<GroqChatClient.ChatMessage> msgs = List.of(
                new GroqChatClient.ChatMessage("system", "sys"),
                new GroqChatClient.ChatMessage("user", "usr")
        );
        GroqChatClient.ChatOptions opts = GroqChatClient.ChatOptions
                .ofText(0.6, 6500, 45, "TestAgent/1.0")
                .withReasoningEffort("low");

        ObjectNode gptOssBody = client.buildRequestBody("openai/gpt-oss-120b", msgs, opts);
        assertFalse(gptOssBody.has("max_tokens"), "Deprecated max_tokens must not be sent");
        assertEquals(6500, gptOssBody.get("max_completion_tokens").asInt());
        assertEquals("low", gptOssBody.get("reasoning_effort").asText());
        assertFalse(gptOssBody.has("response_format"));

        ObjectNode llamaBody = client.buildRequestBody("llama-3.3-70b-versatile", msgs, opts);
        assertEquals(6500, llamaBody.get("max_completion_tokens").asInt());
        assertFalse(llamaBody.has("reasoning_effort"), "Non-reasoning models must omit reasoning_effort");
    }

    @Test
    void reportsFinishReasonWhenGroqReturnsEmptyMessageContent() {
        String emptyLengthPayload = """
                {
                  "choices": [
                    {
                      "finish_reason": "length",
                      "message": { "role": "assistant", "content": "" }
                    }
                  ]
                }
                """;
        RuntimeException ex = assertThrows(RuntimeException.class,
                () -> client.extractContentOrThrow(emptyLengthPayload));
        assertTrue(ex.getMessage().contains("finish_reason=length"));
    }
}
