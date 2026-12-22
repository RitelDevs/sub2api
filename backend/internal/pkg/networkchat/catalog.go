package networkchat

import (
	"encoding/json"
	"errors"
	"regexp"
	"strconv"
	"strings"

	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"
)

const catalogPrefix = "sub2api_net_"

type networkSpec struct {
	description string
	required    []string
}

var networkSpecs = map[string]networkSpec{
	"search":       {"Search public web pages. Use a short query.", []string{"query"}},
	"fetch":        {"Read a public HTTP(S) page by URL.", []string{"url"}},
	"find_in_page": {"Find a literal phrase on a public HTTP(S) page.", []string{"url", "pattern"}},
	"image_search": {"Search for images on the public web and return their source links.", []string{"query"}},
	"weather":      {"Get weather for a city or region.", []string{"location"}},
	"finance":      {"Get a quote for a ticker, instrument type and market code (e.g. MSFT, equity, USA).", []string{"ticker", "type", "market"}},
}

var standardWebType = regexp.MustCompile(`^web_(search(?:_preview)?|fetch)(?:_[0-9]{8}|_[0-9]{4}_[0-9]{2}_[0-9]{2})?$`)

func networkOperation(declaration string) (operation string, explicit bool) {
	switch declaration {
	case "googleSearch", "google_search", "deepseek_web_search", "web_search_options":
		return "search", false
	case "urlContext", "url_context", "deepseek_read_url":
		return "fetch", false
	case "networkSearch":
		return "search", true
	case "networkFetch":
		return "fetch", true
	case "networkFindInPage":
		return "find_in_page", true
	case "networkImageSearch":
		return "image_search", true
	case "networkWeather":
		return "weather", true
	case "networkFinance":
		return "finance", true
	}
	if operation, found := strings.CutPrefix(declaration, "network_"); found {
		if _, ok := networkSpecs[operation]; ok {
			return operation, true
		}
	}
	if standardWebType.MatchString(declaration) {
		if strings.HasPrefix(declaration, "web_fetch") {
			return "fetch", false
		}
		return "search", false
	}
	return "", false
}

func networkFunction(protocol Protocol, operation string) map[string]any {
	spec := networkSpecs[operation]
	properties := map[string]any{}
	for _, field := range spec.required {
		definition := map[string]any{"type": "string"}
		if field == "type" {
			definition["enum"] = []string{"equity", "fund", "index", "crypto"}
		}
		properties[field] = definition
	}
	if operation == "search" || operation == "image_search" {
		properties["count"] = map[string]any{"type": "integer", "minimum": 1, "maximum": 50}
	}
	schema := map[string]any{"type": "object", "required": spec.required, "properties": properties}
	if protocol != Gemini {
		schema["additionalProperties"] = false
	}
	fn := map[string]any{"name": catalogPrefix + operation, "description": spec.description}
	if protocol == Messages {
		fn["input_schema"] = schema
		return fn
	}
	fn["parameters"] = schema
	switch protocol {
	case Chat:
		return map[string]any{"type": "function", "function": fn}
	case Gemini:
		return map[string]any{"functionDeclarations": []any{fn}}
	default:
		fn["type"] = "function"
		return fn
	}
}

type catalog struct {
	plan         *Plan
	native       func(operation, declaration string) bool
	first, final []any
	geminiTools  []map[string]any
	geminiMode   string
	operations   map[string]bool
	aliases      map[string]string
	custom       map[string]bool
	conflict     bool
}

func uniqueFields(obj gjson.Result) bool {
	if !obj.IsObject() {
		return false
	}
	seen := map[string]bool{}
	valid := true
	obj.ForEach(func(key, value gjson.Result) bool {
		valid = !seen[key.Str]
		seen[key.Str] = true
		return valid
	})
	return valid
}

func (items *catalog) lowerLimit(value gjson.Result) error {
	count, err := strconv.Atoi(value.Raw)
	if err != nil || count < 1 {
		return errors.New("network tool limit must be a positive integer")
	}
	items.plan.Limit = min(items.plan.Limit, count)
	return nil
}

func (items *catalog) keep(tool gjson.Result) {
	raw := json.RawMessage(tool.Raw)
	items.first = append(items.first, raw)
	items.final = append(items.final, raw)
	for _, path := range []string{"name", "function.name"} {
		if name := tool.Get(path).String(); name != "" {
			items.custom[name] = true
		}
	}
	for _, path := range []string{"functionDeclarations", "function_declarations"} {
		for _, fn := range tool.Get(path).Array() {
			if !uniqueFields(fn) {
				items.conflict = true
			}
			items.custom[fn.Get("name").String()] = true
		}
	}
	if nested := tool.Get("function"); nested.Exists() && !uniqueFields(nested) {
		items.conflict = true
	}
}

func (items *catalog) rewrite(decl string, options gjson.Result) (bool, error) {
	operation, explicit := networkOperation(decl)
	if operation == "" {
		return false, nil
	}
	if items.operations[operation] {
		items.conflict = true
	}
	items.operations[operation] = true
	if !explicit && items.native != nil && items.native(operation, decl) {
		return false, nil
	}
	if !uniqueFields(options) {
		return false, errors.New("invalid network tool declaration")
	}
	fn := networkFunction(items.plan.Protocol, operation)
	for field, value := range options.Map() {
		switch field {
		case "type", "name":
			if items.plan.Protocol == Gemini || decl == "web_search_options" || value.Type != gjson.String || value.Str == "" {
				return false, errors.New("invalid hosted tool identifier")
			}
		case "max_uses":
			if err := items.lowerLimit(value); err != nil {
				return false, err
			}
		case "external_web_access":
			if value.Type != gjson.True {
				return false, errors.New("offline web tools cannot use the network bridge")
			}
		case "cache_control":
			if items.plan.Protocol != Messages {
				return false, errors.New("unsupported network tool cache policy")
			}
			fn[field] = json.RawMessage(value.Raw)
		default:
			return false, errors.New("network tool options cannot be preserved by the bridge")
		}
	}
	name := catalogPrefix + operation
	items.plan.Names[name] = operation
	aliases := []string{decl, options.Get("name").String()}
	if strings.HasPrefix(decl, "web_") {
		aliases = append(aliases, "web_"+operation)
	}
	for _, alias := range aliases {
		if alias == "" {
			continue
		}
		if prior := items.aliases[alias]; strings.HasPrefix(alias, catalogPrefix) || (prior != "" && prior != name) {
			items.conflict = true
		}
		items.aliases[alias] = name
	}
	if items.plan.Protocol == Gemini {
		kind := "web_" + operation
		if explicit {
			kind = "network_" + operation
		}
		projected := map[string]any{"type": kind}
		for field, value := range options.Map() {
			projected[field] = json.RawMessage(value.Raw)
		}
		items.geminiTools = append(items.geminiTools, projected)
	}
	items.first = append(items.first, fn)
	return true, nil
}

func (items *catalog) add(tool gjson.Result) error {
	if !uniqueFields(tool) {
		return errors.New("invalid or duplicate tool declaration fields")
	}
	if items.plan.Protocol == Gemini {
		fields := tool.Map()
		for key, value := range fields {
			changed, err := items.rewrite(key, value)
			if err != nil {
				return err
			}
			if changed {
				if len(fields) != 1 {
					return errors.New("ambiguous Gemini tool declaration")
				}
				return nil
			}
		}
	} else {
		declaration := tool.Get("type").Str
		if declaration == "web_search_options" || strings.HasPrefix(declaration, "network") && !strings.HasPrefix(declaration, "network_") {
			items.keep(tool)
			return nil
		}
		changed, err := items.rewrite(declaration, tool)
		if err != nil || changed {
			return err
		}
	}
	items.keep(tool)
	return nil
}

func parseCatalog(protocol Protocol, body []byte, native func(operation, declaration string) bool) (*catalog, error) {
	input := gjson.ParseBytes(body)
	tools := input.Get("tools")
	options := input.Get("web_search_options")
	if !tools.Exists() && !(protocol == Chat && options.Exists()) {
		return nil, nil
	}
	choice := input.Get("tool_choice")
	if choice.Str == "none" || choice.Get("type").Str == "none" || input.Get("function_call").Str == "none" {
		return nil, nil
	}
	if protocol != Chat && protocol != Messages && protocol != Gemini && protocol != Responses {
		return nil, errors.New("unknown network tool protocol")
	}
	geminiPath := ""
	if protocol == Gemini {
		for _, outer := range []string{"toolConfig", "tool_config"} {
			for _, inner := range []string{"functionCallingConfig", "function_calling_config"} {
				path := outer + "." + inner
				if config := input.Get(path); config.Exists() {
					if strings.EqualFold(strings.TrimSpace(config.Get("mode").String()), "NONE") {
						return nil, nil
					}
					if geminiPath != "" {
						return nil, errors.New("ambiguous Gemini tool selection")
					}
					geminiPath = path
				}
			}
		}
	}
	plan := &Plan{Protocol: protocol, Limit: 4, Names: map[string]string{}, First: body, Final: body}
	items := catalog{plan: plan, native: native, operations: map[string]bool{}, aliases: map[string]string{}, custom: map[string]bool{}}
	if tools.IsArray() {
		for _, tool := range tools.Array() {
			if err := items.add(tool); err != nil {
				return nil, err
			}
		}
	}
	if protocol == Chat && options.Exists() && options.Type != gjson.Null {
		changed, err := items.rewrite("web_search_options", options)
		if err != nil {
			return nil, err
		}
		if changed {
			plan.First, err = sjson.DeleteBytes(body, "web_search_options")
			if err != nil {
				return nil, err
			}
			plan.Final = plan.First
		}
	}
	if len(plan.Names) == 0 {
		return nil, nil
	}
	if !json.Valid(body) || !uniqueFields(input) || items.conflict || (tools.Exists() && !tools.IsArray()) || input.Get("functions").Exists() || input.Get("function_call").Exists() {
		return nil, errors.New("ambiguous network tools")
	}
	for name := range items.custom {
		if strings.HasPrefix(name, catalogPrefix) || items.aliases[name] != "" {
			return nil, errors.New("network tool name conflict")
		}
	}
	for _, key := range []string{"max_tool_calls", "max_uses"} {
		if limit := input.Get(key); limit.Exists() {
			if err := items.lowerLimit(limit); err != nil {
				return nil, err
			}
		}
	}
	if value := input.Get("external_web_access"); value.Exists() && value.Type != gjson.True {
		return nil, errors.New("network access disabled")
	}
	for _, path := range []string{"allowed_domains", "blocked_domains", "excluded_domains", "filters.allowed_domains", "filters.excluded_domains", "toolConfig.retrievalConfig", "tool_config.retrieval_config", "toolConfig.retrieval_config", "tool_config.retrievalConfig"} {
		if input.Get(path).Exists() {
			return nil, errors.New("network tool restrictions cannot be preserved")
		}
	}
	if choice.IsObject() {
		kind := choice.Get("type").Str
		if kind == "function" || kind == "tool" {
			name := choice.Get("name").Str
			if protocol == Chat {
				name = choice.Get("function.name").Str
			}
			if name != "" && items.custom[name] {
				return nil, nil
			}
		}
	}
	if protocol == Gemini {
		if err := items.geminiChoice(input, geminiPath); err != nil {
			return nil, err
		}
	} else if err := items.choice(choice); err != nil {
		return nil, err
	}
	return &items, nil
}

func Prepare(protocol Protocol, body []byte, native func(operation, declaration string) bool) (*Plan, error) {
	items, err := parseCatalog(protocol, body, native)
	if err != nil || items == nil {
		return nil, err
	}
	plan := items.plan
	plan.First, err = sjson.SetBytes(plan.First, "tools", items.first)
	if err != nil {
		return nil, err
	}
	if len(items.final) > 0 {
		plan.Final, err = sjson.SetBytes(plan.Final, "tools", items.final)
	} else {
		plan.Final, err = sjson.DeleteBytes(plan.Final, "tools")
	}
	if err != nil {
		return nil, err
	}
	return plan, nil
}

func BridgeGeminiTools(original, chat []byte) ([]byte, error) {
	converted := gjson.ParseBytes(chat)
	choice := converted.Get("tool_choice")
	if choice.Str == "none" || choice.Get("type").Str == "none" {
		return chat, nil
	}
	items, err := parseCatalog(Gemini, original, nil)
	if err != nil {
		return nil, err
	}
	if items == nil {
		return chat, nil
	}
	if !json.Valid(chat) || !uniqueFields(converted) || converted.Get("web_search_options").Exists() || items.geminiMode == "VALIDATED" {
		return nil, errors.New("cannot preserve Gemini network tool controls")
	}
	for _, field := range []string{"toolConfig", "tool_config"} {
		config := gjson.GetBytes(original, field)
		if !config.Exists() {
			continue
		}
		if !uniqueFields(config) {
			return nil, errors.New("invalid Gemini tool configuration")
		}
		for key, selection := range config.Map() {
			if key != "functionCallingConfig" && key != "function_calling_config" {
				return nil, errors.New("unsupported Gemini tool configuration")
			}
			for option, value := range selection.Map() {
				if option != "mode" || value.Type != gjson.String {
					return nil, errors.New("unsupported Gemini function calling configuration")
				}
			}
		}
	}
	tools := converted.Get("tools")
	if tools.Exists() && !tools.IsArray() {
		return nil, errors.New("invalid Chat tools")
	}
	var merged []any
	for _, tool := range tools.Array() {
		if !uniqueFields(tool) {
			return nil, errors.New("unexpected converted Gemini declaration")
		}
		kind := tool.Get("type").Str
		if operation, _ := networkOperation(kind); items.operations[operation] {
			return nil, errors.New("duplicate converted network tool")
		}
		name := tool.Get("name").Str
		if kind == "function" {
			name = tool.Get("function.name").Str
			if !uniqueFields(tool.Get("function")) || name == "" {
				return nil, errors.New("invalid converted Gemini function")
			}
		}
		if strings.HasPrefix(name, catalogPrefix) {
			return nil, errors.New("invalid converted Gemini function name")
		}
		items.custom[name] = true
		merged = append(merged, json.RawMessage(tool.Raw))
	}
	for _, tool := range items.geminiTools {
		if items.custom[tool["type"].(string)] {
			return nil, errors.New("converted network tool name conflict")
		}
		if items.plan.Limit < 4 {
			tool["max_uses"] = items.plan.Limit
		}
		merged = append(merged, tool)
	}
	if items.geminiMode == "ANY" {
		if choice.Exists() && choice.Str != "required" {
			return nil, errors.New("ambiguous converted Gemini choice")
		}
		chat, err = sjson.SetBytes(chat, "tool_choice", "required")
		if err != nil {
			return nil, err
		}
	}
	return sjson.SetBytes(chat, "tools", merged)
}

func (items *catalog) choice(choice gjson.Result) error {
	plan := items.plan
	var err error
	if plan.Protocol == Chat || plan.Protocol == Responses {
		plan.First, err = sjson.SetBytes(plan.First, "parallel_tool_calls", false)
		if err != nil {
			return err
		}
		if len(items.final) == 0 {
			plan.Final, err = sjson.DeleteBytes(plan.Final, "parallel_tool_calls")
			if err != nil {
				return err
			}
		}
	}
	kind := choice.Str
	forced := ""
	if choice.IsObject() {
		if !uniqueFields(choice) {
			return errors.New("ambiguous tool choice")
		}
		kind = choice.Get("type").Str
		for key := range choice.Map() {
			if key != "type" && key != "name" && !(plan.Protocol == Messages && key == "disable_parallel_tool_use") {
				return errors.New("unsupported tool choice constraint")
			}
		}
		if kind == "tool" || kind == "function" {
			forced = items.aliases[choice.Get("name").Str]
		} else {
			forced = items.aliases[kind]
		}
	}
	if forced != "" {
		plan.Names = map[string]string{forced: plan.Names[forced]}
		var replacement any
		switch plan.Protocol {
		case Chat:
			replacement = map[string]any{"type": "function", "function": map[string]string{"name": forced}}
		case Messages:
			replacement = map[string]any{"type": "tool", "name": forced, "disable_parallel_tool_use": true}
		default:
			replacement = map[string]string{"type": "function", "name": forced}
		}
		plan.First, err = sjson.SetBytes(plan.First, "tool_choice", replacement)
	} else if choice.Exists() && kind != "auto" && kind != "any" && kind != "required" {
		return errors.New("unsupported network tool_choice")
	} else if plan.Protocol == Messages {
		if kind == "" {
			kind = "auto"
		}
		plan.First, err = sjson.SetBytes(plan.First, "tool_choice", map[string]any{"type": kind, "disable_parallel_tool_use": true})
	}
	if err != nil {
		return err
	}
	if choice.Exists() {
		if len(items.final) == 0 {
			plan.Final, err = sjson.DeleteBytes(plan.Final, "tool_choice")
		} else if plan.Protocol == Messages {
			plan.Final, err = sjson.SetBytes(plan.Final, "tool_choice", map[string]any{"type": "auto", "disable_parallel_tool_use": true})
		} else {
			plan.Final, err = sjson.SetBytes(plan.Final, "tool_choice", "auto")
		}
	}
	return err
}

func (items *catalog) geminiChoice(input gjson.Result, path string) error {
	if path == "" {
		return nil
	}
	config := input.Get(path)
	if !uniqueFields(config) {
		return errors.New("invalid Gemini function calling config")
	}
	items.geminiMode = strings.ToUpper(strings.TrimSpace(config.Get("mode").Str))
	switch items.geminiMode {
	case "", "AUTO", "VALIDATED":
	case "ANY":
		var err error
		items.plan.Final, err = sjson.SetBytes(items.plan.Final, path+".mode", "AUTO")
		if err != nil {
			return err
		}
	default:
		return errors.New("unknown Gemini function calling mode")
	}
	if config.Get("allowedFunctionNames").Exists() || config.Get("allowed_function_names").Exists() {
		return errors.New("restricted Gemini tool choices cannot be rewritten")
	}
	if len(items.final) == 0 {
		var err error
		items.plan.Final, err = sjson.DeleteBytes(items.plan.Final, path)
		return err
	}
	return nil
}
