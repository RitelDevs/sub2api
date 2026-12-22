package deepseektools

import (
	"encoding/json"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

var (
	toolFailure    = regexp.MustCompile(`(?im)^\s*(?:error parsing function call|invalid function_name|error:|tool error|upstream error)`)
	weatherReading = regexp.MustCompile(`(?i)\b(?:high|low|current conditions):[^\n]*[0-9]+\s*°[CF]\b`)
	weatherHeading = regexp.MustCompile(`(?m)^Weather for ([^:\r\n：]+)`)
	financeReading = regexp.MustCompile(`(?i)\bprice is [0-9][0-9,.]* [a-z]{3}\b`)
	quoteMarket    = regexp.MustCompile(`(?i)\bin\s+(?:the\s+)?([a-z0-9]{2,12})\s+market\b`)
	anchorText     = regexp.MustCompile(`【[0-9]+†([^】]+)】`)
)

func adaptNetworkTool(request *Request, output string, entries []json.RawMessage, clipped bool) ([]byte, bool, error) {
	if len(entries) > maxSources {
		return nil, false, errors.New("too many network tool results")
	}
	for _, entry := range entries {
		item, err := object(entry)
		if err != nil || upstreamFailed(item) {
			return nil, false, errors.New("failed network tool result")
		}
		clipped = clipped || jsonBool(item, "truncated")
	}
	output = strings.TrimSpace(output)
	if output == "" || looksError(output) || toolFailure.MatchString(output) {
		return nil, false, errors.New("missing or failed network tool output")
	}
	clipped = clipped || clippedText.MatchString(output)
	switch request.Operation {
	case "find_in_page":
		return adaptFind(request, output, clipped)
	case "image_search":
		return adaptImages(request, output, clipped)
	}
	text := strings.TrimSpace(readableCitation.ReplaceAllString(output, ""))
	if looksError(text) || toolFailure.MatchString(text) {
		return nil, false, errors.New("network tool returned an error")
	}
	budget := maxReadableBytes
	content, cut := boundedText(text, maxFieldBytes, &budget)
	if request.Operation == "weather" {
		if !strings.HasPrefix(content, "Weather for ") || !weatherReading.MatchString(content) {
			return nil, false, errors.New("missing weather reading")
		}
		for _, heading := range weatherHeading.FindAllStringSubmatch(content, -1) {
			if conflictingCity(request.Location, heading[1]) {
				return nil, false, errors.New("weather reading for a different city")
			}
		}
	} else {
		_, quote, found := strings.Cut(strings.ToUpper(content), "("+strings.ToUpper(request.Ticker)+")")
		if !found || !financeReading.MatchString(content) {
			return nil, false, errors.New("missing quote for requested ticker")
		}
		header, _, _ := strings.Cut(quote, "PRICE IS ")
		if match := quoteMarket.FindStringSubmatch(header); match != nil && marketCode(request.Market) != marketCode(match[1]) {
			return nil, false, errors.New("quote for a different market")
		}
	}
	body, err := marshalBounded(map[string]any{"provider": "openai", "content": content, "truncated": clipped || cut})
	return body, err == nil, err
}

func conflictingCity(location, heading string) bool {
	city := func(value string) string {
		name, _, _ := strings.Cut(strings.ReplaceAll(value, "，", ","), ",")
		return strings.ToLower(strings.Join(strings.Fields(name), " "))
	}
	want, got := city(location), city(heading)
	if want == got || strings.HasPrefix(want, got+" ") || strings.HasPrefix(got, want+" ") {
		return false
	}
	for _, script := range []*unicode.RangeTable{unicode.Latin, unicode.Han, unicode.Cyrillic, unicode.Arabic, unicode.Hangul} {
		inScript := func(char rune) bool { return unicode.Is(script, char) }
		if strings.IndexFunc(want, inScript) >= 0 && strings.IndexFunc(got, inScript) >= 0 {
			return true
		}
	}
	return false
}

func marketCode(value string) string {
	code := strings.ToUpper(value)
	if code == "US" {
		return "USA"
	}
	return code
}

type pageMatch struct {
	Line int    `json:"line"`
	Text string `json:"text"`
}

func adaptFind(request *Request, output string, clipped bool) ([]byte, bool, error) {
	budget := maxReadableBytes - len(request.URL)
	matches := make([]pageMatch, 0)
	pattern := strings.ToLower(request.Pattern)
	active, readable := false, false
	for raw := range strings.SplitSeq(output, "\n") {
		line := strings.TrimSpace(raw)
		if heading := nativeSourceHeading(line); heading != nil {
			active = samePage(heading[2], request.URL)
			if active && looksError(heading[1]) {
				return nil, false, errors.New("failed to open requested page")
			}
			continue
		}
		if !active {
			continue
		}
		prefix := nativeLine.FindString(line)
		if prefix == "" {
			if looksError(line) {
				return nil, false, errors.New("failed to open requested page")
			}
			continue
		}
		text := anchorText.ReplaceAllString(line[len(prefix):], "$1")
		text = strings.TrimSpace(readableCitation.ReplaceAllString(text, ""))
		if looksError(text) {
			return nil, false, errors.New("failed to open requested page")
		}
		readable = readable || text != ""
		if !strings.Contains(strings.ToLower(text), pattern) {
			continue
		}
		if len(matches) == maxSources || budget == 0 {
			clipped = true
			break
		}
		number, err := strconv.Atoi(strings.TrimRight(prefix[1:], ": \t"))
		if err != nil {
			return nil, false, errors.New("invalid page line number")
		}
		content, cut := boundedText(text, maxFieldBytes, &budget)
		clipped = clipped || cut
		if cut && !strings.Contains(strings.ToLower(content), pattern) {
			break
		}
		matches = append(matches, pageMatch{Line: number, Text: content})
	}
	if !readable && !isEmptySearch(output) && !strings.EqualFold(strings.TrimRight(output, "."), "No matches found") {
		return nil, false, errors.New("missing numbered text for requested page")
	}
	body, err := marshalBounded(map[string]any{"provider": "openai", "url": request.URL, "matches": matches, "partial": true, "truncated": clipped})
	return body, err == nil && len(matches) > 0, err
}

type imageResult struct {
	Title    string `json:"title"`
	URL      string `json:"url"`
	ImageURL string `json:"image_url"`
	Snippet  string `json:"snippet"`
}

func adaptImages(request *Request, output string, clipped bool) ([]byte, bool, error) {
	sources, _, failed, discarded := parseNative(output)
	clipped = clipped || failed || discarded
	budget := maxReadableBytes
	results := make([]imageResult, 0)
	seen := make(map[string]bool)
	for _, item := range sources {
		if len(results) >= request.Count {
			clipped = true
			break
		}
		first, description, _ := strings.Cut(item.content, "\n")
		link, ok := strings.CutPrefix(first, "Image URL:")
		link, caption, _ := strings.Cut(strings.TrimSpace(link), "# ")
		link = strings.TrimSpace(link)
		if !ok || !publicToolURL(link) || !publicToolURL(item.url) || seen[link] || looksError(description) {
			clipped = true
			continue
		}
		budget -= len(item.url) + len(link)
		if budget < 0 {
			clipped = true
			break
		}
		seen[link] = true
		title, titleCut := boundedText(item.title, 2048, &budget)
		snippet, snippetCut := boundedText(caption+"\n"+description, 4096, &budget)
		clipped = clipped || titleCut || snippetCut || item.truncated
		results = append(results, imageResult{Title: title, URL: item.url, ImageURL: link, Snippet: snippet})
	}
	if len(results) == 0 && !isEmptySearch(output) {
		return nil, false, errors.New("missing valid image search results")
	}
	body, err := marshalBounded(map[string]any{"provider": "openai", "results": results, "partial": true, "truncated": clipped})
	return body, err == nil && len(results) > 0, err
}
