package main

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

const applicationID = "PocketMasterEditor.Desktop"
const editorWindowTitle = "Pocket Master Editor 1.0.1"

type winGUID struct {
	a    uint32
	b, c uint16
	d    [8]byte
}

type propertyKey struct {
	format winGUID
	id     uint32
}

type stringVariant struct {
	kind     uint16
	reserved [3]uint16
	value    *uint16
	padding  uintptr
}

type propertyStore struct{ methods *[8]uintptr }

var (
	shell32                = syscall.NewLazyDLL("shell32.dll")
	ole32                  = syscall.NewLazyDLL("ole32.dll")
	user32                 = syscall.NewLazyDLL("user32.dll")
	kernel32               = syscall.NewLazyDLL("kernel32.dll")
	iidPropertyStore       = winGUID{0x886d8eeb, 0x8cf2, 0x4446, [8]byte{0x8d, 0x02, 0xcd, 0xba, 0x1d, 0xbd, 0xcf, 0x99}}
	appUserModelProperties = winGUID{0x9f4c2855, 0x9f79, 0x4b39, [8]byte{0xa8, 0xd0, 0xe1, 0xd4, 0x2d, 0xe1, 0xd5, 0xf3}}
	clsidShellLink         = winGUID{0x00021401, 0, 0, [8]byte{0xc0, 0, 0, 0, 0, 0, 0, 0x46}}
	iidPersistFile         = winGUID{0x0000010b, 0, 0, [8]byte{0xc0, 0, 0, 0, 0, 0, 0, 0x46}}
)

func failedHRESULT(value uintptr) bool { return int32(value) < 0 }

func setStringProperty(store *propertyStore, id uint32, value string) bool {
	wide, err := syscall.UTF16PtrFromString(value)
	if err != nil {
		return false
	}
	key := propertyKey{appUserModelProperties, id}
	variant := stringVariant{kind: 31, value: wide} // VT_LPWSTR
	hr, _, _ := syscall.SyscallN(store.methods[6], uintptr(unsafe.Pointer(store)), uintptr(unsafe.Pointer(&key)), uintptr(unsafe.Pointer(&variant)))
	runtime.KeepAlive(wide)
	return !failedHRESULT(hr)
}

func shortcutIdentity(path string) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	hr, _, _ := ole32.NewProc("CoInitializeEx").Call(0, 2)
	if failedHRESULT(hr) {
		return
	}
	defer ole32.NewProc("CoUninitialize").Call()

	var file *propertyStore
	hr, _, _ = ole32.NewProc("CoCreateInstance").Call(uintptr(unsafe.Pointer(&clsidShellLink)), 0, 1, uintptr(unsafe.Pointer(&iidPersistFile)), uintptr(unsafe.Pointer(&file)))
	if failedHRESULT(hr) || file == nil {
		return
	}
	defer syscall.SyscallN(file.methods[2], uintptr(unsafe.Pointer(file)))

	wide, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return
	}
	hr, _, _ = syscall.SyscallN(file.methods[5], uintptr(unsafe.Pointer(file)), uintptr(unsafe.Pointer(wide)), 2)
	if failedHRESULT(hr) {
		return
	}

	var store *propertyStore
	hr, _, _ = syscall.SyscallN(file.methods[0], uintptr(unsafe.Pointer(file)), uintptr(unsafe.Pointer(&iidPropertyStore)), uintptr(unsafe.Pointer(&store)))
	if failedHRESULT(hr) || store == nil {
		return
	}
	defer syscall.SyscallN(store.methods[2], uintptr(unsafe.Pointer(store)))
	if !setStringProperty(store, 5, applicationID) {
		return
	}
	hr, _, _ = syscall.SyscallN(store.methods[7], uintptr(unsafe.Pointer(store)))
	if failedHRESULT(hr) {
		return
	}
	syscall.SyscallN(file.methods[6], uintptr(unsafe.Pointer(file)), uintptr(unsafe.Pointer(wide)), 1)
	runtime.KeepAlive(wide)
}

func processImage(hwnd uintptr) string {
	var pid uint32
	user32.NewProc("GetWindowThreadProcessId").Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	if pid == 0 {
		return ""
	}
	process, _, _ := kernel32.NewProc("OpenProcess").Call(0x1000, 0, uintptr(pid))
	if process == 0 {
		return ""
	}
	defer kernel32.NewProc("CloseHandle").Call(process)
	var buffer [32768]uint16
	size := uint32(len(buffer))
	ok, _, _ := kernel32.NewProc("QueryFullProcessImageNameW").Call(process, 0, uintptr(unsafe.Pointer(&buffer[0])), uintptr(unsafe.Pointer(&size)))
	if ok == 0 {
		return ""
	}
	return syscall.UTF16ToString(buffer[:size])
}

func windowIdentity(hwnd, large, small uintptr, exe string) {
	send := user32.NewProc("SendMessageTimeoutW")
	if large != 0 {
		send.Call(hwnd, 0x80, 1, large, 2, 200, 0)
	}
	if small != 0 {
		send.Call(hwnd, 0x80, 0, small, 2, 200, 0)
	}

	var store *propertyStore
	hr, _, _ := shell32.NewProc("SHGetPropertyStoreForWindow").Call(hwnd, uintptr(unsafe.Pointer(&iidPropertyStore)), uintptr(unsafe.Pointer(&store)))
	if failedHRESULT(hr) || store == nil {
		return
	}
	defer syscall.SyscallN(store.methods[2], uintptr(unsafe.Pointer(store)))
	setStringProperty(store, 2, "\""+exe+"\"")          // RelaunchCommand
	setStringProperty(store, 3, exe+",0")               // RelaunchIconResource
	setStringProperty(store, 4, "Pocket Master Editor") // RelaunchDisplayNameResource
	setStringProperty(store, 5, applicationID)
}

func maintainWindowIdentity(done <-chan struct{}, browserPath string) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	hr, _, _ := ole32.NewProc("CoInitializeEx").Call(0, 2)
	if failedHRESULT(hr) {
		return
	}
	defer ole32.NewProc("CoUninitialize").Call()

	exe, err := os.Executable()
	if err != nil {
		return
	}
	wide, err := syscall.UTF16PtrFromString(exe)
	if err != nil {
		return
	}
	var large, small uintptr
	shell32.NewProc("ExtractIconExW").Call(uintptr(unsafe.Pointer(wide)), 0, uintptr(unsafe.Pointer(&large)), uintptr(unsafe.Pointer(&small)), 1)
	// Keep the icon handles alive for the lifetime of the browser windows.
	timer := time.NewTicker(1200 * time.Millisecond)
	defer timer.Stop()
	windows := make(map[uintptr]int)
	visited := make(map[uintptr]bool)
	getTitle := user32.NewProc("GetWindowTextW")
	enum := user32.NewProc("EnumWindows")
	callback := syscall.NewCallback(func(hwnd, _ uintptr) uintptr {
		var title [128]uint16
		count, _, _ := getTitle.Call(hwnd, uintptr(unsafe.Pointer(&title[0])), uintptr(len(title)))
		caption := syscall.UTF16ToString(title[:])
		if count == 0 || (caption != editorWindowTitle && !strings.HasPrefix(caption, editorWindowTitle+" - ")) {
			return 1
		}
		if !strings.EqualFold(filepath.Clean(processImage(hwnd)), filepath.Clean(browserPath)) {
			return 1
		}
		visited[hwnd] = true
		if windows[hwnd] < 3 {
			windowIdentity(hwnd, large, small, exe)
			windows[hwnd]++
		}
		return 1
	})
	for {
		clear(visited)
		enum.Call(callback, 0)
		for hwnd := range windows {
			if !visited[hwnd] {
				delete(windows, hwnd)
			}
		}
		select {
		case <-done:
			return
		case <-timer.C:
		}
	}
}
