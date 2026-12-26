package main

import (
	"encoding/binary"
	"fmt"
	"syscall"
	"unsafe"
)

const rtaTable, rtnLocal, rtTableLocal = 15, 2, 255

// holdTheWorld brings loopback up and routes every IPv4 address to it.
func holdTheWorld() error {
	if err := loopbackUp(); err != nil {
		return fmt.Errorf("loopback up: %w", err)
	}
	return routeAllLocal()
}

func loopbackUp() error {
	s, err := syscall.Socket(syscall.AF_INET, syscall.SOCK_DGRAM|syscall.SOCK_CLOEXEC, 0)
	if err != nil {
		return err
	}
	defer syscall.Close(s)
	var req [40]byte
	copy(req[:], "lo")
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, uintptr(s), syscall.SIOCGIFFLAGS, uintptr(unsafe.Pointer(&req[0]))); e != 0 {
		return e
	}
	flags := binary.NativeEndian.Uint16(req[16:])
	binary.NativeEndian.PutUint16(req[16:], flags|syscall.IFF_UP)
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, uintptr(s), syscall.SIOCSIFFLAGS, uintptr(unsafe.Pointer(&req[0]))); e != 0 {
		return e
	}
	return nil
}

// routeAllLocal is `ip route add local 0.0.0.0/0 dev lo`, said over netlink
// because small images carry no `ip`.
func routeAllLocal() error {
	s, err := syscall.Socket(syscall.AF_NETLINK, syscall.SOCK_RAW|syscall.SOCK_CLOEXEC, syscall.NETLINK_ROUTE)
	if err != nil {
		return err
	}
	defer syscall.Close(s)
	const loopbackIndex = 1
	n := binary.NativeEndian
	msg := make([]byte, 16+12+8)
	n.PutUint32(msg[0:], uint32(len(msg)))
	n.PutUint16(msg[4:], syscall.RTM_NEWROUTE)
	n.PutUint16(msg[6:], syscall.NLM_F_REQUEST|syscall.NLM_F_CREATE|syscall.NLM_F_REPLACE|syscall.NLM_F_ACK)
	n.PutUint32(msg[8:], 1)
	msg[16] = syscall.AF_INET
	msg[20] = rtTableLocal
	msg[21] = syscall.RTPROT_BOOT
	msg[22] = syscall.RT_SCOPE_HOST
	msg[23] = rtnLocal
	n.PutUint16(msg[28:], 8)
	n.PutUint16(msg[30:], syscall.RTA_OIF)
	n.PutUint32(msg[32:], loopbackIndex)
	if err := syscall.Sendto(s, msg, 0, &syscall.SockaddrNetlink{Family: syscall.AF_NETLINK}); err != nil {
		return err
	}
	answer := make([]byte, 4096)
	got, _, err := syscall.Recvfrom(s, answer, 0)
	if err != nil {
		return err
	}
	if got < 20 {
		return fmt.Errorf("short netlink answer")
	}
	if code := int32(n.Uint32(answer[16:])); code != 0 {
		return fmt.Errorf("route: %w", syscall.Errno(-code))
	}
	return nil
}
