package service

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"time"
)

const ritelHandoffFormat = "RITEL-S1"

var errRitelHandoff = errors.New("session handoff unavailable")

type ritelSessionHint struct {
	model    [32]byte
	apiID    int64
	deadline time.Time
}

type ritelHandoffRecord struct {
	Scope, Model [32]byte
	AccountID    int64
	Expires      int64
}

func (branch ritelBranch) handoffScope() [32]byte {
	return sha256.Sum256(fmt.Appendf(nil, "ritel-v1:%d:%d:%d:%s:%s:%s", branch.userID, branch.keyID, branch.groupID, branch.execution, branch.session, branch.stream))
}

func (sessions *openAIRitelSessions) takeRitelHint(branch ritelBranch, turn *OpenAIRitelSessionTurn, now time.Time) *ritelActivity {
	if len(sessions.incoming) == 0 || branch.userID <= 0 || branch.keyID <= 0 {
		return nil
	}
	scope := branch.handoffScope()
	hint, found := sessions.incoming[scope]
	if !found {
		return nil
	}
	delete(sessions.incoming, scope)
	if turn.bound || turn.restricted || !now.Before(hint.deadline) || hint.model != sha256.Sum256([]byte(turn.model)) {
		return nil
	}
	return &ritelActivity{apiID: hint.apiID, model: turn.model, idleSince: hint.deadline.Add(-ritelAPIIdle), inherited: true, started: 1, committed: 1}
}

func (gateway *OpenAIGatewayService) ExportRitelSessionHandoff() ([]byte, error) {
	sessions := &gateway.ritelSessions
	sessions.mu.Lock()
	defer sessions.mu.Unlock()
	now := sessions.now()
	count := len(sessions.branches) + len(sessions.incoming)
	if count > ritelSessionLimit {
		return nil, errRitelHandoff
	}
	records := make([]ritelHandoffRecord, 0, count)
	for branch, active := range sessions.branches {
		if active.inflight != 0 {
			return nil, errRitelHandoff
		}
		if !active.exportable || active.apiID <= 0 || active.committed == 0 || active.model == "" || branch.userID <= 0 || branch.keyID <= 0 || branch.groupID <= 0 {
			continue
		}
		remaining := ritelAPIIdle - now.Sub(active.idleSince)
		if remaining <= 0 || remaining > ritelAPIIdle || active.idleSince.IsZero() {
			continue
		}
		deadline := min(active.idleSince.Add(ritelAPIIdle).UnixNano(), now.Add(remaining).UnixNano())
		if deadline > now.UnixNano() {
			records = append(records, ritelHandoffRecord{branch.handoffScope(), sha256.Sum256([]byte(active.model)), active.apiID, deadline})
		}
	}
	for scope, hint := range sessions.incoming {
		if hint.deadline.After(now) && hint.deadline.Sub(now) <= ritelAPIIdle {
			records = append(records, ritelHandoffRecord{scope, hint.model, hint.apiID, hint.deadline.UnixNano()})
		}
	}
	var encoded bytes.Buffer
	encoded.Grow(len(ritelHandoffFormat) + 8 + binary.Size(records) + sha256.Size)
	encoded.WriteString(ritelHandoffFormat)
	if err := binary.Write(&encoded, binary.BigEndian, now.UnixNano()); err != nil {
		return nil, err
	}
	if err := binary.Write(&encoded, binary.BigEndian, records); err != nil {
		return nil, err
	}
	checksum := sha256.Sum256(encoded.Bytes())
	encoded.Write(checksum[:])
	return encoded.Bytes(), nil
}

func (gateway *OpenAIGatewayService) ImportRitelSessionHandoff(data []byte) (int, error) {
	sessions := &gateway.ritelSessions
	sessions.mu.Lock()
	defer sessions.mu.Unlock()
	if sessions.imported || sessions.branches != nil {
		return 0, errRitelHandoff
	}
	sessions.imported = true
	header := len(ritelHandoffFormat) + 8
	size := binary.Size(ritelHandoffRecord{})
	length := len(data) - header - sha256.Size
	if length < 0 || length%size != 0 || length/size > ritelSessionLimit || !bytes.HasPrefix(data, []byte(ritelHandoffFormat)) {
		return 0, errRitelHandoff
	}
	checksum := sha256.Sum256(data[:header+length])
	if !bytes.Equal(checksum[:], data[header+length:]) {
		return 0, errRitelHandoff
	}
	now := sessions.now()
	written := time.Unix(0, int64(binary.BigEndian.Uint64(data[len(ritelHandoffFormat):])))
	if written.After(now) || now.Sub(written) >= ritelAPIIdle {
		return 0, errRitelHandoff
	}
	pending := make(map[[32]byte]ritelSessionHint, length/size)
	reader := bytes.NewReader(data[header : header+length])
	for reader.Len() > 0 {
		var record ritelHandoffRecord
		if err := binary.Read(reader, binary.BigEndian, &record); err != nil || record.AccountID <= 0 || record.Scope == [32]byte{} || record.Model == [32]byte{} {
			return 0, errRitelHandoff
		}
		expires := time.Unix(0, record.Expires)
		if !expires.After(written) || expires.Sub(written) > ritelAPIIdle {
			return 0, errRitelHandoff
		}
		if expires.After(now) {
			if _, duplicate := pending[record.Scope]; duplicate {
				return 0, errRitelHandoff
			}
			pending[record.Scope] = ritelSessionHint{record.Model, record.AccountID, now.Add(expires.Sub(now))}
		}
	}
	sessions.incoming = pending
	return len(pending), nil
}
