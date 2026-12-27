package service

import (
	"context"
	"encoding/csv"
	"io"
	"strconv"
	"strings"
	"time"
)

// RedeemCodeFilter describes the admin list without its pagination.
type RedeemCodeFilter struct {
	CodeType, Status, Search string
	SortBy, SortOrder        string
}

// RedeemCodeExportReader visits one ordered snapshot. Only the visible user's
// email is needed, so readers need not hydrate user or group objects.
type RedeemCodeExportReader interface {
	WalkRedeemCodes(ctx context.Context, filter RedeemCodeFilter, asOf time.Time, visit func(code RedeemCode, email string) error) error
}

func (s *RedeemService) ExportCSV(ctx context.Context, filter RedeemCodeFilter, dst io.Writer) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	reader, ok := s.redeemRepo.(RedeemCodeExportReader)
	if !ok {
		return ErrServiceUnavailable
	}
	w := csv.NewWriter(dst)
	if err := w.Write([]string{"id", "code", "type", "value", "status", "used_by", "used_by_email", "used_at", "expires_at", "created_at"}); err != nil {
		return err
	}
	asOf := time.Now()
	err := reader.WalkRedeemCodes(ctx, filter, asOf, func(code RedeemCode, email string) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		if code.IsExpiredAt(asOf) {
			code.Status = StatusExpired
		}
		var usedBy string
		if code.UsedBy != nil {
			usedBy = strconv.FormatInt(*code.UsedBy, 10)
		}
		return w.Write([]string{
			strconv.FormatInt(code.ID, 10), code.Code, code.Type, redeemCSVValue(code.Value),
			code.Status, usedBy, email, redeemCSVTime(code.UsedAt), redeemCSVTime(code.ExpiresAt), code.CreatedAt.Format(time.DateTime),
		})
	})
	if err != nil {
		return err
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	w.Flush()
	return w.Error()
}

// Keep the CSV's two decimal places for whole cents without rounding smaller amounts.
func redeemCSVValue(value float64) string {
	s := strconv.FormatFloat(value, 'f', -1, 64)
	_, fraction, _ := strings.Cut(s, ".")
	switch len(fraction) {
	case 0:
		return s + ".00"
	case 1:
		return s + "0"
	}
	return s
}

func redeemCSVTime(t *time.Time) string {
	if t == nil {
		return ""
	}
	return t.Format(time.DateTime)
}
