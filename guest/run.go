package main

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
)

// Job is one run of an app, read as JSON from the file named on the command line.
type Job struct {
	Command []string          `json:"command"`
	Cwd     string            `json:"cwd"`
	Env     map[string]string `json:"env"`
	Files   map[string]string `json:"files"` // path -> content, written for the app's user alone
	Seconds int               `json:"seconds"`
	Answers map[string]Answer `json:"answers"`
}

// Result is what `run` prints.
type Result struct {
	Exit     int     `json:"exit"`
	TimedOut bool    `json:"timedOut"`
	Ms       int64   `json:"ms"`
	Output   string  `json:"output"`
	Events   []Event `json:"events"`
}

const appUser = 1000

func ask(word string, into any) error {
	c, err := net.Dial("unix", control)
	if err != nil {
		return err
	}
	defer c.Close()
	fmt.Fprintln(c, word)
	if into == nil {
		_, err = bufio.NewReader(c).ReadString('\n')
		return err
	}
	return json.NewDecoder(c).Decode(into)
}

func run(args []string) error {
	if len(args) != 1 {
		return errors.New("usage: twin-guest run JOB.json")
	}
	raw, err := os.ReadFile(args[0])
	if err != nil {
		return err
	}
	var job Job
	if err := json.Unmarshal(raw, &job); err != nil {
		return err
	}
	// The job holds the secret. The app must meet it only where a real one would be.
	if err := os.Remove(args[0]); err != nil {
		return err
	}
	if len(job.Command) == 0 || job.Seconds <= 0 {
		return errors.New("a job needs a command and seconds")
	}
	if err := os.MkdirAll("/home/node", 0o755); err != nil {
		return err
	}
	if err := os.Chown("/home/node", appUser, appUser); err != nil {
		return err
	}
	for path, content := range job.Files {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			return err
		}
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			return err
		}
		if err := os.Chown(path, appUser, appUser); err != nil {
			return err
		}
	}
	env := []string{"PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "HOME=/home/node", "USER=node",
		"NODE_EXTRA_CA_CERTS=" + caFile, "SSL_CERT_FILE=" + caFile, "REQUESTS_CA_BUNDLE=" + caFile, "CURL_CA_BUNDLE=" + caFile}
	for k, v := range job.Env {
		env = append(env, k+"="+v)
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Duration(job.Seconds)*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, job.Command[0], job.Command[1:]...)
	cmd.Dir, cmd.Env = job.Cwd, env
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true, Credential: &syscall.Credential{Uid: appUser, Gid: appUser}}
	cmd.Cancel = func() error { return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL) }
	cmd.WaitDelay = time.Second
	out := &tail{most: 16 << 10}
	cmd.Stdout, cmd.Stderr = out, out

	answers, err := json.Marshal(job.Answers)
	if err != nil {
		return err
	}
	if err := ask("reset "+string(answers), nil); err != nil {
		return fmt.Errorf("the recorder does not answer: %w", err)
	}
	began := time.Now()
	err = cmd.Run()
	res := Result{Ms: time.Since(began).Milliseconds(), TimedOut: ctx.Err() != nil}
	var ended *exec.ExitError
	if errors.As(err, &ended) {
		res.Exit = ended.ExitCode()
	} else if err != nil && !res.TimedOut {
		return err
	}
	time.Sleep(200 * time.Millisecond)
	res.Output = string(out.kept)
	if err := ask("read", &res.Events); err != nil {
		return err
	}
	if res.Events == nil {
		res.Events = []Event{}
	}
	return json.NewEncoder(os.Stdout).Encode(res)
}

type tail struct {
	kept []byte
	most int
}

var _ io.Writer = (*tail)(nil)

func (t *tail) Write(b []byte) (int, error) {
	t.kept = append(t.kept, b...)
	if len(t.kept) > t.most {
		t.kept = t.kept[len(t.kept)-t.most:]
	}
	return len(b), nil
}
