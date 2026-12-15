package com.leetcode.problem.service;

import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NamedNodeMap;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.OutputKeys;
import javax.xml.transform.Transformer;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Server-side XXE-hardened allowlist sanitizer for untrusted LLM-generated SVG assets.
 */
public final class SvgSanitizer {

    static final int MAX_SVG_BYTES = 512 * 1024;
    private static final int MAX_ELEMENTS = 2500;
    private static final int MAX_DEPTH = 24;
    private static final String SVG_NS = "http://www.w3.org/2000/svg";

    private static final Set<String> ALLOWED_TAGS = Set.of(
            "svg", "g", "path", "rect", "circle", "ellipse", "line",
            "polyline", "polygon", "defs", "marker", "lineargradient", "radialgradient", "stop"
    );

    // Strict attribute allowlist; inline `style` is intentionally omitted to avoid CSS escapes and CSP blocks.
    private static final Set<String> ALLOWED_ATTRS = Set.of(
            "id", "viewbox", "width", "height", "xmlns",
            "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray",
            "opacity", "fill-opacity", "stroke-opacity", "transform",
            "d", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "points",
            "offset", "stop-color", "stop-opacity", "gradientunits", "gradienttransform",
            "markerwidth", "markerheight", "refx", "refy", "orient",
            "marker-start", "marker-mid", "marker-end", "data-anchor", "href"
    );

    private static final Pattern UNSAFE_VALUE = Pattern.compile(
            "(?i)(javascript:|vbscript:|data:|expression\\s*\\(|@import)");
    private static final Pattern URL_FUNC = Pattern.compile("(?i)url\\s*\\(\\s*(['\"]?)([^)'\"]+)\\1\\s*\\)");

    private SvgSanitizer() {}

    /**
     * Parses, validates, and strips unsafe tags/attributes from {@code rawBytes}, returning clean UTF-8 SVG XML.
     *
     * @throws IllegalArgumentException if the payload is not valid SVG or exceeds size/depth limits
     */
    public static byte[] sanitize(byte[] rawBytes) {
        if (rawBytes == null || rawBytes.length == 0 || rawBytes.length > MAX_SVG_BYTES) {
            throw new IllegalArgumentException("SVG payload must be between 1 byte and 512 KB");
        }
        try {
            DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
            dbf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            dbf.setFeature("http://xml.org/sax/features/external-general-entities", false);
            dbf.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
            dbf.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
            dbf.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
            dbf.setXIncludeAware(false);
            dbf.setExpandEntityReferences(false);
            dbf.setNamespaceAware(true);

            Document doc = dbf.newDocumentBuilder().parse(new ByteArrayInputStream(rawBytes));
            stripNonElementNodes(doc);
            Element root = doc.getDocumentElement();
            if (root == null || !"svg".equalsIgnoreCase(localTagName(root))) {
                throw new IllegalArgumentException("Root element must be <svg>");
            }

            int[] elementCount = new int[]{0};
            sanitizeElement(root, 0, elementCount);
            normalizeSvgRoot(doc, root);

            TransformerFactory tf = TransformerFactory.newInstance();
            tf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            tf.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
            tf.setAttribute(XMLConstants.ACCESS_EXTERNAL_STYLESHEET, "");
            Transformer transformer = tf.newTransformer();
            transformer.setOutputProperty(OutputKeys.OMIT_XML_DECLARATION, "yes");
            transformer.setOutputProperty(OutputKeys.ENCODING, "UTF-8");

            ByteArrayOutputStream out = new ByteArrayOutputStream(rawBytes.length);
            transformer.transform(new DOMSource(doc), new StreamResult(out));
            return out.toByteArray();
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Invalid or unsafe SVG XML: " + e.getMessage(), e);
        }
    }

    private static void stripNonElementNodes(Node parent) {
        NodeList children = parent.getChildNodes();
        for (int i = children.getLength() - 1; i >= 0; i--) {
            Node child = children.item(i);
            short type = child.getNodeType();
            if (type == Node.COMMENT_NODE || type == Node.PROCESSING_INSTRUCTION_NODE) {
                parent.removeChild(child);
            }
        }
    }

    private static void sanitizeElement(Element el, int depth, int[] count) {
        if (depth > MAX_DEPTH) {
            throw new IllegalArgumentException("SVG nesting depth exceeds " + MAX_DEPTH);
        }
        String ns = el.getNamespaceURI();
        if (ns != null && !SVG_NS.equals(ns)) {
            throw new IllegalArgumentException("Disallowed XML namespace: " + ns);
        }
        if (++count[0] > MAX_ELEMENTS) {
            throw new IllegalArgumentException("SVG element count exceeds " + MAX_ELEMENTS);
        }

        sanitizeAttributes(el);
        stripNonElementNodes(el);

        NodeList children = el.getChildNodes();
        for (int i = children.getLength() - 1; i >= 0; i--) {
            Node child = children.item(i);
            if (child.getNodeType() == Node.ELEMENT_NODE) {
                Element childEl = (Element) child;
                if (!ALLOWED_TAGS.contains(localTagName(childEl))) {
                    el.removeChild(childEl);
                } else {
                    sanitizeElement(childEl, depth + 1, count);
                }
            }
        }
    }

    private static void sanitizeAttributes(Element el) {
        NamedNodeMap attrs = el.getAttributes();
        for (int i = attrs.getLength() - 1; i >= 0; i--) {
            Node attr = attrs.item(i);
            String rawName = attr.getNodeName();
            String name = rawName.toLowerCase(Locale.ROOT);
            String value = attr.getNodeValue() == null ? "" : attr.getNodeValue().trim();
            if (!ALLOWED_ATTRS.contains(name) || isUnsafeAttributeValue(name, value)) {
                attrs.removeNamedItem(rawName);
            }
        }
    }

    /** Ensures xmlns and numeric width/height exist so <img> and <canvas> drawImage() never render at 0x0. */
    private static void normalizeSvgRoot(Document doc, Element root) {
        if (root.getNamespaceURI() == null) {
            root = (Element) doc.renameNode(root, SVG_NS, "svg");
        }
        if (!root.hasAttribute("xmlns")) {
            root.setAttributeNS("http://www.w3.org/2000/xmlns/", "xmlns", SVG_NS);
        }
        String[] dims = parseViewBoxDimensions(root.getAttribute("viewBox"));
        if (!root.hasAttribute("width") || root.getAttribute("width").isBlank()) {
            root.setAttribute("width", dims[0]);
        }
        if (!root.hasAttribute("height") || root.getAttribute("height").isBlank()) {
            root.setAttribute("height", dims[1]);
        }
    }

    private static String[] parseViewBoxDimensions(String viewBox) {
        if (viewBox != null && !viewBox.isBlank()) {
            String[] parts = viewBox.trim().split("[\\s,]+");
            if (parts.length == 4) {
                try {
                    double w = Double.parseDouble(parts[2]);
                    double h = Double.parseDouble(parts[3]);
                    if (w > 0 && h > 0) {
                        return new String[]{parts[2], parts[3]};
                    }
                } catch (NumberFormatException ignored) {
                }
            }
        }
        return new String[]{"1000", "1000"};
    }

    private static boolean isUnsafeAttributeValue(String name, String value) {
        if (UNSAFE_VALUE.matcher(value).find()) {
            return true;
        }
        if ("href".equals(name) && !value.startsWith("#")) {
            return true;
        }
        var m = URL_FUNC.matcher(value);
        while (m.find()) {
            if (!m.group(2).trim().startsWith("#")) {
                return true;
            }
        }
        return false;
    }

    private static String localTagName(Element el) {
        String local = el.getLocalName();
        return (local != null ? local : el.getTagName()).toLowerCase(Locale.ROOT);
    }
}
