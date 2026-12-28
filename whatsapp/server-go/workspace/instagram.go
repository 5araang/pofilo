package workspace

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ---------------- INSTAGRAM DATA MODELS ----------------

type InstagramRule struct {
	ID               string   `json:"id"`
	Name             string   `json:"name"`
	TriggerType      string   `json:"triggerType"` // "comment" | "dm"
	MediaID          string   `json:"mediaId"`     // "" or "all" for all posts/reels, or specific media ID
	MediaLabel       string   `json:"mediaLabel,omitempty"`
	Keywords         []string `json:"keywords"`  // e.g. ["LINK", "PRICE"] or ["*"] for any
	MatchMode        string   `json:"matchMode"` // "contains" | "exact" | "any"
	SendPublicReply  bool     `json:"sendPublicReply"`
	PublicReplyText  string   `json:"publicReplyText"`
	SendPrivateReply bool     `json:"sendPrivateReply"`
	PrivateReplyText string   `json:"privateReplyText"`
	ReplyLink        string   `json:"replyLink,omitempty"`
	Enabled          bool     `json:"enabled"`
	HitCount         int      `json:"hitCount"`
	PublicSentCount  int      `json:"publicSentCount"`
	DMSentCount      int      `json:"dmSentCount"`
	LastTriggeredAt  string   `json:"lastTriggeredAt,omitempty"`
	CreatedAt        string   `json:"createdAt"`
}

type InstagramLog struct {
	ID            string `json:"id"`
	EventType     string `json:"eventType"` // "comment" | "dm" | "webhook"
	Username      string `json:"username"`
	Text          string `json:"text"`
	RuleName      string `json:"ruleName,omitempty"`
	PublicReplied bool   `json:"publicReplied"`
	DMReplied     bool   `json:"dmReplied"`
	Error         string `json:"error,omitempty"`
	Timestamp     string `json:"timestamp"`
}

type InstagramMediaItem struct {
	ID           string `json:"id"`
	Caption      string `json:"caption"`
	MediaType    string `json:"mediaType"`
	MediaURL     string `json:"mediaUrl,omitempty"`
	ThumbnailURL string `json:"thumbnailUrl,omitempty"`
	Permalink    string `json:"permalink,omitempty"`
	Timestamp    string `json:"timestamp,omitempty"`
}

type InstagramConfig struct {
	Connected         bool              `json:"connected"`
	IGAccountID       string            `json:"igAccountId,omitempty"`
	Username          string            `json:"username,omitempty"`
	AccountName       string            `json:"accountName,omitempty"`
	ProfilePictureURL string            `json:"profilePictureUrl,omitempty"`
	WebhookSubscribed bool              `json:"webhookSubscribed"`
	ConnectedAt       string            `json:"connectedAt,omitempty"`
	TokenExpiresAt    string            `json:"tokenExpiresAt,omitempty"`
	EncryptedToken    string            `json:"encryptedToken,omitempty"` // AES-256-GCM at rest; cleared in Safe()
	Rules             []InstagramRule   `json:"rules"`
	Logs              []InstagramLog    `json:"logs"`
	HandledIDs        map[string]string `json:"handledIds,omitempty"` // persisted comment/msg dedupe
	TotalPublicSent   int               `json:"totalPublicSent"`
	TotalDMSent       int               `json:"totalDmSent"`
	UpdatedAt         string            `json:"updatedAt"`
}

func (c InstagramConfig) Safe() InstagramConfig {
	out := c
	out.EncryptedToken = ""
	out.HandledIDs = nil
	if out.Rules == nil {
		out.Rules = []InstagramRule{}
	}
	if out.Logs == nil {
		out.Logs = []InstagramLog{}
	}
	return out
}

func defaultInstagramConfig() InstagramConfig {
	return InstagramConfig{
		Connected:  false,
		Rules:      []InstagramRule{},
		Logs:       []InstagramLog{},
		HandledIDs: map[string]string{},
		UpdatedAt:  time.Now().UTC().Format(time.RFC3339),
	}
}

// ---------------- AES-256-GCM TOKEN ENCRYPTION ----------------

func deriveIGKey(secret string) []byte {
	sum := sha256.Sum256([]byte("whape-ig-token-aes256:" + secret))
	return sum[:]
}

func encryptIGToken(plain, secret string) (string, error) {
	if plain == "" {
		return "", nil
	}
	block, err := aes.NewCipher(deriveIGKey(secret))
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}
	ct := gcm.Seal(nonce, nonce, []byte(plain), nil)
	return "v1:" + base64.RawStdEncoding.EncodeToString(ct), nil
}

func decryptIGToken(enc, secret string) (string, error) {
	if enc == "" {
		return "", fmt.Errorf("missing token")
	}
	if !strings.HasPrefix(enc, "v1:") {
		return enc, nil
	}
	raw, err := base64.RawStdEncoding.DecodeString(strings.TrimPrefix(enc, "v1:"))
	if err != nil {
		return "", err
	}
	block, err := aes.NewCipher(deriveIGKey(secret))
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	if len(raw) < gcm.NonceSize() {
		return "", fmt.Errorf("corrupt token")
	}
	nonce, ct := raw[:gcm.NonceSize()], raw[gcm.NonceSize():]
	pt, err := gcm.Open(nil, nonce, ct, nil)
	if err != nil {
		return "", fmt.Errorf("failed to decrypt token")
	}
	return string(pt), nil
}

// ---------------- IG ACCOUNT -> USER ID INDEX ----------------

var igIndexMu sync.Mutex

func (m *Manager) igIndexPath() string {
	return filepath.Join(m.RootDir, "instagram_index.json")
}

func (m *Manager) setIGIndex(igID, uid string) {
	if strings.TrimSpace(igID) == "" || strings.TrimSpace(uid) == "" {
		return
	}
	igIndexMu.Lock()
	defer igIndexMu.Unlock()
	idx := readJSONFile(m.igIndexPath(), map[string]string{})
	idx[igID] = uid
	_ = writeJSONAtomic(m.igIndexPath(), idx)
}

func (m *Manager) removeIGIndex(igID string) {
	if strings.TrimSpace(igID) == "" {
		return
	}
	igIndexMu.Lock()
	defer igIndexMu.Unlock()
	idx := readJSONFile(m.igIndexPath(), map[string]string{})
	delete(idx, igID)
	_ = writeJSONAtomic(m.igIndexPath(), idx)
}

func (m *Manager) lookupUIDByIG(igID string) string {
	igIndexMu.Lock()
	defer igIndexMu.Unlock()
	idx := readJSONFile(m.igIndexPath(), map[string]string{})
	return idx[strings.TrimSpace(igID)]
}

// ---------------- STORAGE & RULE CRUD ----------------

func (m *Manager) GetInstagram(rawUID string) (InstagramConfig, error) {
	uid, dir, err := m.userDir(rawUID)
	if err != nil {
		return defaultInstagramConfig(), err
	}
	l := m.userLock(uid)
	l.RLock()
	cfg := readJSONFile(filepath.Join(dir, "instagram.json"), defaultInstagramConfig())
	l.RUnlock()
	if cfg.Rules == nil {
		cfg.Rules = []InstagramRule{}
	}
	if cfg.Logs == nil {
		cfg.Logs = []InstagramLog{}
	}
	if cfg.HandledIDs == nil {
		cfg.HandledIDs = map[string]string{}
	}
	return cfg, nil
}

func (m *Manager) SaveInstagramRule(rawUID string, rule InstagramRule) (InstagramConfig, InstagramRule, error) {
	uid, dir, err := m.userDir(rawUID)
	if err != nil {
		return defaultInstagramConfig(), rule, err
	}

	rule.Name = clipText(strings.TrimSpace(rule.Name), 100)
	if rule.Name == "" {
		rule.Name = "Auto Comment Reply"
	}
	if rule.TriggerType != "dm" {
		rule.TriggerType = "comment"
	}
	if rule.MatchMode != "exact" && rule.MatchMode != "any" {
		rule.MatchMode = "contains"
	}
	rule.MediaID = clipText(strings.TrimSpace(rule.MediaID), 80)
	rule.MediaLabel = clipText(strings.TrimSpace(rule.MediaLabel), 120)
	rule.PublicReplyText = clipText(strings.TrimSpace(rule.PublicReplyText), 500)
	rule.PrivateReplyText = clipText(strings.TrimSpace(rule.PrivateReplyText), 1000)
	rule.ReplyLink = safeHTTPURL(rule.ReplyLink)

	cleanKw := make([]string, 0, len(rule.Keywords))
	for _, k := range rule.Keywords {
		t := clipText(strings.TrimSpace(k), 60)
		if t != "" {
			cleanKw = append(cleanKw, t)
		}
	}
	if len(cleanKw) == 0 && rule.MatchMode != "any" {
		cleanKw = []string{"LINK"}
	}
	rule.Keywords = cleanKw

	l := m.userLock(uid)
	l.Lock()
	defer l.Unlock()

	path := filepath.Join(dir, "instagram.json")
	cfg := readJSONFile(path, defaultInstagramConfig())

	if rule.ID == "" {
		rule.ID = newID("igr")
		rule.CreatedAt = time.Now().UTC().Format(time.RFC3339)
		cfg.Rules = append([]InstagramRule{rule}, cfg.Rules...)
	} else {
		found := false
		for i := range cfg.Rules {
			if cfg.Rules[i].ID == rule.ID {
				rule.HitCount = cfg.Rules[i].HitCount
				rule.PublicSentCount = cfg.Rules[i].PublicSentCount
				rule.DMSentCount = cfg.Rules[i].DMSentCount
				rule.LastTriggeredAt = cfg.Rules[i].LastTriggeredAt
				if rule.CreatedAt == "" {
					rule.CreatedAt = cfg.Rules[i].CreatedAt
				}
				cfg.Rules[i] = rule
				found = true
				break
			}
		}
		if !found {
			rule.CreatedAt = time.Now().UTC().Format(time.RFC3339)
			cfg.Rules = append([]InstagramRule{rule}, cfg.Rules...)
		}
	}

	cfg.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	return cfg, rule, writeJSONAtomic(path, cfg)
}

func (m *Manager) DeleteInstagramRule(rawUID, ruleID string) (InstagramConfig, error) {
	uid, dir, err := m.userDir(rawUID)
	if err != nil {
		return defaultInstagramConfig(), err
	}
	l := m.userLock(uid)
	l.Lock()
	defer l.Unlock()

	path := filepath.Join(dir, "instagram.json")
	cfg := readJSONFile(path, defaultInstagramConfig())
	filtered := make([]InstagramRule, 0, len(cfg.Rules))
	for _, r := range cfg.Rules {
		if r.ID != ruleID {
			filtered = append(filtered, r)
		}
	}
	cfg.Rules = filtered
	cfg.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	return cfg, writeJSONAtomic(path, cfg)
}

// ---------------- META UNIFIED LOGIN OAUTH ----------------

func signIGState(payload, secret string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte("whape-ig-oauth:" + payload))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

// BuildInstagramAuthURL builds Meta's official Instagram API (Unified Login) OAuth URL
// using the app's Instagram-Login-compatible configuration ID (no Facebook Page required).
func (m *Manager) BuildInstagramAuthURL(rawUID, jwtSecret, appID, configID, redirectURI, graphVersion, returnOrigin string) (string, error) {
	uid := SanitizeUserID(rawUID)
	if uid == "" {
		return "", fmt.Errorf("invalid user id")
	}
	if strings.TrimSpace(appID) == "" {
		return "", fmt.Errorf("META_APP_ID is not configured on the server yet")
	}

	nonce := make([]byte, 8)
	_, _ = rand.Read(nonce)
	exp := time.Now().Add(15 * time.Minute).Unix()
	rawPayload := fmt.Sprintf("%s|%d|%s|%s", uid, exp, hex.EncodeToString(nonce), strings.TrimSpace(returnOrigin))
	encodedPayload := base64.RawURLEncoding.EncodeToString([]byte(rawPayload))
	state := encodedPayload + "." + signIGState(encodedPayload, jwtSecret)

	// Official Meta Instagram API (Unified Login — Instagram Login Compatible)
	params := url.Values{}
	params.Set("client_id", strings.TrimSpace(appID))
	if strings.TrimSpace(configID) != "" {
		params.Set("config_id", strings.TrimSpace(configID))
	} else {
		params.Set("scope", "instagram_basic,instagram_manage_comments,instagram_manage_messages")
	}
	params.Set("display", "popup")
	params.Set("override_default_response_type", "true")
	params.Set("redirect_uri", redirectURI)
	params.Set("response_type", "code")
	params.Set("state", state)
	params.Set("prompt", "login")

	return "https://www.facebook.com/dialog/oauth?" + params.Encode(), nil
}

func VerifyInstagramState(state, jwtSecret string) (string, string, error) {
	parts := strings.SplitN(strings.TrimSpace(state), ".", 2)
	if len(parts) != 2 {
		return "", "", fmt.Errorf("invalid OAuth state")
	}
	expected := signIGState(parts[0], jwtSecret)
	if !hmac.Equal([]byte(expected), []byte(parts[1])) {
		return "", "", fmt.Errorf("OAuth state signature mismatch")
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return "", "", fmt.Errorf("corrupt OAuth state")
	}
	fields := strings.Split(string(raw), "|")
	if len(fields) < 3 {
		return "", "", fmt.Errorf("invalid OAuth state payload")
	}
	exp, err := strconv.ParseInt(fields[1], 10, 64)
	if err != nil || time.Now().Unix() > exp {
		return "", "", fmt.Errorf("Instagram login link expired — please try again")
	}
	uid := SanitizeUserID(fields[0])
	if uid == "" {
		return "", "", fmt.Errorf("invalid user id")
	}
	returnOrigin := ""
	if len(fields) >= 4 {
		returnOrigin = strings.TrimSpace(fields[3])
	}
	return uid, returnOrigin, nil
}

func isInstagramLoginToken(tok string) bool {
	t := strings.TrimSpace(tok)
	return strings.HasPrefix(t, "IG") || strings.HasPrefix(t, "ig")
}

func graphRequest(graphVersion, path, method, accessToken, contentType string, body io.Reader) ([]byte, int, error) {
	if graphVersion == "" {
		graphVersion = "v22.0"
	}
	host := "https://graph.facebook.com"
	ver := graphVersion
	if isInstagramLoginToken(accessToken) {
		host = "https://graph.instagram.com"
		// graph.instagram.com uses v22.0 / v21.0
		if ver == "" {
			ver = "v22.0"
		}
	}
	endpoint := fmt.Sprintf("%s/%s/%s", host, ver, strings.TrimLeft(path, "/"))
	req, err := http.NewRequest(method, endpoint, body)
	if err != nil {
		return nil, 0, err
	}
	if accessToken != "" {
		req.Header.Set("Authorization", "Bearer "+accessToken)
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	client := &http.Client{Timeout: 15 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	return data, resp.StatusCode, nil
}

func parseGraphError(data []byte, status int) string {
	var e struct {
		Error *struct {
			Message string `json:"message"`
			Type    string `json:"type"`
			Code    int    `json:"code"`
		} `json:"error"`
	}
	_ = json.Unmarshal(data, &e)
	if e.Error != nil && e.Error.Message != "" {
		return e.Error.Message
	}
	return fmt.Sprintf("Meta Graph API HTTP %d", status)
}

type discoveredIGAccount struct {
	ID                string
	Username          string
	Name              string
	ProfilePictureURL string
}

// discoverInstagramAccount inspects an access token via Graph API to locate the Instagram Business/Creator ID.
func discoverInstagramAccount(graphVersion, accessToken, explicitIGID string) (*discoveredIGAccount, error) {
	// 0. For Instagram Login tokens (IGAA.../IGQ...), query graph.instagram.com/me FIRST to get exact user_id
	if isInstagramLoginToken(accessToken) {
		req, _ := http.NewRequest("GET", "https://graph.instagram.com/v22.0/me?fields=user_id,id,username,name,profile_picture_url", nil)
		req.Header.Set("Authorization", "Bearer "+accessToken)
		client := &http.Client{Timeout: 12 * time.Second}
		if resp, rErr := client.Do(req); rErr == nil {
			rb, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<18))
			resp.Body.Close()
			if resp.StatusCode < 400 {
				var igMe struct {
					UserID            string `json:"user_id"`
					ID                string `json:"id"`
					Username          string `json:"username"`
					Name              string `json:"name"`
					ProfilePictureURL string `json:"profile_picture_url"`
				}
				if json.Unmarshal(rb, &igMe) == nil && (igMe.UserID != "" || igMe.ID != "") {
					id := igMe.UserID
					if id == "" {
						id = igMe.ID
					}
					return &discoveredIGAccount{
						ID:                id,
						Username:          igMe.Username,
						Name:              igMe.Name,
						ProfilePictureURL: igMe.ProfilePictureURL,
					}, nil
				}
			}
		}
	}

	// 1. If explicit IG ID provided, query it directly
	if strings.TrimSpace(explicitIGID) != "" {
		data, status, err := graphRequest(graphVersion, url.PathEscape(strings.TrimSpace(explicitIGID))+"?fields=id,username,name,profile_picture_url", "GET", accessToken, "", nil)
		if err == nil && status < 400 {
			var acc struct {
				ID                string `json:"id"`
				Username          string `json:"username"`
				Name              string `json:"name"`
				ProfilePictureURL string `json:"profile_picture_url"`
			}
			if json.Unmarshal(data, &acc) == nil && acc.ID != "" {
				return &discoveredIGAccount{
					ID:                acc.ID,
					Username:          acc.Username,
					Name:              acc.Name,
					ProfilePictureURL: acc.ProfilePictureURL,
				}, nil
			}
		}
	}

	// 2. Try /me/accounts (Facebook Login for Business / Linked Page IG Business Account)
	data, status, err := graphRequest(graphVersion, "me/accounts?fields=id,name,instagram_business_account{id,username,name,profile_picture_url}", "GET", accessToken, "", nil)
	if err == nil && status < 400 {
		var pages struct {
			Data []struct {
				InstagramBusinessAccount *struct {
					ID                string `json:"id"`
					Username          string `json:"username"`
					Name              string `json:"name"`
					ProfilePictureURL string `json:"profile_picture_url"`
				} `json:"instagram_business_account"`
			} `json:"data"`
		}
		if json.Unmarshal(data, &pages) == nil {
			for _, p := range pages.Data {
				if p.InstagramBusinessAccount != nil && p.InstagramBusinessAccount.ID != "" {
					ig := p.InstagramBusinessAccount
					return &discoveredIGAccount{
						ID:                ig.ID,
						Username:          ig.Username,
						Name:              ig.Name,
						ProfilePictureURL: ig.ProfilePictureURL,
					}, nil
				}
			}
		}
	}

	// 3. Try Unified Login direct /me/instagram_accounts or /me?fields=id,username,name,profile_picture_url
	data2, status2, err2 := graphRequest(graphVersion, "me?fields=id,username,name,profile_picture_url", "GET", accessToken, "", nil)
	if err2 == nil && status2 < 400 {
		var direct struct {
			ID                string `json:"id"`
			Username          string `json:"username"`
			Name              string `json:"name"`
			ProfilePictureURL string `json:"profile_picture_url"`
		}
		if json.Unmarshal(data2, &direct) == nil && direct.ID != "" && direct.Username != "" {
			return &discoveredIGAccount{
				ID:                direct.ID,
				Username:          direct.Username,
				Name:              direct.Name,
				ProfilePictureURL: direct.ProfilePictureURL,
			}, nil
		}
	}

	// 4. Try graph.instagram.com/me (in case a pure Instagram User token was generated in Meta Dashboard)
	req, _ := http.NewRequest("GET", "https://graph.instagram.com/me?fields=user_id,id,username,name,profile_picture_url", nil)
	req.Header.Set("Authorization", "Bearer "+accessToken)
	client := &http.Client{Timeout: 12 * time.Second}
	if resp, rErr := client.Do(req); rErr == nil {
		rb, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<18))
		resp.Body.Close()
		if resp.StatusCode < 400 {
			var igMe struct {
				UserID            string `json:"user_id"`
				ID                string `json:"id"`
				Username          string `json:"username"`
				Name              string `json:"name"`
				ProfilePictureURL string `json:"profile_picture_url"`
			}
			if json.Unmarshal(rb, &igMe) == nil && (igMe.UserID != "" || igMe.ID != "") {
				id := igMe.UserID
				if id == "" {
					id = igMe.ID
				}
				return &discoveredIGAccount{
					ID:                id,
					Username:          igMe.Username,
					Name:              igMe.Name,
					ProfilePictureURL: igMe.ProfilePictureURL,
				}, nil
			}
		}
	}

	return nil, fmt.Errorf("Could not find an Instagram Business or Creator account for this token. Make sure the account is Professional (Business/Creator), Public, and has instagram_basic permission (or enter the Instagram Account ID manually).")
}

func subscribeIGAccountWebhooks(graphVersion, igID, accessToken string) bool {
	path := fmt.Sprintf("%s/subscribed_apps?subscribed_fields=comments,messages,messaging_postbacks", url.PathEscape(igID))
	_, status, err := graphRequest(graphVersion, path, "POST", accessToken, "", nil)
	return err == nil && status < 400
}

func extractIGIDFromDebugToken(graphVersion, accessToken, appID, appSecret string) string {
	if appID == "" || appSecret == "" || accessToken == "" {
		return ""
	}
	q := url.Values{}
	q.Set("input_token", accessToken)
	q.Set("access_token", appID+"|"+appSecret)
	data, status, err := graphRequest(graphVersion, "debug_token?"+q.Encode(), "GET", "", "", nil)
	if err != nil || status >= 400 {
		return ""
	}
	var dbg struct {
		Data struct {
			GranularScopes []struct {
				Scope     string   `json:"scope"`
				TargetIDs []string `json:"target_ids"`
			} `json:"granular_scopes"`
		} `json:"data"`
	}
	if json.Unmarshal(data, &dbg) != nil {
		return ""
	}
	for _, gs := range dbg.Data.GranularScopes {
		if strings.HasPrefix(gs.Scope, "instagram_") && len(gs.TargetIDs) > 0 && strings.TrimSpace(gs.TargetIDs[0]) != "" {
			return strings.TrimSpace(gs.TargetIDs[0])
		}
	}
	return ""
}

func (m *Manager) ExchangeInstagramCode(rawUID, code, appID, appSecret, redirectURI, graphVersion, jwtSecret string) (InstagramConfig, error) {
	if graphVersion == "" {
		graphVersion = "v27.0"
	}
	cleanCode := strings.TrimSuffix(strings.TrimSpace(code), "#_")
	if cleanCode == "" {
		return defaultInstagramConfig(), fmt.Errorf("missing authorization code")
	}

	// Step 1: Exchange authorization code via Meta Graph API (Unified Login returns SUAT / access_token)
	q := url.Values{}
	q.Set("client_id", strings.TrimSpace(appID))
	q.Set("client_secret", strings.TrimSpace(appSecret))
	q.Set("redirect_uri", redirectURI)
	q.Set("code", cleanCode)

	data, status, err := graphRequest(graphVersion, "oauth/access_token?"+q.Encode(), "GET", "", "", nil)
	if err != nil {
		return defaultInstagramConfig(), fmt.Errorf("Meta token exchange failed: %w", err)
	}
	var tok struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	_ = json.Unmarshal(data, &tok)
	if status >= 400 || tok.AccessToken == "" {
		return defaultInstagramConfig(), fmt.Errorf("Instagram login failed: %s", parseGraphError(data, status))
	}

	accessToken := tok.AccessToken
	expiresIn := tok.ExpiresIn

	// Step 2: Best-effort upgrade to long-lived token if short-lived (SUAT tokens never expire)
	if expiresIn > 0 && expiresIn < 86400*7 {
		llq := url.Values{}
		llq.Set("grant_type", "fb_exchange_token")
		llq.Set("client_id", strings.TrimSpace(appID))
		llq.Set("client_secret", strings.TrimSpace(appSecret))
		llq.Set("fb_exchange_token", accessToken)
		if llData, llStatus, llErr := graphRequest(graphVersion, "oauth/access_token?"+llq.Encode(), "GET", "", "", nil); llErr == nil && llStatus < 400 {
			var llTok struct {
				AccessToken string `json:"access_token"`
				ExpiresIn   int    `json:"expires_in"`
			}
			if json.Unmarshal(llData, &llTok) == nil && llTok.AccessToken != "" {
				accessToken = llTok.AccessToken
				if llTok.ExpiresIn > 0 {
					expiresIn = llTok.ExpiresIn
				}
			}
		}
	}

	// Step 3: Extract the exact authorized Instagram Account ID from debug_token granular_scopes (works even with NO Facebook Page!)
	explicitIGID := extractIGIDFromDebugToken(graphVersion, accessToken, appID, appSecret)

	return m.ConnectInstagramWithToken(rawUID, accessToken, explicitIGID, expiresIn, graphVersion, jwtSecret)
}

func (m *Manager) ConnectInstagramWithToken(rawUID, accessToken, explicitIGID string, expiresIn int, graphVersion, jwtSecret string) (InstagramConfig, error) {
	accessToken = strings.TrimSpace(accessToken)
	if accessToken == "" {
		return defaultInstagramConfig(), fmt.Errorf("Instagram access token is required")
	}

	acc, err := discoverInstagramAccount(graphVersion, accessToken, explicitIGID)
	if err != nil {
		return defaultInstagramConfig(), err
	}

	subscribed := subscribeIGAccountWebhooks(graphVersion, acc.ID, accessToken)

	encToken, err := encryptIGToken(accessToken, jwtSecret)
	if err != nil {
		return defaultInstagramConfig(), fmt.Errorf("failed to encrypt token: %w", err)
	}

	uid, dir, err := m.userDir(rawUID)
	if err != nil {
		return defaultInstagramConfig(), err
	}
	l := m.userLock(uid)
	l.Lock()
	defer l.Unlock()

	path := filepath.Join(dir, "instagram.json")
	cfg := readJSONFile(path, defaultInstagramConfig())
	if cfg.IGAccountID != "" && cfg.IGAccountID != acc.ID {
		m.removeIGIndex(cfg.IGAccountID)
	}
	cfg.Connected = true
	cfg.IGAccountID = acc.ID
	cfg.Username = acc.Username
	cfg.AccountName = acc.Name
	cfg.ProfilePictureURL = safeHTTPURL(acc.ProfilePictureURL)
	cfg.WebhookSubscribed = subscribed
	cfg.ConnectedAt = time.Now().UTC().Format(time.RFC3339)
	if expiresIn > 0 {
		cfg.TokenExpiresAt = time.Now().UTC().Add(time.Duration(expiresIn) * time.Second).Format(time.RFC3339)
	} else {
		cfg.TokenExpiresAt = ""
	}
	cfg.EncryptedToken = encToken
	if len(cfg.Rules) == 0 {
		// Starter Comment-to-DM rule ready for immediate demo & Meta App Review
		cfg.Rules = []InstagramRule{
			{
				ID:               newID("igr"),
				Name:             "Reel Keyword Link Drop",
				TriggerType:      "comment",
				MediaID:          "all",
				MediaLabel:       "All Posts & Reels",
				Keywords:         []string{"LINK", "PRICE", "DETAILS"},
				MatchMode:        "contains",
				SendPublicReply:  true,
				PublicReplyText:  "Thanks! Just sent you the details in DM 👇",
				SendPrivateReply: true,
				PrivateReplyText: "Hi! Here are the details you asked for on our post:",
				Enabled:          true,
				CreatedAt:        time.Now().UTC().Format(time.RFC3339),
			},
		}
	}
	cfg.UpdatedAt = time.Now().UTC().Format(time.RFC3339)

	if err := writeJSONAtomic(path, cfg); err != nil {
		return defaultInstagramConfig(), err
	}
	m.setIGIndex(acc.ID, uid)
	return cfg, nil
}

func (m *Manager) DisconnectInstagram(rawUID string, deleteAllData bool, graphVersion, jwtSecret string) (InstagramConfig, error) {
	uid, dir, err := m.userDir(rawUID)
	if err != nil {
		return defaultInstagramConfig(), err
	}
	l := m.userLock(uid)
	l.Lock()
	defer l.Unlock()

	path := filepath.Join(dir, "instagram.json")
	cfg := readJSONFile(path, defaultInstagramConfig())

	oldIGID := cfg.IGAccountID
	oldEnc := cfg.EncryptedToken
	if oldIGID != "" {
		m.removeIGIndex(oldIGID)
		if tok, dErr := decryptIGToken(oldEnc, jwtSecret); dErr == nil && tok != "" {
			go func(igID, accessTok string) {
				_, _, _ = graphRequest(graphVersion, url.PathEscape(igID)+"/subscribed_apps", "DELETE", accessTok, "", nil)
			}(oldIGID, tok)
		}
	}

	if deleteAllData {
		cfg = defaultInstagramConfig()
	} else {
		cfg.Connected = false
		cfg.IGAccountID = ""
		cfg.Username = ""
		cfg.AccountName = ""
		cfg.ProfilePictureURL = ""
		cfg.WebhookSubscribed = false
		cfg.EncryptedToken = ""
		cfg.TokenExpiresAt = ""
		cfg.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	}

	return cfg, writeJSONAtomic(path, cfg)
}

// ---------------- FETCH USER MEDIA (Posts & Reels Picker) ----------------

func (m *Manager) FetchInstagramMedia(rawUID, graphVersion, jwtSecret string) ([]InstagramMediaItem, error) {
	cfg, err := m.GetInstagram(rawUID)
	if err != nil || !cfg.Connected || cfg.IGAccountID == "" {
		return nil, fmt.Errorf("Instagram account not connected")
	}
	tok, err := decryptIGToken(cfg.EncryptedToken, jwtSecret)
	if err != nil {
		return nil, err
	}
	path := fmt.Sprintf("%s/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp&limit=24", url.PathEscape(cfg.IGAccountID))
	data, status, err := graphRequest(graphVersion, path, "GET", tok, "", nil)
	if err != nil {
		return nil, err
	}
	if status >= 400 {
		return nil, fmt.Errorf("%s", parseGraphError(data, status))
	}
	var res struct {
		Data []struct {
			ID           string `json:"id"`
			Caption      string `json:"caption"`
			MediaType    string `json:"media_type"`
			MediaURL     string `json:"media_url"`
			ThumbnailURL string `json:"thumbnail_url"`
			Permalink    string `json:"permalink"`
			Timestamp    string `json:"timestamp"`
		} `json:"data"`
	}
	if err := json.Unmarshal(data, &res); err != nil {
		return nil, err
	}
	items := make([]InstagramMediaItem, 0, len(res.Data))
	for _, it := range res.Data {
		items = append(items, InstagramMediaItem{
			ID:           it.ID,
			Caption:      clipText(it.Caption, 140),
			MediaType:    it.MediaType,
			MediaURL:     safeHTTPURL(it.MediaURL),
			ThumbnailURL: safeHTTPURL(it.ThumbnailURL),
			Permalink:    safeHTTPURL(it.Permalink),
			Timestamp:    it.Timestamp,
		})
	}
	return items, nil
}

// ---------------- META WEBHOOK VERIFICATION & ENGINE ----------------

func VerifyMetaSignature(rawBody []byte, header, appSecret string) bool {
	if strings.TrimSpace(appSecret) == "" || !strings.HasPrefix(header, "sha256=") {
		return false
	}
	mac := hmac.New(sha256.New, []byte(appSecret))
	_, _ = mac.Write(rawBody)
	expected := "sha256=" + hex.EncodeToString(mac.Sum(nil))
	return hmac.Equal([]byte(expected), []byte(header))
}

type igWebhookComment struct {
	AccountID string
	CommentID string
	Text      string
	FromID    string
	Username  string
	MediaID   string
	ParentID  string
}

type igWebhookDM struct {
	AccountID string
	MessageID string
	SenderID  string
	Text      string
}

func extractInstagramEvents(raw []byte) ([]igWebhookComment, []igWebhookDM) {
	var payload struct {
		Entry []struct {
			ID      string `json:"id"`
			Field   string `json:"field"`
			Value   json.RawMessage `json:"value"`
			Changes []struct {
				Field string          `json:"field"`
				Value json.RawMessage `json:"value"`
			} `json:"changes"`
			Messaging []struct {
				Sender struct {
					ID string `json:"id"`
				} `json:"sender"`
				Recipient struct {
					ID string `json:"id"`
				} `json:"recipient"`
				Message *struct {
					MID    string `json:"mid"`
					Text   string `json:"text"`
					IsEcho bool   `json:"is_echo"`
				} `json:"message"`
				Postback *struct {
					MID     string `json:"mid"`
					Title   string `json:"title"`
					Payload string `json:"payload"`
				} `json:"postback"`
			} `json:"messaging"`
		} `json:"entry"`
	}
	if err := json.Unmarshal(raw, &payload); err != nil {
		return nil, nil
	}

	var comments []igWebhookComment
	var dms []igWebhookDM

	for _, entry := range payload.Entry {
		// Accept both Meta webhook envelope shapes (entry.changes or direct entry.field)
		changes := entry.Changes
		if len(changes) == 0 && entry.Field != "" {
			changes = append(changes, struct {
				Field string          `json:"field"`
				Value json.RawMessage `json:"value"`
			}{Field: entry.Field, Value: entry.Value})
		}

		for _, ch := range changes {
			if ch.Field == "comments" || ch.Field == "live_comments" {
				var v struct {
					ID        string `json:"id"`
					CommentID string `json:"comment_id"`
					Text      string `json:"text"`
					ParentID  string `json:"parent_id"`
					From      *struct {
						ID       string `json:"id"`
						Username string `json:"username"`
					} `json:"from"`
					Media *struct {
						ID string `json:"id"`
					} `json:"media"`
				}
				if json.Unmarshal(ch.Value, &v) == nil {
					cid := v.ID
					if cid == "" {
						cid = v.CommentID
					}
					c := igWebhookComment{
						AccountID: entry.ID,
						CommentID: cid,
						Text:      v.Text,
						ParentID:  v.ParentID,
					}
					if v.From != nil {
						c.FromID = v.From.ID
						c.Username = v.From.Username
					}
					if v.Media != nil {
						c.MediaID = v.Media.ID
					}
					if c.CommentID != "" {
						comments = append(comments, c)
					}
				}
			}
		}

		for _, msg := range entry.Messaging {
			if msg.Message != nil && !msg.Message.IsEcho && strings.TrimSpace(msg.Message.Text) != "" {
				dms = append(dms, igWebhookDM{
					AccountID: entry.ID,
					MessageID: msg.Message.MID,
					SenderID:  msg.Sender.ID,
					Text:      msg.Message.Text,
				})
			} else if msg.Postback != nil && (msg.Postback.Payload != "" || msg.Postback.Title != "") {
				txt := msg.Postback.Title
				if txt == "" {
					txt = msg.Postback.Payload
				}
				dms = append(dms, igWebhookDM{
					AccountID: entry.ID,
					MessageID: msg.Postback.MID,
					SenderID:  msg.Sender.ID,
					Text:      txt,
				})
			}
		}
	}

	return comments, dms
}

func matchesIGRule(rule InstagramRule, text, mediaID string) bool {
	if !rule.Enabled {
		return false
	}
	if rule.TriggerType == "comment" && rule.MediaID != "" && !strings.EqualFold(rule.MediaID, "all") && mediaID != "" && rule.MediaID != mediaID {
		return false
	}
	if rule.MatchMode == "any" {
		return true
	}
	lowerText := strings.ToLower(strings.TrimSpace(text))
	for _, kw := range rule.Keywords {
		k := strings.ToLower(strings.TrimSpace(kw))
		if k == "" {
			continue
		}
		if k == "*" {
			return true
		}
		if rule.MatchMode == "exact" {
			if lowerText == k {
				return true
			}
		} else {
			if strings.Contains(lowerText, k) {
				return true
			}
		}
	}
	return false
}

func sendIGPublicReply(graphVersion, commentID, message, accessToken string) error {
	form := url.Values{}
	form.Set("message", message)
	data, status, err := graphRequest(graphVersion, url.PathEscape(commentID)+"/replies", "POST", accessToken, "application/x-www-form-urlencoded", strings.NewReader(form.Encode()))
	if err != nil {
		return err
	}
	if status >= 400 {
		return fmt.Errorf("%s", parseGraphError(data, status))
	}
	return nil
}

func sendIGPrivateCommentReply(graphVersion, igID, commentID, text, accessToken string) error {
	payload, _ := json.Marshal(map[string]any{
		"recipient": map[string]any{"comment_id": commentID},
		"message":   map[string]any{"text": text},
	})
	data, status, err := graphRequest(graphVersion, url.PathEscape(igID)+"/messages", "POST", accessToken, "application/json", bytes.NewReader(payload))
	if err != nil {
		return err
	}
	if status >= 400 {
		return fmt.Errorf("%s", parseGraphError(data, status))
	}
	return nil
}

func sendIGDirectReply(graphVersion, igID, recipientID, text, accessToken string) error {
	payload, _ := json.Marshal(map[string]any{
		"recipient": map[string]any{"id": recipientID},
		"message":   map[string]any{"text": text},
	})
	data, status, err := graphRequest(graphVersion, url.PathEscape(igID)+"/messages", "POST", accessToken, "application/json", bytes.NewReader(payload))
	if err != nil {
		return err
	}
	if status >= 400 {
		return fmt.Errorf("%s", parseGraphError(data, status))
	}
	return nil
}

func (m *Manager) ProcessInstagramWebhook(rawBody []byte, graphVersion, jwtSecret string) {
	comments, dms := extractInstagramEvents(rawBody)

	for _, c := range comments {
		uid := m.lookupUIDByIG(c.AccountID)
		if uid == "" {
			continue
		}
		m.handleIGComment(uid, c, graphVersion, jwtSecret)
	}

	for _, dm := range dms {
		uid := m.lookupUIDByIG(dm.AccountID)
		if uid == "" {
			continue
		}
		m.handleIGDM(uid, dm, graphVersion, jwtSecret)
	}
}

func (m *Manager) handleIGComment(uid string, c igWebhookComment, graphVersion, jwtSecret string) {
	// Skip replies to comments (top-level comments only)
	if c.ParentID != "" {
		return
	}

	_, dir, err := m.userDir(uid)
	if err != nil {
		return
	}
	l := m.userLock(uid)
	l.Lock()

	path := filepath.Join(dir, "instagram.json")
	cfg := readJSONFile(path, defaultInstagramConfig())
	if !cfg.Connected || cfg.IGAccountID == "" {
		l.Unlock()
		return
	}
	// Loop guard: never reply to our own account
	if c.FromID == cfg.IGAccountID || (c.Username != "" && strings.EqualFold(c.Username, cfg.Username)) {
		l.Unlock()
		return
	}
	if cfg.HandledIDs == nil {
		cfg.HandledIDs = map[string]string{}
	}
	if _, already := cfg.HandledIDs[c.CommentID]; already {
		l.Unlock()
		return
	}

	// Find first matching comment rule
	matchedIdx := -1
	for i, r := range cfg.Rules {
		if r.TriggerType == "comment" && matchesIGRule(r, c.Text, c.MediaID) {
			matchedIdx = i
			break
		}
	}
	if matchedIdx == -1 {
		l.Unlock()
		return
	}

	rule := cfg.Rules[matchedIdx]
	tok, decErr := decryptIGToken(cfg.EncryptedToken, jwtSecret)
	if decErr != nil || tok == "" {
		l.Unlock()
		return
	}

	// Mark handled BEFORE calling Meta APIs so webhook retries never double-reply
	cfg.HandledIDs[c.CommentID] = time.Now().UTC().Format(time.RFC3339)
	if len(cfg.HandledIDs) > 2000 {
		// Trim older half
		kept := map[string]string{}
		n := 0
		for k, v := range cfg.HandledIDs {
			if n < 1000 {
				kept[k] = v
				n++
			}
		}
		kept[c.CommentID] = time.Now().UTC().Format(time.RFC3339)
		cfg.HandledIDs = kept
	}
	_ = writeJSONAtomic(path, cfg)
	igID := cfg.IGAccountID
	l.Unlock()

	var pubOK, dmOK bool
	var errs []string

	// 1. Private Reply (Comment-to-DM)
	if rule.SendPrivateReply && strings.TrimSpace(rule.PrivateReplyText) != "" {
		dmBody := strings.TrimSpace(rule.PrivateReplyText)
		if rule.ReplyLink != "" && !strings.Contains(dmBody, rule.ReplyLink) {
			dmBody += "\n\n" + rule.ReplyLink
		}
		if dmErr := sendIGPrivateCommentReply(graphVersion, igID, c.CommentID, dmBody, tok); dmErr != nil {
			errs = append(errs, "DM: "+dmErr.Error())
			log.Printf("[IG %s] Private reply failed on %s: %v", uid, c.CommentID, dmErr)
		} else {
			dmOK = true
		}
	}

	// 2. Public Reply under comment
	if rule.SendPublicReply && strings.TrimSpace(rule.PublicReplyText) != "" {
		if pubErr := sendIGPublicReply(graphVersion, c.CommentID, strings.TrimSpace(rule.PublicReplyText), tok); pubErr != nil {
			errs = append(errs, "Public: "+pubErr.Error())
			log.Printf("[IG %s] Public reply failed on %s: %v", uid, c.CommentID, pubErr)
		} else {
			pubOK = true
		}
	}

	// Save stats & activity log
	l.Lock()
	defer l.Unlock()
	cfg = readJSONFile(path, defaultInstagramConfig())
	now := time.Now().UTC().Format(time.RFC3339)
	for i := range cfg.Rules {
		if cfg.Rules[i].ID == rule.ID {
			cfg.Rules[i].HitCount++
			if pubOK {
				cfg.Rules[i].PublicSentCount++
			}
			if dmOK {
				cfg.Rules[i].DMSentCount++
			}
			cfg.Rules[i].LastTriggeredAt = now
			break
		}
	}
	if pubOK {
		cfg.TotalPublicSent++
	}
	if dmOK {
		cfg.TotalDMSent++
	}
	entry := InstagramLog{
		ID:            newID("igl"),
		EventType:     "comment",
		Username:      c.Username,
		Text:          clipText(c.Text, 160),
		RuleName:      rule.Name,
		PublicReplied: pubOK,
		DMReplied:     dmOK,
		Error:         clipText(strings.Join(errs, " | "), 220),
		Timestamp:     now,
	}
	cfg.Logs = append([]InstagramLog{entry}, cfg.Logs...)
	if len(cfg.Logs) > 100 {
		cfg.Logs = cfg.Logs[:100]
	}
	cfg.UpdatedAt = now
	_ = writeJSONAtomic(path, cfg)
}

func (m *Manager) handleIGDM(uid string, dm igWebhookDM, graphVersion, jwtSecret string) {
	_, dir, err := m.userDir(uid)
	if err != nil {
		return
	}
	l := m.userLock(uid)
	l.Lock()

	path := filepath.Join(dir, "instagram.json")
	cfg := readJSONFile(path, defaultInstagramConfig())
	if !cfg.Connected || cfg.IGAccountID == "" || dm.SenderID == cfg.IGAccountID {
		l.Unlock()
		return
	}
	if cfg.HandledIDs == nil {
		cfg.HandledIDs = map[string]string{}
	}
	if dm.MessageID != "" {
		if _, already := cfg.HandledIDs[dm.MessageID]; already {
			l.Unlock()
			return
		}
	}

	matchedIdx := -1
	for i, r := range cfg.Rules {
		if r.TriggerType == "dm" && matchesIGRule(r, dm.Text, "") {
			matchedIdx = i
			break
		}
	}
	if matchedIdx == -1 {
		l.Unlock()
		return
	}

	rule := cfg.Rules[matchedIdx]
	tok, decErr := decryptIGToken(cfg.EncryptedToken, jwtSecret)
	if decErr != nil || tok == "" {
		l.Unlock()
		return
	}
	if dm.MessageID != "" {
		cfg.HandledIDs[dm.MessageID] = time.Now().UTC().Format(time.RFC3339)
		_ = writeJSONAtomic(path, cfg)
	}
	igID := cfg.IGAccountID
	l.Unlock()

	replyText := strings.TrimSpace(rule.PrivateReplyText)
	if replyText == "" {
		return
	}
	if rule.ReplyLink != "" && !strings.Contains(replyText, rule.ReplyLink) {
		replyText += "\n\n" + rule.ReplyLink
	}

	dmOK := false
	errMsg := ""
	if sErr := sendIGDirectReply(graphVersion, igID, dm.SenderID, replyText, tok); sErr != nil {
		errMsg = sErr.Error()
	} else {
		dmOK = true
	}

	l.Lock()
	defer l.Unlock()
	cfg = readJSONFile(path, defaultInstagramConfig())
	now := time.Now().UTC().Format(time.RFC3339)
	for i := range cfg.Rules {
		if cfg.Rules[i].ID == rule.ID {
			cfg.Rules[i].HitCount++
			if dmOK {
				cfg.Rules[i].DMSentCount++
			}
			cfg.Rules[i].LastTriggeredAt = now
			break
		}
	}
	if dmOK {
		cfg.TotalDMSent++
	}
	entry := InstagramLog{
		ID:        newID("igl"),
		EventType: "dm",
		Username:  dm.SenderID,
		Text:      clipText(dm.Text, 160),
		RuleName:  rule.Name,
		DMReplied: dmOK,
		Error:     clipText(errMsg, 220),
		Timestamp: now,
	}
	cfg.Logs = append([]InstagramLog{entry}, cfg.Logs...)
	if len(cfg.Logs) > 100 {
		cfg.Logs = cfg.Logs[:100]
	}
	cfg.UpdatedAt = now
	_ = writeJSONAtomic(path, cfg)
}
