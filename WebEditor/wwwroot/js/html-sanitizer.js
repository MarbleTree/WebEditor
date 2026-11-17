(function () {
    "use strict";

    const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";

    const ALLOWED_TAGS = new Set([
        "A", "B", "BLOCKQUOTE", "BR", "CODE", "DIV", "EM", "FOOTER", "H1", "H2", "H3", "H4", "H5", "H6",
        "I", "IMG", "LI", "OL", "P", "PRE", "SPAN", "STRONG", "TABLE", "TBODY", "TD", "TFOOT", "TH",
        "THEAD", "TR", "U", "UL"
    ]);

    // Removed together with their content; unwrapping these would expose script-like payloads.
    const DROPPED_WITH_CONTENT = new Set([
        "SCRIPT", "STYLE", "IFRAME", "FRAME", "FRAMESET", "OBJECT", "EMBED", "APPLET", "SVG", "MATH",
        "TEMPLATE", "NOSCRIPT", "NOEMBED", "NOFRAMES", "FORM", "INPUT", "BUTTON", "TEXTAREA", "SELECT",
        "OPTION", "LINK", "META", "BASE", "TITLE", "HEAD", "XMP", "PLAINTEXT", "AUDIO", "VIDEO", "CANVAS"
    ]);

    const LENGTH = "-?\\d{1,5}(?:\\.\\d{1,3})?(?:px|%|em|rem|pt)?";
    const COLOR = "(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|[a-z]{3,32}|(?:rgb|rgba|hsl|hsla)\\(\\s*[0-9.]+%?(?:\\s*[,/\\s]\\s*[0-9.]+%?){2,3}\\s*\\))";

    const keyword = (...values) => new RegExp(`^(?:${values.join("|")})$`, "i");
    const pattern = source => new RegExp(`^${source}$`, "i");

    const STYLE_RULES = {
        "text-align": keyword("left", "right", "center", "justify", "start", "end"),
        "vertical-align": keyword("top", "middle", "bottom", "baseline"),
        "width": pattern(LENGTH),
        "height": pattern(LENGTH),
        "min-width": pattern(LENGTH),
        "min-height": pattern(LENGTH),
        "max-width": pattern(LENGTH),
        "margin-left": pattern(`(?:${LENGTH}|auto)`),
        "margin-right": pattern(`(?:${LENGTH}|auto)`),
        "padding": pattern(`${LENGTH}(?:\\s+${LENGTH}){0,3}`),
        "border": pattern(`${LENGTH}\\s+(?:solid|dashed|dotted|double|none)(?:\\s+${COLOR})?`),
        "border-width": pattern(LENGTH),
        "border-color": pattern(COLOR),
        "border-left-color": pattern(COLOR),
        "background-color": pattern(COLOR),
        "color": pattern(COLOR),
        "font-weight": pattern("(?:normal|bold|bolder|lighter|[1-9]00)"),
        "font-style": keyword("normal", "italic", "oblique"),
        "text-decoration": pattern("(?:none|underline|line-through)(?:\\s+(?:underline|line-through))*"),
        "display": keyword("block", "inline", "inline-block")
    };

    const TOKEN = /^[a-z0-9-]{1,32}$/i;
    const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    const DATA_ATTRIBUTE_RULES = {
        "data-attachment-id": value => GUID.test(value),
        "data-display-option": value => TOKEN.test(value),
        "data-image-align": value => TOKEN.test(value),
        "data-block-align": value => TOKEN.test(value),
        "data-quote-style": value => TOKEN.test(value),
        "data-quote-citation": value => value.length <= 500,
        "data-line-numbers": value => value === "true" || value === "false",
        "data-line-number-text": value => /^[0-9\s]{0,20000}$/.test(value)
    };

    const LINK_SCHEMES = new Set(["http", "https", "mailto", "tel"]);
    const IMAGE_SCHEMES = new Set(["http", "https"]);
    const DATA_IMAGE = /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-z0-9+/=]+$/i;

    function sanitizeUrl(value, schemes, allowDataImage) {

        const url = (value || "").trim();

        // Browsers ignore tabs and newlines inside a scheme, so reject any control character outright.
        if (!url || /[\u0000-\u001f\u007f-\u009f]/.test(url)) {
            return null;
        }

        const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(url);

        if (!schemeMatch) {
            return url;
        }

        if (schemes.has(schemeMatch[1].toLowerCase())) {
            return url;
        }

        return allowDataImage && DATA_IMAGE.test(url) ? url : null;
    }

    function sanitizeStyle(value) {

        const declarations = [];

        for (const part of (value || "").split(";")) {
            const separator = part.indexOf(":");

            if (separator < 0) {
                continue;
            }

            const property = part.slice(0, separator).trim().toLowerCase();
            const propertyValue = part.slice(separator + 1).trim();
            const rule = STYLE_RULES[property];

            if (rule && rule.test(propertyValue)) {
                declarations.push(`${property}: ${propertyValue}`);
            }
        }

        return declarations.join("; ");
    }

    function sanitizeAttributes(element, tag) {

        for (const attribute of Array.from(element.attributes)) {
            const name = attribute.name.toLowerCase();
            const value = attribute.value;
            let sanitized = null;

            if (name === "style") {
                sanitized = sanitizeStyle(value) || null;
            } else if (name === "href" && tag === "A") {
                sanitized = sanitizeUrl(value, LINK_SCHEMES, false);
            } else if (name === "src" && tag === "IMG") {
                sanitized = sanitizeUrl(value, IMAGE_SCHEMES, true);
            } else if (name === "alt" && tag === "IMG") {
                sanitized = value;
            } else if ((name === "colspan" || name === "rowspan") && (tag === "TD" || tag === "TH")) {
                sanitized = /^\d{1,3}$/.test(value) ? value : null;
            } else if (name === "class") {
                sanitized = value.split(/\s+/).filter(token => /^we-[a-z-]+$/.test(token)).join(" ") || null;
            } else if (Object.prototype.hasOwnProperty.call(DATA_ATTRIBUTE_RULES, name)) {
                sanitized = DATA_ATTRIBUTE_RULES[name](value) ? value : null;
            }

            if (sanitized === null) {
                element.removeAttribute(attribute.name);
            } else if (sanitized !== value) {
                element.setAttribute(attribute.name, sanitized);
            }
        }

        if (tag === "A" && element.hasAttribute("href")) {
            element.setAttribute("rel", "noopener noreferrer");
        }
    }

    function sanitizeChildren(parent) {

        for (const child of Array.from(parent.childNodes)) {
            sanitizeNode(child);
        }
    }

    function sanitizeNode(node) {

        if (node.nodeType === Node.TEXT_NODE) {
            return;
        }

        if (node.nodeType !== Node.ELEMENT_NODE || node.namespaceURI !== HTML_NAMESPACE) {
            node.remove();
            return;
        }

        const tag = node.tagName.toUpperCase();

        if (DROPPED_WITH_CONTENT.has(tag)) {
            node.remove();
            return;
        }

        sanitizeChildren(node);

        if (!ALLOWED_TAGS.has(tag)) {
            node.replaceWith(...Array.from(node.childNodes));
            return;
        }

        sanitizeAttributes(node, tag);
    }

    // Parses with DOMParser (inert: no scripts run, no resources load) and returns markup built only
    // from allow-listed elements and attributes.
    function sanitizeHtml(html) {

        const documentFragment = new DOMParser().parseFromString(String(html ?? ""), "text/html");

        sanitizeChildren(documentFragment.body);

        return documentFragment.body.innerHTML;
    }

    window.WebEditorSanitizer = Object.freeze({ sanitizeHtml, sanitizeStyle, sanitizeUrl: value => sanitizeUrl(value, LINK_SCHEMES, false) });
})();
