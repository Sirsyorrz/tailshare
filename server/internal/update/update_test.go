package update

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestNewer(t *testing.T) {
	cases := []struct {
		a, b string
		want bool
	}{
		{"0.1.7", "0.1.6", true},
		{"0.2.0", "0.1.9", true},
		{"0.1.10", "0.1.9", true},
		{"v1.0.0", "0.9.9", true},
		{"0.1.6", "0.1.6", false},
		{"0.1.5", "0.1.6", false},
		{"0.1.7", "dev", false},
		{"garbage", "0.1.6", false},
	}
	for _, c := range cases {
		if got := Newer(c.a, c.b); got != c.want {
			t.Errorf("Newer(%q, %q) = %v, want %v", c.a, c.b, got, c.want)
		}
	}
}

func TestCheck(t *testing.T) {
	body := `{"version":"0.2.0","notes":"x","platforms":{}}`
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(body))
	}))
	defer ts.Close()

	c := New("0.1.6")
	c.URL = ts.URL
	if c.Available() != "" {
		t.Fatal("update reported before any check")
	}
	if err := c.Check(context.Background()); err != nil {
		t.Fatal(err)
	}
	if got := c.Available(); got != "0.2.0" {
		t.Fatalf("Available() = %q, want 0.2.0", got)
	}

	body = `{"version":"0.1.6"}`
	if err := c.Check(context.Background()); err != nil {
		t.Fatal(err)
	}
	if got := c.Available(); got != "" {
		t.Fatalf("Available() = %q after catching up, want empty", got)
	}

	body = `{"version":"<html>"}`
	if err := c.Check(context.Background()); err == nil {
		t.Fatal("bad version accepted")
	}
}
