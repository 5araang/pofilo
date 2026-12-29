package db

import "testing"

func TestPlanLimits(t *testing.T) {
	for _, test := range []struct {
		plan      string
		limit     int
		unlimited bool
	}{
		{"free", 100, false},
		{"basic", 5000, false},
		{"starter_pro", 5000, false},
		{"pro", 999999999, true},
	} {
		for _, linked := range []bool{false, true} {
			limit, unlimited := CalculateUserLimit(test.plan, linked)
			if limit != test.limit || unlimited != test.unlimited {
				t.Errorf("plan %s, linked %v: got %d, unlimited %v", test.plan, linked, limit, unlimited)
			}
		}
	}
}
