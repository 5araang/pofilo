package workspace

import (
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"
)

// ---------------- MULTI-AGENT SANDBOXED AI AUTOMATION BUILDER ----------------
// Splits complex user requests into specialized sub-agents running concurrently:
//   1. Planner Agent           -> Analyzes domain, defines VPS JSON collection schema & splits tasks
//   2. Flow & Logic Agent      -> Writes complete stateful multi-step flows (ask, check_availability,
//                                 condition, compute, save_record, lookup_records)
//   3. Menu & AI Persona Agent -> Writes /start inline menus, pricing/FAQ rules, catalog & AI instructions
//   4. QA Validator Agent      -> Verifies field/collection consistency and commits atomically to VPS JSON
//
// STRICT SECURITY BOUNDARY:
//   - Zero access to server files, .env, API keys, system internals, or other users.
//   - Strictly scoped to the authenticated JWT user ID.

type CopilotTurn struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type CopilotAgentTrace struct {
	Agent  string `json:"agent"`
	Status string `json:"status"` // "done" | "skipped"
	Detail string `json:"detail"`
}

type CopilotCreatedItem struct {
	Kind       string `json:"kind"` // "whatsapp" | "telegram" | "instagram" | "product" | "ai"
	Title      string `json:"title"`
	Detail     string `json:"detail"`
	Tab        string `json:"tab"`
	StepsCount int    `json:"stepsCount,omitempty"`
	Collection string `json:"collection,omitempty"`
}

type CopilotResult struct {
	Reply      string               `json:"reply"`
	Agents     []CopilotAgentTrace  `json:"agents,omitempty"`
	Created    []CopilotCreatedItem `json:"created"`
	ChargeINR  float64              `json:"chargeINR"`
	DurationMs int64                `json:"durationMs"`
}

// ---------------- SUB-AGENT SCHEMAS ----------------

type plannerOutput struct {
	ShouldBuild    bool     `json:"shouldBuild"`
	DirectReply    string   `json:"directReply"`
	BusinessName   string   `json:"businessName"`
	Domain         string   `json:"domain"`         // e.g. "tattoo_shop", "dress_shop", "salon", "clinic"
	Platform       string   `json:"platform"`       // "telegram" | "whatsapp" | "instagram" | "all"
	Collection     string   `json:"collection"`     // e.g. "tattoo_bookings", "dress_orders"
	CheckConflicts bool     `json:"checkConflicts"` // true if date/slot availability checking applies
	MatchFields    []string `json:"matchFields"`    // e.g. ["date", "slot"]
	MaxCapacity    int      `json:"maxCapacity"`    // e.g. 1
	LogicBrief     string   `json:"logicBrief"`     // Exact task brief handed to Flow & Logic Sub-Agent
	MenuAIBrief    string   `json:"menuAiBrief"`    // Exact task brief handed to Menu & AI Sub-Agent
}

type copilotRawAction struct {
	Type string `json:"type"`

	Name        string   `json:"name"`
	TriggerType string   `json:"triggerType"`
	Keywords    []string `json:"keywords"`
	Triggers    []string `json:"triggers"`
	MatchMode   string   `json:"matchMode"`
	ReplyText   string   `json:"replyText"`
	ReplyMode   string   `json:"replyMode"`
	Enabled     *bool    `json:"enabled"`

	// WhatsApp steps
	Steps []FlowStep `json:"steps"`

	// Telegram multi-step logic + inline buttons
	TGSteps            []TelegramStep   `json:"tgSteps"`
	Buttons            []TelegramButton `json:"buttons"`
	WelcomeEnabled     *bool            `json:"welcomeEnabled"`
	WelcomeText        string           `json:"welcomeText"`
	WelcomeButtons     []TelegramButton `json:"welcomeButtons"`
	AIAutoReplyEnabled *bool            `json:"aiAutoReplyEnabled"`

	// Instagram
	SendPublicReply  *bool  `json:"sendPublicReply"`
	PublicReplyText  string `json:"publicReplyText"`
	SendPrivateReply *bool  `json:"sendPrivateReply"`
	PrivateReplyText string `json:"privateReplyText"`
	ReplyLink        string `json:"replyLink"`

	// Product Catalog
	Price       string `json:"price"`
	Category    string `json:"category"`
	Keyword     string `json:"keyword"`
	Description string `json:"description"`
	ImageURL    string `json:"imageUrl"`
	StockQty    *int   `json:"stockQty"`

	// AI Assistant teaching
	BusinessName string `json:"businessName"`
	SystemPrompt string `json:"systemPrompt"`
	FAQs         string `json:"faqs"`
}

type subAgentActionsOutput struct {
	Summary string             `json:"summary"`
	Actions []copilotRawAction `json:"actions"`
}

// ---------------- PROMPTS FOR EACH SUB-AGENT ----------------

const plannerSystemPrompt = `You are the Planner Agent for Whape AI Builder.
Your job is to inspect the user's request and split it cleanly for two specialist sub-agents:
  - Flow & Logic Sub-Agent (builds complete multi-step stateful flows: ask questions, check date/slot availability in VPS JSON records, conditional branching, pricing calculation, save record, lookup my bookings/orders)
  - Menu & AI Sub-Agent (builds /start welcome menus with clickable buttons, pricing/FAQ rules, catalog products, and AI receptionist knowledge)

SECURITY RULE:
You have ZERO access to servers, files, .env, API keys, source code, or other users. If asked for internal/server data or secrets, set "shouldBuild": false and politely refuse in "directReply".

ALWAYS return ONLY a single valid JSON object (no markdown fences):
{
  "shouldBuild": true,
  "directReply": "",
  "businessName": "Ink Studio",
  "domain": "tattoo_shop",
  "platform": "telegram" | "whatsapp" | "instagram" | "all",
  "collection": "tattoo_bookings",
  "checkConflicts": true,
  "matchFields": ["date", "slot"],
  "maxCapacity": 1,
  "logicBrief": "Detailed step-by-step specification of every question to ask, options, validation, availability check (or conditional add-on logic like stitching/pre-pleating), pricing computation, JSON save_record, and /mybookings lookup flow.",
  "menuAiBrief": "Detailed specification of /start welcome message + inline buttons matching the exact trigger commands, pricing/FAQ reply rule, sample catalog items, and AI Assistant prompt/FAQs."
}

RULES:
- If the user mentions Telegram (or asks for a bot with /book, buttons, etc.), set "platform": "telegram".
- If the user mentions Instagram (comments/reels/DM), set "platform": "instagram".
- If the user mentions WhatsApp, set "platform": "whatsapp".
- If the user says "all", set "platform": "all". Default to "telegram" if they mention bot/commands, else "whatsapp".
- Think carefully about domain-specific business logic:
  * Tattoo shop / Salon / Clinic / Studio -> needs date + slot availability conflict checking (checkConflicts=true, maxCapacity=1), style/service selection, customer name, phone, price estimate, confirmation, and /mybookings lookup.
  * Dress shop / Boutique / Tailor -> needs dress/item selection, size, conditional add-ons (e.g. Blouse Stitching Yes/No -> if Yes ask measurements & add ₹500; Pre-Pleating Yes/No -> +₹500), delivery date, name, phone, computed total price, order record saved in dress_orders, and /myorders lookup.
  * Any other business -> invent realistic, complete, production-ready multi-step logic tailored to that exact business!
- If the user is only asking a general question (not asking to build/change anything), set "shouldBuild": false and put a helpful answer in "directReply".`

const flowLogicAgentPrompt = `You are the Flow & Logic Engineer Sub-Agent for Whape AI Builder.
Given the Planner's blueprint, you write COMPLETE, WORKING, STATEFUL MULTI-STEP AUTOMATIONS with real business logic stored in per-user VPS JSON collections.

NEVER create a lazy 1-line "type /book" rule! ALWAYS build the full end-to-end conversation pipeline!

Return ONLY a single valid JSON object (no markdown fences):
{
  "summary": "1-sentence summary of the logic flows built",
  "actions": [ ... ]
}

AVAILABLE FLOW ACTIONS:

1. Telegram Multi-Step Logic Rule (use "tgSteps" array!):
{
  "type": "create_telegram_rule",
  "name": "Tattoo Appointment Booking",
  "triggerType": "command",
  "triggers": ["/book", "book", "booking", "appointment"],
  "matchMode": "contains",
  "replyMode": "flow",
  "tgSteps": [
    { "type": "ask", "title": "Ask Customer Name", "field": "customer_name", "prompt": "Welcome! What is your full name?", "validation": "text" },
    { "type": "ask", "title": "Ask Phone", "field": "phone", "prompt": "Thanks {{customer_name}}! Share your phone number:", "validation": "phone" },
    { "type": "ask", "title": "Choose Style", "field": "style", "prompt": "Which tattoo style would you like?", "options": ["Minimalist", "Realism", "Traditional", "Custom"] },
    { "type": "ask", "title": "Choose Size", "field": "size", "prompt": "Select tattoo size:", "options": ["Small", "Medium", "Large"] },
    { "type": "ask", "title": "Pick Date", "field": "date", "prompt": "Which date works for you? (Tap or type DD-MM-YYYY)", "options": ["Tomorrow", "This Saturday", "This Sunday"] },
    { "type": "ask", "title": "Pick Time Slot", "field": "slot", "prompt": "Pick an available time slot for {{date}}:", "options": ["11:00 AM", "2:00 PM", "5:00 PM", "7:00 PM"] },
    {
      "type": "check_availability",
      "title": "Check Date & Slot Conflict",
      "collection": "tattoo_bookings",
      "matchFields": ["date", "slot"],
      "maxCapacity": 1,
      "retryStepField": "slot",
      "takenMessage": "Sorry! {{date}} at {{slot}} is already booked. Please pick another free slot:"
    },
    {
      "type": "compute",
      "title": "Calculate Estimate",
      "baseAmount": 0,
      "priceRules": { "Small": 1500, "Medium": 3500, "Large": 6000 },
      "outputField": "total_price"
    },
    {
      "type": "save_record",
      "title": "Save Booking to JSON",
      "collection": "tattoo_bookings",
      "confirmMessage": "Booking Confirmed!\nRef: {{booking_id}}\nName: {{customer_name}}\nStyle: {{style}} ({{size}})\nDate: {{date}} at {{slot}}\nEstimated Price: {{total_price}}\n\nSend /mybookings anytime to view your bookings."
    }
  ]
}

CONDITION STEP EXAMPLE (for Dress Shop / Boutique / Add-ons):
{
  "type": "condition",
  "title": "Check Stitching Add-on",
  "conditionField": "blouse_stitching",
  "conditionOp": "equals",
  "conditionValue": "Yes",
  "ifTrueMessage": "Great! We include custom blouse stitching (+₹500).",
  "ifFalseMessage": "Got it, no blouse stitching needed.",
  "skipNextIfFalse": true
}
(Place an "ask" step for "measurements" immediately after that condition — if they tapped No, it automatically skips asking for measurements!)

LOOKUP RECORDS RULE EXAMPLE (ALWAYS include a /mybookings or /myorders lookup rule for Telegram flows!):
{
  "type": "create_telegram_rule",
  "name": "Check My Bookings",
  "triggerType": "command",
  "triggers": ["/mybookings", "my bookings", "status"],
  "matchMode": "contains",
  "replyMode": "flow",
  "tgSteps": [
    {
      "type": "lookup_records",
      "title": "Fetch User Bookings from JSON",
      "collection": "tattoo_bookings",
      "prompt": "Here are your confirmed bookings:",
      "emptyMessage": "You have no bookings yet. Tap Book Now or send /book to schedule one!",
      "buttons": [{ "label": "Book Now", "type": "reply", "value": "/book" }]
    }
  ]
}

2. WhatsApp Multi-Step Automation (when platform is "whatsapp" or "all"):
{
  "type": "create_whatsapp_automation",
  "name": "Booking Flow",
  "triggerType": "keyword",
  "keywords": ["book", "appointment"],
  "matchMode": "contains",
  "replyText": "Let's get your booking confirmed!",
  "steps": [
    { "type": "question", "title": "Ask Name", "config": { "prompt": "What is your full name?", "field": "Customer Name" } },
    { "type": "booking", "title": "Pick Slot", "config": { "prompt": "Pick a time slot:", "slots": "11:00 AM, 2:00 PM, 5:00 PM", "confirmText": "Booking confirmed for {{slot}}!" } }
  ]
}

3. Instagram Rule (when platform is "instagram" or "all"):
{
  "type": "create_instagram_rule",
  "name": "Reel Booking DM",
  "triggerType": "comment",
  "keywords": ["BOOK", "PRICE", "LINK"],
  "matchMode": "contains",
  "sendPublicReply": true,
  "publicReplyText": "Sent you the booking details in DM!",
  "sendPrivateReply": true,
  "privateReplyText": "Hi! Here are our booking & pricing details:",
  "replyLink": ""
}`

const menuAIAgentPrompt = `You are the Menu, Catalog & AI Receptionist Sub-Agent for Whape AI Builder.
Given the Planner's blueprint, you create:
1. For Telegram: "update_telegram_welcome" with a friendly /start greeting + clickable inline buttons whose "value" matches the exact booking/lookup/pricing commands (e.g. "/book", "/mybookings", "/prices"), and "aiAutoReplyEnabled": true; plus a "/prices" or FAQ rule!
2. Catalog products ("add_catalog_product") if the business sells items/services (with realistic prices & stockQty).
3. "update_ai_assistant" with rich business instructions & FAQs so Whape AI answers any general customer question accurately!

Return ONLY a single valid JSON object (no markdown fences):
{
  "summary": "1-sentence summary of menus, catalog & AI setup",
  "actions": [
    {
      "type": "update_telegram_welcome",
      "welcomeEnabled": true,
      "welcomeText": "Welcome to Ink Studio! Tap an option below or ask our AI assistant anything:",
      "welcomeButtons": [
        { "label": "Book Appointment", "type": "reply", "value": "/book" },
        { "label": "My Bookings", "type": "reply", "value": "/mybookings" },
        { "label": "Prices & Info", "type": "reply", "value": "/prices" }
      ],
      "aiAutoReplyEnabled": true
    },
    {
      "type": "create_telegram_rule",
      "name": "Prices & Studio Info",
      "triggerType": "command",
      "triggers": ["/prices", "price", "rates", "cost"],
      "matchMode": "contains",
      "replyMode": "static",
      "replyText": "Our Tattoo Pricing:\n• Small: ₹1,500\n• Medium: ₹3,500\n• Large: ₹6,000",
      "buttons": [{ "label": "Book Now", "type": "reply", "value": "/book" }]
    },
    {
      "type": "update_ai_assistant",
      "businessName": "Ink Studio",
      "systemPrompt": "You are the friendly receptionist for Ink Studio...",
      "faqs": "Open 11 AM - 8 PM. Small tattoo ₹1,500, Medium ₹3,500, Large ₹6,000. Send /book to reserve a slot.",
      "enabled": true
    }
  ]
}`

// ---------------- LLM FAILOVER CALLER ----------------

func callCopilotLLM(messages []chatMsgPayload, serverKeys ServerAIKeys, maxTokens int) (string, error) {
	type copilotAttempt struct {
		backend string
		model   string
	}
	var preferred []copilotAttempt
	for _, customModel := range serverKeys.OpenRouterModels {
		preferred = append(preferred, copilotAttempt{backend: "openrouter", model: customModel})
	}
	preferred = append(preferred,
		copilotAttempt{backend: "openrouter", model: "openrouter/free"},
		copilotAttempt{backend: "openrouter", model: "meta-llama/llama-3.3-70b-instruct:free"},
		copilotAttempt{backend: "openrouter", model: "google/gemma-3-27b-it:free"},
		copilotAttempt{backend: "openrouter", model: "nvidia/nemotron-3.5-super-vl:free"},
		copilotAttempt{backend: "openrouter", model: "nvidia/nemotron-3.5-lightning:free"},
		copilotAttempt{backend: "gemini", model: "gemini-2.5-flash"},
		copilotAttempt{backend: "gemini", model: "gemini-2.5-flash-lite"},
		copilotAttempt{backend: "groq", model: "llama-3.3-70b-versatile"},
		copilotAttempt{backend: "groq", model: "llama-3.1-8b-instant"},
		copilotAttempt{backend: "openai", model: "gpt-4o-mini"},
		copilotAttempt{backend: "deepseek", model: "deepseek-chat"},
	)

	var live []copilotAttempt
	for _, a := range preferred {
		if len(serverKeys.KeysFor(a.backend)) > 0 {
			live = append(live, a)
		}
	}
	if len(live) == 0 {
		return "", fmt.Errorf("AI Builder keys are not configured on the server yet. Add your OpenRouter, Gemini, or Groq API key on the server.")
	}

	var lastErr string
	for _, att := range live {
		keys := serverKeys.KeysFor(att.backend)
		order := aiPool.pickOrderedKeyIndices(att.backend, len(keys))
		for _, keyIdx := range order {
			apiKey := keys[keyIdx]
			out, status, err := callOpenAICompatibleOpts(att.backend, att.model, apiKey, messages, maxTokens, 0.25, 35*time.Second)
			if err == nil && strings.TrimSpace(out) != "" {
				return out, nil
			}
			if err != nil {
				lastErr = serverKeys.ScrubSecrets(err.Error(), apiKey)
				log.Printf("[COPILOT] attempt %s/%s failed (HTTP %d): %s", att.backend, att.model, status, lastErr)
			}
			// Only cooldown the key on actual auth/billing/rate-limit errors (not single-model 404 or empty reply)
			switch status {
			case 429:
				aiPool.markCooldown(att.backend, keyIdx, 30*time.Second)
			case 402:
				aiPool.markCooldown(att.backend, keyIdx, 10*time.Minute)
			case 401, 403:
				aiPool.markCooldown(att.backend, keyIdx, 30*time.Minute)
			}
		}
	}
	if lastErr != "" {
		return "", fmt.Errorf("AI Builder busy (%s). Please retry in a moment.", clipText(lastErr, 90))
	}
	return "", fmt.Errorf("AI Builder is temporarily busy. Please try again in a few seconds.")
}

func extractJSONObject(raw string) string {
	s := strings.TrimSpace(raw)
	if strings.HasPrefix(s, "```") {
		if idx := strings.Index(s, "\n"); idx != -1 {
			s = s[idx+1:]
		}
		if end := strings.LastIndex(s, "```"); end != -1 {
			s = s[:end]
		}
		s = strings.TrimSpace(s)
	}
	start := strings.Index(s, "{")
	end := strings.LastIndex(s, "}")
	if start != -1 && end > start {
		return s[start : end+1]
	}
	return s
}

// ---------------- QA VALIDATOR SUB-AGENT (Deterministic Self-Healing) ----------------

func validateAndHealActions(actions []copilotRawAction, plan plannerOutput) ([]copilotRawAction, string) {
	col := SanitizeCollectionName(plan.Collection)
	healedCount := 0
	for i := range actions {
		a := &actions[i]
		if strings.EqualFold(a.Type, "create_telegram_rule") && len(a.TGSteps) > 0 {
			a.ReplyMode = "flow"
			seenFields := map[string]bool{}
			hasCheck := false
			hasSave := false
			for si := range a.TGSteps {
				st := &a.TGSteps[si]
				if st.ID == "" {
					st.ID = newID("tgs")
				}
				st.Type = strings.ToLower(strings.TrimSpace(st.Type))
				switch st.Type {
				case "ask", "question":
					st.Type = "ask"
					if st.Field == "" {
						st.Field = fmt.Sprintf("field_%d", si+1)
						healedCount++
					}
					seenFields[st.Field] = true
				case "check_availability":
					hasCheck = true
					if st.Collection == "" {
						st.Collection = col
						healedCount++
					} else {
						st.Collection = SanitizeCollectionName(st.Collection)
					}
					if st.MaxCapacity <= 0 {
						st.MaxCapacity = plan.MaxCapacity
						if st.MaxCapacity <= 0 {
							st.MaxCapacity = 1
						}
					}
					if len(st.MatchFields) == 0 && len(plan.MatchFields) > 0 {
						st.MatchFields = plan.MatchFields
						healedCount++
					}
					if st.RetryStepField == "" && len(st.MatchFields) > 0 {
						st.RetryStepField = st.MatchFields[len(st.MatchFields)-1]
						healedCount++
					}
				case "save_record":
					hasSave = true
					if st.Collection == "" {
						st.Collection = col
						healedCount++
					} else {
						st.Collection = SanitizeCollectionName(st.Collection)
					}
					if strings.TrimSpace(st.ConfirmMessage) == "" {
						st.ConfirmMessage = "Confirmed! Your reference ID is {{booking_id}}."
						healedCount++
					}
				case "lookup_records":
					if st.Collection == "" {
						st.Collection = col
						healedCount++
					} else {
						st.Collection = SanitizeCollectionName(st.Collection)
					}
				}
			}
			// If Planner required conflict checks and this is the primary booking flow with save_record, ensure check_availability is wired!
			if plan.CheckConflicts && hasSave && !hasCheck && len(plan.MatchFields) > 0 {
				allPresent := true
				for _, mf := range plan.MatchFields {
					if !seenFields[mf] {
						allPresent = false
						break
					}
				}
				if allPresent {
					// Inject check_availability right before save_record
					for si := range a.TGSteps {
						if a.TGSteps[si].Type == "save_record" {
							capVal := plan.MaxCapacity
							if capVal <= 0 {
								capVal = 1
							}
							chk := TelegramStep{
								ID:             newID("tgs"),
								Type:           "check_availability",
								Title:          "Check Availability",
								Collection:     col,
								MatchFields:    plan.MatchFields,
								MaxCapacity:    capVal,
								RetryStepField: plan.MatchFields[len(plan.MatchFields)-1],
								TakenMessage:   "Sorry! That date/slot is already booked. Please choose another available slot:",
							}
							a.TGSteps = append(a.TGSteps[:si], append([]TelegramStep{chk}, a.TGSteps[si:]...)...)
							healedCount++
							break
						}
					}
				}
			}
		}
	}
	note := fmt.Sprintf("Verified %d action(s) against JSON collection '%s'", len(actions), col)
	if healedCount > 0 {
		note += fmt.Sprintf(" (auto-fixed %d field/logic link(s))", healedCount)
	}
	return actions, note
}

// ---------------- ORCHESTRATOR ENTRYPOINT ----------------

func (m *Manager) RunAICopilot(rawUID, userMessage string, history []CopilotTurn, serverKeys ServerAIKeys) (CopilotResult, error) {
	started := time.Now()
	serverKeys = m.EffectiveServerKeys(serverKeys)
	msg := clipText(strings.TrimSpace(userMessage), 2000)
	if msg == "" {
		return CopilotResult{}, fmt.Errorf("Please type what automation you want to create.")
	}

	// Build safe non-sensitive context of existing rule names only (zero secrets, zero customer data)
	var ctxBuf strings.Builder
	if autos, err := m.ListAutomations(rawUID); err == nil && len(autos) > 0 {
		names := make([]string, 0, minInt(len(autos), 10))
		for i := 0; i < len(autos) && i < 10; i++ {
			names = append(names, autos[i].Name)
		}
		ctxBuf.WriteString("Existing WhatsApp automations: " + strings.Join(names, ", ") + "\n")
	}
	if tg, err := m.GetTelegram(rawUID); err == nil && len(tg.Rules) > 0 {
		names := make([]string, 0, minInt(len(tg.Rules), 10))
		for i := 0; i < len(tg.Rules) && i < 10; i++ {
			names = append(names, tg.Rules[i].Name)
		}
		ctxBuf.WriteString("Existing Telegram rules: " + strings.Join(names, ", ") + "\n")
	}

	// Include persistent 1 MB AI Builder memory so the AI recalls everything previously built!
	if memCtx := m.BuildAIMemoryContext(rawUID, 15); memCtx != "" {
		ctxBuf.WriteString("\n" + memCtx + "\n")
	}

	// -------- SUB-AGENT 1: PLANNER AGENT --------
	plannerMsgs := []chatMsgPayload{{Role: "system", Content: plannerSystemPrompt}}
	if ctxBuf.Len() > 0 {
		plannerMsgs = append(plannerMsgs, chatMsgPayload{Role: "system", Content: "WORKSPACE SUMMARY:\n" + ctxBuf.String()})
	}
	if len(history) > 0 {
		start := 0
		if len(history) > 4 {
			start = len(history) - 4
		}
		for _, h := range history[start:] {
			role := "user"
			if h.Role == "assistant" {
				role = "assistant"
			}
			if t := clipText(h.Content, 400); t != "" {
				plannerMsgs = append(plannerMsgs, chatMsgPayload{Role: role, Content: t})
			}
		}
	}
	plannerMsgs = append(plannerMsgs, chatMsgPayload{Role: "user", Content: msg})

	rawPlan, err := callCopilotLLM(plannerMsgs, serverKeys, 900)
	if err != nil {
		return CopilotResult{}, err
	}

	var plan plannerOutput
	if err := json.Unmarshal([]byte(extractJSONObject(rawPlan)), &plan); err != nil {
		return CopilotResult{
			Reply:      serverKeys.ScrubSecrets(clipText(rawPlan, 1500), ""),
			Created:    []CopilotCreatedItem{},
			DurationMs: time.Since(started).Milliseconds(),
		}, nil
	}

	if !plan.ShouldBuild {
		reply := strings.TrimSpace(plan.DirectReply)
		if reply == "" {
			reply = "Tell me what kind of business or automation you want to build (for example, a tattoo shop booking bot or a dress shop order flow) and my sub-agents will build the complete multi-step logic for you!"
		}
		charge := serverKeys.EffectivePrice()
		m.RecordAIBillCharge(rawUID, "ai_builder", clipText(msg, 60), charge)
		return CopilotResult{
			Reply:      serverKeys.ScrubSecrets(clipText(reply, 1500), ""),
			Agents:     []CopilotAgentTrace{{Agent: "Planner Agent", Status: "done", Detail: "Answered directly"}},
			Created:    []CopilotCreatedItem{},
			ChargeINR:  charge,
			DurationMs: time.Since(started).Milliseconds(),
		}, nil
	}

	plan.Collection = SanitizeCollectionName(plan.Collection)
	if plan.Platform == "" {
		plan.Platform = "telegram"
	}
	planJSON, _ := json.Marshal(plan)

	traces := []CopilotAgentTrace{
		{
			Agent:  "Planner Agent",
			Status: "done",
			Detail: fmt.Sprintf("Designed %s on %s · JSON store: %s.json", plan.Domain, plan.Platform, plan.Collection),
		},
	}

	// -------- SUB-AGENT 2A & 2B: PARALLEL EXECUTION (Logic Engineer + Menu/AI Agent) --------
	var wg sync.WaitGroup
	var logicOut subAgentActionsOutput
	var menuOut subAgentActionsOutput
	var logicErr, menuErr error

	wg.Add(2)
	memDigest := m.BuildAIMemoryContext(rawUID, 8)
	go func() {
		defer wg.Done()
		prompt := fmt.Sprintf("USER REQUEST: %s\n\n%s\nPLANNER BLUEPRINT:\n%s\n\nBuild the complete stateful multi-step logic flows (including ask steps with inline options, check_availability if checkConflicts=true, condition branching if add-ons exist, compute pricing, save_record to '%s', and a /mybookings or /myorders lookup_records rule).", msg, memDigest, string(planJSON), plan.Collection)
		raw, err := callCopilotLLM([]chatMsgPayload{
			{Role: "system", Content: flowLogicAgentPrompt},
			{Role: "user", Content: prompt},
		}, serverKeys, 2400)
		if err != nil {
			logicErr = err
			return
		}
		if err := json.Unmarshal([]byte(extractJSONObject(raw)), &logicOut); err != nil {
			logicErr = err
		}
	}()

	go func() {
		defer wg.Done()
		prompt := fmt.Sprintf("USER REQUEST: %s\n\nPLANNER BLUEPRINT:\n%s\n\nBuild the welcome menu with inline buttons, pricing/FAQ rule, any sample catalog items, and the AI Assistant persona/FAQs.", msg, string(planJSON))
		raw, err := callCopilotLLM([]chatMsgPayload{
			{Role: "system", Content: menuAIAgentPrompt},
			{Role: "user", Content: prompt},
		}, serverKeys, 1600)
		if err != nil {
			menuErr = err
			return
		}
		if err := json.Unmarshal([]byte(extractJSONObject(raw)), &menuOut); err != nil {
			menuErr = err
		}
	}()

	wg.Wait()

	if logicErr == nil && len(logicOut.Actions) > 0 {
		sum := clipText(logicOut.Summary, 110)
		if sum == "" {
			sum = fmt.Sprintf("Built %d multi-step logic flow(s)", len(logicOut.Actions))
		}
		traces = append(traces, CopilotAgentTrace{Agent: "Flow & Logic Agent", Status: "done", Detail: sum})
	}
	if menuErr == nil && len(menuOut.Actions) > 0 {
		sum := clipText(menuOut.Summary, 110)
		if sum == "" {
			sum = fmt.Sprintf("Built %d menu, catalog & AI config(s)", len(menuOut.Actions))
		}
		traces = append(traces, CopilotAgentTrace{Agent: "Menu & AI Agent", Status: "done", Detail: sum})
	}

	allActions := append([]copilotRawAction{}, logicOut.Actions...)
	allActions = append(allActions, menuOut.Actions...)
	if len(allActions) == 0 {
		return CopilotResult{}, fmt.Errorf("Sub-agents could not generate valid flows this time. Please retry with a little more detail.")
	}

	// -------- SUB-AGENT 3: QA VALIDATOR AGENT --------
	allActions, qaNote := validateAndHealActions(allActions, plan)
	traces = append(traces, CopilotAgentTrace{Agent: "QA Validator Agent", Status: "done", Detail: qaNote})

	// Commit all validated actions atomically into the user's isolated VPS JSON workspace
	created := m.executeCopilotActions(rawUID, allActions, serverKeys)

	// Persist what was built into the user's 1 MB AI Builder Memory for future chats
	if len(created) > 0 {
		itemSummaries := make([]string, 0, len(created))
		for _, c := range created {
			if c.StepsCount > 0 {
				itemSummaries = append(itemSummaries, fmt.Sprintf("%s: %s (%d steps)", c.Kind, c.Title, c.StepsCount))
			} else {
				itemSummaries = append(itemSummaries, fmt.Sprintf("%s: %s", c.Kind, c.Title))
			}
		}
		bizSum := strings.TrimSpace(plan.BusinessName)
		if bizSum != "" && plan.Domain != "" {
			bizSum = fmt.Sprintf("%s (%s)", bizSum, strings.ReplaceAll(plan.Domain, "_", " "))
		}
		_, _ = m.AppendAIMemory(rawUID, bizSum, AIMemoryEntry{
			Platform:   plan.Platform,
			Domain:     plan.Domain,
			Collection: plan.Collection,
			UserPrompt: msg,
			Summary:    fmt.Sprintf("Built %d automation item(s) for %s backed by %s.json", len(created), plan.Domain, plan.Collection),
			Items:      itemSummaries,
		})
	}

	reply := fmt.Sprintf("Built your complete **%s** system using 3 sub-agents! Created %d working automation(s) backed by VPS JSON store `%s.json` (with live step-by-step questions, availability/logic checks, and record saving).",
		func() string {
			if plan.BusinessName != "" {
				return plan.BusinessName
			}
			return strings.ReplaceAll(plan.Domain, "_", " ")
		}(),
		len(created),
		plan.Collection,
	)

	charge := serverKeys.EffectivePrice()
	m.RecordAIBillCharge(rawUID, "ai_builder", "Built: "+clipText(msg, 55), charge)

	return CopilotResult{
		Reply:      serverKeys.ScrubSecrets(reply, ""),
		Agents:     traces,
		Created:    created,
		ChargeINR:  charge,
		DurationMs: time.Since(started).Milliseconds(),
	}, nil
}

func (m *Manager) executeCopilotActions(rawUID string, actions []copilotRawAction, serverKeys ServerAIKeys) []CopilotCreatedItem {
	created := make([]CopilotCreatedItem, 0, len(actions))
	maxTurn := len(actions)
	if maxTurn > 30 {
		maxTurn = 30
	}

	for i := 0; i < maxTurn; i++ {
		act := actions[i]
		enabled := true
		if act.Enabled != nil {
			enabled = *act.Enabled
		}

		switch strings.ToLower(strings.TrimSpace(act.Type)) {
		case "create_whatsapp_automation":
			steps := act.Steps
			for si := range steps {
				if steps[si].ID == "" {
					steps[si].ID = newID("st")
				}
			}
			auto := Automation{
				Name:        act.Name,
				TriggerType: act.TriggerType,
				Keywords:    act.Keywords,
				MatchMode:   act.MatchMode,
				ReplyText:   act.ReplyText,
				Steps:       steps,
				Enabled:     enabled,
			}
			if auto.TriggerType == "" {
				auto.TriggerType = "keyword"
			}
			if auto.MatchMode == "" {
				auto.MatchMode = "contains"
			}
			if saved, err := m.SaveAutomation(rawUID, auto); err == nil {
				detail := fmt.Sprintf("%d step(s)", len(saved.Steps))
				if len(saved.Keywords) > 0 {
					detail = "Keywords: " + strings.Join(saved.Keywords, ", ")
				}
				created = append(created, CopilotCreatedItem{
					Kind:       "whatsapp",
					Title:      saved.Name,
					Detail:     detail,
					Tab:        "automations",
					StepsCount: len(saved.Steps),
				})
			}

		case "create_telegram_rule":
			trigs := act.Triggers
			if len(trigs) == 0 {
				trigs = act.Keywords
			}
			rule := TelegramRule{
				Name:        act.Name,
				TriggerType: act.TriggerType,
				Triggers:    trigs,
				MatchMode:   act.MatchMode,
				ReplyMode:   act.ReplyMode,
				ReplyText:   act.ReplyText,
				Buttons:     act.Buttons,
				Steps:       act.TGSteps,
				Enabled:     enabled,
			}
			if _, savedRule, err := m.SaveTelegramRule(rawUID, rule); err == nil {
				colName := ""
				for _, st := range savedRule.Steps {
					if st.Collection != "" {
						colName = st.Collection
						break
					}
				}
				detail := "Triggers: " + strings.Join(savedRule.Triggers, ", ")
				if len(savedRule.Steps) > 0 {
					detail = fmt.Sprintf("%d-step logic flow · %s", len(savedRule.Steps), detail)
				}
				created = append(created, CopilotCreatedItem{
					Kind:       "telegram",
					Title:      savedRule.Name,
					Detail:     detail,
					Tab:        "telegram",
					StepsCount: len(savedRule.Steps),
					Collection: colName,
				})
			}

		case "update_telegram_welcome":
			curTG, _ := m.GetTelegram(rawUID)
			wEn := curTG.WelcomeEnabled
			if act.WelcomeEnabled != nil {
				wEn = *act.WelcomeEnabled
			}
			wTxt := curTG.WelcomeText
			if strings.TrimSpace(act.WelcomeText) != "" {
				wTxt = act.WelcomeText
			}
			wBtns := curTG.WelcomeButtons
			if len(act.WelcomeButtons) > 0 {
				wBtns = act.WelcomeButtons
			}
			aiEn := curTG.AIAutoReplyEnabled
			if act.AIAutoReplyEnabled != nil {
				aiEn = *act.AIAutoReplyEnabled
			}
			if _, err := m.SaveTelegramSettings(rawUID, wEn, wTxt, wBtns, aiEn); err == nil {
				created = append(created, CopilotCreatedItem{
					Kind:   "telegram",
					Title:  "Telegram /start Menu & AI",
					Detail: fmt.Sprintf("%d button(s) · AI Auto-Reply ON", len(wBtns)),
					Tab:    "telegram",
				})
			}

		case "create_instagram_rule":
			sendPub := true
			if act.SendPublicReply != nil {
				sendPub = *act.SendPublicReply
			}
			sendPriv := true
			if act.SendPrivateReply != nil {
				sendPriv = *act.SendPrivateReply
			}
			igRule := InstagramRule{
				Name:             act.Name,
				TriggerType:      act.TriggerType,
				MediaID:          "all",
				MediaLabel:       "All Posts & Reels",
				Keywords:         act.Keywords,
				MatchMode:        act.MatchMode,
				SendPublicReply:  sendPub,
				PublicReplyText:  act.PublicReplyText,
				SendPrivateReply: sendPriv,
				PrivateReplyText: act.PrivateReplyText,
				ReplyLink:        act.ReplyLink,
				Enabled:          enabled,
			}
			if _, savedRule, err := m.SaveInstagramRule(rawUID, igRule); err == nil {
				created = append(created, CopilotCreatedItem{
					Kind:   "instagram",
					Title:  savedRule.Name,
					Detail: "Keywords: " + strings.Join(savedRule.Keywords, ", "),
					Tab:    "instagram",
				})
			}

		case "add_catalog_product":
			if strings.TrimSpace(act.Name) != "" {
				price := strings.TrimSpace(act.Price)
				if price == "" {
					price = "Ask price"
				}
				prod := Product{
					Name:        act.Name,
					Price:       price,
					Category:    act.Category,
					Keyword:     act.Keyword,
					Description: act.Description,
					ImageURL:    act.ImageURL,
					InStock:     true,
					StockQty:    act.StockQty,
				}
				if saved, err := m.SaveProduct(rawUID, prod); err == nil {
					created = append(created, CopilotCreatedItem{
						Kind:   "product",
						Title:  saved.Name,
						Detail: saved.Price,
						Tab:    "crm",
					})
				}
			}

		case "update_ai_assistant":
			curAI, _ := m.GetAIConfig(rawUID)
			tTrue := true
			upd := AIConfigUpdate{
				Configured:       &tTrue,
				Enabled:          true,
				BillingMode:      curAI.BillingMode,
				Provider:         curAI.Provider,
				Model:            curAI.Model,
				SystemPrompt:     curAI.SystemPrompt,
				FAQs:             curAI.FAQs,
				IncludeCatalog:   curAI.IncludeCatalog,
				HandoverKeywords: curAI.HandoverKeywords,
				HandoverMessage:  curAI.HandoverMessage,
				MaxDailyReplies:  curAI.MaxDailyReplies,
			}
			if act.Enabled != nil {
				upd.Enabled = *act.Enabled
			}
			if strings.TrimSpace(act.SystemPrompt) != "" {
				upd.SystemPrompt = act.SystemPrompt
			}
			if strings.TrimSpace(act.FAQs) != "" {
				upd.FAQs = act.FAQs
			}
			if _, err := m.SaveAIConfig(rawUID, upd, serverKeys); err == nil {
				if strings.TrimSpace(act.BusinessName) != "" {
					ov, _ := m.GetOverview(rawUID)
					prof := ov.Profile
					prof.BusinessName = act.BusinessName
					_, _ = m.SaveProfile(rawUID, prof)
				}
				created = append(created, CopilotCreatedItem{
					Kind:   "ai",
					Title:  "AI Receptionist Trained",
					Detail: clipText(act.BusinessName+" · FAQs & instructions saved", 80),
					Tab:    "ai",
				})
			}
		}
	}

	return created
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}
