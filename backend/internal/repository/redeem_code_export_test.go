//go:build unit

package repository

import (
	"io"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"github.com/DATA-DOG/go-sqlmock"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestRedeemExportSingleQueryStopsOnWriteFailure(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	t.Cleanup(func() { _ = client.Close() })
	repo := NewRedeemCodeRepository(client)
	svc := service.NewRedeemService(repo, nil, nil, nil, nil, client, nil, nil)
	rows := sqlmock.NewRows([]string{"id", "code", "type", "value", "status", "used_by", "email", "used_at", "expires_at", "created_at"})
	for id := 1; id <= 256; id++ {
		rows.AddRow(id, "", "balance", "0.00", "unused", nil, nil, nil, nil, time.Now())
	}
	// This row cannot scan as an ID. It must never be reached after the first
	// buffered write fails, and the unconsumed rows must still be closed.
	rows.AddRow(nil, "", "balance", "0.00", "unused", nil, nil, nil, nil, time.Now())
	mock.ExpectQuery("SELECT").WillReturnRows(rows).RowsWillBeClosed()
	reader, writer := io.Pipe()
	require.NoError(t, reader.Close())
	defer writer.Close()
	err = svc.ExportCSV(t.Context(), service.RedeemCodeFilter{Status: service.StatusUnused, Search: "fixture", SortBy: "value", SortOrder: "asc"}, writer)
	require.ErrorIs(t, err, io.ErrClosedPipe)
	require.NoError(t, mock.ExpectationsWereMet())
}
