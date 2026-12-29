package workspace

import (
	"encoding/json"
	"sync"
	"time"
)

// EventMessage is pushed over Server-Sent Events (SSE) to connected browser tabs —
// eliminating noisy 3s/8s polling loops while keeping status, logs, and chats instant.
type EventMessage struct {
	Type      string         `json:"type"`
	Payload   map[string]any `json:"payload,omitempty"`
	Timestamp string         `json:"timestamp"`
}

type EventBroker struct {
	mu      sync.RWMutex
	clients map[string]map[chan []byte]struct{}
}

func NewEventBroker() *EventBroker {
	return &EventBroker{
		clients: make(map[string]map[chan []byte]struct{}),
	}
}

func (b *EventBroker) Subscribe(userID string) (chan []byte, func()) {
	ch := make(chan []byte, 24)
	b.mu.Lock()
	if b.clients[userID] == nil {
		b.clients[userID] = make(map[chan []byte]struct{})
	}
	b.clients[userID][ch] = struct{}{}
	b.mu.Unlock()

	cancel := func() {
		b.mu.Lock()
		if set, ok := b.clients[userID]; ok {
			delete(set, ch)
			if len(set) == 0 {
				delete(b.clients, userID)
			}
		}
		b.mu.Unlock()
	}
	return ch, cancel
}

func (b *EventBroker) Publish(userID, eventType string, payload map[string]any) {
	if b == nil || userID == "" {
		return
	}
	msg := EventMessage{
		Type:      eventType,
		Payload:   payload,
		Timestamp: time.Now().UTC().Format(time.RFC3339),
	}
	data, err := json.Marshal(msg)
	if err != nil {
		return
	}
	b.mu.RLock()
	set := b.clients[userID]
	for ch := range set {
		select {
		case ch <- data:
		default:
			// drop if slow consumer to avoid blocking publishers
		}
	}
	b.mu.RUnlock()
}
