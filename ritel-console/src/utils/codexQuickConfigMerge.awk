# Merge the installer-owned keys into an existing Codex configuration.
# Usage: awk -f merge.awk generated.toml existing.toml
BEGIN {
    providers = "model_providers"
    provider = providers SUBSEP "ritel"
    custom = providers SUBSEP "custom"
    features = "features"
    single = sprintf("%c", 39)
    emptyKey = sprintf("%c", 29)
    rootOwned["model_provider"] = rootOwned["model"] = rootOwned["review_model"] = rootOwned["model_reasoning_effort"] = 1
    rootOwned["service_tier"] = rootOwned["model_catalog_url"] = rootOwned["model_catalog_json"] = 1
    providerOwned["name"] = providerOwned["base_url"] = providerOwned["wire_api"] = 1
    providerOwned["requires_openai_auth"] = providerOwned["env_key"] = providerOwned["model_catalog_url"] = 1
}

function fail(reason,    command) {
    command = "cat >&2"
    print "Codex config merge: " reason ". Edit config.toml manually and rerun." | command
    close(command)
    failed = 1
    exit 1
}

function trim(text) {
    sub(/^[ \t]+/, "", text)
    sub(/[ \t]+$/, "", text)
    return text
}

# Decode ordinary bare and quoted TOML paths. Escapes in keys can alias a
# managed name, so require a manual merge rather than treating them as separate.
function readPath(text,    path, key, quote, last, character) {
    path = ""
    while (1) {
        sub(/^[ \t]+/, "", text)
        quote = substr(text, 1, 1)
        if (quote == "\"" || quote == single) {
            last = index(substr(text, 2), quote)
            if (!last) fail("unterminated quoted TOML key")
            key = substr(text, 2, last - 1)
            if (index(key, "\\") || index(key, SUBSEP) || index(key, emptyKey)) fail("escaped TOML key requires a manual merge")
            if (key == "") key = emptyKey
            text = substr(text, last + 2)
        } else {
            if (!match(text, /^[A-Za-z0-9_-]+/)) fail("unrecognized TOML key")
            key = substr(text, 1, RLENGTH)
            text = substr(text, RLENGTH + 1)
        }
        path = path key
        sub(/^[ \t]+/, "", text)
        character = substr(text, 1, 1)
        if (character != ".") {
            remaining = text
            return path
        }
        path = path SUBSEP
        text = substr(text, 2)
    }
}

function under(path, parent) {
    return index(path, parent SUBSEP) == 1
}

# Track multiline strings, nested arrays and inline tables so brackets in
# values never look like table headers. Existing value text stays opaque.
function scanValue(text,    i, character, token, closeToken, quoteRun) {
    for (i = 1; i <= length(text); i++) {
        character = substr(text, i, 1)
        token = substr(text, i, 3)
        if (valueQuote != "") {
            if ((valueQuote == "\"" || valueQuote == "\"\"\"") && character == "\\") {
                i++
            } else if (length(valueQuote) == 3 && token == valueQuote) {
                quoteRun = 3
                while (substr(text, i + quoteRun, 1) == character) quoteRun++
                if (quoteRun > 5) fail("invalid multiline TOML string")
                i += quoteRun - 1
                valueQuote = ""
            } else if (character == valueQuote) {
                valueQuote = ""
            }
        } else if (character == "#") {
            break
        } else if (character == "\"" || character == single) {
            if (token == "\"\"\"" || token == single single single) {
                valueQuote = token
                i += 2
            } else {
                valueQuote = character
            }
        } else if (character == "[" || character == "{") {
            valueBrackets = valueBrackets (character == "[" ? "]" : "}")
        } else if (character == "]" || character == "}") {
            closeToken = substr(valueBrackets, length(valueBrackets), 1)
            if (closeToken != character) fail("unbalanced TOML value")
            valueBrackets = substr(valueBrackets, 1, length(valueBrackets) - 1)
        }
    }
    if (length(valueQuote) == 1) fail("unterminated TOML string")
    return valueQuote != "" || valueBrackets != ""
}

function simpleValue(text,    first, last, inside, trailing) {
    text = trim(text)
    first = substr(text, 1, 1)
    if (first != "\"" && first != single) {
        sub(/#.*/, "", text)
        return trim(text)
    }
    last = index(substr(text, 2), first)
    if (!last) return ""
    inside = substr(text, 2, last - 1)
    trailing = trim(substr(text, last + 2))
    if (index(inside, "\\") || (trailing != "" && substr(trailing, 1, 1) != "#")) return ""
    return inside
}

function acceptRecord(group, key, first, last, value,    managed, managedCatalog, part, record) {
    if (readingGenerated) {
        if (group != "" && group != provider && group != features) fail("invalid installer configuration")
        if (first != last || index(key, SUBSEP)) fail("invalid installer key")
        if ((group SUBSEP key) in generated) fail("duplicate installer key")
        generated[group, key] = lines[first]
        generatedOrder[group, ++generatedCount[group]] = key
        if (group == provider && key == "supports_websockets") generatedWebSocket = simpleValue(value)
        if (group == provider && key == "base_url") generatedBase = simpleValue(value)
        return
    }

    if (group == "") {
        if (key == providers || under(key, providers) || key == features || under(key, features))
            fail("inline or dotted provider or feature declaration overlaps the installer")
        split(key, part, SUBSEP)
        if (index(key, SUBSEP) && ((group SUBSEP part[1]) in generated)) fail("dotted root key overlaps the installer")
        managed = rootOwned[key] && ((group SUBSEP key) in generated)
        if (key == "model_reasoning_effort" && !managed && first == last && simpleValue(value) == "persistent")
            persistentLine = first
        if (key == "model_catalog_json" && !managed && first == last) {
            managedCatalog = ENVIRON["SUB2API_CODEX_MANAGED_CATALOG"]
            managed = managedCatalog != "" && lines[first] == managedCatalog
        }
        if (key == "model_provider") activeProvider = simpleValue(value)
    } else if (group == providers && (key == "ritel" || under(key, "ritel"))) {
        fail("inline or dotted ritel provider overlaps the installer")
    } else if (group == provider) {
        split(key, part, SUBSEP)
        if (index(key, SUBSEP)) {
            if (part[1] == "http_headers") existingHeaders = 1
            else if ((group SUBSEP part[1]) in generated) fail("dotted ritel provider key overlaps the installer")
        }
        if (key == "http_headers") existingHeaders = 1
        if (key == "supports_websockets") {
            existingWebSocket = simpleValue(value)
            split(trim(value), part, /[ \t#]/)
            if ((existingWebSocket != "true" && existingWebSocket != "false") || part[1] != existingWebSocket)
                fail("ritel supports_websockets must be a TOML boolean")
        }
        # Local and disabled catalog modes omit the URL. Drop the old provider endpoint.
        managed = providerOwned[key] && (key == "model_catalog_url" || ((group SUBSEP key) in generated))
    } else if (group == custom) {
        if (key == "base_url") customBase = simpleValue(value)
        if (key == "wire_api") customWire = simpleValue(value)
        if (key == "supports_websockets" && trim(value) ~ /^false([ \t]*#.*|[ \t]*)$/)
            customHttps = 1
    } else if (group == features) {
        split(key, part, SUBSEP)
        if ((index(key, SUBSEP) && ((group SUBSEP part[1]) in generated)) || (generatedWebSocket == "true" && under(key, "responses_websockets_v2")))
            fail("dotted feature key overlaps the installer")
        managed = generatedWebSocket == "true" && key == "responses_websockets_v2"
    }

    if (managed || ((group SUBSEP key) in generated)) {
        if ((group SUBSEP key) in existing) fail("duplicate managed TOML key")
        existing[group, key] = 1
    }
    if (managed) {
        replacement[first] = generated[group, key]
        for (record = first; record <= last; record++) skip[record] = 1
    }
}

function startTable(text,    isArray, terminator, nested, part) {
    isArray = substr(text, 1, 2) == "[["
    terminator = isArray ? "]]" : "]"
    group = readPath(substr(text, isArray ? 3 : 2))
    if (substr(remaining, 1, length(terminator)) != terminator) fail("unrecognized TOML table")
    remaining = trim(substr(remaining, length(terminator) + 1))
    if (remaining != "" && substr(remaining, 1, 1) != "#") fail("unrecognized TOML table suffix")
    if (readingGenerated) return

    split(group, part, SUBSEP)
    if (("" SUBSEP part[1]) in generated) fail("root table overlaps an installer key")
    if (group == provider || group == providers || group == features) {
        if (isArray || tableExists[group]) fail("overlapping provider or feature table")
        tableExists[group] = 1
    }
    if (under(group, provider)) {
        nested = part[3]
        if (nested == "http_headers") {
            if (isArray && group == provider SUBSEP "http_headers") fail("ritel headers must be a TOML map")
            existingHeaders = 1
        } else if ((provider SUBSEP nested) in generated) fail("ritel subtable overlaps an installer key")
    }
    if (under(group, features) && (((features SUBSEP part[2]) in generated) || (generatedWebSocket == "true" && part[2] == "responses_websockets_v2")))
        fail("feature table overlaps an installer key")
}

function appendMissing(group,    i, key, line) {
    for (i = 1; i <= generatedCount[group]; i++) {
        key = generatedOrder[group, i]
        if ((group SUBSEP key) in existing) continue
        if (group == provider && key == "http_headers" && existingHeaders) continue
        line = generated[group, key]
        if (group == provider && key == "supports_websockets" && inheritHttps)
            line = "supports_websockets = false"
        print line
    }
}

{
    readingGenerated = FILENAME == ARGV[1]
    if (FNR == 1) {
        if (valuePending) fail("unterminated TOML value")
        group = ""
        sub(/^\357\273\277/, "")
    }
    sub(/\r$/, "")
    lines[++lineNumber] = $0
    if (readingGenerated) generatedLineCount = lineNumber
    if (valuePending) {
        valuePending = scanValue($0)
        if (!valuePending) acceptRecord(group, key, firstLine, lineNumber, value)
        next
    }

    text = trim($0)
    if (text == "" || substr(text, 1, 1) == "#") next
    if (substr(text, 1, 1) == "[") {
        startTable(text)
        tableStart[lineNumber] = group
        next
    }
    key = readPath(text)
    if (substr(remaining, 1, 1) != "=") fail("unrecognized TOML assignment")
    value = substr(remaining, 2)
    if (trim(value) == "" || substr(trim(value), 1, 1) == "#") fail("TOML assignment has no value")
    firstLine = lineNumber
    valuePending = scanValue(value)
    if (!valuePending) acceptRecord(group, key, firstLine, lineNumber, value)
}

END {
    if (failed) exit 1
    if (valuePending) fail("unterminated TOML value")
    if (!generatedCount[""] || !generatedCount[provider]) fail("installer configuration is empty or incomplete")
    sub(/\/+$/, "", generatedBase)
    sub(/\/+$/, "", customBase)
    inheritHttps = activeProvider == "custom" && customHttps && customWire == "responses" && customBase != "" && customBase == generatedBase
    if (activeProvider == "ritel" && persistentLine) skip[persistentLine] = 1

    if (lineNumber == generatedLineCount) {
        for (i = 1; i <= generatedLineCount; i++) print lines[i]
        exit
    }
    group = ""
    for (i = generatedLineCount + 1; i <= lineNumber; i++) {
        if (i in tableStart) {
            appendMissing(group)
            group = tableStart[i]
        }
        if (i in skip) {
            if (replacement[i] != "") print replacement[i]
        } else print lines[i]
    }
    appendMissing(group)
    if (!tableExists[provider]) {
        print "\n[model_providers.ritel]"
        appendMissing(provider)
    }
    if (!tableExists[features] && generatedCount[features]) {
        print "\n[features]"
        appendMissing(features)
    }
}
