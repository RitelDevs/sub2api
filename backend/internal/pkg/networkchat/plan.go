package networkchat

type Protocol string

const (
	Chat      Protocol = "chat"
	Messages  Protocol = "messages"
	Responses Protocol = "responses"
	Gemini    Protocol = "gemini"
)

type Plan struct {
	Protocol Protocol
	First    []byte
	Final    []byte
	Names    map[string]string
	Limit    int
}
