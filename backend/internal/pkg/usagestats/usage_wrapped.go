package usagestats

import (
	"slices"
	"time"
)

// UserAnnualWrapped represents one authenticated user's site-only annual summary.
type UserAnnualWrapped struct {
	Scope       string                   `json:"scope"`
	Year        int                      `json:"year"`
	Timezone    string                   `json:"timezone"`
	GeneratedAt time.Time                `json:"generated_at"`
	Summary     UserAnnualWrappedSummary `json:"summary"`
	Monthly     []UserAnnualWrappedMonth `json:"monthly"`
	TopModels   []UserAnnualWrappedModel `json:"top_models"`
}

type UserAnnualWrappedSummary struct {
	TotalTokens         int64   `json:"total_tokens"`
	InputTokens         int64   `json:"input_tokens"`
	CacheReadTokens     int64   `json:"cache_read_tokens"`
	CacheCreationTokens int64   `json:"cache_creation_tokens"`
	OutputTokens        int64   `json:"output_tokens"`
	CacheHitRate        float64 `json:"cache_hit_rate"`
	Requests            int64   `json:"requests"`
	ActiveDays          int     `json:"active_days"`
	LongestStreak       int     `json:"longest_streak"`
	TotalCost           float64 `json:"total_cost"`
	ActualCost          float64 `json:"actual_cost"` // Recorded usage cost, including plans and team charges.
	// Personal debit receipts and plan usage do not partition ActualCost:
	// historical, team and unsettled rows can lack personal debit evidence.
	WalletDebit      float64 `json:"wallet_debit"`
	SubscriptionCost float64 `json:"subscription_cost"`
	ImageCount       int64   `json:"image_count"`
	VideoCount       int64   `json:"video_count"`
	FirstRequestAt   *string `json:"first_request_at"`
	PeakDay          *string `json:"peak_day"`
	PeakDayTokens    int64   `json:"peak_day_tokens"`
	PeakMonth        int     `json:"peak_month"`
}

type UserAnnualWrappedMonth struct {
	Month      int     `json:"month"`
	Tokens     int64   `json:"tokens"`
	Requests   int64   `json:"requests"`
	TotalCost  float64 `json:"total_cost"`
	ActualCost float64 `json:"actual_cost"`
	TopModel   string  `json:"top_model"`
}

type UserAnnualWrappedModel struct {
	Model      string  `json:"model"`
	Tokens     int64   `json:"tokens"`
	Share      float64 `json:"share"`
	Requests   int64   `json:"requests"`
	TotalCost  float64 `json:"total_cost"`
	ActualCost float64 `json:"actual_cost"`
}

func (w *UserAnnualWrapped) Clone() *UserAnnualWrapped {
	if w == nil {
		return nil
	}
	out := *w
	if w.Summary.FirstRequestAt != nil {
		v := *w.Summary.FirstRequestAt
		out.Summary.FirstRequestAt = &v
	}
	if w.Summary.PeakDay != nil {
		v := *w.Summary.PeakDay
		out.Summary.PeakDay = &v
	}
	out.Monthly = slices.Clone(w.Monthly)
	out.TopModels = slices.Clone(w.TopModels)
	return &out
}
