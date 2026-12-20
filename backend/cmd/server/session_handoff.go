package main

import (
	"bytes"
	"context"
	"os"
	"strings"
	"sync/atomic"
	"time"
)

const (
	ritelHandoffEnv   = "SUB2API_RITEL_SESSION_HANDOFF"
	ritelHandoffLimit = 3 << 20
	ritelHandoffDir   = "lb-session-handoff"
	ritelHandoffTTL   = 15 * time.Minute
)

var ritelHandoffFiles struct {
	take    func(string, string, int) ([]byte, time.Time)
	publish func(func() bool, string, string, []byte) bool
}

type ritelSessionGrant struct {
	dataDir  string
	source   string
	target   string
	current  func() (string, time.Time)
	started  time.Time
	issued   time.Time
	deadline time.Time
	now      func() time.Time
	used     atomic.Bool
}

func validRitelGeneration(value string) bool {
	return len(value) == 32 && value != "00000000000000000000000000000000" && strings.Trim(value, "0123456789abcdef") == ""
}

func (grant *ritelSessionGrant) name() string {
	return "capsule-" + grant.source + "-" + grant.target
}

func (grant *ritelSessionGrant) header() []byte {
	return []byte("v1:" + grant.source + ":" + grant.target + "\n")
}

func takeRitelSessionGrant(dataDir string, current func() (string, time.Time)) *ritelSessionGrant {
	source, started := current()
	if !validRitelGeneration(source) || started.IsZero() || ritelHandoffFiles.take == nil {
		return nil
	}
	data, issued := ritelHandoffFiles.take(dataDir, "grant-"+source, 32)
	target := string(data)
	now := time.Now()
	age := now.Sub(issued)
	if !validRitelGeneration(target) || target == source || issued.Before(started) || age < 0 || age >= ritelHandoffTTL {
		return nil
	}
	return &ritelSessionGrant{
		dataDir: dataDir, source: source, target: target, current: current,
		started: started, issued: issued, deadline: now.Add(ritelHandoffTTL - age), now: time.Now,
	}
}

func (grant *ritelSessionGrant) export(ctx context.Context, shutdownErr, waitErr error, snapshot func() ([]byte, error)) bool {
	if grant == nil || grant.used.Swap(true) || shutdownErr != nil || waitErr != nil {
		return false
	}
	allowed := func() bool {
		source, started := grant.current()
		now := grant.now()
		age := now.Sub(grant.issued)
		return ctx.Err() == nil && source == grant.source && started.Equal(grant.started) &&
			age >= 0 && age < ritelHandoffTTL && now.Before(grant.deadline)
	}
	if !allowed() {
		return false
	}
	data, err := snapshot()
	if err != nil || len(data) == 0 || len(data) > ritelHandoffLimit || !allowed() {
		return false
	}
	return ritelHandoffFiles.publish(allowed, grant.dataDir, grant.name(), append(grant.header(), data...))
}

func takeRitelSessionHandoff(dataDir string) []byte {
	ticket := os.Getenv(ritelHandoffEnv)
	if ticket == "" || os.Unsetenv(ritelHandoffEnv) != nil || ritelHandoffFiles.take == nil {
		return nil
	}
	source, target, _ := strings.Cut(ticket, ":")
	if !validRitelGeneration(source) || !validRitelGeneration(target) || source == target {
		return nil
	}
	grant := ritelSessionGrant{source: source, target: target}
	header := grant.header()
	data, _ := ritelHandoffFiles.take(dataDir, grant.name(), ritelHandoffLimit+len(header))
	if len(data) <= len(header) || !bytes.HasPrefix(data, header) {
		return nil
	}
	return data[len(header):]
}
