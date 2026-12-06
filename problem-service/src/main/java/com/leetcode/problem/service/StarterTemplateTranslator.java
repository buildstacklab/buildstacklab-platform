package com.leetcode.problem.service;

import com.leetcode.problem.model.TrackType;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Parses Java starter code and generates/completes multi-language starter templates
 * across Java, Python3, C++, TypeScript, and JavaScript.
 */
public final class StarterTemplateTranslator {

    private static final Pattern JAVA_CLASS_PATTERN = Pattern.compile("(?:public\\s+)?class\\s+([A-Za-z0-9_]+)");
    private static final Pattern JAVA_METHOD_PATTERN = Pattern.compile("public\\s+(?:static\\s+)?([\\w<>\\[\\]]+)\\s+([a-zA-Z0-9_]+)\\s*\\(([^)]*)\\)");
    private static final Pattern JAVA_ENUM_PATTERN = Pattern.compile("public\\s+enum\\s+([A-Za-z0-9_]+)\\s*\\{([^}]+)\\}");
    private static final Pattern JAVA_INNER_CLASS_PATTERN = Pattern.compile("public\\s+static\\s+class\\s+([A-Za-z0-9_]+)[^{]*\\{([\\s\\S]*?)\\n\\s{4}\\}");
    private static final Pattern JS_FN_ASSIGN_PATTERN = Pattern.compile("(?:var|function|let|const)\\s+([a-zA-Z0-9_]+)\\s*=\\s*(?:function)?\\s*\\(([^)]*)\\)");
    private static final Pattern JS_FN_DECL_PATTERN = Pattern.compile("function\\s+([a-zA-Z0-9_]+)\\s*\\(([^)]*)\\)");

    public static class ParsedMethod {
        public String returnType;
        public String methodName;
        public List<String[]> params = new ArrayList<>(); // [type, name]
    }

    private record ParsedParam(String javaType, String name) {}
    private record ParsedEnum(String name, List<String> values) {}
    private record ParsedInnerClass(String name, List<ParsedParam> ctorParams) {}
    private record ParsedJavaClass(
            String name,
            List<ParsedEnum> enums,
            List<ParsedInnerClass> innerClasses,
            List<ParsedParam> ctorParams,
            List<ParsedMethod> methods
    ) {}

    private StarterTemplateTranslator() {}

    public static void ensureAllStarterTemplates(Map<String, String> templates) {
        if (templates == null) return;

        CodeTemplateFormatter.normalizeMap(templates);

        String javaTmpl = templates.get("Java");
        String jsTmpl = templates.get("JavaScript");
        boolean isDesignClass = javaTmpl != null && javaTmpl.contains("class ") && !javaTmpl.contains("class Solution");

        if (isDesignClass) {
            ensureDesignClassTemplates(templates, javaTmpl, jsTmpl);
            return;
        }

        ParsedMethod parsed = parseJavaMethod(javaTmpl);
        if (javaTmpl != null && parsed != null && !javaTmpl.contains("return ") && !"void".equalsIgnoreCase(parsed.returnType)) {
            String fixedJava = fillEmptyMethodBody(javaTmpl, "        ", "    ", getJavaDefaultReturn(parsed.returnType));
            if (!fixedJava.equals(javaTmpl)) {
                templates.put("Java", fixedJava);
            }
        }

        String pyTmpl = templates.get("Python3");
        if (pyTmpl == null || pyTmpl.isBlank() || (isGenericDummy(pyTmpl) && parsed != null)) {
            if (parsed != null) templates.put("Python3", generatePythonTemplate(parsed));
        }

        String cppTmpl = templates.get("C++");
        if (cppTmpl == null || isGenericDummy(cppTmpl)) {
            if (parsed != null) templates.put("C++", generateCppTemplate(parsed));
            else if (jsTmpl != null && !jsTmpl.contains("class ")) templates.put("C++", generateCppFromJs(jsTmpl));
        } else if (parsed != null && !cppTmpl.contains("return ") && !"void".equalsIgnoreCase(parsed.returnType)) {
            String fixedCpp = fillEmptyMethodBody(cppTmpl, "        ", "    ", getCppDefaultReturn(mapJavaTypeToCpp(parsed.returnType, false)));
            if (!fixedCpp.equals(cppTmpl)) templates.put("C++", fixedCpp);
        }

        String tsTmpl = templates.get("TypeScript");
        if (tsTmpl == null || isGenericDummy(tsTmpl)) {
            if (parsed != null) templates.put("TypeScript", generateTsTemplate(parsed));
            else if (jsTmpl != null) templates.put("TypeScript", generateTsFromJs(jsTmpl));
        } else if (parsed != null && !tsTmpl.contains("return ") && !"void".equalsIgnoreCase(parsed.returnType)) {
            String fixedTs = fillEmptyMethodBody(tsTmpl, "    ", "", getTsDefaultReturn(mapJavaTypeToTs(parsed.returnType)));
            if (!fixedTs.equals(tsTmpl)) templates.put("TypeScript", fixedTs);
        }

        if (jsTmpl == null || isGenericDummy(jsTmpl)) {
            if (parsed != null) templates.put("JavaScript", generateJsTemplate(parsed));
            else if (templates.get("TypeScript") != null) templates.put("JavaScript", generateJsFromTs(templates.get("TypeScript")));
        } else if (parsed != null && !jsTmpl.contains("return ") && !"void".equalsIgnoreCase(parsed.returnType)) {
            String fixedJs = fillEmptyMethodBody(jsTmpl, "    ", "", getJsDefaultReturn(parsed.returnType));
            if (!fixedJs.equals(jsTmpl)) templates.put("JavaScript", fixedJs);
        }

        CodeTemplateFormatter.normalizeMap(templates);
    }

    private static void ensureDesignClassTemplates(Map<String, String> templates, String javaTmpl, String jsTmpl) {
        ParsedJavaClass parsedClass = parseJavaClass(javaTmpl);
        if (parsedClass != null) {
            if (needsClassUpgrade(jsTmpl)) {
                templates.put("JavaScript", renderClassJs(parsedClass));
            }
            if (needsClassUpgrade(templates.get("TypeScript"))) {
                templates.put("TypeScript", renderClassTs(parsedClass));
            }
            String cppTmpl = templates.get("C++");
            if (cppTmpl == null || isGenericDummy(cppTmpl)) {
                templates.put("C++", renderClassCpp(parsedClass));
            }
            String pyTmpl = templates.get("Python3");
            if (pyTmpl == null || isGenericDummy(pyTmpl)) {
                templates.put("Python3", renderClassPython(parsedClass));
            }
        }
        CodeTemplateFormatter.normalizeMap(templates);
    }

    private static boolean needsClassUpgrade(String tmpl) {
        return tmpl == null || tmpl.isBlank() || isGenericDummy(tmpl) || tmpl.contains("storage structures");
    }

    public static boolean isGenericDummy(String tmpl) {
        return tmpl == null || tmpl.isBlank() || (tmpl.contains("int solve()") && tmpl.contains("return 0;"));
    }

    public static void populateTrackFallbackTemplates(Map<String, String> templates, TrackType trackType, String clsName) {
        if (trackType == TrackType.SYSTEMS || trackType == TrackType.DATABASE || trackType == TrackType.SYS_DESIGN) {
            String todo = switch (trackType) {
                case SYSTEMS -> "// TODO: Implement thread-safe synchronization";
                case DATABASE -> "// TODO: Implement storage engine logic";
                default -> "// TODO: Implement LLD component logic";
            };
            String pyTodo = todo.replaceFirst("^//", "#");
            templates.put("Java", "public class " + clsName + " {\n    public " + clsName + "() {\n        " + todo + "\n    }\n\n    public boolean execute() {\n        " + todo + "\n        return false;\n    }\n}");
            templates.put("Python3", (trackType == TrackType.SYSTEMS ? "import threading\n\n" : "")
                    + "class " + clsName + ":\n    def __init__(self):\n        " + pyTodo + "\n        pass\n\n    def execute(self) -> bool:\n        " + pyTodo + "\n        return False");
            templates.put("C++", (trackType == TrackType.SYSTEMS ? "#include <mutex>\n#include <condition_variable>\n\n" : "#include <vector>\n\n")
                    + "class " + clsName + " {\npublic:\n    " + clsName + "() {\n        " + todo + "\n    }\n\n    bool execute() {\n        " + todo + "\n        return false;\n    }\n};");
            templates.put("TypeScript", "class " + clsName + " {\n    constructor() {\n        " + todo + "\n    }\n\n    execute(): boolean {\n        " + todo + "\n        return false;\n    }\n}");
            templates.put("JavaScript", "class " + clsName + " {\n    constructor() {\n        " + todo + "\n    }\n\n    execute() {\n        " + todo + "\n        return false;\n    }\n}");
            return;
        }
        if (trackType == TrackType.SDK) {
            String clientName = clsName.endsWith("Client") ? clsName : clsName + "Client";
            templates.put("TypeScript", "export interface ClientConfig {\n    baseUrl: string;\n    getToken?: () => string | null;\n}\n\nexport class " + clientName + " {\n    private readonly baseUrl: string;\n\n    constructor(config: ClientConfig) {\n        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');\n    }\n\n    async request<T>(path: string): Promise<T> {\n        // TODO: Implement HTTP transport, auth headers, and status error mapping\n        void path;\n        return undefined as T;\n    }\n}");
            templates.put("JavaScript", "export class " + clientName + " {\n    constructor(config) {\n        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');\n    }\n\n    async request(path) {\n        // TODO: Implement HTTP transport, auth headers, and status error mapping\n        return undefined;\n    }\n}");
            return;
        }
        templates.put("Java", "class Solution {\n    public int computeResult() {\n        // Write your solution here\n        return 0;\n    }\n}");
        templates.put("Python3", "class Solution:\n    def computeResult(self) -> int:\n        # Write your solution here\n        return 0");
    }

    public static ParsedMethod parseJavaMethod(String javaCode) {
        if (javaCode == null || javaCode.isBlank()) return null;
        Matcher m = JAVA_METHOD_PATTERN.matcher(javaCode);
        if (!m.find()) return null;

        ParsedMethod pm = new ParsedMethod();
        pm.returnType = m.group(1).trim();
        pm.methodName = m.group(2).trim();
        for (ParsedParam p : parseParamList(m.group(3))) {
            pm.params.add(new String[]{p.javaType(), p.name()});
        }
        return pm;
    }

    private static ParsedJavaClass parseJavaClass(String javaCode) {
        if (javaCode == null || !javaCode.contains("class ")) return null;
        Matcher mCls = JAVA_CLASS_PATTERN.matcher(javaCode);
        if (!mCls.find()) return null;
        String clsName = mCls.group(1);
        if ("Solution".equals(clsName)) return null;

        List<ParsedEnum> enums = new ArrayList<>();
        Matcher mEnum = JAVA_ENUM_PATTERN.matcher(javaCode);
        while (mEnum.find()) {
            List<String> vals = new ArrayList<>();
            for (String raw : mEnum.group(2).split(",")) {
                String trimmed = raw.trim();
                if (!trimmed.isEmpty()) vals.add(trimmed);
            }
            enums.add(new ParsedEnum(mEnum.group(1), vals));
        }

        List<ParsedInnerClass> innerClasses = new ArrayList<>();
        Matcher mInner = JAVA_INNER_CLASS_PATTERN.matcher(javaCode);
        while (mInner.find()) {
            String innerName = mInner.group(1);
            innerClasses.add(new ParsedInnerClass(innerName, extractConstructorParams(mInner.group(2), innerName)));
        }

        List<ParsedParam> ctorParams = extractConstructorParams(javaCode, clsName);
        List<ParsedMethod> methods = new ArrayList<>();
        Matcher mM = JAVA_METHOD_PATTERN.matcher(javaCode);
        while (mM.find()) {
            String methodName = mM.group(2);
            if (methodName.equals(clsName)) continue;
            ParsedMethod pm = new ParsedMethod();
            pm.returnType = mM.group(1);
            pm.methodName = methodName;
            for (ParsedParam p : parseParamList(mM.group(3))) {
                pm.params.add(new String[]{p.javaType(), p.name()});
            }
            methods.add(pm);
        }
        return new ParsedJavaClass(clsName, enums, innerClasses, ctorParams, methods);
    }

    private static List<ParsedParam> extractConstructorParams(String code, String clsName) {
        Matcher m = Pattern.compile("public\\s+" + Pattern.quote(clsName) + "\\s*\\(([^)]*)\\)").matcher(code);
        return m.find() ? parseParamList(m.group(1)) : List.of();
    }

    private static List<ParsedParam> parseParamList(String rawParams) {
        if (rawParams == null || rawParams.trim().isEmpty()) return List.of();
        List<ParsedParam> list = new ArrayList<>();
        for (String part : rawParams.split(",")) {
            String[] words = part.trim().split("\\s+");
            if (words.length >= 2) {
                list.add(new ParsedParam(words[0].trim(), words[words.length - 1].trim()));
            }
        }
        return list;
    }

    public static String convertJavaClassToJs(String javaCode) {
        ParsedJavaClass cls = parseJavaClass(javaCode);
        return cls != null ? renderClassJs(cls) : null;
    }

    public static String convertJavaClassToTs(String javaCode) {
        ParsedJavaClass cls = parseJavaClass(javaCode);
        return cls != null ? renderClassTs(cls) : null;
    }

    public static String convertJavaClassToPython(String javaCode) {
        ParsedJavaClass cls = parseJavaClass(javaCode);
        return cls != null ? renderClassPython(cls) : null;
    }

    public static String convertJavaClassToCpp(String javaCode) {
        ParsedJavaClass cls = parseJavaClass(javaCode);
        return cls != null ? renderClassCpp(cls) : null;
    }

    private static String renderClassJs(ParsedJavaClass cls) {
        StringBuilder sb = new StringBuilder();
        for (ParsedEnum en : cls.enums()) {
            sb.append("const ").append(en.name()).append(" = {\n");
            for (int i = 0; i < en.values().size(); i++) {
                String v = en.values().get(i);
                sb.append("    ").append(v).append(": '").append(v).append("'")
                        .append(i < en.values().size() - 1 ? "," : "").append("\n");
            }
            sb.append("};\n\n");
        }
        for (ParsedInnerClass inner : cls.innerClasses()) {
            List<String> names = inner.ctorParams().stream().map(ParsedParam::name).toList();
            sb.append("class ").append(inner.name()).append(" {\n")
                    .append("    constructor(").append(String.join(", ", names)).append(") {\n");
            for (String p : names) sb.append("        this.").append(p).append(" = ").append(p).append(";\n");
            sb.append("    }\n}\n\n");
        }
        List<String> ctorNames = cls.ctorParams().stream().map(ParsedParam::name).toList();
        sb.append("class ").append(cls.name()).append(" {\n")
                .append("    constructor(").append(String.join(", ", ctorNames)).append(") {\n")
                .append("        // TODO: Initialize structures\n    }\n\n");
        for (ParsedMethod m : cls.methods()) {
            String params = String.join(", ", m.params.stream().map(p -> p[1]).toList());
            sb.append("    ").append(m.methodName).append("(").append(params).append(") {\n")
                    .append("        // TODO: Implement ").append(m.methodName).append("\n")
                    .append("        ").append(getJsDefaultReturn(m.returnType)).append("\n    }\n\n");
        }
        return sb.append("}").toString();
    }

    private static String renderClassTs(ParsedJavaClass cls) {
        StringBuilder sb = new StringBuilder();
        for (ParsedEnum en : cls.enums()) {
            sb.append("export enum ").append(en.name()).append(" {\n");
            for (int i = 0; i < en.values().size(); i++) {
                String v = en.values().get(i);
                sb.append("    ").append(v).append(" = '").append(v).append("'")
                        .append(i < en.values().size() - 1 ? "," : "").append("\n");
            }
            sb.append("}\n\n");
        }
        for (ParsedInnerClass inner : cls.innerClasses()) {
            List<String> typed = inner.ctorParams().stream()
                    .map(p -> p.name() + ": " + mapJavaTypeToTs(p.javaType())).toList();
            sb.append("class ").append(inner.name()).append(" {\n")
                    .append("    constructor(").append(String.join(", ", typed)).append(") {\n");
            for (ParsedParam p : inner.ctorParams()) {
                sb.append("        this.").append(p.name()).append(" = ").append(p.name()).append(";\n");
            }
            sb.append("    }\n}\n\n");
        }
        List<String> ctorTyped = cls.ctorParams().stream()
                .map(p -> p.name() + ": " + mapJavaTypeToTs(p.javaType())).toList();
        sb.append("class ").append(cls.name()).append(" {\n")
                .append("    constructor(").append(String.join(", ", ctorTyped)).append(") {\n")
                .append("        // TODO: Initialize concurrency structures\n    }\n\n");
        for (ParsedMethod m : cls.methods()) {
            String params = String.join(", ", m.params.stream()
                    .map(p -> p[1] + ": " + mapJavaTypeToTs(p[0])).toList());
            String tsRet = mapJavaTypeToTs(m.returnType);
            sb.append("    ").append(m.methodName).append("(").append(params).append("): ").append(tsRet).append(" {\n")
                    .append("        // TODO: Implement ").append(m.methodName).append("\n")
                    .append("        ").append(getTsDefaultReturn(tsRet)).append("\n    }\n\n");
        }
        return sb.append("}").toString();
    }

    private static String renderClassPython(ParsedJavaClass cls) {
        StringBuilder sb = new StringBuilder();
        sb.append("class ").append(cls.name()).append(":\n");
        List<String> ctorTyped = cls.ctorParams().stream()
                .map(p -> p.name() + ": " + mapJavaTypeToPy(p.javaType())).toList();
        sb.append("    def __init__(self").append(ctorTyped.isEmpty() ? "" : ", " + String.join(", ", ctorTyped)).append("):\n")
                .append("        # TODO: Initialize state\n        pass\n");
        for (ParsedMethod m : cls.methods()) {
            List<String> typed = m.params.stream().map(p -> p[1] + ": " + mapJavaTypeToPy(p[0])).toList();
            String pyRet = mapJavaTypeToPy(m.returnType);
            sb.append("\n    def ").append(m.methodName).append("(self")
                    .append(typed.isEmpty() ? "" : ", " + String.join(", ", typed))
                    .append(") -> ").append(pyRet).append(":\n")
                    .append("        # TODO: Implement ").append(m.methodName).append("\n")
                    .append("        ").append(getPyDefaultReturn(pyRet)).append("\n");
        }
        return sb.toString();
    }

    private static String renderClassCpp(ParsedJavaClass cls) {
        StringBuilder sb = new StringBuilder();
        sb.append("#include <vector>\n#include <string>\n#include <unordered_map>\n\nusing namespace std;\n\n");
        sb.append("class ").append(cls.name()).append(" {\npublic:\n");
        List<String> ctorTyped = cls.ctorParams().stream()
                .map(p -> mapJavaTypeToCpp(p.javaType(), true) + " " + p.name()).toList();
        sb.append("    ").append(cls.name()).append("(").append(String.join(", ", ctorTyped)).append(") {\n")
                .append("        // TODO: Initialize state\n    }\n");
        for (ParsedMethod m : cls.methods()) {
            List<String> typed = m.params.stream()
                    .map(p -> mapJavaTypeToCpp(p[0], true) + " " + p[1]).toList();
            String cppRet = mapJavaTypeToCpp(m.returnType, false);
            sb.append("\n    ").append(cppRet).append(" ").append(m.methodName)
                    .append("(").append(String.join(", ", typed)).append(") {\n")
                    .append("        // TODO: Implement ").append(m.methodName).append("\n")
                    .append("        ").append(getCppDefaultReturn(cppRet)).append("\n    }\n");
        }
        return sb.append("};").toString();
    }

    public static String mapJavaTypeToCpp(String jType, boolean isParam) {
        if (jType == null) return "int";
        return switch (jType) {
            case "int" -> "int";
            case "long" -> "long long";
            case "double" -> "double";
            case "float" -> "float";
            case "boolean" -> "bool";
            case "void" -> "void";
            case "String" -> isParam ? "string&" : "string";
            case "char" -> "char";
            case "char[]" -> isParam ? "vector<char>&" : "vector<char>";
            case "int[]", "List<Integer>" -> isParam ? "vector<int>&" : "vector<int>";
            case "int[][]", "List<List<Integer>>" -> isParam ? "vector<vector<int>>&" : "vector<vector<int>>";
            case "long[]" -> isParam ? "vector<long long>&" : "vector<long long>";
            case "long[][]" -> isParam ? "vector<vector<long long>>&" : "vector<vector<long long>>";
            case "double[]" -> isParam ? "vector<double>&" : "vector<double>";
            case "boolean[]" -> isParam ? "vector<bool>&" : "vector<bool>";
            case "String[]", "List<String>" -> isParam ? "vector<string>&" : "vector<string>";
            case "ListNode" -> "ListNode*";
            case "TreeNode" -> "TreeNode*";
            default -> isParam && !jType.contains("*") ? jType + "&" : jType;
        };
    }

    public static String mapJavaTypeToTs(String jType) {
        if (jType == null) return "any";
        return switch (jType) {
            case "int", "long", "double", "float" -> "number";
            case "boolean" -> "boolean";
            case "void" -> "void";
            case "String", "char" -> "string";
            case "char[]", "String[]", "List<String>" -> "string[]";
            case "int[]", "long[]", "double[]", "List<Integer>" -> "number[]";
            case "int[][]", "long[][]", "List<List<Integer>>" -> "number[][]";
            case "boolean[]" -> "boolean[]";
            case "ListNode" -> "ListNode | null";
            case "TreeNode" -> "TreeNode | null";
            default -> "any";
        };
    }

    public static String mapJavaTypeToPy(String jType) {
        if (jType == null) return "Any";
        return switch (jType) {
            case "int", "long" -> "int";
            case "double", "float" -> "float";
            case "boolean" -> "bool";
            case "void" -> "None";
            case "String", "char" -> "str";
            case "char[]", "String[]", "List<String>" -> "List[str]";
            case "int[]", "long[]", "List<Integer>" -> "List[int]";
            case "int[][]", "long[][]", "List<List<Integer>>" -> "List[List[int]]";
            case "double[]" -> "List[float]";
            case "boolean[]" -> "List[bool]";
            case "ListNode" -> "Optional[ListNode]";
            case "TreeNode" -> "Optional[TreeNode]";
            default -> "Any";
        };
    }

    public static String getCppDefaultReturn(String cppRet) {
        if (cppRet == null) return "return 0;";
        if ("void".equals(cppRet)) return "return;";
        if ("bool".equals(cppRet)) return "return false;";
        if ("double".equals(cppRet) || "float".equals(cppRet)) return "return 0.0;";
        if ("long long".equals(cppRet)) return "return 0LL;";
        if ("string".equals(cppRet)) return "return \"\";";
        if (cppRet.contains("vector")) return "return {};";
        if (cppRet.contains("*")) return "return nullptr;";
        return "return 0;";
    }

    public static String getTsDefaultReturn(String tsRet) {
        if (tsRet == null) return "return 0;";
        if ("void".equals(tsRet)) return "return;";
        if ("boolean".equals(tsRet)) return "return false;";
        if ("string".equals(tsRet)) return "return \"\";";
        if (tsRet.contains("[]")) return "return [];";
        if (tsRet.contains("null")) return "return null;";
        return "return 0;";
    }

    public static String getJsDefaultReturn(String jType) {
        if (jType == null) return "return 0;";
        if ("void".equals(jType)) return "return;";
        if ("boolean".equals(jType)) return "return false;";
        if ("String".equals(jType)) return "return \"\";";
        if (jType.contains("[]") || jType.contains("List")) return "return [];";
        return "return 0;";
    }

    public static String getPyDefaultReturn(String pyRet) {
        if (pyRet == null || "None".equals(pyRet)) return "pass";
        if ("bool".equals(pyRet)) return "return False";
        if ("float".equals(pyRet)) return "return 0.0";
        if ("str".equals(pyRet)) return "return \"\"";
        if (pyRet.startsWith("List[")) return "return []";
        if (pyRet.startsWith("Optional[")) return "return None";
        return "return 0";
    }

    public static String getJavaDefaultReturn(String jType) {
        if (jType == null || "void".equals(jType)) return "return;";
        if ("boolean".equals(jType)) return "return false;";
        if ("long".equals(jType)) return "return 0L;";
        if ("double".equals(jType) || "float".equals(jType)) return "return 0.0;";
        if ("String".equals(jType)) return "return \"\";";
        if (jType.contains("[]")) {
            String base = jType.replace("[]", "");
            return jType.contains("[][]") ? "return new " + base + "[0][0];" : "return new " + base + "[0];";
        }
        if (jType.contains("List")) return "return new ArrayList<>();";
        if (jType.contains("Set")) return "return new HashSet<>();";
        if (jType.contains("Map")) return "return new HashMap<>();";
        if ("ListNode".equals(jType) || "TreeNode".equals(jType)) return "return null;";
        return "return 0;";
    }

    public static String generatePythonTemplate(ParsedMethod pm) {
        StringBuilder sb = new StringBuilder("class Solution:\n    def ").append(pm.methodName).append("(self");
        for (String[] param : pm.params) sb.append(", ").append(param[1]).append(": ").append(mapJavaTypeToPy(param[0]));
        String pyRet = mapJavaTypeToPy(pm.returnType);
        return sb.append(") -> ").append(pyRet).append(":\n        # Write your solution here\n        ")
                .append(getPyDefaultReturn(pyRet)).toString();
    }

    public static String generateCppTemplate(ParsedMethod pm) {
        StringBuilder sb = new StringBuilder("#include <vector>\n#include <string>\n#include <unordered_map>\n#include <algorithm>\n\nusing namespace std;\n\nclass Solution {\npublic:\n    ");
        String cppRet = mapJavaTypeToCpp(pm.returnType, false);
        sb.append(cppRet).append(" ").append(pm.methodName).append("(");
        for (int i = 0; i < pm.params.size(); i++) {
            String[] p = pm.params.get(i);
            sb.append(mapJavaTypeToCpp(p[0], true)).append(" ").append(p[1]);
            if (i < pm.params.size() - 1) sb.append(", ");
        }
        return sb.append(") {\n        // Write your solution here\n        ").append(getCppDefaultReturn(cppRet)).append("\n    }\n};").toString();
    }

    public static String generateTsTemplate(ParsedMethod pm) {
        StringBuilder sb = new StringBuilder("function ").append(pm.methodName).append("(");
        for (int i = 0; i < pm.params.size(); i++) {
            String[] p = pm.params.get(i);
            sb.append(p[1]).append(": ").append(mapJavaTypeToTs(p[0]));
            if (i < pm.params.size() - 1) sb.append(", ");
        }
        String tsRet = mapJavaTypeToTs(pm.returnType);
        return sb.append("): ").append(tsRet).append(" {\n    // Write your solution here\n    ")
                .append(getTsDefaultReturn(tsRet)).append("\n};").toString();
    }

    public static String generateJsTemplate(ParsedMethod pm) {
        StringBuilder sb = new StringBuilder("/**\n");
        for (String[] p : pm.params) sb.append(" * @param {").append(mapJavaTypeToTs(p[0])).append("} ").append(p[1]).append("\n");
        sb.append(" * @return {").append(mapJavaTypeToTs(pm.returnType)).append("}\n */\nvar ").append(pm.methodName).append(" = function(");
        for (int i = 0; i < pm.params.size(); i++) {
            sb.append(pm.params.get(i)[1]);
            if (i < pm.params.size() - 1) sb.append(", ");
        }
        return sb.append(") {\n    // Write your solution here\n    ").append(getJsDefaultReturn(pm.returnType)).append("\n};").toString();
    }

    public static String generateCppFromJs(String jsCode) {
        Matcher m = matchJsFunction(jsCode);
        if (m == null) {
            return "#include <vector>\n\nusing namespace std;\n\nclass Solution {\npublic:\n    int solve() {\n        return 0;\n    }\n};";
        }
        String[] parts = m.group(2).trim().isEmpty() ? new String[0] : m.group(2).split(",");
        String params = String.join(", ", Arrays.stream(parts).map(p -> "int " + p.trim()).toList());
        return "#include <vector>\n#include <string>\n\nusing namespace std;\n\nclass Solution {\npublic:\n    int "
                + m.group(1) + "(" + params + ") {\n        // Write your solution here\n        return 0;\n    }\n};";
    }

    public static String generateTsFromJs(String jsCode) {
        Matcher m = matchJsFunction(jsCode);
        if (m == null) return "function solve(): number {\n    return 0;\n};";
        String[] parts = m.group(2).trim().isEmpty() ? new String[0] : m.group(2).split(",");
        String params = String.join(", ", Arrays.stream(parts).map(p -> p.trim() + ": any").toList());
        return "function " + m.group(1) + "(" + params + "): any {\n    // Write your solution here\n    return 0;\n};";
    }

    public static String generateJsFromTs(String tsCode) {
        return tsCode.replaceAll(":\\s*[a-zA-Z0-9_\\[\\]|\\s]+(?=[,)])", "")
                .replaceAll(":\\s*[a-zA-Z0-9_\\[\\]|\\s]+(?=\\s*\\{)", "");
    }

    private static Matcher matchJsFunction(String jsCode) {
        if (jsCode == null) return null;
        Matcher m = JS_FN_ASSIGN_PATTERN.matcher(jsCode);
        if (m.find()) return m;
        m = JS_FN_DECL_PATTERN.matcher(jsCode);
        return m.find() ? m : null;
    }

    private static String fillEmptyMethodBody(String code, String bodyIndent, String closingIndent, String defRet) {
        String replacement = Matcher.quoteReplacement(
                "{\n" + bodyIndent + "// Write your solution here\n" + bodyIndent + defRet + "\n" + closingIndent + "}");
        return code.replaceAll("(?s)\\{\\s*\\}", replacement);
    }
}
