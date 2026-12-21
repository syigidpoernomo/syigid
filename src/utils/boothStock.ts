import type {
  BoothProfile,
  BoothReceiptRecord,
  CourierShipment,
  DailyOpnameSession,
  OutboundRecord,
  SaleRecord,
} from '../types/stock';
import { lineMatchesBooth, type TransferDocument } from '../types/multiStorage';
import type { CatalogSkuOption } from '../components/StorageEventReceiptModal';

export interface BoothSkuRow extends CatalogSkuOption {
  inTransitQty: number;
  receivedTokoQty: number;
  receivedEventQty: number;
  totalReceivedQty: number;
  soldQty: number;
  opnameVarianceQty: number;
  usedQty: number;
  sisaQty: number;
  tokoAvailable: number;
  eventAvailable: number;
  dashboardSales: number;
  lastReceivedAt?: string;
  lastOpnameDate?: string;
  lastOpnameBy?: string;
}

function normKey(v?: string): string {
  return (v || '').trim().toUpperCase();
}

export interface ComputeBoothStockParams {
  scopeBoothId: string;
  booths: BoothProfile[];
  catalogOptions: CatalogSkuOption[];
  receipts: BoothReceiptRecord[];
  opnameSessions: DailyOpnameSession[];
  dashboardSalesByItemId?: Record<string, number>;
  salesRecords?: SaleRecord[];
  pendingOutboundsToBooth?: OutboundRecord[];
  pendingBoothShipments?: CourierShipment[];
  pendingCloudTransfers?: TransferDocument[];
  tokoAvailableByItemId?: Record<string, number>;
  eventRemainingByItemId?: Record<string, number>;
  includeAllCatalogRows?: boolean;
}

export function computeBoothStockRows({
  scopeBoothId,
  booths,
  catalogOptions,
  receipts,
  opnameSessions,
  dashboardSalesByItemId = {},
  salesRecords = [],
  pendingOutboundsToBooth = [],
  pendingBoothShipments = [],
  pendingCloudTransfers = [],
  tokoAvailableByItemId = {},
  eventRemainingByItemId = {},
  includeAllCatalogRows = false,
}: ComputeBoothStockParams): BoothSkuRow[] {
  const targetBoothIds =
    scopeBoothId === 'ALL'
      ? new Set(booths.map((b) => b.id))
      : new Set([scopeBoothId]);
  const singleTargetBooth =
    scopeBoothId !== 'ALL' ? booths.find((b) => b.id === scopeBoothId) : undefined;
  const boothById = new Map<string, BoothProfile>();
  for (const b of booths) boothById.set(b.id, b);

  const rows: BoothSkuRow[] = includeAllCatalogRows
    ? catalogOptions.map((c) => ({
        ...c,
        inTransitQty: 0,
        receivedTokoQty: 0,
        receivedEventQty: 0,
        totalReceivedQty: 0,
        soldQty: 0,
        opnameVarianceQty: 0,
        usedQty: 0,
        sisaQty: 0,
        tokoAvailable: tokoAvailableByItemId[c.id] ?? 0,
        eventAvailable: eventRemainingByItemId[c.id] ?? 0,
        dashboardSales: Math.max(0, Math.round(dashboardSalesByItemId[c.id] ?? 0)),
      }))
    : [];

  const catalogById = new Map<string, CatalogSkuOption>();
  const catalogByPlu = new Map<string, CatalogSkuOption>();
  const catalogByBarcode = new Map<string, CatalogSkuOption>();
  const catalogByName = new Map<string, CatalogSkuOption>();
  for (const c of catalogOptions) {
    catalogById.set(c.id, c);
    if (normKey(c.plu)) catalogByPlu.set(normKey(c.plu), c);
    if (normKey(c.barcode)) catalogByBarcode.set(normKey(c.barcode), c);
    if (normKey(c.namaBarang)) catalogByName.set(normKey(c.namaBarang), c);
  }

  const byId = new Map<string, BoothSkuRow>();
  const byPlu = new Map<string, BoothSkuRow>();
  const byBarcode = new Map<string, BoothSkuRow>();
  const byName = new Map<string, BoothSkuRow>();

  const registerRow = (r: BoothSkuRow) => {
    byId.set(r.id, r);
    if (normKey(r.plu)) byPlu.set(normKey(r.plu), r);
    if (normKey(r.barcode)) byBarcode.set(normKey(r.barcode), r);
    if (normKey(r.namaBarang)) byName.set(normKey(r.namaBarang), r);
  };

  for (const r of rows) {
    registerRow(r);
  }

  const resolveRow = (
    line: {
      itemId?: string;
      productId?: string;
      barcode?: string;
      plu?: string;
      namaBarang?: string;
    },
    createIfMissing = true
  ): BoothSkuRow | undefined => {
    const rawId = line.itemId || line.productId;
    if (rawId && byId.has(rawId)) return byId.get(rawId);
    if (normKey(line.plu) && byPlu.has(normKey(line.plu))) {
      return byPlu.get(normKey(line.plu));
    }
    if (normKey(line.barcode) && byBarcode.has(normKey(line.barcode))) {
      return byBarcode.get(normKey(line.barcode));
    }
    if (normKey(line.namaBarang) && byName.has(normKey(line.namaBarang))) {
      return byName.get(normKey(line.namaBarang));
    }

    if (!createIfMissing) return undefined;

    const catalogMatch =
      (rawId && catalogById.get(rawId)) ||
      (normKey(line.plu) ? catalogByPlu.get(normKey(line.plu)) : undefined) ||
      (normKey(line.barcode) ? catalogByBarcode.get(normKey(line.barcode)) : undefined) ||
      (normKey(line.namaBarang) ? catalogByName.get(normKey(line.namaBarang)) : undefined);

    const rowId =
      catalogMatch?.id ||
      rawId ||
      (normKey(line.plu) ? `plu-${normKey(line.plu)}` : '') ||
      (normKey(line.barcode) ? `bc-${normKey(line.barcode)}` : '') ||
      (normKey(line.namaBarang) ? `nm-${normKey(line.namaBarang)}` : '');
    if (!rowId) return undefined;

    const newRow: BoothSkuRow = {
      id: rowId,
      barcode: catalogMatch?.barcode || line.barcode || '',
      plu: catalogMatch?.plu || line.plu || '',
      namaBarang: catalogMatch?.namaBarang || line.namaBarang || 'Item Tanpa Nama',
      inTransitQty: 0,
      receivedTokoQty: 0,
      receivedEventQty: 0,
      totalReceivedQty: 0,
      soldQty: 0,
      opnameVarianceQty: 0,
      usedQty: 0,
      sisaQty: 0,
      tokoAvailable: tokoAvailableByItemId[rowId] ?? 0,
      eventAvailable: eventRemainingByItemId[rowId] ?? 0,
      dashboardSales: Math.max(0, Math.round(dashboardSalesByItemId[rowId] ?? 0)),
    };
    rows.push(newRow);
    registerRow(newRow);
    return newRow;
  };

  // Sort opnames newest first across ALL booths so multi-booth Dashboard sales allocation stays consistent
  const allBoothIds = new Set(booths.map((b) => b.id));
  const sortedOpnames = opnameSessions
    .filter((s) => !s.boothId || allBoothIds.has(s.boothId))
    .sort((a, b) => {
      const d = (b.opnameDate || '').localeCompare(a.opnameDate || '');
      if (d !== 0) return d;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

  // Determine each booth's latest opname per rowId
  const latestPerBoothRow = new Map<
    string,
    {
      fisik: number;
      createdAt: string;
      opnameDate: string;
      countedBy: string;
      dashboardSalesBaseline?: number;
    }
  >();

  for (const s of sortedOpnames) {
    const bKey = s.boothId || '__default__';
    for (const l of s.lines || []) {
      const target = resolveRow(l, true);
      if (!target) continue;
      const mapKey = `${bKey}::${target.id}`;
      if (latestPerBoothRow.has(mapKey)) continue;
      latestPerBoothRow.set(mapKey, {
        fisik: Math.max(0, Math.round(Number(l.fisik) || 0)),
        createdAt: s.createdAt,
        opnameDate: s.opnameDate,
        countedBy: s.countedBy,
        dashboardSalesBaseline:
          typeof l.dashboardSalesBaseline === 'number'
            ? Math.max(0, Math.round(l.dashboardSalesBaseline))
            : undefined,
      });
    }
  }

  // Track confirmed receipts per (boothId, rowId) across ALL booths (for consistent multi-booth allocation)
  // while accumulating display totals (receivedTokoQty, receivedEventQty, totalReceivedQty) for targetBoothIds.
  const totalPerBoothRow = new Map<string, number>();
  const postOpnamePerBoothRow = new Map<string, number>();

  for (const r of receipts) {
    if (!allBoothIds.has(r.boothId)) continue;
    const receiptBooth = boothById.get(r.boothId);
    const inScope = targetBoothIds.has(r.boothId);
    for (const line of r.items || []) {
      const qty = Math.max(0, Math.round(Number(line.qtyReceived) || 0));
      if (qty <= 0) continue;
      // Strict per-Booth brand isolation so mixed receipts never show wrong brand items
      if (receiptBooth && !lineMatchesBooth(receiptBooth, booths, line, null)) {
        continue;
      }
      const target = resolveRow(line, inScope || includeAllCatalogRows);
      if (!target) continue;

      if (inScope) {
        if (r.sourceType === 'STORAGE_TOKO') {
          target.receivedTokoQty += qty;
        } else {
          target.receivedEventQty += qty;
        }
        target.totalReceivedQty += qty;
        if (!target.lastReceivedAt || r.receivedAt > target.lastReceivedAt) {
          target.lastReceivedAt = r.receivedAt;
        }
      }

      const key = `${r.boothId}::${target.id}`;
      totalPerBoothRow.set(key, (totalPerBoothRow.get(key) || 0) + qty);
      const latestOp = latestPerBoothRow.get(key);
      if (latestOp && r.receivedAt > latestOp.createdAt) {
        postOpnamePerBoothRow.set(key, (postOpnamePerBoothRow.get(key) || 0) + qty);
      }
    }
  }

  // Map timestamped salesRecords per rowId (fallback for legacy opnames without dashboardSalesBaseline)
  const salesTimestampsByRowId = new Map<string, Array<{ createdAt: string; qty: number }>>();
  for (const s of salesRecords) {
    const qty = Math.max(0, Math.round(Number(s.qty) || 0));
    if (qty <= 0) continue;
    const target = resolveRow(s, false);
    if (!target) continue;
    const arr = salesTimestampsByRowId.get(target.id) || [];
    arr.push({ createdAt: s.createdAt, qty });
    salesTimestampsByRowId.set(target.id, arr);
  }

  // Add in-transit from pending bypass outbounds, courier shipments, and cloud transfers
  for (const o of pendingOutboundsToBooth) {
    const bId = o.targetBoothId || '';
    if (singleTargetBooth && !lineMatchesBooth(singleTargetBooth, booths, o, bId || null)) {
      continue;
    }
    if (scopeBoothId === 'ALL' && bId && !targetBoothIds.has(bId)) continue;
    const target = resolveRow(o, true);
    if (target) target.inTransitQty += Math.max(0, Math.round(o.qty));
  }

  for (const s of pendingBoothShipments) {
    const bId = s.targetBoothId || '';
    if (scopeBoothId === 'ALL' && bId && !targetBoothIds.has(bId)) continue;
    if (singleTargetBooth && bId && bId !== singleTargetBooth.id) continue;
    for (const line of s.itemsSummary || []) {
      if (singleTargetBooth && !lineMatchesBooth(singleTargetBooth, booths, line, bId || null)) {
        continue;
      }
      const target = resolveRow(line, true);
      if (target) target.inTransitQty += Math.max(0, Math.round(line.qty));
    }
  }

  for (const t of pendingCloudTransfers) {
    if (scopeBoothId !== 'ALL' && t.toLocationId !== scopeBoothId) continue;
    if (scopeBoothId === 'ALL' && !targetBoothIds.has(t.toLocationId)) continue;
    const targetBooth = boothById.get(t.toLocationId);
    for (const line of t.items || []) {
      const remaining = Math.max(0, Math.round(line.qtySent - line.qtyReceived));
      if (remaining <= 0) continue;
      if (targetBooth && !lineMatchesBooth(targetBooth, booths, line, null)) continue;
      const target = resolveRow(line, true);
      if (target) {
        target.inTransitQty += remaining;
      }
    }
  }

  // Per-booth allowlists are checked via lineMatchesBooth using both explicit IDs and brand keywords

  // Finalize soldQty and sisaQty by filtering Dashboard sales strictly to items stocked & sold in each Booth
  for (const row of rows) {
    let remainingPool = row.dashboardSales;
    let sisaSum = 0;
    let soldSum = 0;
    let latestDate: string | undefined;
    let latestBy: string | undefined;
    const rowSaleEvents = salesTimestampsByRowId.get(row.id) || [];

    for (const b of booths) {
      const key = `${b.id}::${row.id}`;
      const totalIn = totalPerBoothRow.get(key) || 0;
      const latestOp = latestPerBoothRow.get(key);
      const hasBoothPresence = totalIn > 0 || latestOp !== undefined;
      const isAllowedInBooth = lineMatchesBooth(b, booths, { itemId: row.id, namaBarang: row.namaBarang }, null);
      const inScope = targetBoothIds.has(b.id);

      if (!hasBoothPresence || !isAllowedInBooth) {
        continue;
      }

      let boothSisa = 0;
      let boothSold = 0;

      if (latestOp) {
        const postIn = postOpnamePerBoothRow.get(key) || 0;
        const preSalesAvail = Math.max(0, latestOp.fisik + postIn);

        let postSalesMax = 0;
        let preBaseline = 0;
        if (latestOp.dashboardSalesBaseline !== undefined) {
          preBaseline = Math.min(totalIn, latestOp.dashboardSalesBaseline);
          postSalesMax = Math.max(0, row.dashboardSales - latestOp.dashboardSalesBaseline);
        } else {
          // Legacy opname saved before dashboardSalesBaseline tracking
          postSalesMax = rowSaleEvents
            .filter((ev) => ev.createdAt > latestOp.createdAt)
            .reduce((sum, ev) => sum + ev.qty, 0);
          preBaseline = Math.max(0, Math.min(totalIn, row.dashboardSales - postSalesMax));
        }

        const preSold = Math.min(remainingPool, preBaseline);
        remainingPool = Math.max(0, remainingPool - preSold);

        const postSold = Math.min(preSalesAvail, postSalesMax, remainingPool);
        remainingPool = Math.max(0, remainingPool - postSold);

        boothSisa = Math.max(0, preSalesAvail - postSold);
        boothSold = preSold + postSold;

        if (inScope && (!latestDate || latestOp.opnameDate > latestDate)) {
          latestDate = latestOp.opnameDate;
          latestBy = latestOp.countedBy;
        }
      } else {
        const absorbed = Math.min(totalIn, remainingPool);
        remainingPool = Math.max(0, remainingPool - absorbed);
        boothSold = absorbed;
        boothSisa = Math.max(0, totalIn - absorbed);
      }

      if (inScope) {
        sisaSum += boothSisa;
        soldSum += boothSold;
      }
    }

    row.soldQty = soldSum;
    row.sisaQty = sisaSum;
    row.usedQty = Math.max(0, row.totalReceivedQty - row.sisaQty);
    row.opnameVarianceQty = Math.max(0, row.totalReceivedQty - row.sisaQty - row.soldQty);
    row.lastOpnameDate = latestDate;
    row.lastOpnameBy = latestBy;
  }

  rows.sort((a, b) =>
    (a.namaBarang || '')
      .trim()
      .localeCompare((b.namaBarang || '').trim(), 'id-ID', {
        sensitivity: 'base',
        numeric: true,
      })
  );

  if (includeAllCatalogRows) {
    return rows;
  }

  // Strictly show only items that have actual Booth activity (sent, received, or opnamed)
  return rows.filter(
    (r) =>
      r.inTransitQty > 0 ||
      r.totalReceivedQty > 0 ||
      r.sisaQty !== 0 ||
      r.soldQty > 0 ||
      r.lastOpnameDate !== undefined
  );
}
