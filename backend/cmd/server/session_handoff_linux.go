package main

import (
	"io"
	"os"
	"path/filepath"
	"time"

	"golang.org/x/sys/unix"
)

func init() {
	ritelHandoffFiles.take = takeRitelFile
	ritelHandoffFiles.publish = publishRitelFile
}

func openRitelDirectory(dataDir string) int {
	if dataDir == "" {
		return -1
	}
	dir, err := unix.Openat2(unix.AT_FDCWD, filepath.Join(dataDir, ritelHandoffDir), &unix.OpenHow{
		Flags:   unix.O_DIRECTORY | unix.O_RDONLY | unix.O_CLOEXEC | unix.O_NOFOLLOW,
		Resolve: unix.RESOLVE_NO_SYMLINKS,
	})
	if err != nil {
		return -1
	}
	var info unix.Stat_t
	var filesystem unix.Statfs_t
	if unix.Fstat(dir, &info) != nil || info.Mode != unix.S_IFDIR|0700 || info.Uid != uint32(os.Geteuid()) ||
		unix.Fstatfs(dir, &filesystem) != nil || filesystem.Type != unix.TMPFS_MAGIC {
		_ = unix.Close(dir)
		return -1
	}
	return dir
}

func takeRitelFile(dataDir, name string, limit int) ([]byte, time.Time) {
	dir := openRitelDirectory(dataDir)
	if dir < 0 {
		return nil, time.Time{}
	}
	defer unix.Close(dir)
	descriptor, err := unix.Openat2(dir, name, &unix.OpenHow{
		Flags:   unix.O_RDONLY | unix.O_CLOEXEC | unix.O_NONBLOCK | unix.O_NOFOLLOW,
		Resolve: unix.RESOLVE_NO_SYMLINKS | unix.RESOLVE_NO_XDEV | unix.RESOLVE_BENEATH,
	})
	if err != nil {
		return nil, time.Time{}
	}
	file := os.NewFile(uintptr(descriptor), name)
	defer file.Close()
	var info unix.Stat_t
	if unix.Fstat(descriptor, &info) != nil || info.Mode != unix.S_IFREG|0600 || info.Uid != uint32(os.Geteuid()) ||
		info.Nlink != 1 || unix.Unlinkat(dir, name, 0) != nil {
		return nil, time.Time{}
	}
	modified := time.Unix(int64(info.Mtim.Sec), int64(info.Mtim.Nsec))
	age := time.Since(modified)
	if age < 0 || age >= ritelHandoffTTL || info.Size <= 0 || info.Size > int64(limit) {
		return nil, time.Time{}
	}
	data, err := io.ReadAll(io.LimitReader(file, info.Size+1))
	var after unix.Stat_t
	if err != nil || int64(len(data)) != info.Size || unix.Fstat(descriptor, &after) != nil ||
		after.Mtim != info.Mtim || after.Size != info.Size || after.Nlink != 0 {
		return nil, time.Time{}
	}
	return data, modified
}

func publishRitelFile(allowed func() bool, dataDir, name string, data []byte) bool {
	dir := openRitelDirectory(dataDir)
	if dir < 0 {
		return false
	}
	defer unix.Close(dir)
	pending := name + ".pending"
	descriptor, err := unix.Openat(dir, pending, unix.O_CREAT|unix.O_EXCL|unix.O_WRONLY|unix.O_CLOEXEC|unix.O_NOFOLLOW, 0600)
	if err != nil {
		return false
	}
	file := os.NewFile(uintptr(descriptor), pending)
	written, err := file.Write(data)
	closeErr := file.Close()
	if err != nil || written != len(data) || closeErr != nil || !allowed() || unix.Renameat2(dir, pending, dir, name, unix.RENAME_NOREPLACE) != nil {
		_ = unix.Unlinkat(dir, pending, 0)
		return false
	}
	if !allowed() {
		_ = unix.Unlinkat(dir, name, 0)
		return false
	}
	return true
}
