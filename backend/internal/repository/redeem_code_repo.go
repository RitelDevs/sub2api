package repository

import (
	"context"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/predicate"
	"github.com/Wei-Shaw/sub2api/ent/redeemcode"
	"github.com/Wei-Shaw/sub2api/ent/user"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/service"

	entsql "entgo.io/ent/dialect/sql"
)

type redeemCodeRepository struct {
	client *dbent.Client
}

func NewRedeemCodeRepository(client *dbent.Client) service.RedeemCodeRepository {
	return &redeemCodeRepository{client: client}
}

func (r *redeemCodeRepository) Create(ctx context.Context, code *service.RedeemCode) error {
	created, err := clientFromContext(ctx, r.client).RedeemCode.Create().
		SetCode(code.Code).
		SetType(code.Type).
		SetValue(code.Value).
		SetStatus(code.Status).
		SetNotes(code.Notes).
		SetValidityDays(code.ValidityDays).
		SetNillableExpiresAt(code.ExpiresAt).
		SetNillableUsedBy(code.UsedBy).
		SetNillableUsedAt(code.UsedAt).
		SetNillableGroupID(code.GroupID).
		Save(ctx)
	if err == nil {
		code.ID = created.ID
		code.CreatedAt = created.CreatedAt
	}
	return err
}

func (r *redeemCodeRepository) CreateBatch(ctx context.Context, codes []service.RedeemCode) error {
	if len(codes) == 0 {
		return nil
	}

	builders := make([]*dbent.RedeemCodeCreate, 0, len(codes))
	for i := range codes {
		c := &codes[i]
		b := r.client.RedeemCode.Create().
			SetCode(c.Code).
			SetType(c.Type).
			SetValue(c.Value).
			SetStatus(c.Status).
			SetNotes(c.Notes).
			SetValidityDays(c.ValidityDays).
			SetNillableExpiresAt(c.ExpiresAt).
			SetNillableUsedBy(c.UsedBy).
			SetNillableUsedAt(c.UsedAt).
			SetNillableGroupID(c.GroupID)
		builders = append(builders, b)
	}

	return r.client.RedeemCode.CreateBulk(builders...).Exec(ctx)
}

func (r *redeemCodeRepository) GetByID(ctx context.Context, id int64) (*service.RedeemCode, error) {
	m, err := r.client.RedeemCode.Query().
		Where(redeemcode.IDEQ(id)).
		Only(ctx)
	if err != nil {
		if dbent.IsNotFound(err) {
			return nil, service.ErrRedeemCodeNotFound
		}
		return nil, err
	}
	return redeemCodeEntityToService(m), nil
}

func (r *redeemCodeRepository) GetByCode(ctx context.Context, code string) (*service.RedeemCode, error) {
	m, err := clientFromContext(ctx, r.client).RedeemCode.Query().
		Where(redeemcode.CodeEQ(code)).
		Only(ctx)
	if err != nil {
		if dbent.IsNotFound(err) {
			return nil, service.ErrRedeemCodeNotFound
		}
		return nil, err
	}
	return redeemCodeEntityToService(m), nil
}

func (r *redeemCodeRepository) Delete(ctx context.Context, id int64) error {
	client := clientFromContext(ctx, r.client)
	// The predicate is evaluated under the DELETE row lock, after any
	// concurrent redemption commits. A service-side pre-read cannot protect it.
	affected, err := client.RedeemCode.Delete().Where(redeemcode.IDEQ(id), redeemcode.StatusNEQ(service.StatusUsed)).Exec(ctx)
	if err != nil || affected != 0 {
		return err
	}
	used, err := client.RedeemCode.Query().Where(redeemcode.IDEQ(id), redeemcode.StatusEQ(service.StatusUsed)).Exist(ctx)
	if err != nil {
		return err
	}
	if used {
		return service.ErrRedeemCodeUsed
	}
	// Preserve Delete's existing no-op success for an absent ID.
	return nil
}

func (r *redeemCodeRepository) List(ctx context.Context, params pagination.PaginationParams) ([]service.RedeemCode, *pagination.PaginationResult, error) {
	return r.ListWithFilters(ctx, params, "", "", "")
}

func redeemCodeListPredicates(codeType, status, search string, now time.Time) []predicate.RedeemCode {
	var filters []predicate.RedeemCode

	if codeType != "" {
		filters = append(filters, redeemcode.TypeEQ(codeType))
	}
	if status != "" {
		switch status {
		case service.StatusExpired:
			filters = append(filters, redeemcode.Or(
				redeemcode.StatusEQ(service.StatusExpired),
				redeemcode.And(
					redeemcode.StatusEQ(service.StatusUnused),
					redeemcode.ExpiresAtNotNil(),
					redeemcode.ExpiresAtLTE(now),
				),
			))
		case service.StatusUnused:
			filters = append(filters,
				redeemcode.StatusEQ(service.StatusUnused),
				redeemcode.Or(
					redeemcode.ExpiresAtIsNil(),
					redeemcode.ExpiresAtGT(now),
				),
			)
		default:
			filters = append(filters, redeemcode.StatusEQ(status))
		}
	}
	if search != "" {
		filters = append(filters,
			redeemcode.Or(
				redeemcode.CodeContainsFold(search),
				redeemcode.HasUserWith(user.And(user.EmailContainsFold(search), user.DeletedAtIsNil())),
			),
		)
	}
	return filters
}

func (r *redeemCodeRepository) ListWithFilters(ctx context.Context, params pagination.PaginationParams, codeType, status, search string) ([]service.RedeemCode, *pagination.PaginationResult, error) {
	now := time.Now()
	q := r.client.RedeemCode.Query().Where(redeemCodeListPredicates(codeType, status, search, now)...)

	total, err := q.Count(ctx)
	if err != nil {
		return nil, nil, err
	}

	codesQuery := q.
		WithUser().
		WithGroup().
		Offset(params.Offset()).
		Limit(params.Limit()).
		Order(redeemCodeListOrder(params, now))

	codes, err := codesQuery.All(ctx)
	if err != nil {
		return nil, nil, err
	}

	outCodes := redeemCodeEntitiesToService(codes)
	for i := range outCodes {
		if outCodes[i].IsExpiredAt(now) {
			outCodes[i].Status = service.StatusExpired
		}
	}

	return outCodes, paginationResultFromTotal(int64(total), params), nil
}

func redeemCodeListOrder(params pagination.PaginationParams, asOf time.Time) func(*entsql.Selector) {
	sortBy := strings.ToLower(strings.TrimSpace(params.SortBy))
	sortOrder := params.NormalizedSortOrder(pagination.SortOrderDesc)

	var field string
	switch sortBy {
	case "type":
		field = redeemcode.FieldType
	case "value":
		field = redeemcode.FieldValue
	case "status":
		field = redeemcode.FieldStatus
	case "used_at":
		field = redeemcode.FieldUsedAt
	case "created_at":
		field = redeemcode.FieldCreatedAt
	case "expires_at":
		field = redeemcode.FieldExpiresAt
	case "code":
		field = redeemcode.FieldCode
	default:
		field = redeemcode.FieldID
	}

	order := dbent.Desc
	if sortOrder == pagination.SortOrderAsc {
		order = dbent.Asc
	}
	if field == redeemcode.FieldStatus {
		// Use the filter's cutoff even when the transaction started before expiry.
		return func(s *entsql.Selector) {
			s.OrderExpr(entsql.ExprFunc(func(b *entsql.Builder) {
				b.WriteString("CASE WHEN ").WriteString(s.C(redeemcode.FieldStatus)).
					WriteString(" = 'unused' AND ").WriteString(s.C(redeemcode.FieldExpiresAt)).
					WriteString(" IS NOT NULL AND ").WriteString(s.C(redeemcode.FieldExpiresAt)).
					WriteString(" <= ").Arg(asOf).WriteString(" THEN 'expired' ELSE ").
					WriteString(s.C(redeemcode.FieldStatus)).WriteString(" END ").
					WriteString(map[bool]string{true: "ASC", false: "DESC"}[sortOrder == pagination.SortOrderAsc])
			}))
			if sortOrder == pagination.SortOrderAsc {
				s.OrderBy(entsql.Asc(s.C(redeemcode.FieldID)))
			} else {
				s.OrderBy(entsql.Desc(s.C(redeemcode.FieldID)))
			}
		}
	}
	if field == redeemcode.FieldID {
		return order(field)
	}
	return order(field, redeemcode.FieldID)
}

var _ service.RedeemCodeExportReader = (*redeemCodeRepository)(nil)

// WalkRedeemCodes uses one statement snapshot, including the user projection.
// Repeated count/offset queries can skip or repeat rows under concurrent writes.
func (r *redeemCodeRepository) WalkRedeemCodes(ctx context.Context, filter service.RedeemCodeFilter, asOf time.Time, visit func(service.RedeemCode, string) error) error {
	client := clientFromContext(ctx, r.client)
	b := entsql.Dialect(client.Driver().Dialect())
	codes := b.Table(redeemcode.Table)
	// Match WithUser's soft-delete scope without dropping codes whose user is gone.
	users := b.Select(user.FieldID, user.FieldEmail).From(b.Table(user.Table)).
		Where(entsql.IsNull(user.FieldDeletedAt)).As("visible_users")
	q := b.Select(
		codes.C(redeemcode.FieldID), codes.C(redeemcode.FieldCode), codes.C(redeemcode.FieldType),
		codes.C(redeemcode.FieldValue), codes.C(redeemcode.FieldStatus), codes.C(redeemcode.FieldUsedBy),
		users.C(user.FieldEmail), codes.C(redeemcode.FieldUsedAt), codes.C(redeemcode.FieldExpiresAt), codes.C(redeemcode.FieldCreatedAt),
	).From(codes).LeftJoin(users).On(codes.C(redeemcode.FieldUsedBy), users.C(user.FieldID))
	for _, apply := range redeemCodeListPredicates(filter.CodeType, filter.Status, filter.Search, asOf) {
		apply(q)
	}
	order := redeemCodeListOrder(pagination.PaginationParams{SortBy: filter.SortBy, SortOrder: filter.SortOrder}, asOf)
	order(q)
	query, args := q.Query()
	if err := q.Err(); err != nil {
		return err
	}
	rows, err := client.QueryContext(ctx, query, args...)
	if err != nil {
		return err
	}
	defer func() { _ = rows.Close() }()
	var code service.RedeemCode
	var email *string
	for rows.Next() {
		if err := rows.Scan(&code.ID, &code.Code, &code.Type, &code.Value, &code.Status, &code.UsedBy,
			&email, &code.UsedAt, &code.ExpiresAt, &code.CreatedAt); err != nil {
			return err
		}
		if err := visit(code, derefString(email)); err != nil {
			return err
		}
	}
	return rows.Err()
}

func (r *redeemCodeRepository) Update(ctx context.Context, code *service.RedeemCode) error {
	client := clientFromContext(ctx, r.client)
	// Full DTO updates can clear redemption history. Once used, only the
	// dedicated invitation rollback below may release its exact own claim.
	up := client.RedeemCode.UpdateOneID(code.ID).Where(redeemcode.StatusNEQ(service.StatusUsed)).
		SetCode(code.Code).
		SetType(code.Type).
		SetValue(code.Value).
		SetStatus(code.Status).
		SetNotes(code.Notes).
		SetValidityDays(code.ValidityDays)

	if code.UsedBy != nil {
		up.SetUsedBy(*code.UsedBy)
	} else {
		up.ClearUsedBy()
	}
	if code.UsedAt != nil {
		up.SetUsedAt(*code.UsedAt)
	} else {
		up.ClearUsedAt()
	}
	if code.GroupID != nil {
		up.SetGroupID(*code.GroupID)
	} else {
		up.ClearGroupID()
	}
	if code.ExpiresAt != nil {
		up.SetExpiresAt(*code.ExpiresAt)
	} else {
		up.ClearExpiresAt()
	}

	updated, err := up.Save(ctx)
	if err != nil {
		if dbent.IsNotFound(err) {
			used, queryErr := client.RedeemCode.Query().Where(redeemcode.IDEQ(code.ID), redeemcode.StatusEQ(service.StatusUsed)).Exist(ctx)
			if queryErr != nil {
				return queryErr
			}
			if used {
				return service.ErrRedeemCodeUsed
			}
			return service.ErrRedeemCodeNotFound
		}
		return err
	}
	code.CreatedAt = updated.CreatedAt
	return nil
}

// RestoreInvitation releases only the registration attempt's own consumption;
// it is deliberately separate from unrestricted full-code Update semantics.
func (r *redeemCodeRepository) RestoreInvitation(ctx context.Context, id, userID int64, usedAt *time.Time) error {
	up := clientFromContext(ctx, r.client).RedeemCode.Update().Where(
		redeemcode.IDEQ(id), redeemcode.TypeEQ(service.RedeemTypeInvitation),
		redeemcode.StatusEQ(service.StatusUsed), redeemcode.UsedByEQ(userID),
	)
	if usedAt == nil {
		up.Where(redeemcode.UsedAtIsNil())
	} else {
		up.Where(redeemcode.UsedAtEQ(*usedAt))
	}
	affected, err := up.SetStatus(service.StatusUnused).ClearUsedBy().ClearUsedAt().Save(ctx)
	if err != nil {
		return err
	}
	if affected != 1 {
		return service.ErrRedeemCodeUsed
	}
	return nil
}

func (r *redeemCodeRepository) BatchUpdate(ctx context.Context, ids []int64, fields service.RedeemCodeBatchUpdateFields) (int64, error) {
	uniqueIDs := make([]int64, 0, len(ids))
	seen := make(map[int64]struct{}, len(ids))
	for _, id := range ids {
		if _, ok := seen[id]; ok {
			continue
		}
		seen[id] = struct{}{}
		uniqueIDs = append(uniqueIDs, id)
	}
	if len(uniqueIDs) == 0 {
		return 0, nil
	}

	if tx := dbent.TxFromContext(ctx); tx != nil {
		return r.batchUpdate(ctx, tx.Client(), uniqueIDs, fields)
	}

	tx, err := r.client.Tx(ctx)
	if err != nil {
		return 0, err
	}
	txCtx := dbent.NewTxContext(ctx, tx)
	defer func() { _ = tx.Rollback() }()

	updated, err := r.batchUpdate(txCtx, tx.Client(), uniqueIDs, fields)
	if err != nil {
		return 0, err
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return updated, nil
}

func (r *redeemCodeRepository) batchUpdate(ctx context.Context, client *dbent.Client, ids []int64, fields service.RedeemCodeBatchUpdateFields) (int64, error) {
	existing, err := client.RedeemCode.Query().
		Where(redeemcode.IDIn(ids...)).
		All(ctx)
	if err != nil {
		return 0, err
	}
	if len(existing) != len(ids) {
		return 0, service.ErrRedeemCodeNotFound
	}
	if fields.TouchesUsedSensitiveFields() {
		for _, code := range existing {
			if code.Status == service.StatusUsed {
				return 0, service.ErrRedeemCodeUsed
			}
		}
	}

	up := client.RedeemCode.Update().Where(redeemcode.IDIn(ids...))
	if fields.TouchesUsedSensitiveFields() {
		up.Where(redeemcode.StatusNEQ(service.StatusUsed))
	}
	if fields.Status != nil {
		up.SetStatus(*fields.Status)
	}
	if fields.Notes != nil {
		up.SetNotes(*fields.Notes)
	}
	if fields.ExpiresAt.Set {
		if fields.ExpiresAt.Value != nil {
			up.SetExpiresAt(*fields.ExpiresAt.Value)
		} else {
			up.ClearExpiresAt()
		}
	}
	if fields.GroupID.Set {
		if fields.GroupID.Value != nil {
			up.SetGroupID(*fields.GroupID.Value)
		} else {
			up.ClearGroupID()
		}
	}

	affected, err := up.Save(ctx)
	if err != nil {
		return 0, err
	}
	if affected != len(ids) {
		if fields.TouchesUsedSensitiveFields() {
			return 0, service.ErrRedeemCodeUsed
		}
		return 0, service.ErrRedeemCodeNotFound
	}
	return int64(affected), nil
}

func (r *redeemCodeRepository) Use(ctx context.Context, id, userID int64) error {
	now := time.Now()
	client := clientFromContext(ctx, r.client)
	affected, err := client.RedeemCode.Update().
		Where(
			redeemcode.IDEQ(id),
			redeemcode.StatusEQ(service.StatusUnused),
			redeemcode.Or(
				redeemcode.ExpiresAtIsNil(),
				redeemcode.ExpiresAtGT(now),
			),
		).
		SetStatus(service.StatusUsed).
		SetUsedBy(userID).
		SetUsedAt(now).
		Save(ctx)
	if err != nil {
		return err
	}
	if affected == 0 {
		return service.ErrRedeemCodeUsed
	}
	return nil
}

func (r *redeemCodeRepository) ListByUser(ctx context.Context, userID int64, limit int) ([]service.RedeemCode, error) {
	if limit <= 0 {
		limit = 10
	}

	codes, err := r.client.RedeemCode.Query().
		Where(redeemcode.UsedByEQ(userID)).
		WithGroup().
		Order(dbent.Desc(redeemcode.FieldUsedAt), dbent.Desc(redeemcode.FieldID)).
		Limit(limit).
		All(ctx)
	if err != nil {
		return nil, err
	}

	return redeemCodeEntitiesToService(codes), nil
}

// ListByUserPaginated returns paginated balance/concurrency history for a user.
// Supports optional type filter (e.g. "balance", "admin_balance", "concurrency", "admin_concurrency", "subscription").
func (r *redeemCodeRepository) ListByUserPaginated(ctx context.Context, userID int64, params pagination.PaginationParams, codeType string) ([]service.RedeemCode, *pagination.PaginationResult, error) {
	q := r.client.RedeemCode.Query().
		Where(redeemcode.UsedByEQ(userID))

	// Optional type filter
	if codeType != "" {
		q = q.Where(redeemcode.TypeEQ(codeType))
	}

	total, err := q.Count(ctx)
	if err != nil {
		return nil, nil, err
	}

	codes, err := q.
		WithGroup().
		Offset(params.Offset()).
		Limit(params.Limit()).
		Order(dbent.Desc(redeemcode.FieldUsedAt), dbent.Desc(redeemcode.FieldID)).
		All(ctx)
	if err != nil {
		return nil, nil, err
	}

	return redeemCodeEntitiesToService(codes), paginationResultFromTotal(int64(total), params), nil
}

// SumPositiveBalanceByUser returns total recharged amount (sum of value > 0 where type is balance/admin_balance).
func (r *redeemCodeRepository) SumPositiveBalanceByUser(ctx context.Context, userID int64) (float64, error) {
	var result []struct {
		Sum float64 `json:"sum"`
	}
	err := r.client.RedeemCode.Query().
		Where(
			redeemcode.UsedByEQ(userID),
			redeemcode.ValueGT(0),
			redeemcode.TypeIn("balance", "admin_balance"),
		).
		Aggregate(dbent.As(dbent.Sum(redeemcode.FieldValue), "sum")).
		Scan(ctx, &result)
	if err != nil {
		return 0, err
	}
	if len(result) == 0 {
		return 0, nil
	}
	return result[0].Sum, nil
}

func redeemCodeEntityToService(m *dbent.RedeemCode) *service.RedeemCode {
	if m == nil {
		return nil
	}
	out := &service.RedeemCode{
		ID:           m.ID,
		Code:         m.Code,
		Type:         m.Type,
		Value:        m.Value,
		Status:       m.Status,
		UsedBy:       m.UsedBy,
		UsedAt:       m.UsedAt,
		Notes:        derefString(m.Notes),
		CreatedAt:    m.CreatedAt,
		ExpiresAt:    m.ExpiresAt,
		GroupID:      m.GroupID,
		ValidityDays: m.ValidityDays,
	}
	if m.Edges.User != nil {
		out.User = userEntityToService(m.Edges.User)
	}
	if m.Edges.Group != nil {
		out.Group = groupEntityToService(m.Edges.Group)
	}
	return out
}

func redeemCodeEntitiesToService(models []*dbent.RedeemCode) []service.RedeemCode {
	out := make([]service.RedeemCode, 0, len(models))
	for i := range models {
		if s := redeemCodeEntityToService(models[i]); s != nil {
			out = append(out, *s)
		}
	}
	return out
}
