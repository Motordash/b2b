import { createDb } from '@b2b/db';
import { getInventoryByProductIds } from '@b2b/db/operations/inventory';
import { PreviewError } from './preview-error';
import type { Env } from '../types';

const variantField = 'custom_shopify_variant_id';
const itemFields = ['item_code', variantField, 'disabled', 'is_stock_item', 'stock_uom'];
const allocationFields = ['custom_channel_stock_mode', 'custom_channel_stock_value'];
const binFields = ['item_code', 'warehouse', 'actual_qty', 'reserved_qty', 'reserved_stock'];
type ERPRow = Record<string, unknown>;
type Filter = [field: string, operator: '=' | 'in', value: string | string[]];
type ERPQuery = { doctype: 'Item' | 'Bin'; fields: string[]; filters: Filter[] };
type ERPItem = { item_code: string; stock_uom: string };

function variantId(value: unknown): string | undefined {
  return typeof value === 'string'
    ? /^(?:gid:\/\/shopify\/ProductVariant\/)?([1-9][0-9]{0,19})$/.exec(value)?.[1]
    : undefined;
}

function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function erpConnection(env: Env) {
  let base: URL;
  try {
    base = new URL(env.ERPNEXT_URL ?? '');
  } catch {
    throw new PreviewError('ERPNEXT_STOCK_CONFIG_INVALID');
  }
  const localFixture =
    env.ENVIRONMENT === 'development' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) &&
    ['http:', 'https:'].includes(base.protocol);
  const testOrigin = env.ENVIRONMENT === 'development' &&
    base.origin === 'https://b2b-erp-test.motordash.be';
  if (base.href !== base.origin + '/' ||
      (!localFixture && !testOrigin && base.origin !== 'https://erp.motordash.be'))
    throw new PreviewError('ERPNEXT_STOCK_CONFIG_INVALID');

  const token = env.ERPNEXT_READ_TOKEN;
  const warehouse = env.ERPNEXT_STOCK_WAREHOUSE;
  if (!token || !/^[^:\s]+:[^:\s]+$/.test(token) || !hasText(warehouse))
    throw new PreviewError('ERPNEXT_STOCK_CONFIG_INVALID');

  const headers: Record<string, string> = {
    Accept: 'application/json',
    Authorization: `token ${token}`,
    'Cache-Control': 'no-cache, no-store',
  };
  if (!localFixture) {
    const id = env.ERPNEXT_ACCESS_CLIENT_ID;
    const secret = env.ERPNEXT_ACCESS_CLIENT_SECRET;
    if (!id || !secret || !/^[!-~]+$/.test(id) || !/^[!-~]+$/.test(secret))
      throw new PreviewError('ERPNEXT_STOCK_CONFIG_INVALID');
    headers['CF-Access-Client-Id'] = id;
    headers['CF-Access-Client-Secret'] = secret;
  }
  return { base, headers, warehouse: warehouse.trim() };
}

async function erpJSON(response: Response): Promise<unknown> {
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new PreviewError('ERPNEXT_STOCK_UNAVAILABLE');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let json = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return JSON.parse(json + decoder.decode());
    bytes += value.byteLength;
    if (bytes > 128 * 1024) {
      await reader.cancel();
      throw new PreviewError('ERPNEXT_STOCK_RESPONSE_INVALID');
    }
    json += decoder.decode(value, { stream: true });
  }
}

function parseRows(body: unknown, pageSize: number): ERPRow[] {
  const rows = (body as { data?: unknown } | null)?.data;
  if (
    !Array.isArray(rows) ||
    rows.length > pageSize ||
    rows.some((row) => !row || typeof row !== 'object' || Array.isArray(row))
  )
    throw new PreviewError('ERPNEXT_STOCK_RESPONSE_INVALID');
  return rows;
}

async function listRows(
  connection: ReturnType<typeof erpConnection>,
  query: ERPQuery,
  signal: AbortSignal
): Promise<ERPRow[]> {
  const url = new URL(`/api/resource/${query.doctype}`, connection.base);
  const pageSize = 100;
  url.searchParams.set('fields', JSON.stringify(query.fields));
  url.searchParams.set('filters', JSON.stringify(query.filters));
  url.searchParams.set('order_by', 'name asc');
  url.searchParams.set('limit_page_length', String(pageSize));
  const rows: ERPRow[] = [];
  for (let offset = 0; offset < 300; offset += pageSize) {
    url.searchParams.set('limit_start', String(offset));
    try {
      const response = await fetch(url.href, {
        method: 'GET',
        redirect: 'manual',
        cf: { cacheTtlByStatus: { '200-599': -1 } },
        headers: connection.headers,
        signal,
      });
      const page = parseRows(await erpJSON(response), pageSize);
      rows.push(...page);
      if (page.length < pageSize) return rows;
    } catch (error) {
      if (error instanceof PreviewError) throw error;
      if (error instanceof SyntaxError) throw new PreviewError('ERPNEXT_STOCK_RESPONSE_INVALID');
      throw new PreviewError('ERPNEXT_STOCK_UNAVAILABLE');
    }
  }
  throw new PreviewError('ERPNEXT_STOCK_RESPONSE_INVALID');
}

function groupRows(rows: ERPRow[], keyFor: (row: ERPRow) => string | undefined) {
  const groups = new Map<string, ERPRow[]>();
  for (const row of rows) {
    const key = keyFor(row);
    if (!key) throw new PreviewError('ERPNEXT_STOCK_RESPONSE_INVALID');
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return groups;
}

function isQuantity(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function missing(reason_code: string) {
  return { erpnext: null, reason_code };
}

function resolveItem(matches: ERPRow[]): ERPItem | string {
  if (matches.length === 0) return 'ERPNEXT_ITEM_NOT_MAPPED';
  if (matches.length !== 1) return 'ERPNEXT_ITEM_MAPPING_CONFLICT';
  const [{ item_code, stock_uom, disabled, is_stock_item }] = matches;
  if (typeof item_code !== 'string' || !/^TP-\d{5}$/.test(item_code))
    return 'ERPNEXT_ITEM_CODE_INVALID';
  if (disabled !== 0 || is_stock_item !== 1 || !hasText(stock_uom))
    return 'ERPNEXT_ITEM_NOT_ACTIVE_STOCK';
  return { item_code, stock_uom };
}

function stockObservation(item: ERPItem, levels: ERPRow[]) {
  if (levels.length === 0) return missing('ERPNEXT_BIN_NOT_FOUND');
  if (levels.length !== 1) return missing('ERPNEXT_BIN_CONFLICT');
  const [{ actual_qty, reserved_qty, reserved_stock }] = levels;
  if (!isQuantity(actual_qty) || !isQuantity(reserved_qty) || !isQuantity(reserved_stock))
    return missing('ERPNEXT_BIN_QUANTITIES_INVALID');
  return { erpnext: { ...item, actual_qty, reserved_qty, reserved_stock }, reason_code: null };
}

// Operator observation only. Shared channel ceilings refer to the same physical pieces.
function channelPreview(row: ERPRow, stock: {actual_qty: number; reserved_qty: number; reserved_stock: number}) {
  const unknown = (reason: string) => ({ b2b: null, b2c: null, reason });
  if (!Number.isSafeInteger(stock.actual_qty) || stock.actual_qty < 0)
    return unknown('WHOLE_UNIT_STOCK_REQUIRED');
  if (stock.reserved_qty !== 0 || stock.reserved_stock !== 0)
    return unknown('RESERVATION_RECONCILIATION_REQUIRED');
  if (!('custom_channel_stock_mode' in row))
    return unknown('CHANNEL_POLICY_FIELD_MISSING');
  const mode = row.custom_channel_stock_mode;
  const total = stock.actual_qty;
  if (mode === 'SHARED') return { mode, shared_pool: true, b2b: total, b2c: total };
  if (mode === 'B2C_ONLY' || mode === '' || mode === null)
    return { mode: 'B2C_ONLY', shared_pool: false, b2b: 0, b2c: total };
  const value = row.custom_channel_stock_value;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    return unknown('INVALID_CHANNEL_POLICY');
  let b2b: number;
  if (mode === 'B2B_UNITS') b2b = Math.min(value, total);
  else if (mode === 'B2B_PERCENT' && value <= 100)
    b2b = Number(BigInt(total) * BigInt(value) / 100n);
  else return unknown('INVALID_CHANNEL_POLICY');
  return { mode, shared_pool: false, b2b, b2c: total - b2b };
}

export async function previewErpNextStock(env: Env, ids: string[]) {
  const connection = erpConnection(env);
  const inventory = await getInventoryByProductIds(createDb(env.DB), ids);
  const inventoryById = new Map(inventory.map((row) => [row.product_id, row]));
  const variants = new Set(inventory.flatMap((row) => variantId(row.shopify_variant_id) ?? []));
  const observedAt = new Date().toISOString();
  const signal = AbortSignal.timeout(5000);
  const showAllocation = env.ERPNEXT_CHANNEL_PREVIEW_ENABLED === 'true';
  const items = variants.size
    ? await listRows(
        connection,
        {
          doctype: 'Item',
          fields: showAllocation ? [...itemFields, ...allocationFields] : itemFields,
          filters: [
            [
              variantField,
              'in',
              [...variants].flatMap((id) => [id, `gid://shopify/ProductVariant/${id}`]),
            ],
          ],
        },
        signal
      )
    : [];
  const itemsByVariant = groupRows(items, (row) => {
    const id = variantId(row[variantField]);
    return id && variants.has(id) ? id : undefined;
  });
  const mappings = new Map(
    [...variants].map((variant) => [variant, resolveItem(itemsByVariant.get(variant) ?? [])])
  );
  const itemCodes = new Set(
    [...mappings.values()].flatMap((item) => (typeof item === 'string' ? [] : [item.item_code]))
  );
  const bins = itemCodes.size
    ? await listRows(
        connection,
        {
          doctype: 'Bin',
          fields: binFields,
          filters: [
            ['warehouse', '=', connection.warehouse],
            ['item_code', 'in', [...itemCodes]],
          ],
        },
        signal
      )
    : [];
  const binsByItem = groupRows(bins, (row) =>
    row.warehouse === connection.warehouse &&
    typeof row.item_code === 'string' &&
    itemCodes.has(row.item_code)
      ? row.item_code
      : undefined
  );
  return {
    comparison_only: true,
    warehouse: connection.warehouse,
    observed_at: observedAt,
    items: ids.map((id) => {
      const local = inventoryById.get(id);
      if (!local)
        return {
          product_id: id,
          shopify_variant_id: null,
          b2b: null,
          ...missing('B2B_INVENTORY_NOT_FOUND'),
        };
      const variant = variantId(local.shopify_variant_id);
      const result = {
        product_id: id,
        shopify_variant_id: variant ?? null,
        b2b: {
          stock: local.stock,
          shopify_sync_enabled: local.sync_enabled === 1,
          last_synced_at: local.last_synced_at,
        },
      };
      if (!variant) return { ...result, ...missing('SHOPIFY_VARIANT_NOT_MAPPED') };
      const item = mappings.get(variant) ?? 'ERPNEXT_ITEM_NOT_MAPPED';
      const observation =
        typeof item === 'string'
          ? missing(item)
          : stockObservation(item, binsByItem.get(item.item_code) ?? []);
      if (showAllocation && observation.erpnext) {
        const [row] = itemsByVariant.get(variant)!;
        return { ...result, ...observation, channel_preview: channelPreview(row, observation.erpnext) };
      }
      return { ...result, ...observation };
    }),
  };
}
