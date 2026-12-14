package com.leetcode.problem.service;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

public class TraceItemListDeserializer extends JsonDeserializer<List<String>> {

    @Override
    public List<String> deserialize(JsonParser p, DeserializationContext ctxt) throws IOException {
        JsonNode node = p.getCodec().readTree(p);
        List<String> result = new ArrayList<>();

        if (node == null || node.isNull()) {
            return result;
        }

        if (node.isArray()) {
            for (JsonNode item : node) {
                result.add(nodeToString(item));
            }
        } else {
            result.add(nodeToString(node));
        }
        return result;
    }

    private String nodeToString(JsonNode item) {
        if (item == null || item.isNull()) {
            return "";
        }
        if (item.isTextual()) {
            return item.asText();
        }
        if (item.isValueNode()) {
            return item.asText();
        }
        if (item.isObject()) {
            // If common fields exist, format them nicely; otherwise join key=value pairs
            if (item.hasNonNull("text")) {
                return item.get("text").asText();
            }
            if (item.hasNonNull("description")) {
                return item.get("description").asText();
            }
            if (item.hasNonNull("label") && item.hasNonNull("value")) {
                return item.get("label").asText() + ": " + item.get("value").asText();
            }

            List<String> parts = new ArrayList<>();
            var fields = item.fields();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> entry = fields.next();
                parts.add(entry.getKey() + "=" + entry.getValue().asText());
            }
            return String.join(", ", parts);
        }
        return item.toString();
    }
}