package main

import (
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"syscall"
	"time"
	"unsafe"
)

//go:embed web/*
var skin embed.FS

const addr = "127.0.0.1:29768"
const appURL = "http://" + addr + "/"
const editorVersion = "1.0.1"

func notify(message string) {
	text, _ := syscall.UTF16PtrFromString(message)
	title, _ := syscall.UTF16PtrFromString("Pocket Master Editor")
	syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(text)), uintptr(unsafe.Pointer(title)), 0x10)
}

func browser() (string, error) {
	for _, root := range []string{os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramFiles"), os.Getenv("LocalAppData")} {
		if root == "" {
			continue
		}
		for _, suffix := range []string{"Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe"} {
			path := filepath.Join(root, filepath.FromSlash(suffix))
			if info, err := os.Stat(path); err == nil && !info.IsDir() {
				return path, nil
			}
		}
	}
	return "", errors.New("Для окна редактора установи Microsoft Edge или Google Chrome.")
}

func openWindow(exe string) error {
	data := filepath.Join(os.Getenv("LocalAppData"), "PocketMasterEditorData", "Browser")
	if err := os.MkdirAll(data, 0700); err != nil {
		return err
	}
	cmd := exec.Command(exe, "--user-data-dir="+data, "--no-first-run", "--no-default-browser-check", "--app="+appURL)
	if err := cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}

func existingInstanceVersion() string {
	client := &http.Client{Timeout: 800 * time.Millisecond}
	response, err := client.Get(appURL + "health")
	if err != nil {
		return ""
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusNoContent {
		return ""
	}
	return response.Header.Get("X-Pocket-Master-Editor")
}

func run() error {
	exe, err := browser()
	if err != nil {
		return err
	}
	listener, err := net.Listen("tcp4", addr)
	if err != nil {
		if running := existingInstanceVersion(); running == editorVersion {
			return openWindow(exe)
		} else if running != "" {
			return errors.New("Предыдущая версия Pocket Master Editor ещё запущена. Закрой её окно и подожди до трёх минут перед повторным запуском.")
		}
		return errors.New("Локальный порт 29768 занят. Закрой приложение, которое его использует, и запусти редактор снова.")
	}
	defer listener.Close()
	web, err := fs.Sub(skin, "web")
	if err != nil {
		return err
	}
	var last atomic.Int64
	last.Store(time.Now().Unix())
	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Pocket-Master-Editor", editorVersion)
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("/heartbeat", func(w http.ResponseWriter, r *http.Request) {
		last.Store(time.Now().Unix())
		w.WriteHeader(http.StatusNoContent)
	})
	mux.Handle("/", http.FileServer(http.FS(web)))
	server := &http.Server{ReadHeaderTimeout: 5 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != addr || r.Method != http.MethodGet ||
			strings.EqualFold(r.Header.Get("Sec-Fetch-Site"), "cross-site") {
			http.Error(w, "Forbidden", http.StatusForbidden)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self'; img-src 'self' data:; frame-ancestors 'none'; form-action 'none'; object-src 'none'")
		w.Header().Set("Permissions-Policy", "midi=(self), bluetooth=(self)")
		mux.ServeHTTP(w, r)
	})}
	done := make(chan error, 1)
	go func() { done <- server.Serve(listener) }()
	if err := openWindow(exe); err != nil {
		_ = server.Close()
		return err
	}
	stopIdentity := make(chan struct{})
	defer close(stopIdentity)
	go maintainWindowIdentity(stopIdentity, exe)
	check := time.NewTicker(15 * time.Second)
	defer check.Stop()
	for {
		select {
		case err := <-done:
			if errors.Is(err, http.ErrServerClosed) {
				return nil
			}
			return err
		case <-check.C:
			if time.Now().Unix()-last.Load() > 150 {
				return server.Close()
			}
		}
	}
}

func main() {
	if len(os.Args) == 3 && os.Args[1] == "--shortcut-icon" {
		shortcutIdentity(os.Args[2])
		return
	}
	if err := run(); err != nil {
		notify(fmt.Sprint(err))
	}
}
