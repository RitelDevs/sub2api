import type { UpdateSettingsRequest } from '@/api/admin/settings'
import type { SettingsForm } from '../settingsForm'
import { InvalidSettings, type Translate } from '../validation'
import { httpUrl } from '../validation'

const tablePageSizeMin = 5;
const tablePageSizeMax = 1000;
export function formatTablePageSizeOptions(options: number[]): string {
  return options.join(", ");
}

function parseTablePageSizeOptionsInput(raw: string): number[] | null {
  const tokens = raw
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token.length > 0);

  if (tokens.length === 0) {
    return null;
  }

  const parsed = tokens.map((token) => Number(token));
  if (parsed.some((value) => !Number.isInteger(value))) {
    return null;
  }

  const deduped = Array.from(new Set(parsed)).sort((a, b) => a - b);
  if (
    deduped.some(
      (value) => value < tablePageSizeMin || value > tablePageSizeMax,
    )
  ) {
    return null;
  }

  return deduped;
}
export function generalPayload(form: SettingsForm, t: Translate, tableOptions: string): UpdateSettingsRequest {
  const normalizedTableDefaultPageSize = Math.floor(
    Number(form.table_default_page_size),
  );
  if (
    !Number.isInteger(normalizedTableDefaultPageSize) ||
    normalizedTableDefaultPageSize < tablePageSizeMin ||
    normalizedTableDefaultPageSize > tablePageSizeMax
  ) {
    throw new InvalidSettings(t("admin.settings.site.tableDefaultPageSizeRangeError", {
        min: tablePageSizeMin,
        max: tablePageSizeMax,
      }))
  }

  const normalizedTablePageSizeOptions = parseTablePageSizeOptionsInput(
    tableOptions,
  );
  if (!normalizedTablePageSizeOptions) {
    throw new InvalidSettings(t("admin.settings.site.tablePageSizeOptionsFormatError", {
        min: tablePageSizeMin,
        max: tablePageSizeMax,
      }))
  }

  return {
    custom_menu_items: form.custom_menu_items.map((item) => ({ ...item, label: item.label.trim() || item.label_zh?.trim() || item.label_en?.trim() || "", })),
    doc_url: httpUrl(form.doc_url),
    table_default_page_size: normalizedTableDefaultPageSize,
    table_page_size_options: normalizedTablePageSizeOptions,
  }
}
