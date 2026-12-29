package wa

import "testing"

func TestUnlinkedUserCannotSendFromAnotherSession(t *testing.T) {
	manager := NewManager(t.TempDir())
	manager.userSessions["other-account"] = &Session{ready: true}

	_, _, _, err := manager.SendMessage("unlinked-account", "+919876543210", "test", false, true)
	if _, disconnected := IsDisconnectedErr(err); !disconnected {
		t.Fatalf("expected a disconnected error, got %v", err)
	}
	if manager.userSessions["unlinked-account"] != nil {
		t.Fatal("dispatch created a session for an unlinked account")
	}
}
