export interface DateColumnsConfig {
  eventName?: string;
  eventStartDate?: string; // YYYY-MM-DD
  eventEndDate?: string; // YYYY-MM-DD
  dcAwalDate: string;
  dcTambahanDates: string[];
  ibtDates: string[];
  outDates: string[];
  fisikDates?: string[];
}

export interface StockItem {
  id: string;
  no: number;
  barcode: string;
  plu: string;
  namaBarang: string;
  alokasiDcAwal: number;
  alokasiDcTambahan: Record<string, number>;
  alokasiIbt: Record<string, number>;
  out: Record<string, number>;
  sales: number | null;
  fisik: number | null;
  fisikByDate?: Record<string, number>;
  fisikAkhir?: number | null;
  soh: number | null;
  updatedAt: string;
}

export interface ComputedStockItem extends StockItem {
  totalAlokasiDc: number;
  totalAlokasiIbt: number;
  totalItem: number;
  totalOut: number;
  sisa: number;
  computedSoh: number;
  latestFisik: number | null;
  latestFisikDate: string | null;
  effectiveFisikAkhir: number | null;
  selisih: number;
}

export type StockActionType =
  | 'DC_AWAL'
  | 'DC_TAMBAHAN'
  | 'IBT'
  | 'OUT'
  | 'SALES'
  | 'FISIK'
  | 'SOH';

export interface AiParsedEntry {
  id: string; // client-assigned temp id for editing/selection
  selected: boolean;
  matchedItemId: string;
  isNewItem: boolean;
  barcode: string;
  plu: string;
  namaBarang: string;
  actionType: StockActionType;
  dateSlot: string;
  qty: number;
  modeValue: 'ADD' | 'SET';
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  note: string;
  warning: string;
}

export interface AiAuditFinding {
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  skuLabel: string;
  issue: string;
  recommendation: string;
}

export interface AiAuditReport {
  headline: string;
  findings: AiAuditFinding[];
  generatedAt: string;
}

export interface OutboundRecord {
  id: string;
  referenceNo: string;
  createdAt: string;
  dateSlot: string;
  itemId: string;
  barcode: string;
  plu: string;
  namaBarang: string;
  qty: number;
  recipient: string;
  notes: string;
  shipmentId?: string;
  destinationStorage?: ShipmentDestinationType;
  eventReceivedAt?: string;
  eventReceivedByName?: string;
  eventReceivedQty?: number;
  bypassToBooth?: boolean;
  targetBoothId?: string;
  targetBoothName?: string;
  transferDocNumber?: string;
}

export interface PlacePoint {
  placeId?: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
}

export type ShipmentStatus = 'DISIAPKAN' | 'DALAM_PERJALANAN' | 'TIBA_TUJUAN' | 'SELESAI';

export type ShipmentDestinationType = 'STORAGE_EVENT' | 'STORAGE_BOOTH' | 'LAINNYA';

export type TransporterTaskType =
  | 'KIRIM_BARANG'
  | 'KIRIM_NON_STOK'
  | 'AMBIL_BARANG'
  | 'ANTAR_ORANG';

export interface TrackingLog {
  id: string;
  timestamp: string;
  message: string;
  status: ShipmentStatus;
}

export interface ShipmentReceiptLine {
  itemId: string;
  barcode?: string;
  plu: string;
  namaBarang: string;
  qtySent: number;
  qtyReceived: number;
}

export interface ShipmentEventReceipt {
  receivedByUid?: string;
  receivedByName: string;
  receivedByRole: string;
  receivedAt: string;
  notes?: string;
  hasDiscrepancy?: boolean;
  items: ShipmentReceiptLine[];
  totalReceivedQty: number;
}

export interface HandoverSignatureSlot {
  dataUrl: string;
  signerName?: string;
  signedAt: string;
}

export interface HandoverSignatures {
  sender?: HandoverSignatureSlot;
  courier?: HandoverSignatureSlot;
  recipient?: HandoverSignatureSlot;
}

export interface CourierShipment {
  id: string;
  resi: string;
  courierName: string;
  courierPhone: string;
  vehicleLabel: string;
  status: ShipmentStatus;
  taskType?: TransporterTaskType;
  taskNote?: string;
  sourceStorage?: 'STORAGE_TOKO' | 'STORAGE_EVENT';
  destinationStorage?: ShipmentDestinationType;
  targetBoothId?: string;
  targetBoothName?: string;
  linkedEventTransferId?: string;
  createdAt: string;
  outboundIds: string[];
  itemsSummary: Array<{
    itemId: string;
    plu: string;
    namaBarang: string;
    qty: number;
  }>;
  origin: PlacePoint;
  destination: PlacePoint;
  kmStart?: number;
  kmEnd?: number;
  distanceKm?: number;
  distanceMeters?: number;
  durationMillis?: number;
  currentPosition?: { lat: number; lng: number };
  progressPercent: number;
  trackingMode: 'IDLE' | 'SIMULATION' | 'LIVE_GPS';
  logs: TrackingLog[];
  eventReceipt?: ShipmentEventReceipt;
  eventStockCredited?: boolean;
  podPhotoDataUrl?: string;
  podPhotoCaption?: string;
  podPhotoTakenAt?: string;
  podPhotoTakenBy?: string;
  signatures?: HandoverSignatures;
}

export interface SheetConnection {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  sheetName: string;
  availableTabs: string[];
  lastSyncedAt?: string;
}

export type SaleChannel = 'KASIR_TOKO' | 'MARKETPLACE' | 'WHATSAPP' | 'GROSIR';
export type PaymentMethod = 'TUNAI' | 'QRIS' | 'TRANSFER' | 'KARTU';

export interface SaleRecord {
  id: string;
  invoiceNo: string;
  createdAt: string;
  saleDateSlot?: string;
  itemId: string;
  barcode: string;
  plu: string;
  namaBarang: string;
  qty: number;
  unitPrice: number;
  totalAmount: number;
  customerName: string;
  channel: SaleChannel;
  paymentMethod: PaymentMethod;
  deductedOutDateSlot?: string;
  notes: string;
}

export interface DailyOpnameLine {
  itemId: string;
  barcode: string;
  plu: string;
  namaBarang: string;
  systemSisa: number;
  sohUsed: number;
  fisik: number;
  selisih: number;
  note: string;
  dashboardSalesBaseline?: number;
}

export interface DailyOpnameSession {
  id: string;
  referenceNo: string;
  opnameDate: string; // YYYY-MM-DD
  shiftLabel: string;
  countedBy: string;
  notes: string;
  createdAt: string;
  syncedToDashboard: boolean;
  totalSkuCounted: number;
  matchedCount: number;
  varianceCount: number;
  totalShortage: number;
  totalSurplus: number;
  boothId?: string;
  boothName?: string;
  lines: DailyOpnameLine[];
}

export interface BoothProfile {
  id: string;
  code: string;
  name: string;
  address: string;
  isActive: boolean;
  hasOwnEventStorage?: boolean;
  createdAt: string;
  source?: 'cloud' | 'local';
  allowedItemIds?: string[];
  brandKeywords?: string[];
}

export type BoothReceiptSource = 'STORAGE_TOKO' | 'STORAGE_EVENT';

export interface BoothReceiptLine {
  itemId: string;
  barcode: string;
  plu: string;
  namaBarang: string;
  qtySent: number;
  qtyReceived: number;
  note?: string;
}

export interface BoothReceiptCorrectionEntry {
  id: string;
  correctedAt: string; // ISO
  correctedByName: string;
  correctedByRole: string;
  reason: string;
  beforeTotalQty: number;
  afterTotalQty: number;
  syncedOriginOut?: boolean;
  changes: Array<{
    itemId: string;
    namaBarang: string;
    beforeQty: number;
    afterQty: number;
  }>;
}

export interface BoothReceiptRecord {
  id: string;
  referenceNo: string;
  boothId: string;
  boothName: string;
  sourceType: BoothReceiptSource;
  sourceName: string;
  receivedDate: string; // YYYY-MM-DD
  receivedAt: string; // ISO
  receivedByName: string;
  notes?: string;
  linkedOutboundId?: string;
  linkedShipmentId?: string;
  linkedTransferId?: string;
  dispatchedAt?: string;
  deductedFromOrigin?: boolean;
  items: BoothReceiptLine[];
  totalReceivedQty: number;
  signatures?: HandoverSignatures;
  lastCorrectedAt?: string;
  correctionHistory?: BoothReceiptCorrectionEntry[];
}

export type JastiperKeepStatus = 'ACTIVE' | 'SOLD' | 'CANCELLED';

export interface JastiperKeepLine {
  itemId: string;
  barcode: string;
  plu: string;
  namaBarang: string;
  qty: number;
}

export interface JastiperKeepRecord {
  id: string;
  referenceNo: string;
  jastiperName: string;
  contact: string;
  dateSlot: string;
  dueDate?: string; // YYYY-MM-DD optional batas keep
  notes: string;
  status: JastiperKeepStatus;
  items: JastiperKeepLine[];
  totalQty: number;
  createdAt: string;
  resolvedAt?: string;
  resolvedChannel?: SaleChannel;
  resolvedPaymentMethod?: PaymentMethod;
  resolvedUnitPrice?: number;
  resolvedTotalAmount?: number;
  linkedSaleInvoiceNos?: string[];
  linkedOutboundIds?: string[];
  cancelReason?: string;
}

export interface EventArchiveEntry {
  id: string;
  eventName: string;
  periodLabel: string;
  archivedAt: string;
  totalSkus: number;
  totalSalesRecords: number;
  totalSalesQty: number;
  totalSalesAmount: number;
  totalOutbounds: number;
  totalOutboundQty: number;
  totalShipments: number;
  totalBooths: number;
  totalOpnames: number;
  totalBoothReceipts: number;
}

