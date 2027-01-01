package handler

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/pkg/timezone"
	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
)

const minWrappedYear = 2024

// Wrapped returns the authenticated user's site-only annual usage summary.
// GET /api/v1/usage/wrapped?year=2026&timezone=Asia/Shanghai
func (h *UsageHandler) Wrapped(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	subject, ok := middleware2.GetAuthSubjectFromContext(c)
	if !ok || subject.UserID <= 0 {
		response.Unauthorized(c, "User not authenticated")
		return
	}

	// A subsite account may use the main API for other purposes. Require both
	// the current account and the resolved request domain before cache lookup.
	if !wrappedMainSite(c, subject) {
		middleware2.AbortWithError(c, http.StatusForbidden, "SITE_ACCESS_DENIED", "Annual usage is available only on the main site")
		return
	}

	rawTZ := strings.TrimSpace(c.Query("timezone"))
	if rawTZ == "" {
		rawTZ = strings.TrimSpace(c.Query("tz"))
	}
	loc, tzName, ok := resolveWrappedTimezone(rawTZ)
	if !ok {
		response.BadRequest(c, "Invalid timezone")
		return
	}

	nowLocal := time.Now().In(loc)
	maxYear := nowLocal.Year()
	defaultYear := maxYear
	if nowLocal.Month() == time.January && maxYear > minWrappedYear {
		defaultYear = maxYear - 1
	}

	year := defaultYear
	if rawYear := strings.TrimSpace(c.Query("year")); rawYear != "" {
		parsedYear, err := strconv.Atoi(rawYear)
		if err != nil || parsedYear < minWrappedYear || parsedYear > maxYear {
			response.BadRequest(c, "Invalid year")
			return
		}
		year = parsedYear
	}

	startTime := time.Date(year, time.January, 1, 0, 0, 0, 0, loc).UTC()
	endTime := time.Date(year+1, time.January, 1, 0, 0, 0, 0, loc).UTC()
	bypass := shouldBypassUsageCache(c)

	load := func(loadCtx context.Context) (*usagestats.UserAnnualWrapped, error) {
		return h.usageService.GetUserAnnualWrapped(loadCtx, subject.UserID, year, startTime, endTime, tzName)
	}

	var (
		wrapped *usagestats.UserAnnualWrapped
		hit     bool
		err     error
	)
	if bypass || h.statsCache == nil {
		wrapped, err = load(c.Request.Context())
	} else {
		wrapped, hit, err = h.statsCache.GetOrLoadWrapped(c.Request.Context(), subject.UserID, year, tzName, startTime, endTime, load)
	}
	if c.Request.Context().Err() == context.Canceled {
		c.AbortWithStatus(httputil.StatusClientClosedRequest)
		return
	}
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	setUsageCacheHeader(c, bypass, hit)
	response.Success(c, wrapped)
}

func resolveWrappedTimezone(raw string) (*time.Location, string, bool) {
	if raw == "" {
		ctx := timezone.WithUserDay(context.Background(), "")
		return timezone.UserLocation(ctx), timezone.UserTimezone(ctx), true
	}
	if strings.EqualFold(raw, "local") || strings.HasPrefix(raw, "right/") || strings.HasPrefix(raw, "posix/") {
		return nil, "", false
	}
	loc, err := time.LoadLocation(raw)
	if err != nil {
		return nil, "", false
	}
	ctx := timezone.WithUserDay(context.Background(), raw)
	return loc, timezone.UserTimezone(ctx), true
}
