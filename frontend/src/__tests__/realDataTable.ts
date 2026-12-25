/** Keep the table's reused slots live in shallow page tests. ColumnSettings may still be stubbed. */
export const realDataTable = {
  DataTable: false,
  DefineDetails: false, RowDetails: false,
  DefineSelection: false, RowSelection: false,
  DefineEmpty: false, TableEmpty: false,
} as const
