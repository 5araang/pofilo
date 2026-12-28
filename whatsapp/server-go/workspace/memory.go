package workspace

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"strings"
	"time"
)

// ---------------- 1 MB PER-USER AI BUILDER MEMORY ----------------
// Persists what the user built across chat sessions at workspaces/<uid>/ai_memory.json.
// Hard-capped at exactly 1 MB (1,048,576 bytes) per user; oldest entries auto-prune if exceeded.

const MaxAIMemoryBytes = 1024 * 1024 // 1 MB hard cap

type AIMemoryEntry struct {
	ID         string   `json:"id"`
	Timestamp  string   `json:"timestamp"`
	Platform   string   `json:"platform"`
	Domain     string   `json:"domain,omitempty"`
	Collection string   `json:"collection,omitempty"`
	UserPrompt string   `json:"userPrompt"`
	Summary    string   `json:"summary"`
	Items      []string `json:"items"` // e.g. ["telegram: Tattoo Booking (9 steps)", "telegram: /mybookings"]
}

type AIMemoryStore struct {
	BusinessSummary string          `json:"businessSummary,omitempty"`
	Entries         []AIMemoryEntry `json:"entries"`
	UsedBytes       int             `json:"usedBytes"`
	MaxBytes        int             `json:"maxBytes"`
	UpdatedAt       string          `json:"updatedAt"`
}

func defaultAIMemory() AIMemoryStore {
	return AIMemoryStore{
		Entries:   []AIMemoryEntry{},
		UsedBytes: 0,
		MaxBytes:  MaxAIMemoryBytes,
		UpdatedAt: time.Now().UTC().Format(time.RFC3339),
	}
}

func (m *Manager) GetAIMemory(rawUID string) (AIMemoryStore, error) {
	uid, dir, err := m.userDir(rawUID)
	if err != nil {
		return defaultAIMemory(), err
	}
	l := m.userLock(uid)
	l.RLock()
	mem := readJSONFile(filepath.Join(dir, "ai_memory.json"), defaultAIMemory())
	l.RUnlock()
	if mem.Entries == nil {
		mem.Entries = []AIMemoryEntry{}
	}
	mem.MaxBytes = MaxAIMemoryBytes
	if b, err := json.Marshal(mem); err == nil {
		mem.UsedBytes = len(b)
	}
	return mem, nil
}

// AppendAIMemory records a newly built automation summary and enforces the strict 1 MB cap.
func (m *Manager) AppendAIMemory(rawUID, businessSummary string, entry AIMemoryEntry) (AIMemoryStore, error) {
	uid, dir, err := m.userDir(rawUID)
	if err != nil {
		return defaultAIMemory(), err
	}
	if entry.ID == "" {
		entry.ID = newID("mem")
	}
	if entry.Timestamp == "" {
		entry.Timestamp = time.Now().UTC().Format(time.RFC3339)
	}
	entry.UserPrompt = clipText(entry.UserPrompt, 400)
	entry.Summary = clipText(entry.Summary, 600)
	entry.Platform = clipText(entry.Platform, 32)
	entry.Domain = clipText(entry.Domain, 64)
	entry.Collection = clipText(entry.Collection, 64)

	l := m.userLock(uid)
	l.Lock()
	defer l.Unlock()

	path := filepath.Join(dir, "ai_memory.json")
	mem := readJSONFile(path, defaultAIMemory())
	if strings.TrimSpace(businessSummary) != "" {
		mem.BusinessSummary = clipText(businessSummary, 300)
	}
	// Prepend newest entry first
	mem.Entries = append([]AIMemoryEntry{entry}, mem.Entries...)
	mem.MaxBytes = MaxAIMemoryBytes
	mem.UpdatedAt = time.Now().UTC().Format(time.RFC3339)

	// Enforce strict 1 MB serialized JSON cap by pruning oldest entries from the tail
	for {
		b, mErr := json.Marshal(mem)
		if mErr != nil {
			break
		}
		mem.UsedBytes = len(b)
		if len(b) <= MaxAIMemoryBytes || len(mem.Entries) <= 1 {
			break
		}
		mem.Entries = mem.Entries[:len(mem.Entries)-1]
	}

	return mem, writeJSONAtomic(path, mem)
}

func (m *Manager) ClearAIMemory(rawUID string) (AIMemoryStore, error) {
	uid, dir, err := m.userDir(rawUID)
	if err != nil {
		return defaultAIMemory(), err
	}
	l := m.userLock(uid)
	l.Lock()
	defer l.Unlock()
	fresh := defaultAIMemory()
	return fresh, writeJSONAtomic(filepath.Join(dir, "ai_memory.json"), fresh)
}

// BuildAIMemoryContext formats a compact, token-efficient digest of recent built items for LLM recall.
func (m *Manager) BuildAIMemoryContext(rawUID string, maxEntries int) string {
	mem, err := m.GetAIMemory(rawUID)
	if err != nil || (len(mem.Entries) == 0 && mem.BusinessSummary == "") {
		return ""
	}
	if maxEntries <= 0 {
		maxEntries = 15
	}
	var sb strings.Builder
	sb.WriteString("PERSISTENT WORKSPACE MEMORY (what was previously built for this user):\n")
	if mem.BusinessSummary != "" {
		sb.WriteString("Business: " + mem.BusinessSummary + "\n")
	}
	limit := len(mem.Entries)
	if limit > maxEntries {
		limit = maxEntries
	}
	for i := 0; i < limit; i++ {
		e := mem.Entries[i]
		ts := e.Timestamp
		if len(ts) >= 10 {
			ts = ts[:10]
		}
		sb.WriteString(fmt.Sprintf("- [%s | %s | collection=%s] Prompt: %q -> %s", ts, e.Platform, e.Collection, clipText(e.UserPrompt, 90), clipText(e.Summary, 160)))
		if len(e.Items) > 0 {
			sb.WriteString(" | Built: " + strings.Join(e.Items, "; "))
		}
		sb.WriteString("\n")
	}
	return clipText(sb.String(), 3200)
}
