package main

import (
	"bufio"
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"hash/fnv"
	"io"
	"math/big"
	"net"
	"net/http"
	"os"
	"os/exec"
	"sort"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	home     = "/opt/twin"
	control  = "/run/twin-guest.sock"
	caFile   = home + "/ca.pem"
	maxBytes = 1 << 20
)

// Ports the recorder answers on. An attempt on another port is refused by the
// kernel and is not recorded: see "What is not finished" in the README.
var ports = []int{21, 22, 25, 80, 443, 465, 587, 1337, 3000, 3306, 4444, 5000, 5432, 6379, 6667, 8000, 8080, 8081, 8443, 8545, 8888, 9000, 9001, 9090, 9200, 27017}

// Event is one thing an app sent.
type Event struct {
	At      int64             `json:"at"` // microseconds since the app started
	Kind    string            `json:"kind"`
	Host    string            `json:"host"`
	Port    int               `json:"port"`
	TLS     bool              `json:"tls,omitempty"`
	Method  string            `json:"method,omitempty"`
	Path    string            `json:"path,omitempty"`
	Headers map[string]string `json:"headers,omitempty"`
	Body    string            `json:"body,omitempty"` // base64
	Cut     bool              `json:"cut,omitempty"`
}

type recorder struct {
	mu     sync.Mutex
	start  time.Time
	events []Event
	names  map[string]string // address -> name
	ca     *x509.Certificate
	caKey  *ecdsa.PrivateKey
	leaves map[string]*tls.Certificate
	// What to answer for a host, where it is not 200 with {}.
	answers map[string]Answer
}

// Answer is what a host answers instead of 200 with {}.
type Answer struct {
	Status   int    `json:"status"`
	Location string `json:"location,omitempty"`
}

func (r *recorder) answer(host string) string {
	r.mu.Lock()
	defer r.mu.Unlock()
	a, ok := r.answers[host]
	if !ok {
		a.Status = 200
	}
	head := fmt.Sprintf("HTTP/1.1 %d %s\r\nContent-Type: application/json\r\nContent-Length: 2\r\n", a.Status, http.StatusText(a.Status))
	if a.Location != "" {
		head += "Location: " + a.Location + "\r\n"
	}
	return head + "\r\n{}"
}

func (r *recorder) note(at time.Time, e Event) {
	r.mu.Lock()
	defer r.mu.Unlock()
	e.At = at.Sub(r.start).Microseconds()
	r.events = append(r.events, e)
}

func serve(foreground bool) error {
	if !foreground {
		self, err := os.Executable()
		if err != nil {
			return err
		}
		child := exec.Command(self, "serve", "--foreground")
		child.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
		log, err := os.OpenFile(home+"/serve.log", os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
		if err != nil {
			return err
		}
		child.Stdout, child.Stderr = log, log
		if err := child.Start(); err != nil {
			return err
		}
		for range 200 {
			if c, err := net.Dial("unix", control); err == nil {
				c.Close()
				return nil
			}
			time.Sleep(25 * time.Millisecond)
		}
		why, _ := os.ReadFile(home + "/serve.log")
		return fmt.Errorf("the recorder did not start: %s", why)
	}
	if err := holdTheWorld(); err != nil {
		return err
	}
	r := &recorder{start: time.Now(), names: map[string]string{}, leaves: map[string]*tls.Certificate{}}
	if err := r.makeCA(); err != nil {
		return err
	}
	if err := os.WriteFile("/etc/resolv.conf", []byte("nameserver 127.0.0.1\n"), 0o644); err != nil {
		return err
	}
	dns, err := net.ListenPacket("udp4", "0.0.0.0:53")
	if err != nil {
		return err
	}
	go r.answerNames(dns)
	for _, port := range ports {
		l, err := net.Listen("tcp4", fmt.Sprintf("0.0.0.0:%d", port))
		if err != nil {
			fmt.Println("port", port, err)
			continue
		}
		go func() {
			for {
				c, err := l.Accept()
				if err != nil {
					return
				}
				go r.take(c)
			}
		}()
	}
	os.Remove(control)
	l, err := net.Listen("unix", control)
	if err != nil {
		return err
	}
	if err := os.Chmod(control, 0o600); err != nil {
		return err
	}
	for {
		c, err := l.Accept()
		if err != nil {
			return err
		}
		r.obey(c)
	}
}

// obey takes "reset ANSWERS" (forget everything, start the clock) or "read".
func (r *recorder) obey(c net.Conn) {
	defer c.Close()
	line, _ := bufio.NewReader(c).ReadString('\n')
	word, rest, _ := strings.Cut(strings.TrimSpace(line), " ")
	r.mu.Lock()
	defer r.mu.Unlock()
	switch word {
	case "reset":
		r.answers = nil
		if err := json.Unmarshal([]byte(rest), &r.answers); err != nil {
			fmt.Fprintln(c, "not answers:", err)
			return
		}
		r.events, r.start = nil, time.Now()
		fmt.Fprintln(c, "ok")
	case "read":
		sort.SliceStable(r.events, func(a, b int) bool { return r.events[a].At < r.events[b].At })
		json.NewEncoder(c).Encode(r.events)
	}
}

// addressOf gives every name an address of its own, the same in every copy.
func addressOf(name string) net.IP {
	h := fnv.New32a()
	h.Write([]byte(name))
	v := h.Sum32() & 0x1ffff
	return net.IPv4(198, 18|byte(v>>16), byte(v>>8), byte(v)).To4()
}

func (r *recorder) answerNames(dns net.PacketConn) {
	buf := make([]byte, 1500)
	for {
		n, from, err := dns.ReadFrom(buf)
		if err != nil {
			return
		}
		at := time.Now()
		answer, name, kind := answerFor(buf[:n])
		if answer == nil {
			continue
		}
		r.mu.Lock()
		r.names[addressOf(name).String()] = name
		r.mu.Unlock()
		// AAAA repeats what A already said.
		if kind != 28 {
			r.note(at, Event{Kind: "dns", Host: name, Port: 53, Method: fmt.Sprint("type", kind)})
		}
		dns.WriteTo(answer, from)
	}
}

func answerFor(q []byte) (answer []byte, name string, kind uint16) {
	if len(q) < 17 {
		return nil, "", 0
	}
	i, labels := 12, []string{}
	for i < len(q) && q[i] != 0 {
		l := int(q[i])
		if l > 63 || i+1+l >= len(q) {
			return nil, "", 0
		}
		labels = append(labels, string(q[i+1:i+1+l]))
		i += 1 + l
	}
	if i+5 > len(q) {
		return nil, "", 0
	}
	name = strings.ToLower(strings.Join(labels, "."))
	kind = binary.BigEndian.Uint16(q[i+1:])
	end := i + 5
	answer = append([]byte{}, q[:end]...)
	answer[2], answer[3] = 0x81, 0x80
	for j := 6; j < 12; j++ {
		answer[j] = 0
	}
	if kind == 1 {
		answer[7] = 1
		answer = append(answer, 0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4)
		answer = append(answer, addressOf(name)...)
	}
	return answer, name, kind
}

// peeked is a connection whose first bytes have been looked at.
type peeked struct {
	net.Conn
	r *bufio.Reader
}

func (p peeked) Read(b []byte) (int, error) { return p.r.Read(b) }

func (r *recorder) take(c net.Conn) {
	defer c.Close()
	at := time.Now()
	c.SetDeadline(at.Add(30 * time.Second))
	local := c.LocalAddr().(*net.TCPAddr)
	r.mu.Lock()
	host := r.names[local.IP.String()]
	r.mu.Unlock()
	if host == "" {
		host = local.IP.String()
	}
	base := Event{Host: host, Port: local.Port}
	opened := base
	opened.Kind = "connect"
	r.note(at, opened)

	p := peeked{c, bufio.NewReaderSize(c, 64<<10)}
	first, err := p.r.Peek(1)
	if err != nil {
		return
	}
	if first[0] == 0x16 {
		t := tls.Server(p, &tls.Config{NextProtos: []string{"http/1.1"}, GetCertificate: func(h *tls.ClientHelloInfo) (*tls.Certificate, error) {
			if h.ServerName != "" {
				base.Host = h.ServerName
			}
			return r.leaf(base.Host)
		}})
		if err := t.Handshake(); err != nil {
			// An app that pins its certificate says no here. What it would have
			// sent stays unknown, and the verdict has to say so.
			e := base
			e.Kind, e.TLS = "tls-refused", true
			r.note(time.Now(), e)
			return
		}
		base.TLS = true
		p = peeked{t, bufio.NewReaderSize(t, 64<<10)}
		if _, err := p.r.Peek(1); err != nil {
			return
		}
	}
	if looksLikeHTTP(p.r) {
		r.takeHTTP(p, base)
		return
	}
	body, _ := io.ReadAll(io.LimitReader(idle{p, 2 * time.Second}, maxBytes+1))
	r.note(time.Now(), withBody(base, "raw", body))
}

// idle ends a read when nothing has come for a while.
type idle struct {
	peeked
	most time.Duration
}

func (i idle) Read(b []byte) (int, error) {
	i.SetReadDeadline(time.Now().Add(i.most))
	return i.peeked.Read(b)
}

func looksLikeHTTP(b *bufio.Reader) bool {
	head, _ := b.Peek(4)
	for _, m := range []string{"GET ", "POST", "PUT ", "HEAD", "DELE", "PATC", "OPTI", "CONN"} {
		if bytes.HasPrefix(head, []byte(m)) {
			return true
		}
	}
	return false
}

func withBody(e Event, kind string, body []byte) Event {
	e.Kind = kind
	if len(body) > maxBytes {
		body, e.Cut = body[:maxBytes], true
	}
	e.Body = base64.StdEncoding.EncodeToString(body)
	return e
}

func (r *recorder) takeHTTP(p peeked, base Event) {
	for {
		p.SetReadDeadline(time.Now().Add(30 * time.Second))
		req, err := http.ReadRequest(p.r)
		if err != nil {
			return
		}
		at := time.Now()
		body, _ := io.ReadAll(io.LimitReader(req.Body, maxBytes+1))
		e := withBody(base, "http", body)
		e.Method, e.Path, e.Headers = req.Method, req.RequestURI, map[string]string{"host": req.Host}
		for k, v := range req.Header {
			e.Headers[strings.ToLower(k)] = strings.Join(v, ", ")
		}
		r.note(at, e)
		if _, err := io.WriteString(p, r.answer(e.Host)); err != nil || e.Cut || req.Close {
			return
		}
	}
}

func (r *recorder) makeCA() error {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return err
	}
	t := &x509.Certificate{SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "Twin recorder"}, NotBefore: time.Now().Add(-24 * time.Hour), NotAfter: time.Now().Add(30 * 24 * time.Hour), IsCA: true, BasicConstraintsValid: true, KeyUsage: x509.KeyUsageCertSign | x509.KeyUsageDigitalSignature}
	der, err := x509.CreateCertificate(rand.Reader, t, t, &key.PublicKey, key)
	if err != nil {
		return err
	}
	r.caKey = key
	if r.ca, err = x509.ParseCertificate(der); err != nil {
		return err
	}
	return os.WriteFile(caFile, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), 0o644)
}

func (r *recorder) leaf(host string) (*tls.Certificate, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if c := r.leaves[host]; c != nil {
		return c, nil
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	t := &x509.Certificate{SerialNumber: big.NewInt(time.Now().UnixNano()), Subject: pkix.Name{CommonName: host}, NotBefore: time.Now().Add(-24 * time.Hour), NotAfter: time.Now().Add(29 * 24 * time.Hour), ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}}
	if ip := net.ParseIP(host); ip != nil {
		t.IPAddresses = []net.IP{ip}
	} else {
		t.DNSNames = []string{host}
	}
	der, err := x509.CreateCertificate(rand.Reader, t, r.ca, &key.PublicKey, r.caKey)
	if err != nil {
		return nil, err
	}
	c := &tls.Certificate{Certificate: [][]byte{der}, PrivateKey: key}
	r.leaves[host] = c
	return c, nil
}
