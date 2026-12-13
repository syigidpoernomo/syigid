export interface DateColumnsConfig {
  eventName?: string;
  eventStartDate?: string; // YYYY-MM-DD
  eventEndDate?: string; // YYYY-MM-DD
  dcAwalDate: string;
  dcTambahanDates: string[];
  ibtDates: string[];
  outDates: string[];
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
  soh: number | null;
  updatedAt: string;
}

export interface ComputedStockItem extends StockItem {
  totalAlokasiDc: number;
  totalAlokasiIbt: number;
  totalItem: number;
  totalOut: number;
  sisa: number;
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
}

export interface PlacePoint {
  placeId?: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
}

export type ShipmentStatus = 'DISIAPKAN' | 'DALAM_PERJALANAN' | 'TIBA_TUJUAN' | 'SELESAI';

export interface TrackingLog {
  id: string;
  timestamp: string;
  message: string;
  status: ShipmentStatus;
}

export interface CourierShipment {
  id: string;
  resi: string;
  courierName: string;
  courierPhone: string;
  vehicleLabel: string;
  status: ShipmentStatus;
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

