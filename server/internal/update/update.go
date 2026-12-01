// Package update notices when a newer tailshare release exists. A server
// hosted in the background only gets the new binary when someone opens the
// desktop app on that machine, so admins need to be told.
package update

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

// LatestURL is the same manifest the desktop app's updater polls.
const LatestURL = "https://github.com/Sirsyorrz/tailshare/releases/latest/download/latest.json"

const (
	checkEvery = 24 * time.Hour
	retryAfter = time.Hour
)

type Checker struct {
	Current string
	URL     string
	Client  *http.Client

	latest atomic.Pointer[string]
}

func New(current string) *Checker {
	return &Checker{Current: current, URL: LatestURL, Client: &http.Client{Timeout: 30 * time.Second}}
}

// Available returns the newer release's version, or "" if this one is
// current or nothing has been checked yet.
func (c *Checker) Available() string {
	if p := c.latest.Load(); p != nil && Newer(*p, c.Current) {
		return *p
	}
	return ""
}

func (c *Checker) Run(ctx context.Context) {
	if !isRelease(c.Current) {
		return
	}
	for {
		wait := checkEvery
		if err := c.Check(ctx); err != nil {
			log.Printf("checking for tailshare updates: %v", err)
			wait = retryAfter
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
	}
}

func (c *Checker) Check(ctx context.Context) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.URL, nil)
	if err != nil {
		return err
	}
	resp, err := c.Client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("%s: %s", c.URL, resp.Status)
	}
	var doc struct {
		Version string `json:"version"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(nil, resp.Body, 1<<20)).Decode(&doc); err != nil {
		return err
	}
	if !isRelease(doc.Version) {
		return fmt.Errorf("unexpected version %q", doc.Version)
	}
	v := strings.TrimPrefix(doc.Version, "v")
	if Newer(v, c.Current) && c.Available() != v {
		log.Printf("tailshare %s is available (running %s); open the desktop app on this computer to install it", v, c.Current)
	}
	c.latest.Store(&v)
	return nil
}

// Newer reports whether a is a later x.y.z version than b.
func Newer(a, b string) bool {
	pa, oka := parse(a)
	pb, okb := parse(b)
	if !oka || !okb {
		return false
	}
	for i := range pa {
		if pa[i] != pb[i] {
			return pa[i] > pb[i]
		}
	}
	return false
}

func isRelease(v string) bool {
	_, ok := parse(v)
	return ok
}

func parse(v string) ([3]int, bool) {
	var out [3]int
	parts := strings.Split(strings.TrimPrefix(v, "v"), ".")
	if len(parts) != 3 {
		return out, false
	}
	for i, p := range parts {
		n, err := strconv.Atoi(p)
		if err != nil || n < 0 {
			return out, false
		}
		out[i] = n
	}
	return out, true
}
