export type Lang = 'en' | 'te' | 'hi';
export type OrderMode = 'print' | 'service';
export type ServiceKind = 'pan' | 'voter' | 'passport' | 'other';
export type MergeLayout = 'id-vertical' | 'id-horizontal' | 'merge-pages';

export interface Shop {
  id: string;
  name: string;
  slug: string;
  phone?: string;
  upi_id?: string | null;
  is_open?: boolean;
  bw_price?: number;
  color_price?: number;
  bw_single_price?: number;
  bw_double_price?: number;
  color_single_price?: number;
  color_double_price?: number;
}

export interface CustomerFile {
  id: string;
  file: File;
  name?: string;
  size?: number;
  type?: string;
  url?: string;
  path?: string;
  pages: number;
  printType: 'color' | 'bw';
  sides: 'single' | 'double';
  colorMode?: 'color' | 'bw';
  duplex?: 'single' | 'double';
  copies: number;
  addedAt: number;
}

export interface OrderItem {
  id: string;
  file_name: string;
  file_path: string;
  name?: string;
  pages?: number;
  copies?: number;
  print_type: 'color' | 'bw';
  sides: 'single' | 'double';
  unit_price?: number;
  line_total?: number;
  price?: number;
  [key: string]: unknown;
}

export interface Order {
  id: string;
  order_number: string;
  shop_id?: string;
  customer_name?: string;
  customer_phone?: string | null;
  payment_method?: 'upi' | 'counter' | string;
  payment_status?: string;
  status?: string;
  total: number;
  total_amount?: number;
  created_at: string;
  items?: OrderItem[];
}

export interface Earning {
  id?: string;
  amount: number;
  paid_at: string;
  date?: string;
  source?: string;
}

export interface CounterPreset {
  id: string;
  name: string;
  label?: string;
  paperSize: 'A4' | 'A3' | 'LETTER' | 'LEGAL';
  layout: MergeLayout;
  rotationDeg: 0 | 90 | 180 | 270;
  fitMode: 'contain' | 'cover';
  verticalAlign: 'top' | 'center';
  brightness: number;
  contrast: number;
  forceBw: boolean;
  colorMode?: 'color' | 'bw';
  duplex?: 'single' | 'double';
  copies?: number;
}

export interface SheetEditorOptions {
  enabled: boolean;
  paperSize: 'A4' | 'A3' | 'LETTER' | 'LEGAL';
  layout: MergeLayout;
  pageFilter: string;
  verticalAlign: 'top' | 'center';
  swapOrder: boolean;
  rotationDeg: 0 | 90 | 180 | 270;
  fitMode: 'contain' | 'cover';
  forceBw: boolean;
  brightness: number;
  contrast: number;
}

export const DEFAULT_SHEET_EDITOR: SheetEditorOptions = {
  enabled: false,
  paperSize: 'A4',
  layout: 'id-vertical',
  pageFilter: '',
  verticalAlign: 'center',
  swapOrder: false,
  rotationDeg: 0,
  fitMode: 'contain',
  forceBw: false,
  brightness: 100,
  contrast: 100,
};

export interface StudioSourceFile {
  id: string;
  name: string;
  filePath: string;
  printType: 'color' | 'bw';
  sides: 'single' | 'double';
  copies: number;
  pages: number;
}

export const DEFAULT_PRESETS: CounterPreset[] = [
  {
    id: 'a4-bw-1',
    name: 'A4 B&W Single',
    paperSize: 'A4',
    layout: 'merge-pages',
    rotationDeg: 0,
    fitMode: 'contain',
    verticalAlign: 'center',
    brightness: 100,
    contrast: 100,
    forceBw: true,
  },
  {
    id: 'a4-id-v',
    name: 'ID 2-in-1 Vertical',
    paperSize: 'A4',
    layout: 'id-vertical',
    rotationDeg: 0,
    fitMode: 'contain',
    verticalAlign: 'center',
    brightness: 100,
    contrast: 100,
    forceBw: false,
  },
];

export interface PichiqrDesktopApi {
  isDesktop?: boolean;
  print?: (payload: unknown) => Promise<unknown> | unknown;
  printCompiledPdf?: (payload: unknown) => Promise<unknown> | unknown;
  ensureOrderFolder?: (payload: unknown) => Promise<{ orderDir?: string } | any>;
  openFolder?: (path?: string) => Promise<unknown> | unknown;
  deleteOrderFolder?: (payload: unknown) => Promise<unknown> | unknown;
  saveOriginalFile?: (payload: unknown) => Promise<unknown> | unknown;
  saveOrganizedFile?: (payload: unknown) => Promise<unknown> | unknown;
  onProtocolUrl?: (cb: (rawUrl: string) => void) => (() => void) | void;
  [key: string]: any;
}

declare global {
  interface Window {
    pichiqrDesktop?: PichiqrDesktopApi;
  }
}