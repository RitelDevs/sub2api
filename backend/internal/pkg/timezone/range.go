package timezone

import "time"

// RangeEndDate labels the last calendar date covered by a half-open range.
// Subtracting a day would mislabel precise ends and daylight-saving days.
func RangeEndDate(end time.Time) string {
	return end.Add(-time.Nanosecond).Format("2006-01-02")
}
