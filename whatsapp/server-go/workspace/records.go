package workspace

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// ---------------- PER-USER VPS JSON RECORDS STORE ----------------
// Each workspace can create unlimited domain collections stored safely on VPS as JSON:
//   workspaces/<uid>/records/<collection>.json
// Examples: tattoo_bookings.json, dress_orders.json, salon_appointments.json, clinic_visits.json

type WorkspaceRecord struct {
	ID         string            `json:"id"`
	Collection string            `json:"collection"`
	Channel    string            `json:"channel"` // "telegram" | "whatsapp" | "instagram"
	ChatID     string            `json:"chatId"`
	Customer   string            `json:"customer,omitempty"`
	Fields     map[string]string `json:"fields"`
	Status     string            `json:"status"` // "confirmed" | "pending" | "cancelled"
	CreatedAt  string            `json:"createdAt"`
}

var safeCollectionRe = regexp.MustCompile(`[^a-z0-9_-]`)

func SanitizeCollectionName(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	s = strings.ReplaceAll(s, " ", "_")
	s = safeCollectionRe.ReplaceAllString(s, "")
	if s == "" || s == "." || s == ".." {
		return "bookings"
	}
	if len(s) > 48 {
		s = s[:48]
	}
	return s
}

func (m *Manager) recordsDir(rawUID string) (string, string, error) {
	uid, dir, err := m.userDir(rawUID)
	if err != nil {
		return "", "", err
	}
	rdir := filepath.Join(dir, "records")
	if err := os.MkdirAll(rdir, 0o700); err != nil {
		return "", "", err
	}
	return uid, rdir, nil
}

func (m *Manager) SaveRecord(rawUID, collection, channel, chatID, customer string, fields map[string]string, status string) (WorkspaceRecord, error) {
	col := SanitizeCollectionName(collection)
	uid, rdir, err := m.recordsDir(rawUID)
	if err != nil {
		return WorkspaceRecord{}, err
	}
	if status == "" {
		status = "confirmed"
	}
	cleanFields := map[string]string{}
	for k, v := range fields {
		ck := clipText(strings.TrimSpace(k), 60)
		if ck != "" {
			cleanFields[ck] = clipText(strings.TrimSpace(v), 500)
		}
	}
	rec := WorkspaceRecord{
		ID:         newID("rec"),
		Collection: col,
		Channel:    channel,
		ChatID:     chatID,
		Customer:   clipText(customer, 120),
		Fields:     cleanFields,
		Status:     status,
		CreatedAt:  time.Now().UTC().Format(time.RFC3339),
	}

	l := m.userLock(uid)
	l.Lock()
	defer l.Unlock()

	path := filepath.Join(rdir, col+".json")
	list := readJSONFile(path, []WorkspaceRecord{})
	list = append([]WorkspaceRecord{rec}, list...)
	if len(list) > 10000 {
		list = list[:10000]
	}
	return rec, writeJSONAtomic(path, list)
}

func (m *Manager) ListCollectionRecords(rawUID, collection string) ([]WorkspaceRecord, error) {
	col := SanitizeCollectionName(collection)
	uid, rdir, err := m.recordsDir(rawUID)
	if err != nil {
		return nil, err
	}
	l := m.userLock(uid)
	l.RLock()
	defer l.RUnlock()
	list := readJSONFile(filepath.Join(rdir, col+".json"), []WorkspaceRecord{})
	if list == nil {
		list = []WorkspaceRecord{}
	}
	return list, nil
}

func (m *Manager) ListAllRecords(rawUID string) (map[string][]WorkspaceRecord, error) {
	uid, rdir, err := m.recordsDir(rawUID)
	if err != nil {
		return nil, err
	}
	l := m.userLock(uid)
	l.RLock()
	defer l.RUnlock()

	out := map[string][]WorkspaceRecord{}
	entries, err := os.ReadDir(rdir)
	if err != nil {
		return out, nil
	}
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".json") {
			continue
		}
		col := strings.TrimSuffix(e.Name(), ".json")
		list := readJSONFile(filepath.Join(rdir, e.Name()), []WorkspaceRecord{})
		if len(list) > 0 {
			out[col] = list
		}
	}
	return out, nil
}

func (m *Manager) DeleteRecord(rawUID, collection, recordID string) error {
	col := SanitizeCollectionName(collection)
	uid, rdir, err := m.recordsDir(rawUID)
	if err != nil {
		return err
	}
	l := m.userLock(uid)
	l.Lock()
	defer l.Unlock()

	path := filepath.Join(rdir, col+".json")
	list := readJSONFile(path, []WorkspaceRecord{})
	out := make([]WorkspaceRecord, 0, len(list))
	for _, r := range list {
		if r.ID != recordID {
			out = append(out, r)
		}
	}
	return writeJSONAtomic(path, out)
}

// CountMatchingRecords counts active (non-cancelled) records matching all specified field key=value pairs (case-insensitive).
func (m *Manager) CountMatchingRecords(rawUID, collection string, match map[string]string) int {
	list, err := m.ListCollectionRecords(rawUID, collection)
	if err != nil {
		return 0
	}
	count := 0
	for _, rec := range list {
		if strings.EqualFold(rec.Status, "cancelled") {
			continue
		}
		allMatch := true
		for k, want := range match {
			got := strings.TrimSpace(rec.Fields[k])
			if !strings.EqualFold(got, strings.TrimSpace(want)) {
				allMatch = false
				break
			}
		}
		if allMatch {
			count++
		}
	}
	return count
}

// FilterAvailableOptions returns only the candidate options (e.g. time slots) that still have capacity < maxCapacity.
func (m *Manager) FilterAvailableOptions(rawUID, collection string, fixedMatch map[string]string, optionField string, candidates []string, maxCapacity int) []string {
	if maxCapacity <= 0 {
		maxCapacity = 1
	}
	var free []string
	for _, opt := range candidates {
		opt = strings.TrimSpace(opt)
		if opt == "" {
			continue
		}
		probe := map[string]string{}
		for k, v := range fixedMatch {
			probe[k] = v
		}
		probe[optionField] = opt
		if m.CountMatchingRecords(rawUID, collection, probe) < maxCapacity {
			free = append(free, opt)
		}
	}
	return free
}

// FindUserRecords returns recent active records belonging to a specific chatID (for /mybookings or order status lookup).
func (m *Manager) FindUserRecords(rawUID, collection, chatID string, limit int) []WorkspaceRecord {
	if limit <= 0 {
		limit = 5
	}
	list, err := m.ListCollectionRecords(rawUID, collection)
	if err != nil {
		return nil
	}
	var found []WorkspaceRecord
	for _, rec := range list {
		if rec.ChatID == chatID && !strings.EqualFold(rec.Status, "cancelled") {
			found = append(found, rec)
			if len(found) >= limit {
				break
			}
		}
	}
	return found
}

// CancelUserRecord marks a record owned by chatID as "cancelled" (frees its slot/seat immediately).
func (m *Manager) CancelUserRecord(rawUID, collection, chatID, recordID string) (bool, error) {
	col := SanitizeCollectionName(collection)
	uid, rdir, err := m.recordsDir(rawUID)
	if err != nil {
		return false, err
	}
	l := m.userLock(uid)
	l.Lock()
	defer l.Unlock()

	path := filepath.Join(rdir, col+".json")
	list := readJSONFile(path, []WorkspaceRecord{})
	updated := false
	for i := range list {
		if strings.EqualFold(list[i].ID, strings.TrimSpace(recordID)) && list[i].ChatID == chatID && !strings.EqualFold(list[i].Status, "cancelled") {
			list[i].Status = "cancelled"
			updated = true
			break
		}
	}
	if !updated {
		return false, nil
	}
	return true, writeJSONAtomic(path, list)
}

// FindAllUserRecordsAcrossCollections returns this customer's recent active records across all collections (chatID-scoped).
func (m *Manager) FindAllUserRecordsAcrossCollections(rawUID, chatID string, limitPerCol int) map[string][]WorkspaceRecord {
	all, err := m.ListAllRecords(rawUID)
	if err != nil {
		return map[string][]WorkspaceRecord{}
	}
	out := map[string][]WorkspaceRecord{}
	for col, list := range all {
		var mine []WorkspaceRecord
		for _, r := range list {
			if r.ChatID == chatID && !strings.EqualFold(r.Status, "cancelled") {
				mine = append(mine, r)
				if limitPerCol > 0 && len(mine) >= limitPerCol {
					break
				}
			}
		}
		if len(mine) > 0 {
			out[col] = mine
		}
	}
	return out
}

// ---------------- DYNAMIC TEMPLATE & CONDITION EVALUATOR ----------------

var placeholderRe = regexp.MustCompile(`\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}`)

func renderTemplate(tmpl string, vars map[string]string) string {
	return placeholderRe.ReplaceAllStringFunc(tmpl, func(match string) string {
		sub := placeholderRe.FindStringSubmatch(match)
		if len(sub) < 2 {
			return match
		}
		key := sub[1]
		if v, ok := vars[key]; ok {
			return v
		}
		// Case-insensitive lookup fallback
		for k, v := range vars {
			if strings.EqualFold(k, key) {
				return v
			}
		}
		return match
	})
}

func evalLogicCondition(fieldVal, op, target string) bool {
	a := strings.TrimSpace(fieldVal)
	b := strings.TrimSpace(target)
	switch strings.ToLower(strings.TrimSpace(op)) {
	case "equals", "eq", "==":
		return strings.EqualFold(a, b)
	case "not_equals", "neq", "!=":
		return !strings.EqualFold(a, b)
	case "contains":
		return strings.Contains(strings.ToLower(a), strings.ToLower(b))
	case "gt", ">":
		af, err1 := strconv.ParseFloat(a, 64)
		bf, err2 := strconv.ParseFloat(b, 64)
		return err1 == nil && err2 == nil && af > bf
	case "lt", "<":
		af, err1 := strconv.ParseFloat(a, 64)
		bf, err2 := strconv.ParseFloat(b, 64)
		return err1 == nil && err2 == nil && af < bf
	case "not_empty":
		return a != ""
	default:
		return strings.EqualFold(a, b)
	}
}

func formatRecordSummary(rec WorkspaceRecord) string {
	var parts []string
	for k, v := range rec.Fields {
		if v == "" {
			continue
		}
		parts = append(parts, fmt.Sprintf("%s: %s", strings.ReplaceAll(k, "_", " "), v))
	}
	return fmt.Sprintf("• #%s (%s) — %s", rec.ID, strings.ToUpper(rec.Status), strings.Join(parts, " | "))
}
