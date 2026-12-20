package main

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/server"
	"github.com/stretchr/testify/require"
)

func ritelHandoffTestDir(test *testing.T) string {
	test.Helper()
	if ritelHandoffFiles.take == nil {
		test.Skip("local handoff unsupported")
	}
	root, err := os.MkdirTemp("/dev/shm", "session-handoff-test-")
	if err != nil {
		test.Skip("private tmpfs unavailable")
	}
	test.Cleanup(func() { _ = os.RemoveAll(root) })
	require.NoError(test, os.Mkdir(filepath.Join(root, ritelHandoffDir), 0700))
	return root
}

func TestRitelSessionHandoffOnce(test *testing.T) {
	root := ritelHandoffTestDir(test)
	lifecycle := server.NewLifecycle()
	lifecycle.SetMaintenance(true)
	source, _ := lifecycle.MaintenanceDrainInstance()
	require.Empty(test, source)
	lifecycle.BeginDrain()
	source, started := lifecycle.MaintenanceDrainInstance()
	target := strings.Repeat("a", 32)
	grantPath := filepath.Join(root, ritelHandoffDir, "grant-"+source)
	require.Nil(test, takeRitelSessionGrant(root, lifecycle.MaintenanceDrainInstance))
	require.NoError(test, os.WriteFile(grantPath, []byte(target), 0600))
	require.NoError(test, os.Chtimes(grantPath, started, started))
	grant := takeRitelSessionGrant(root, lifecycle.MaintenanceDrainInstance)
	require.NotNil(test, grant)
	require.True(test, grant.deadline.Equal(grant.issued.Add(ritelHandoffTTL)))
	require.Nil(test, takeRitelSessionGrant(root, lifecycle.MaintenanceDrainInstance))
	payload := []byte(`{"entries":[]}`)
	snapshot := func() ([]byte, error) { return payload, nil }
	require.True(test, grant.export(test.Context(), nil, lifecycle.Wait(test.Context()), snapshot))
	path := filepath.Join(root, ritelHandoffDir, grant.name())
	info, err := os.Stat(path)
	require.NoError(test, err)
	require.Equal(test, os.FileMode(0600), info.Mode())
	require.False(test, ritelHandoffFiles.publish(func() bool { return true }, root, grant.name(), []byte("replace")))
	test.Setenv(ritelHandoffEnv, "")
	require.Nil(test, takeRitelSessionHandoff(root))
	for _, ticket := range []string{source + ":../wrong", source + ":" + source, source + ":" + strings.Repeat("b", 32)} {
		test.Setenv(ritelHandoffEnv, ticket)
		require.Nil(test, takeRitelSessionHandoff(root))
		require.Empty(test, os.Getenv(ritelHandoffEnv))
	}
	test.Setenv(ritelHandoffEnv, source+":"+target)
	require.Equal(test, payload, takeRitelSessionHandoff(root))
	require.NoFileExists(test, path)
	require.False(test, grant.export(test.Context(), nil, nil, snapshot))
	test.Setenv(ritelHandoffEnv, source+":"+target)
	require.Nil(test, takeRitelSessionHandoff(root))
}

func TestRitelSessionHandoffDrainGuards(test *testing.T) {
	ordinary := server.NewLifecycle()
	ordinary.BeginDrain()
	ordinary.SetMaintenance(true)
	source, _ := ordinary.MaintenanceDrainInstance()
	require.Empty(test, source)
	lifecycle := server.NewLifecycle()
	lifecycle.SetMaintenance(true)
	lifecycle.BeginDrain()
	source, started := lifecycle.MaintenanceDrainInstance()
	newGrant := func() *ritelSessionGrant {
		return &ritelSessionGrant{
			source: source, current: lifecycle.MaintenanceDrainInstance, started: started,
			issued: started, deadline: started.Add(ritelHandoffTTL), now: time.Now,
		}
	}
	unexpected := func() ([]byte, error) {
		test.Fatal("export without a successful maintained drain")
		return nil, nil
	}
	failure := errors.New("interrupted")
	ctx, cancel := context.WithCancel(test.Context())
	defer cancel()
	require.False(test, (*ritelSessionGrant)(nil).export(ctx, nil, nil, unexpected))
	require.False(test, newGrant().export(ctx, failure, nil, unexpected))
	require.False(test, newGrant().export(ctx, nil, failure, unexpected))
	require.False(test, newGrant().export(ctx, nil, nil, func() ([]byte, error) { return nil, failure }))
	require.False(test, newGrant().export(ctx, nil, nil, func() ([]byte, error) { return make([]byte, ritelHandoffLimit+1), nil }))
	require.False(test, newGrant().export(ctx, nil, nil, func() ([]byte, error) {
		cancel()
		return []byte("{}"), nil
	}))
	require.False(test, newGrant().export(ctx, nil, nil, unexpected))
	lifecycle.SetMaintenance(false)
	lifecycle.SetMaintenance(true)
	require.False(test, newGrant().export(test.Context(), nil, nil, unexpected))
}

func TestRitelSessionHandoffInvalidFiles(test *testing.T) {
	root := ritelHandoffTestDir(test)
	dir := filepath.Join(root, ritelHandoffDir)
	grant := ritelSessionGrant{source: strings.Repeat("1", 32), target: strings.Repeat("2", 32)}
	claim := func() []byte {
		test.Setenv(ritelHandoffEnv, grant.source+":"+grant.target)
		return takeRitelSessionHandoff(root)
	}
	path := filepath.Join(dir, grant.name())
	data := append(grant.header(), []byte("{}")...)
	require.NoError(test, os.WriteFile(path+".pending", data, 0600))
	require.Nil(test, claim())
	require.False(test, ritelHandoffFiles.publish(func() bool { return true }, root, grant.name(), data))
	require.NoError(test, os.Symlink(path+".pending", path))
	require.Nil(test, claim())
	require.NoError(test, os.Remove(path))
	require.NoError(test, os.Link(path+".pending", path))
	require.Nil(test, claim())
	require.NoError(test, os.Remove(path))
	require.NoError(test, os.WriteFile(path, data, 0600))
	require.NoError(test, os.Chmod(dir, 0750))
	require.Nil(test, claim())
	require.NoError(test, os.Chmod(dir, 0700))
	require.NoError(test, os.Chmod(path, 0640))
	require.Nil(test, claim())
	require.NoError(test, os.Chmod(path, 0600))
	old := time.Now().Add(-15 * time.Minute)
	require.NoError(test, os.Chtimes(path, old, old))
	require.Nil(test, claim())
	for _, invalid := range [][]byte{grant.header(), []byte("v1:wrong-target\n{}"), append(grant.header(), make([]byte, ritelHandoffLimit+1)...)} {
		require.NoError(test, os.WriteFile(path, invalid, 0600))
		require.Nil(test, claim())
		require.NoFileExists(test, path)
	}
}

func TestRitelSessionHandoffMaintenanceReentry(test *testing.T) {
	root := ritelHandoffTestDir(test)
	lifecycle := server.NewLifecycle()
	lifecycle.SetMaintenance(true)
	previous := time.Now().Add(-time.Nanosecond)
	lifecycle.SetMaintenance(false)
	lifecycle.SetMaintenance(true)
	lifecycle.BeginDrain()
	source, started := lifecycle.MaintenanceDrainInstance()
	require.True(test, started.After(previous))
	path := filepath.Join(root, ritelHandoffDir, "grant-"+source)
	claim := func(issued time.Time) *ritelSessionGrant {
		require.NoError(test, os.WriteFile(path, []byte(strings.Repeat("a", 32)), 0600))
		require.NoError(test, os.Chtimes(path, issued, issued))
		return takeRitelSessionGrant(root, lifecycle.MaintenanceDrainInstance)
	}
	require.Nil(test, claim(previous))
	require.Nil(test, claim(started.Add(-time.Nanosecond)))
	require.Nil(test, claim(time.Now().Add(time.Minute)))
	lifecycle.SetMaintenance(true)
	require.NotNil(test, claim(started))
}

func TestRitelSessionHandoffGrantExpiry(test *testing.T) {
	issued := time.Unix(1700000000, 0)
	deadline := issued.Add(ritelHandoffTTL)
	started := issued.Add(-time.Minute)
	now := deadline
	source := strings.Repeat("1", 32)
	newGrant := func() *ritelSessionGrant {
		return &ritelSessionGrant{
			source: source, started: started, issued: issued, deadline: deadline,
			current: func() (string, time.Time) { return source, started },
			now:     func() time.Time { return now },
		}
	}
	unexpected := func() ([]byte, error) {
		test.Fatal("expired or replaced grant reached snapshot")
		return nil, nil
	}
	require.False(test, newGrant().export(test.Context(), nil, nil, unexpected))
	now = issued.Add(-time.Nanosecond)
	require.False(test, newGrant().export(test.Context(), nil, nil, unexpected))
	now = deadline.Add(-time.Nanosecond)
	previous := newGrant()
	started = started.Add(time.Second)
	require.False(test, previous.export(test.Context(), nil, nil, unexpected))
	require.False(test, newGrant().export(test.Context(), nil, nil, func() ([]byte, error) {
		now = deadline
		return []byte("{}"), nil
	}))
	require.Equal(test, deadline, now)
}

func TestRitelSessionHandoffPublishExpiry(test *testing.T) {
	for _, suffix := range []string{".pending", ""} {
		root := ritelHandoffTestDir(test)
		lifecycle := server.NewLifecycle()
		lifecycle.SetMaintenance(true)
		lifecycle.BeginDrain()
		source, started := lifecycle.MaintenanceDrainInstance()
		grant := &ritelSessionGrant{
			dataDir: root, source: source, target: strings.Repeat("2", 32), current: lifecycle.MaintenanceDrainInstance,
			started: started, issued: started, deadline: started.Add(ritelHandoffTTL),
		}
		path := filepath.Join(root, ritelHandoffDir, grant.name())
		expired := false
		grant.now = func() time.Time {
			if _, err := os.Lstat(path + suffix); err == nil {
				expired = true
				return grant.deadline
			}
			return started
		}
		require.False(test, grant.export(test.Context(), nil, nil, func() ([]byte, error) { return []byte("{}"), nil }))
		require.True(test, expired)
		require.NoFileExists(test, path+".pending")
		require.NoFileExists(test, path)
	}
}
