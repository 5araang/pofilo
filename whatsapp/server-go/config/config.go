package config

import (
	"crypto/rand"
	"encoding/hex"
	"log"
	"os"
	"strconv"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	Port                   string
	NodeEnv                string
	AdminSecret            string
	WorkerSecret           string
	JwtSecret              string
	SupabaseURL            string
	SupabaseKey            string
	ResendAPIKey           string
	ResendFrom             string
	RazorpayKeyID          string
	RazorpayKeySecret      string
	MerchantUPIID          string
	MerchantName           string
	BasicPriceINR          float64
	ProPriceINR            float64
	AIDefaultProvider      string
	AIPricePerReply        float64
	GroqAPIKeys            []string
	GeminiAPIKeys          []string
	OpenAIAPIKeys          []string
	DeepSeekAPIKeys        []string
	OpenRouterAPIKeys      []string
	OpenRouterModels       []string
	GoogleClientID         string
	GoogleClientSecret     string
	GoogleRedirectURI      string
	FrontendURL            string
	MetaAppID              string
	MetaAppSecret          string
	InstagramAppID         string
	InstagramAppSecret     string
	MetaConfigID           string
	MetaWebhookVerifyToken string
	MetaGraphVersion       string
	MetaRedirectURI        string
}

func parseKeyList(multiEnv, singleEnv string) []string {
	seen := make(map[string]bool)
	var out []string
	addRaw := func(raw string) {
		for _, part := range strings.FieldsFunc(raw, func(r rune) bool {
			return r == ',' || r == '\n' || r == ';' || r == ' '
		}) {
			k := strings.TrimSpace(part)
			if k != "" && !seen[k] {
				seen[k] = true
				out = append(out, k)
			}
		}
	}
	addRaw(os.Getenv(multiEnv))
	addRaw(os.Getenv(singleEnv))
	// Also support numbered env vars e.g. OPENROUTER_API_KEY_1 .. OPENROUTER_API_KEY_50
	if singleEnv != "" {
		for i := 1; i <= 50; i++ {
			if v := os.Getenv(singleEnv + "_" + strconv.Itoa(i)); v != "" {
				addRaw(v)
			}
		}
	}
	return out
}

func Load() *Config {
	_ = godotenv.Overload(".env")
	if exe, err := os.Executable(); err == nil {
		_ = godotenv.Overload(strings.TrimSuffix(exe, "whape-go") + ".env")
	}

	jwtSecret := strings.TrimSpace(os.Getenv("JWT_SECRET"))
	if jwtSecret == "" {
		b := make([]byte, 32)
		_, _ = rand.Read(b)
		jwtSecret = hex.EncodeToString(b)
		log.Println("[CONFIG] WARNING: JWT_SECRET not set in .env — using ephemeral random secret")
	}

	adminSecret := strings.TrimSpace(os.Getenv("ADMIN_SECRET"))
	workerSecret := strings.TrimSpace(os.Getenv("WORKER_SECRET"))
	if workerSecret == "" {
		workerSecret = adminSecret
	}

	aiPrice, err := strconv.ParseFloat(getEnv("AI_PRICE_PER_REPLY_INR", "0.10"), 64)
	if err != nil || aiPrice < 0 {
		aiPrice = 0.10
	}

	return &Config{
		Port:                   getEnv("PORT", "3100"),
		NodeEnv:                getEnv("NODE_ENV", "production"),
		AdminSecret:            adminSecret,
		WorkerSecret:           workerSecret,
		JwtSecret:              jwtSecret,
		SupabaseURL:            strings.TrimRight(os.Getenv("SUPABASE_URL"), "/"),
		SupabaseKey:            strings.TrimSpace(os.Getenv("SUPABASE_SERVICE_ROLE_KEY")),
		ResendAPIKey:           strings.TrimSpace(os.Getenv("RESEND_API_KEY")),
		ResendFrom:             getEnv("RESEND_FROM_EMAIL", "Whape <otp@qrwalla.in>"),
		RazorpayKeyID:          strings.TrimSpace(os.Getenv("RAZORPAY_KEY_ID")),
		RazorpayKeySecret:      strings.TrimSpace(os.Getenv("RAZORPAY_KEY_SECRET")),
		MerchantUPIID:          getEnv("MERCHANT_UPI_ID", "7034624263@ptsbi"),
		MerchantName:           getEnv("MERCHANT_NAME", "Whape"),
		BasicPriceINR:          99,
		ProPriceINR:            299,
		AIDefaultProvider:      strings.ToLower(getEnv("AI_DEFAULT_PROVIDER", "openrouter")),
		AIPricePerReply:        aiPrice,
		GroqAPIKeys:            parseKeyList("GROQ_API_KEYS", "GROQ_API_KEY"),
		GeminiAPIKeys:          parseKeyList("GEMINI_API_KEYS", "GEMINI_API_KEY"),
		OpenAIAPIKeys:          parseKeyList("OPENAI_API_KEYS", "OPENAI_API_KEY"),
		DeepSeekAPIKeys:        parseKeyList("DEEPSEEK_API_KEYS", "DEEPSEEK_API_KEY"),
		OpenRouterAPIKeys:      parseKeyList("OPENROUTER_API_KEYS", "OPENROUTER_API_KEY"),
		OpenRouterModels:       parseKeyList("OPENROUTER_MODELS", "OPENROUTER_MODEL"),
		GoogleClientID:         firstNonEmptyEnv("GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_CLIENT_ID"),
		GoogleClientSecret:     firstNonEmptyEnv("GOOGLE_OAUTH_CLIENT_SECRET", "GOOGLE_CLIENT_SECRET"),
		GoogleRedirectURI:      getEnv("GOOGLE_OAUTH_REDIRECT_URI", "https://wapi.5araang.in/api/workspace/connectors/google/callback"),
		FrontendURL:            strings.TrimRight(getEnv("FRONTEND_URL", "https://whape.5araang.in"), "/"),
		MetaAppID:              firstNonEmptyEnv("META_APP_ID", "INSTAGRAM_APP_ID"),
		MetaAppSecret:          firstNonEmptyEnv("META_APP_SECRET", "INSTAGRAM_APP_SECRET"),
		InstagramAppID:         firstNonEmptyEnv("INSTAGRAM_APP_ID", "META_APP_ID"),
		InstagramAppSecret:     firstNonEmptyEnv("INSTAGRAM_APP_SECRET", "META_APP_SECRET"),
		MetaConfigID:           firstNonEmptyEnv("META_LOGIN_CONFIG_ID", "META_CONFIG_ID"),
		MetaWebhookVerifyToken: firstNonEmptyEnv("META_WEBHOOK_VERIFY_TOKEN", "WEBHOOK_VERIFY_TOKEN"),
		MetaGraphVersion:       getEnv("META_GRAPH_VERSION", "v27.0"),
		MetaRedirectURI:        getEnv("META_REDIRECT_URI", "https://wapi.5araang.in/api/workspace/instagram/callback"),
	}
}

func firstNonEmptyEnv(keys ...string) string {
	for _, k := range keys {
		if v := strings.TrimSpace(os.Getenv(k)); v != "" {
			return v
		}
	}
	return ""
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}
