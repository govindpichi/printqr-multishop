declare global {
  interface Window {
    pichiqrDesktop?: {
      isDesktop?: boolean;
      getOrdersRoot: () => Promise<string>;
      ensureOrderFolder: (payload: { orderNumber: string; firstName?: string }) => Promise<{ folderName: string; orderDir: string; originalsDir: string; organizedDir: string }>;
      saveOriginalFile: (payload: { orderNumber: string; firstName?: string; fileName: string; base64Data: string }) => Promise<unknown>;
      saveOrganizedFile: (payload: { orderNumber: string; firstName?: string; fileName: string; base64Data: string }) => Promise<unknown>;
      listOrderFiles: (payload: { orderNumber: string; firstName?: string }) => Promise<{ originals: Array<{ name: string; fullPath: string; size: number; modifiedAt: number }>; organized: Array<{ name: string; fullPath: string; size: number; modifiedAt: number }> }>;
      openFolder: (targetPath: string) => Promise<unknown>;
      deleteOrderFolder: (payload: { orderNumber: string; firstName?: string }) => Promise<{ deleted: boolean }>;
    };
  }
}

﻿import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { supabase, configured } from './supabase';
import PrintStudio, { clearStudioDraft, hasStudioDraft, type StudioSourceFile } from './PrintStudio';
import OrganizePage from './OrganizePage';
import {
  Printer,
  QrCode,
  Upload,
  FileText,
  Store,
  LogOut,
  Plus,
  Check,
  Clock3,
  RefreshCw,
  ExternalLink,
  Trash2,
  Volume2,
  MessageCircle,
  Download,
  Image as ImageIcon,
  Layers,
  RotateCw,
  ArrowLeftRight,
  Sliders,
  ChevronDown,
  ChevronUp,
  ArrowDown,
  Sparkles,
  Camera,
  Copy,
  ShieldAlert,
  X,
} from 'lucide-react';
import { OwnerStickyAd } from './OwnerStickyAd';

type Shop = {
  id: string;
  name: string;
  slug: string;
  bw_price: number;
  color_price: number;
  bw_single_price: number;
  color_single_price: number;
  bw_double_price: number;
  color_double_price: number;
  upi_id: string | null;
};

type OrderItem = {
  id: string;
  file_name: string;
  file_path: string;
  print_type: string;
  sides: string;
  pages: number;
  copies: number;
  unit_price: number;
  line_total: number;
};

type Order = {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string | null;
  status: string;
  total: number;
  created_at: string;
  payment_method: string;
  payment_status: string;
  paid_at: string | null;
  items?: OrderItem[];
};

type Earning = { amount: number; paid_at: string };
type Lang = 'en' | 'te' | 'hi';
type OrderMode = 'print' | 'service';
type ServiceKind = 'pan' | 'voter' | 'passport' | 'other';
type MergeLayout = 'id-vertical' | 'id-horizontal' | 'merge-pages';
type PaperSizeKey =
  | 'A4'
  | 'A3'
  | 'A5'
  | 'A6'
  | 'B5'
  | 'Letter'
  | 'Legal'
  | 'Executive'
  | '4x6';

type CustomerFile = {
  id: string;
  file: File;
  printType: 'bw' | 'color';
  sides: 'single' | 'double';
  pages: number;
  copies: number;
  addedAt: number;
};

type SheetEditorOptions = {
  enabled: boolean;
  paperSize: PaperSizeKey;
  layout: MergeLayout;
  pageFilter: string;
  swapOrder: boolean;
  rotationDeg: 0 | 90 | 180 | 270;
  fitMode: 'contain' | 'cover';
  verticalAlign: 'top' | 'center';
  brightness: number;
  contrast: number;
  forceBw: boolean;
};

type CounterPreset = {
  id: string;
  name: string;
  paperSize: PaperSizeKey;
  layout: MergeLayout;
  rotationDeg: 0 | 90 | 180 | 270;
  fitMode: 'contain' | 'cover';
  verticalAlign: 'top' | 'center';
  brightness: number;
  contrast: number;
  forceBw: boolean;
};

type DirectPrintSheetData = {
  title: string;
  subtitle: string;
  paperSize: PaperSizeKey;
  pages: {
    index: number;
    slots: {
      label: string;
      dataUrl: string;
      aspectRatio: number;
    }[];
    layout: MergeLayout;
    verticalAlign: 'top' | 'center';
    fitMode: 'contain' | 'cover';
  }[];
};

const PAPER_DIMENSIONS_MM: Record<PaperSizeKey, { w: number; h: number; label: string }> = {
  A4: { w: 210, h: 297, label: 'A4 (210×297 mm)' },
  A3: { w: 297, h: 420, label: 'A3 (297×420 mm)' },
  A5: { w: 148, h: 210, label: 'A5 (148×210 mm)' },
  A6: { w: 105, h: 148, label: 'A6 (105×148 mm)' },
  B5: { w: 176, h: 250, label: 'B5 (176×250 mm)' },
  Letter: { w: 215.9, h: 279.4, label: 'Letter (8.5×11 in)' },
  Legal: { w: 215.9, h: 355.6, label: 'Legal (8.5×14 in)' },
  Executive: { w: 184.15, h: 266.7, label: 'Executive (7.25×10.5 in)' },
  '4x6': { w: 101.6, h: 152.4, label: '4×6 Photo (102×152 mm)' },
};

const DEFAULT_SHEET_EDITOR: SheetEditorOptions = {
  enabled: false,
  paperSize: 'A4',
  layout: 'id-vertical',
  pageFilter: '',
  swapOrder: false,
  rotationDeg: 0,
  fitMode: 'contain',
  verticalAlign: 'top',
  brightness: 100,
  contrast: 100,
  forceBw: false,
};

const DEFAULT_PRESETS: CounterPreset[] = [
  {
    id: 'preset-id-2up',
    name: 'A4 2-in-1 ID / Scan',
    paperSize: 'A4',
    layout: 'id-vertical',
    rotationDeg: 0,
    fitMode: 'contain',
    verticalAlign: 'top',
    brightness: 106,
    contrast: 118,
    forceBw: true,
  },
  {
    id: 'preset-side-by-side',
    name: 'A4 Side-by-Side',
    paperSize: 'A4',
    layout: 'id-horizontal',
    rotationDeg: 0,
    fitMode: 'contain',
    verticalAlign: 'center',
    brightness: 100,
    contrast: 105,
    forceBw: false,
  },
  {
    id: 'preset-4x6-photo',
    name: '4×6 Photo Sheet',
    paperSize: '4x6',
    layout: 'merge-pages',
    rotationDeg: 0,
    fitMode: 'cover',
    verticalAlign: 'center',
    brightness: 102,
    contrast: 106,
    forceBw: false,
  },
];

const A4_PORTRAIT: [number, number] = [595.28, 841.89];
const AD_KEY = '2756e85de994311245de8de64f3cd0c9';
const AD_SCRIPT_SRC = 'https://bauval.org/22/2756e85de994311245de8de64f3cd0c9';

const SERVICE_TAG_PREFIX = '[[SVC:';
const SERVICE_TAG_SUFFIX = ']]';

const SERVICE_KIND_LABELS: Record<ServiceKind, string> = {
  pan: 'PAN Card',
  voter: 'Voter ID',
  passport: 'Passport',
  other: 'Application / Service',
};

function getServiceLabel(kind?: string, fallbackName?: string): string {
  if (!kind) return fallbackName || 'Print Order';
  const normalized = kind.toLowerCase() as ServiceKind;
  return SERVICE_KIND_LABELS[normalized] || kind.toUpperCase();
}

function encodeCustomerNameForRpc(
  rawName: string,
  mode: OrderMode,
  serviceKind: ServiceKind,
  serviceNote: string
): string {
  const cleanName = rawName.trim();
  if (mode !== 'service') return cleanName;
  const payload = JSON.stringify({
    kind: serviceKind,
    note: serviceNote.trim().slice(0, 120),
    name: cleanName,
  });
  return `${SERVICE_TAG_PREFIX}${payload}${SERVICE_TAG_SUFFIX} ${cleanName}`.trim();
}

function parseCustomerDisplay(storedName: string): {
  isService: boolean;
  serviceLabel: string;
  serviceNote: string;
  displayName: string;
} {
  if (!storedName.startsWith(SERVICE_TAG_PREFIX)) {
    return { isService: false, serviceLabel: '', serviceNote: '', displayName: storedName };
  }
  const endIdx = storedName.indexOf(SERVICE_TAG_SUFFIX);
  if (endIdx === -1) {
    return { isService: true, serviceLabel: 'Service Doc', serviceNote: '', displayName: storedName };
  }
  const rawJson = storedName.slice(SERVICE_TAG_PREFIX.length, endIdx);
  const trailingName = storedName.slice(endIdx + SERVICE_TAG_SUFFIX.length).trim();
  try {
    const parsed = JSON.parse(rawJson);
    return {
      isService: true,
      serviceLabel: getServiceLabel(parsed.kind, 'Application / Service'),
      serviceNote: typeof parsed.note === 'string' ? parsed.note : '',
      displayName:
        (typeof parsed.name === 'string' && parsed.name.trim()) || trailingName || 'Customer',
    };
  } catch {
    return {
      isService: true,
      serviceLabel: 'Application / Service',
      serviceNote: '',
      displayName: trailingName || storedName,
    };
  }
}

function parsePageFilterIndices(rawFilter: string, totalPages: number): number[] {
  if (totalPages <= 0) return [];
  const trimmed = rawFilter.trim();
  if (!trimmed) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const picked = new Set<number>();
  for (const part of trimmed.split(',')) {
    const token = part.trim();
    if (!token) continue;
    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Math.max(1, Number(rangeMatch[1]));
      const end = Math.min(totalPages, Number(rangeMatch[2]));
      if (start <= end) {
        for (let p = start; p <= end; p++) picked.add(p - 1);
      }
      continue;
    }
    const singlePage = Number(token);
    if (Number.isInteger(singlePage) && singlePage >= 1 && singlePage <= totalPages) {
      picked.add(singlePage - 1);
    }
  }
  const sorted = Array.from(picked).sort((a, b) => a - b);
  return sorted.length > 0 ? sorted : Array.from({ length: totalPages }, (_, i) => i);
}

const CUSTOMER_COPY: Record<
  Lang,
  {
    onlineOrder: string;
    subtitle: string;
    stepLanguage: string;
    stepMode: string;
    stepFiles: string;
    stepDetails: string;
    nextArrowHint: string;
    modePrint: string;
    modeService: string;
    serviceTypeLabel: string;
    servicePan: string;
    serviceVoter: string;
    servicePassport: string;
    serviceOther: string;
    serviceNoteLabel: string;
    serviceNotePlaceholder: string;
    serviceUploadHint: string;
    serviceSubmitBtn: string;
    choosePhotosBtn: string;
    takePhotoBtn: string;
    chooseDocsBtn: string;
    whatsappQuickHint: string;
    duplicateNotice: (count: number) => string;
    applyAllBw: string;
    applyAllColor: string;
    applyCopiesAll: string;
    fileRules: string;
    formatNote: string;
    filePreview: string;
    previewHint: string;
    previous: string;
    next: string;
    pageCount: (n: number) => string;
    uploadedFiles: string;
    filesCount: (n: number) => string;
    bw: string;
    color: string;
    singleSideShort: string;
    doubleSideShort: string;
    copiesShort: string;
    removeFile: string;
    estSheets: string;
    estTotal: string;
    paymentLabel: string;
    upiOption: string;
    upiDesc: string;
    counterOption: string;
    counterDesc: string;
    upiNotConfigured: string;
    yourName: string;
    namePlaceholder: string;
    footerNote: string;
    submittingBtn: string;
    submitBtn: string;
    orderReceivedTitle: string;
    orderNumberMsg: (orderNo: string, total: string) => string;
    serviceReceivedMsg: (orderNo: string) => string;
    waitUntilFinalized: string;
    upiApprovedInstruction: (amount: string) => string;
    payUpiBtn: (amount: string) => string;
    upiFallback: (upiId: string) => string;
    copyUpiBtn: string;
    counterInstruction: string;
    sendWhatsappBtn: string;
    anotherOrderBtn: string;
  }
> = {
  en: {
    onlineOrder: 'SHOP COUNTER ORDER',
    subtitle: 'Send print files or service documents in a few easy steps.',
    stepLanguage: '1. Choose language',
    stepMode: '2. Print or Service',
    stepFiles: '3. Select files & copies',
    stepDetails: '4. Payment & your name',
    nextArrowHint: 'Tap to move to the next step',
    modePrint: 'Print order',
    modeService: 'Service documents',
    serviceTypeLabel: 'What service is this for?',
    servicePan: 'PAN Card',
    serviceVoter: 'Aadhaar / Voter',
    servicePassport: 'Passport',
    serviceOther: 'Other',
    serviceNoteLabel: 'Service note (optional)',
    serviceNotePlaceholder: 'e.g. Photo + signature, new application',
    serviceUploadHint: 'Pick photos or PDFs so the shop can handle them directly.',
    serviceSubmitBtn: 'Send service documents',
    choosePhotosBtn: 'WhatsApp / Photos',
    takePhotoBtn: 'Camera Scan',
    chooseDocsBtn: 'PDF / Docs',
    whatsappQuickHint:
      'Tip for WhatsApp/Gallery: tap "WhatsApp / Photos" to pick recent images fast without digging through folders.',
    duplicateNotice: (count) =>
      `${count} duplicate file(s) with the same name and size were skipped automatically.`,
    applyAllBw: 'All B&W',
    applyAllColor: 'All Colour',
    applyCopiesAll: 'Set copies for all',
    fileRules: 'PDF, JPG, JPEG, PNG, WEBP, BMP · max 20 MB each · up to 30 files',
    formatNote:
      'Photos default to single-side and PDFs default to double-side. The shop sets the final price at the counter.',
    filePreview: 'File preview',
    previewHint: 'Use Previous / Next or the slider to view files.',
    previous: 'Previous',
    next: 'Next',
    pageCount: (n) => `${n} page(s)`,
    uploadedFiles: 'Selected files',
    filesCount: (n) => `${n} file(s)`,
    bw: 'B&W',
    color: 'Colour',
    singleSideShort: 'Single-side',
    doubleSideShort: 'Double-side',
    copiesShort: 'Copies',
    removeFile: 'Remove file',
    estSheets: 'Estimated sheets',
    estTotal: 'Estimated total (before final approval)',
    paymentLabel: 'Payment method',
    upiOption: 'Pay using UPI',
    upiDesc: 'GPay, PhonePe, Paytm',
    counterOption: 'Cash at counter',
    counterDesc: 'Pay at the counter',
    upiNotConfigured: 'UPI is not set up for this shop yet. Please choose Cash at counter.',
    yourName: 'Your name (or person at counter)',
    namePlaceholder: 'Enter name so shop can match your order',
    footerNote:
      'Final amount, bulk discounts, big paper, or image layout are confirmed by the shop owner.',
    submittingBtn: 'Sending…',
    submitBtn: 'Send print order',
    orderReceivedTitle: 'Received by shop!',
    orderNumberMsg: (orderNo, total) => `Order #${orderNo} · Estimate: ${total}`,
    serviceReceivedMsg: (orderNo) => `Reference #${orderNo} · Documents received.`,
    waitUntilFinalized: 'Wait until amount is finalized by the shop owner.',
    upiApprovedInstruction: (amount) =>
      `Final amount (${amount}) is ready. Tap below to pay via UPI.`,
    payUpiBtn: (amount) => `Pay ${amount} via UPI`,
    upiFallback: (upiId) => `UPI ID: ${upiId}`,
    copyUpiBtn: 'Copy UPI ID',
    counterInstruction: 'Wait until amount is finalized, then pay in cash at the counter.',
    sendWhatsappBtn: 'Send details via WhatsApp',
    anotherOrderBtn: 'Send another',
  },
  te: {
    onlineOrder: 'షాప్ కౌంటర్ ఆర్డర్',
    subtitle: 'సులభమైన దశల్లో ప్రింట్ ఫైళ్లు లేదా సర్వీస్ డాక్యుమెంట్లు పంపండి.',
    stepLanguage: '1. భాష ఎంచుకోండి',
    stepMode: '2. ప్రింట్ లేదా సర్వీస్',
    stepFiles: '3. ఫైళ్లు & కాపీలు',
    stepDetails: '4. చెల్లింపు & మీ పేరు',
    nextArrowHint: 'తదుపరి దశకు వెళ్లండి',
    modePrint: 'ప్రింట్ ఆర్డర్',
    modeService: 'సర్వీస్ డాక్యుమెంట్లు',
    serviceTypeLabel: 'ఏ సేవ కోసం డాక్యుమెంట్లు?',
    servicePan: 'PAN కార్డ్',
    serviceVoter: 'ఆధార్ / ఓటర్ ID',
    servicePassport: 'పాస్‌పోర్ట్',
    serviceOther: 'ఇతర సేవ',
    serviceNoteLabel: 'నోట్ (ఐచ్ఛికం)',
    serviceNotePlaceholder: 'ఉదా: ఫోటో + సంతకం, కొత్త అప్లికేషన్',
    serviceUploadHint: 'షాప్ వారు నేరుగా ప్రాసెస్ చేయడానికి ఫోటోలు లేదా PDF ఫైళ్లు ఎంచుకోండి.',
    serviceSubmitBtn: 'సర్వీస్ డాక్యుమెంట్లు పంపండి',
    choosePhotosBtn: 'WhatsApp / ఫోటోలు',
    takePhotoBtn: 'కెమెరా స్కాన్',
    chooseDocsBtn: 'PDF / డాక్యుమెంట్లు',
    whatsappQuickHint:
      'WhatsApp/గ్యాలరీ చిట్కా: ఫోల్డర్లలో వెతక్కుండా త్వరగా ఫోటోలు ఎంచుకోవడానికి "WhatsApp / ఫోటోలు" నొక్కండి.',
    duplicateNotice: (count) =>
      `ఒకే పేరు మరియు సైజు ఉన్న ${count} డూప్లికేట్ ఫైళ్లు ఆటోమేటిక్‌గా విస్మరించబడ్డాయి.`,
    applyAllBw: 'అన్నీ B&W',
    applyAllColor: 'అన్నీ కలర్',
    applyCopiesAll: 'అన్నింటికీ కాపీలు',
    fileRules: 'PDF, JPG, JPEG, PNG, WEBP, BMP · గరిష్టంగా 20 MB · గరిష్టంగా 30 ఫైళ్లు',
    formatNote:
      'ఫోటోలు సింగిల్-సైడ్, PDFలు డబుల్-సైడ్‌గా ఉంటాయి. తుది మొత్తం షాప్ వద్ద నిర్ణయిస్తారు.',
    filePreview: 'ఫైల్ ప్రివ్యూ',
    previewHint: 'మునుపటి / తదుపరి బటన్లు లేదా స్లైడర్ వాడండి.',
    previous: 'మునుపటిది',
    next: 'తదుపరిది',
    pageCount: (n) => `${n} పేజీ(లు)`,
    uploadedFiles: 'ఎంచుకున్న ఫైళ్లు',
    filesCount: (n) => `${n} ఫైళ్లు`,
    bw: 'B&W',
    color: 'కలర్',
    singleSideShort: 'సింగిల్ సైడ్',
    doubleSideShort: 'డబుల్ సైడ్',
    copiesShort: 'కాపీలు',
    removeFile: 'ఫైల్ తీసివేయండి',
    estSheets: 'అంచనా షీట్లు',
    estTotal: 'అంచనా మొత్తం (తుది ఆమోదానికి ముందు)',
    paymentLabel: 'చెల్లింపు విధానం',
    upiOption: 'UPI ద్వారా చెల్లింపు',
    upiDesc: 'GPay, PhonePe, Paytm',
    counterOption: 'కౌంటర్ వద్ద నగదు',
    counterDesc: 'కౌంటర్ వద్ద చెల్లించండి',
    upiNotConfigured: 'ఈ షాప్‌కు UPI ఇంకా సెట్ చేయలేదు. కౌంటర్ వద్ద నగదు ఎంచుకోండి.',
    yourName: 'మీ పేరు (లేదా కౌంటర్ వద్ద ఉన్నవారి పేరు)',
    namePlaceholder: 'షాప్ వారు గుర్తించడానికి పేరు రాయండి',
    footerNote:
      'తుది మొత్తం, బల్క్ డిస్కౌంట్, పెద్ద పేపర్ లేదా లేఅవుట్ షాప్ యజమాని నిర్ధారిస్తారు.',
    submittingBtn: 'పంపుతోంది…',
    submitBtn: 'ప్రింట్ ఆర్డర్ పంపండి',
    orderReceivedTitle: 'షాప్‌కు అందింది!',
    orderNumberMsg: (orderNo, total) => `ఆర్డర్ నంబర్: ${orderNo} · అంచనా: ${total}`,
    serviceReceivedMsg: (orderNo) => `రిఫరెన్స్ నంబర్: ${orderNo} · డాక్యుమెంట్లు అందాయి.`,
    waitUntilFinalized: 'షాప్ యజమాని మొత్తం ఖరారు చేసే వరకు వేచి ఉండండి.',
    upiApprovedInstruction: (amount) =>
      `తుది మొత్తం (${amount}) సిద్ధంగా ఉంది. UPI ద్వారా చెల్లించడానికి కింద నొక్కండి.`,
    payUpiBtn: (amount) => `UPI ద్వారా ${amount} చెల్లించండి`,
    upiFallback: (upiId) => `UPI ID: ${upiId}`,
    copyUpiBtn: 'UPI ID కాపీ చేయండి',
    counterInstruction: 'మొత్తం ఖరారైన తర్వాత కౌంటర్ వద్ద నగదు చెల్లించండి.',
    sendWhatsappBtn: 'WhatsApp ద్వారా వివరాలు పంపండి',
    anotherOrderBtn: 'మరోటి పంపండి',
  },
  hi: {
    onlineOrder: 'शॉप काउंटर ऑर्डर',
    subtitle: 'आसान चरणों में प्रिंट फ़ाइलें या सर्विस दस्तावेज़ भेजें।',
    stepLanguage: '1. भाषा चुनें',
    stepMode: '2. प्रिंट या सर्विस',
    stepFiles: '3. फ़ाइलें और कॉपी',
    stepDetails: '4. भुगतान और आपका नाम',
    nextArrowHint: 'अगले चरण पर जाएं',
    modePrint: 'प्रिंट ऑर्डर',
    modeService: 'सर्विस दस्तावेज़',
    serviceTypeLabel: 'किस सेवा के लिए दस्तावेज़ हैं?',
    servicePan: 'PAN कार्ड',
    serviceVoter: 'आधार / वोटर ID',
    servicePassport: 'पासपोर्ट',
    serviceOther: 'अन्य',
    serviceNoteLabel: 'नोट (वैकल्पिक)',
    serviceNotePlaceholder: 'जैसे: फ़ोटो + साइन, नया आवेदन',
    serviceUploadHint: 'फ़ोटो या PDF फ़ाइलें चुनें ताकि शॉप आसानी से आगे बढ़ा सके।',
    serviceSubmitBtn: 'सर्विस दस्तावेज़ भेजें',
    choosePhotosBtn: 'WhatsApp / फ़ोटो',
    takePhotoBtn: 'कैमरा स्कैन',
    chooseDocsBtn: 'PDF / दस्तावेज़',
    whatsappQuickHint:
      'WhatsApp/गैलरी टिप: फ़ोल्डर में ढूंढे बिना हाल की फ़ोटो चुनने के लिए "WhatsApp / फ़ोटो" दबाएं।',
    duplicateNotice: (count) =>
      `समान नाम और आकार वाली ${count} डुप्लिकेट फ़ाइलें अपने आप छोड़ दी गईं।`,
    applyAllBw: 'सब B&W',
    applyAllColor: 'सब कलर',
    applyCopiesAll: 'सबकी कॉपी सेट करें',
    fileRules: 'PDF, JPG, JPEG, PNG, WEBP, BMP · अधिकतम 20 MB · अधिकतम 30 फ़ाइलें',
    formatNote:
      'फ़ोटो सिंगल-साइड और PDF डबल-साइड डिफ़ॉल्ट रहते हैं। अंतिम राशि शॉप पर तय होती है।',
    filePreview: 'फ़ाइल प्रीव्यू',
    previewHint: 'पिछला / अगला बटन या स्लाइडर उपयोग करें।',
    previous: 'पिछला',
    next: 'अगला',
    pageCount: (n) => `${n} पेज`,
    uploadedFiles: 'चुनी गई फ़ाइलें',
    filesCount: (n) => `${n} फ़ाइल`,
    bw: 'B&W',
    color: 'कलर',
    singleSideShort: 'सिंगल-साइड',
    doubleSideShort: 'डबल-साइड',
    copiesShort: 'कॉपी',
    removeFile: 'फ़ाइल हटाएं',
    estSheets: 'अनुमानित शीट',
    estTotal: 'अनुमानित कुल (अंतिम स्वीकृति से पहले)',
    paymentLabel: 'भुगतान का तरीका',
    upiOption: 'UPI से भुगतान',
    upiDesc: 'GPay, PhonePe, Paytm',
    counterOption: 'काउंटर पर नकद',
    counterDesc: 'काउंटर पर भुगतान करें',
    upiNotConfigured: 'इस शॉप के लिए UPI सेट नहीं है। कृपया काउंटर पर नकद चुनें।',
    yourName: 'आपका नाम (या काउंटर पर मौजूद व्यक्ति)',
    namePlaceholder: 'ऑर्डर पहचानने के लिए नाम लिखें',
    footerNote:
      'अंतिम राशि, बल्क छूट, बड़ा पेपर या लेआउट शॉप मालिक द्वारा तय किया जाता है।',
    submittingBtn: 'भेजा जा रहा है…',
    submitBtn: 'प्रिंट ऑर्डर भेजें',
    orderReceivedTitle: 'शॉप को मिल गया!',
    orderNumberMsg: (orderNo, total) => `ऑर्डर नंबर: ${orderNo} · अनुमान: ${total}`,
    serviceReceivedMsg: (orderNo) => `रेफ़रेंस नंबर: ${orderNo} · दस्तावेज़ प्राप्त हुए।`,
    waitUntilFinalized: 'शॉप मालिक द्वारा राशि तय होने तक प्रतीक्षा करें।',
    upiApprovedInstruction: (amount) =>
      `अंतिम राशि (${amount}) तैयार है। UPI से भुगतान के लिए नीचे दबाएं।`,
    payUpiBtn: (amount) => `UPI से ${amount} भुगतान करें`,
    upiFallback: (upiId) => `UPI ID: ${upiId}`,
    copyUpiBtn: 'UPI ID कॉपी करें',
    counterInstruction: 'राशि तय होने के बाद काउंटर पर नकद भुगतान करें।',
    sendWhatsappBtn: 'WhatsApp पर विवरण भेजें',
    anotherOrderBtn: 'दूसरा भेजें',
  },
};

const money = (n: number) => `₹${Number(n).toFixed(2).replace(/\.00$/, '')}`;

const makeUploadId = () => {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  if (c && typeof c.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    c.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const h = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 3) | 8).toString(16);
  });
};

function formatWhatsAppPhone(raw?: string | null): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function playUrgentChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [
      { freq: 880, start: 0, duration: 0.16 },
      { freq: 1174.66, start: 0.18, duration: 0.24 },
      { freq: 1174.66, start: 0.48, duration: 0.28 },
    ];
    notes.forEach((n) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.freq, ctx.currentTime + n.start);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + n.start);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + n.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + n.start + n.duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + n.start);
      osc.stop(ctx.currentTime + n.start + n.duration + 0.03);
    });
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1300);
  } catch {
    // Ignore audio context errors
  }
}

function speakUrgentAlert(phrase: string, preferredVoiceName?: string) {
  playUrgentChime();
  try {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    setTimeout(() => {
      const utter = new SpeechSynthesisUtterance(phrase);
      const voices = window.speechSynthesis.getVoices();
      const chosen =
        voices.find((v) => preferredVoiceName && v.name === preferredVoiceName) ||
        voices.find((v) => /te(-|_)?IN|telugu/i.test(`${v.lang} ${v.name}`)) ||
        voices.find((v) => /en(-|_)?IN|india/i.test(`${v.lang} ${v.name}`)) ||
        voices[0];
      if (chosen) {
        utter.voice = chosen;
        utter.lang = chosen.lang;
      } else {
        utter.lang = 'en-IN';
      }
      utter.rate = 0.98;
      utter.pitch = 1.05;
      utter.volume = 1;
      window.speechSynthesis.speak(utter);
    }, 550);
  } catch {
    // Ignore speech synthesis errors
  }
}

function SetupNotice() {
  return (
    <div className="notice">
      <b>Backend setup required</b>
      <p>
        This project is ready to connect, but it needs your own free Supabase project credentials and
        database setup before real orders can be received.
      </p>
      <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">
        Create a Supabase project <ExternalLink size={14} />
      </a>
    </div>
  );
}

function Header() {
  const [theme, setTheme] = useState<'light' | 'dark'>(
    () => (localStorage.getItem('printqr-theme') as 'light' | 'dark') || 'light'
  );
  const [accent, setAccent] = useState<'pink' | 'blue' | 'emerald' | 'violet'>(
    () => (localStorage.getItem('pichiqr-accent') as 'pink' | 'blue' | 'emerald' | 'violet') || 'pink'
  );
  const [installPrompt, setInstallPrompt] = useState<any>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('printqr-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.accent = accent;
    localStorage.setItem('pichiqr-accent', accent);
  }, [accent]);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  async function install() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  }

  return (
    <header className="top">
      <Link to="/" className="brand">
        <span className="brandicon">
          <Printer size={19} />
        </span>
        PichiQR
      </Link>
      <nav>
        <Link to="/admin">Shop admin</Link>
        <div className="accent-picker" role="group" aria-label="Theme color">
          {(
            [
              { id: 'pink', label: 'Pink', dot: '#d95b8c' },
              { id: 'blue', label: 'Blue', dot: '#2563eb' },
              { id: 'emerald', label: 'Green', dot: '#059669' },
              { id: 'violet', label: 'Violet', dot: '#7c3aed' },
            ] as const
          ).map((c) => (
            <button
              key={c.id}
              type="button"
              className={`accent-dot ${accent === c.id ? 'active' : ''}`}
              style={{ '--swatch': c.dot } as React.CSSProperties}
              title={`${c.label} theme`}
              aria-label={`${c.label} theme`}
              onClick={() => setAccent(c.id)}
            />
          ))}
        </div>
        <button
          type="button"
          className="nav-tool"
          aria-label="Toggle dark mode"
          onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        >
          {theme === 'dark' ? '☀️' : '🌙'} <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>
        {installPrompt && (
          <button type="button" className="nav-tool install-tool" onClick={install}>
            ＋ Install app
          </button>
        )}
      </nav>
    </header>
  );
}

function Home() {
  return (
    <main className="hero">
      <div className="eyebrow">PRINTING, WITHOUT THE QUEUE</div>
      <h1>
        Your documents.
        <br />
        <span>Ready to print.</span>
      </h1>
      <p>
        Scan your local Xerox shop's QR code, upload your files and send your print order in
        minutes.
      </p>
      <div className="heroactions">
        <Link className="btn primary" to="/admin">
          Set up a shop <Plus size={17} />
        </Link>
        <a className="btn secondary" href="#how">
          How it works
        </a>
      </div>
      <div className="steps" id="how">
        <div>
          <QrCode />
          <b>Scan QR</b>
          <small>Open your shop page</small>
        </div>
        <div>
          <Upload />
          <b>Upload files</b>
          <small>Choose print settings</small>
        </div>
        <div>
          <Printer />
          <b>Collect prints</b>
          <small>Shop prepares your order</small>
        </div>
      </div>
    </main>
  );
}

const isDocText = (f: { name: string; type?: string }) =>
  /\.(docx?|txt|rtf)$/i.test(f.name) ||
  (!!f.type && /(msword|wordprocessingml|text\/plain|rtf)/i.test(f.type));

const isPdf = (f: { name: string; type?: string }) =>
  f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');

const isImage = (f: { name: string; type?: string }) =>
  (!!f.type && f.type.startsWith('image/')) ||
  /\.(jpe?g|png|webp|bmp|gif|avif|heic|heif)$/i.test(f.name);

async function decodeImageToCanvas(
  file: Blob,
  maxDimension?: number,
  adjustments?: { brightness?: number; contrast?: number; grayscale?: boolean }
): Promise<HTMLCanvasElement> {
  let source: CanvasImageSource | null = null;
  let width = 0;
  let height = 0;
  let cleanup: (() => void) | null = null;

  try {
    const bitmap = await createImageBitmap(file);
    source = bitmap;
    width = bitmap.width;
    height = bitmap.height;
    cleanup = () => bitmap.close();
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () =>
          reject(
            new Error(
              'Could not decode image file. If it is an iPhone HEIC photo, please save or screenshot it as JPG/PNG first.'
            )
          );
        el.src = url;
      });
      source = img;
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
    } finally {
      cleanup = () => URL.revokeObjectURL(url);
    }
  }

  try {
    if (!source || !width || !height) {
      throw new Error('Could not read image dimensions.');
    }
    let targetW = width;
    let targetH = height;
    if (maxDimension && Math.max(targetW, targetH) > maxDimension) {
      const scale = maxDimension / Math.max(targetW, targetH);
      targetW = Math.max(1, Math.round(targetW * scale));
      targetH = Math.max(1, Math.round(targetH * scale));
    }
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Your browser could not prepare this image.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const b = adjustments?.brightness ?? 100;
    const c = adjustments?.contrast ?? 100;
    const g = adjustments?.grayscale ? ' grayscale(100%)' : '';
    if (b !== 100 || c !== 100 || g) {
      ctx.filter = `brightness(${b}%) contrast(${c}%)${g}`;
    }
    ctx.drawImage(source, 0, 0, targetW, targetH);
    ctx.filter = 'none';
    return canvas;
  } finally {
    if (cleanup) cleanup();
  }
}

async function imageAsJpeg(
  file: Blob,
  grayscale = false,
  quality = 0.94,
  maxDimension?: number,
  adjustments?: { brightness?: number; contrast?: number }
): Promise<Uint8Array> {
  const canvas = await decodeImageToCanvas(file, maxDimension, {
    brightness: adjustments?.brightness ?? 100,
    contrast: adjustments?.contrast ?? 100,
    grayscale,
  });
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not convert image.'))),
      'image/jpeg',
      quality
    )
  );
  return new Uint8Array(await blob.arrayBuffer());
}

async function rotateAndAdjustJpegBytes(
  bytes: Uint8Array,
  options: {
    rotationDeg: 0 | 90 | 180 | 270;
    brightness: number;
    contrast: number;
    grayscale: boolean;
  }
): Promise<{ jpgBytes: Uint8Array; dataUrl: string; aspectRatio: number }> {
  const blob = new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });
  const baseCanvas = await decodeImageToCanvas(blob, 1800, {
    brightness: options.brightness,
    contrast: options.contrast,
    grayscale: options.grayscale,
  });

  const swapDims = options.rotationDeg === 90 || options.rotationDeg === 270;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = swapDims ? baseCanvas.height : baseCanvas.width;
  outCanvas.height = swapDims ? baseCanvas.width : baseCanvas.height;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare rotated image.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
  ctx.save();
  ctx.translate(outCanvas.width / 2, outCanvas.height / 2);
  ctx.rotate((options.rotationDeg * Math.PI) / 180);
  ctx.drawImage(baseCanvas, -baseCanvas.width / 2, -baseCanvas.height / 2);
  ctx.restore();

  const outBlob = await new Promise<Blob>((resolve, reject) =>
    outCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not encode processed image.'))),
      'image/jpeg',
      0.92
    )
  );

  return {
    jpgBytes: new Uint8Array(await outBlob.arrayBuffer()),
    dataUrl: outCanvas.toDataURL('image/jpeg', 0.9),
    aspectRatio: outCanvas.width / Math.max(1, outCanvas.height),
  };
}

async function getPageCount(file: File): Promise<number> {
  if (!isPdf(file)) return 1;
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: false });
  return doc.getPageCount();
}

async function imageToA4Pdf(
  file: File,
  orientation: 'portrait' | 'landscape' = 'portrait',
  grayscale = false
): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const [pw, ph] = orientation === 'portrait' ? A4_PORTRAIT : [A4_PORTRAIT[1], A4_PORTRAIT[0]];
  const page = pdf.addPage([pw, ph]);
  const jpg = await pdf.embedJpg(await imageAsJpeg(file, grayscale));
  const margin = 24;
  const scale = Math.min((pw - margin * 2) / jpg.width, (ph - margin * 2) / jpg.height);
  const w = jpg.width * scale;
  const h = jpg.height * scale;
  page.drawImage(jpg, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
  return pdf.save();
}

function pdfBytesToBlob(bytes: Uint8Array): Blob {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Blob([buffer], { type: 'application/pdf' });
}

function buildBannerSrcDoc(): string {
  return `
    <!doctype html>
    <html>
      <head>
        <style>
          html, body {
            margin: 0;
            padding: 0;
            width: 320px;
            height: 50px;
            overflow: hidden;
            background: transparent;
            display: flex;
            align-items: center;
            justify-content: center;
          }
        </style>
      </head>
      <body>
        <script>
          atOptions = {
            'key' : '${AD_KEY}',
            'format' : 'iframe',
            'height' : 50,
            'width' : 320,
            'params' : {}
          };
        </script>
        <script data-cfasync="false" src="${AD_SCRIPT_SRC}"></script>
      </body>
    </html>
  `;
}

function ConfirmationBannerAd({ placement }: { placement: 'below' }) {
  const [hidden, setHidden] = useState(false);
  const srcDoc = useMemo(() => buildBannerSrcDoc(), []);

  if (hidden) return null;

  return (
    <div
      data-ad-placement={placement}
      style={{
        marginTop: '14px',
        padding: '8px 10px',
        borderRadius: '12px',
        border: '1px solid rgba(148, 163, 184, 0.28)',
        background: 'rgba(255, 255, 255, 0.04)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '336px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 4px 4px',
          fontSize: '10px',
          opacity: 0.7,
        }}
      >
        <span>Sponsored</span>
        <button
          type="button"
          onClick={() => setHidden(true)}
          aria-label="Hide banner"
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: '0 4px',
            fontSize: '12px',
            lineHeight: 1,
            color: 'inherit',
          }}
        >
          ×
        </button>
      </div>
      <iframe
        title="Confirmation page banner ad"
        srcDoc={srcDoc}
        sandbox="allow-scripts allow-same-origin"
        width={320}
        height={50}
        scrolling="no"
        frameBorder="0"
        style={{
          width: '320px',
          height: '50px',
          border: 'none',
        }}
      />
    </div>
  );
}

function escapeXmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildFloralQrPosterSvg(params: {
  shopName: string;
  shopUrl: string;
  qrSvgElement: SVGElement;
}): string {
  const { shopName, shopUrl, qrSvgElement } = params;
  const width = 900;
  const height = 1220;

  const serializer = new XMLSerializer();
  const clonedQr = qrSvgElement.cloneNode(true) as SVGSVGElement;
  const viewBoxAttr =
    clonedQr.getAttribute('viewBox') ||
    qrSvgElement.getAttribute('viewBox') ||
    '0 0 33 33';

  const qrBoxSize = 460;
  const qrBoxX = (width - qrBoxSize) / 2;
  const qrBoxY = 315;
  const qrPad = 24;
  const qrRenderSize = qrBoxSize - qrPad * 2;
  const qrInnerX = qrBoxX + qrPad;
  const qrInnerY = qrBoxY + qrPad;

  clonedQr.setAttribute('x', String(qrInnerX));
  clonedQr.setAttribute('y', String(qrInnerY));
  clonedQr.setAttribute('width', String(qrRenderSize));
  clonedQr.setAttribute('height', String(qrRenderSize));
  clonedQr.setAttribute('viewBox', viewBoxAttr);
  clonedQr.removeAttribute('style');

  const embeddedQrSvg = serializer.serializeToString(clonedQr);

  const safeShopName = escapeXmlText(shopName.slice(0, 60));
  const safeShopUrl = escapeXmlText(shopUrl.slice(0, 120));

  const linkBoxX = 170;
  const linkBoxY = 858;
  const linkBoxW = width - 340;
  const linkBoxH = 64;

  const flowerCluster = (
    cx: number,
    cy: number,
    scale: number,
    petalColor: string,
    accentColor: string
  ) => `
    <g transform="translate(${cx}, ${cy}) scale(${scale})">
      <ellipse cx="0" cy="-22" rx="11" ry="18" fill="${petalColor}" opacity="0.95"/>
      <ellipse cx="0" cy="22" rx="11" ry="18" fill="${petalColor}" opacity="0.95"/>
      <ellipse cx="-22" cy="0" rx="18" ry="11" fill="${petalColor}" opacity="0.95"/>
      <ellipse cx="22" cy="0" rx="18" ry="11" fill="${petalColor}" opacity="0.95"/>
      <ellipse cx="-15" cy="-15" rx="11" ry="16" transform="rotate(-45 -15 -15)" fill="${petalColor}" opacity="0.9"/>
      <ellipse cx="15" cy="-15" rx="11" ry="16" transform="rotate(45 15 -15)" fill="${petalColor}" opacity="0.9"/>
      <ellipse cx="-15" cy="15" rx="11" ry="16" transform="rotate(45 -15 15)" fill="${petalColor}" opacity="0.9"/>
      <ellipse cx="15" cy="15" rx="11" ry="16" transform="rotate(-45 15 15)" fill="${petalColor}" opacity="0.9"/>
      <circle cx="0" cy="0" r="10" fill="${accentColor}"/>
      <circle cx="0" cy="0" r="4" fill="#fffbeb"/>
    </g>
  `;

  const leafCluster = (cx: number, cy: number, angle: number, scale: number) => `
    <g transform="translate(${cx}, ${cy}) rotate(${angle}) scale(${scale})">
      <path d="M0 0 C-14 -10, -24 -28, 0 -46 C24 -28, 14 -10, 0 0 Z" fill="#2e7d5b" opacity="0.9"/>
      <line x1="0" y1="0" x2="0" y2="-40" stroke="#a7f3d0" stroke-width="1.6" opacity="0.7"/>
    </g>
  `;

  const topBottomXs = [150, 270, 390, 510, 630, 750];
  const sideYs = [250, 390, 530, 670, 810, 950];
  const palette = [
    ['#ec4899', '#f59e0b'],
    ['#f43f5e', '#facc15'],
    ['#a855f7', '#fbbf24'],
    ['#fb7185', '#f97316'],
  ];

  let borderFlowers = '';
  topBottomXs.forEach((x, idx) => {
    const [p, a] = palette[idx % palette.length];
    borderFlowers += leafCluster(x - 24, 92, -35, 0.85);
    borderFlowers += flowerCluster(x, 92, 0.95, p, a);
    borderFlowers += leafCluster(x + 24, 92, 35, 0.85);

    const [p2, a2] = palette[(idx + 1) % palette.length];
    borderFlowers += leafCluster(x - 24, height - 92, -145, 0.85);
    borderFlowers += flowerCluster(x, height - 92, 0.95, p2, a2);
    borderFlowers += leafCluster(x + 24, height - 92, 145, 0.85);
  });

  sideYs.forEach((y, idx) => {
    const [p, a] = palette[(idx + 2) % palette.length];
    borderFlowers += leafCluster(92, y - 22, -15, 0.8);
    borderFlowers += flowerCluster(92, y, 0.92, p, a);
    borderFlowers += leafCluster(92, y + 22, 75, 0.8);

    const [p2, a2] = palette[(idx + 3) % palette.length];
    borderFlowers += leafCluster(width - 92, y - 22, 15, 0.8);
    borderFlowers += flowerCluster(width - 92, y, 0.92, p2, a2);
    borderFlowers += leafCluster(width - 92, y + 22, -75, 0.8);
  });

  borderFlowers += flowerCluster(92, 92, 1.35, '#e11d48', '#facc15');
  borderFlowers += flowerCluster(width - 92, 92, 1.35, '#db2777', '#f59e0b');
  borderFlowers += flowerCluster(92, height - 92, 1.35, '#9333ea', '#fbbf24');
  borderFlowers += flowerCluster(width - 92, height - 92, 1.35, '#e11d48', '#facc15');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fffdf9"/>
      <stop offset="50%" stop-color="#fff7ed"/>
      <stop offset="100%" stop-color="#fdf2f8"/>
    </linearGradient>
    <clipPath id="shopLinkClip">
      <rect x="${linkBoxX + 12}" y="${linkBoxY}" width="${linkBoxW - 24}" height="${linkBoxH}" rx="12"/>
    </clipPath>
  </defs>
  <rect x="0" y="0" width="${width}" height="${height}" fill="url(#bgGrad)"/>
  <rect x="52" y="52" width="${width - 104}" height="${height - 104}" rx="36" fill="none" stroke="#f472b6" stroke-width="5" stroke-dasharray="14 8"/>
  <rect x="132" y="132" width="${width - 264}" height="${height - 264}" rx="28" fill="#ffffff" stroke="#fbcfe8" stroke-width="3"/>

  ${borderFlowers}

  <text x="${width / 2}" y="220" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="44" font-weight="800" fill="#1e1b4b">
    ${safeShopName}
  </text>
  <text x="${width / 2}" y="268" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="22" font-weight="600" fill="#be185d">
    SCAN TO SEND PRINT &amp; SERVICE FILES
  </text>

  <rect x="${qrBoxX}" y="${qrBoxY}" width="${qrBoxSize}" height="${qrBoxSize}" rx="28" fill="#ffffff" stroke="#f9a8d4" stroke-width="4"/>
  ${embeddedQrSvg}

  <text x="${width / 2}" y="838" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="24" font-weight="700" fill="#334155">
    Shop Link:
  </text>
  <rect x="${linkBoxX}" y="${linkBoxY}" width="${linkBoxW}" height="${linkBoxH}" rx="14" fill="#fdf2f8" stroke="#f9a8d4" stroke-width="2"/>
  <g clip-path="url(#shopLinkClip)">
    <text x="${width / 2}" y="898" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="20" font-weight="600" fill="#0f172a">
      ${safeShopUrl}
    </text>
  </g>
</svg>`;
}

function DirectPrintModal({
  sheetData,
  onClose,
}: {
  sheetData: DirectPrintSheetData | null;
  onClose: () => void;
}) {
  if (!sheetData) return null;
  const paper = PAPER_DIMENSIONS_MM[sheetData.paperSize];

  return (
    <div
      className="print-sheet-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Direct print sheet preview"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999,
        background: 'rgba(15, 23, 42, 0.72)',
        overflowY: 'auto',
        padding: '20px',
      }}
    >
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          .print-sheet-modal-card, .print-sheet-modal-card * {
            visibility: visible !important;
          }
          .no-print-bar {
            display: none !important;
          }
          .print-sheet-overlay {
            position: static !important;
            background: transparent !important;
            padding: 0 !important;
            overflow: visible !important;
          }
          .print-sheet-modal-card {
            box-shadow: none !important;
            border: none !important;
            max-width: none !important;
            width: 100% !important;
            padding: 0 !important;
            background: transparent !important;
          }
          .printable-sheet-page {
            page-break-after: always;
            break-after: page;
            box-shadow: none !important;
            border: none !important;
            margin: 0 auto !important;
          }
          .printable-sheet-page:last-child {
            page-break-after: auto;
            break-after: auto;
          }
        }
      `}</style>

      <div
        className="panel print-sheet-modal-card"
        style={{
          maxWidth: '900px',
          margin: '0 auto',
          display: 'grid',
          gap: '16px',
        }}
      >
        <div
          className="no-print-bar"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <b>{sheetData.title}</b>
            <div className="tiny muted">
              {sheetData.subtitle} · {paper.label} · Prints directly from browser (no Acrobat needed)
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn primary smallbtn"
              onClick={() => window.print()}
            >
              <Printer size={15} /> Print now (no Acrobat)
            </button>
            <button type="button" className="btn secondary smallbtn" onClick={onClose}>
              <X size={15} /> Close
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gap: '20px',
            justifyItems: 'center',
          }}
        >
          {sheetData.pages.map((page) => {
            const is2Up = page.layout === 'id-vertical' || page.layout === 'id-horizontal';
            const isVerticalSplit = page.layout === 'id-vertical';
            const isHorizontalSplit = page.layout === 'id-horizontal';

            return (
              <div
                key={page.index}
                className="printable-sheet-page"
                style={{
                  width: '100%',
                  maxWidth: '640px',
                  aspectRatio: `${paper.w} / ${paper.h}`,
                  background: '#ffffff',
                  color: '#0f172a',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  padding: '18px',
                  boxSizing: 'border-box',
                  display: 'grid',
                  gridTemplateColumns: isHorizontalSplit ? '1fr 1fr' : '1fr',
                  gridTemplateRows: isVerticalSplit ? '1fr 1fr' : '1fr',
                  gap: '12px',
                  alignItems: page.verticalAlign === 'top' ? 'start' : 'center',
                  justifyItems: 'center',
                }}
              >
                {page.slots.map((slot, sIdx) => (
                  <div
                    key={sIdx}
                    style={{
                      width: '100%',
                      height: '100%',
                      display: 'flex',
                      alignItems: page.verticalAlign === 'top' ? 'flex-start' : 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      border: is2Up ? '1px dashed #cbd5e1' : 'none',
                      padding: is2Up ? '4px' : '0',
                      boxSizing: 'border-box',
                    }}
                  >
                    <img
                      src={slot.dataUrl}
                      alt={slot.label}
                      style={{
                        maxWidth: '100%',
                        maxHeight: '100%',
                        width: page.fitMode === 'cover' ? '100%' : 'auto',
                        height: page.fitMode === 'cover' ? '100%' : 'auto',
                        objectFit: page.fitMode === 'cover' ? 'cover' : 'contain',
                        display: 'block',
                      }}
                    />
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ShopPage() {
  const { slug = '' } = useParams();
  const [lang, setLang] = useState<Lang | null>(() => {
    const saved = localStorage.getItem('printqr-lang');
    return saved === 'te' || saved === 'hi' || saved === 'en' ? saved : 'en';
  });
  const [langConfirmed, setLangConfirmed] = useState(false);
  const activeLang: Lang = lang || 'en';
  const t = CUSTOMER_COPY[activeLang];

  const [mode, setMode] = useState<OrderMode>('print');
  const [serviceKind, setServiceKind] = useState<ServiceKind>('pan');
  const [serviceNote, setServiceNote] = useState('');
  const [shop, setShop] = useState<Shop | null>(null);
  const [entries, setEntries] = useState<CustomerFile[]>([]);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [duplicateCount, setDuplicateCount] = useState(0);
  const [bulkCopiesValue, setBulkCopiesValue] = useState('1');
  const [orderNo, setOrderNo] = useState('');
  const [placedTotal, setPlacedTotal] = useState(0);
  const [placedIsService, setPlacedIsService] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'counter'>('counter');
  const [approvedAmount, setApprovedAmount] = useState<number | null>(null);
  const [shopNeedsMoreDocs, setShopNeedsMoreDocs] = useState<boolean>(false);
  const [extraUploading, setExtraUploading] = useState<boolean>(false);
  const [targetOrderCodePageOpen, setTargetOrderCodePageOpen] = useState<boolean>(false);
  const [targetOrderCodeInput, setTargetOrderCodeInput] = useState<string>('PQ-');
  const [targetCodeUploading, setTargetCodeUploading] = useState<boolean>(false);
  const [targetCodeStatus, setTargetCodeStatus] = useState<string>('');
  const [extraUploadStatus, setExtraUploadStatus] = useState<string>('');
  const [resumeCodeOpen, setResumeCodeOpen] = useState<boolean>(false);
  const [resumeCodeInput, setResumeCodeInput] = useState<string>('');
  const [resumeBusy, setResumeBusy] = useState<boolean>(false);
  const [resumeFeedback, setResumeFeedback] = useState<string>('');
  const [previewUrl, setPreviewUrl] = useState('');

  const modeSectionRef = useRef<HTMLDivElement | null>(null);
  const filesSectionRef = useRef<HTMLDivElement | null>(null);
  const detailsSectionRef = useRef<HTMLDivElement | null>(null);
  const topAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (lang) localStorage.setItem('printqr-lang', lang);
  }, [lang]);

  useEffect(() => {
    if (!configured) return;
    supabase
      .from('shops')
      .select(
        'id,name,slug,bw_price,color_price,bw_single_price,color_single_price,bw_double_price,color_double_price,upi_id'
      )
      .eq('slug', slug)
      .eq('active', true)
      .single()
      .then(({ data }) => setShop(data as Shop | null));
  }, [slug]);

  useEffect(() => {
    if (!configured || !orderNo || !shop) return;
    let active = true;

    const checkApproval = async () => {
      const { data } = await supabase
        .from('orders')
        .select('total,payment_status,status')
        .eq('shop_id', shop.id)
        .eq('order_number', orderNo)
        .maybeSingle();
      if (!active || !data) return;
      if (
        data.status === 'processing' ||
        data.status === 'completed' ||
        data.payment_status === 'paid'
      ) {
        setApprovedAmount(Number(data.total));
      }
    };

    void checkApproval();
    const interval = window.setInterval(() => {
      void checkApproval();
    }, 5000);

    const channel = supabase
      .channel(`customer-order-${orderNo}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `order_number=eq.${orderNo}`,
        },
        (payload: any) => {
          if (!active || !payload?.new) return;
          const row = payload.new;
          if (
            row.status === 'processing' ||
            row.status === 'completed' ||
            row.payment_status === 'paid'
          ) {
            setApprovedAmount(Number(row.total));
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      window.clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [orderNo, shop]);

  useEffect(() => {
    const current = entries[previewIndex];
    if (!current) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(current.file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [entries, previewIndex]);

  useEffect(() => {
    if (previewIndex >= entries.length) {
      setPreviewIndex(Math.max(0, entries.length - 1));
    }
  }, [entries.length, previewIndex]);

  function selectLanguageAndDial(nextLang: Lang) {
    setLang(nextLang);
    localStorage.setItem('printqr-lang', nextLang);
    setLangConfirmed(true);
    setMessage('');
    window.setTimeout(() => {
      modeSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 90);
  }

  function dialBackToTop() {
    topAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  
  useEffect(() => {
    const api = (window as any).pichiqrDesktop;
    if (!api?.onProtocolUrl) return;
    return api.onProtocolUrl((rawUrl: string) => {
      try {
        const cleaned = String(rawUrl || '').trim();
        let code = '';
        const qMatch = cleaned.match(/[?&]order=(PQ-[A-Za-z0-9_-]+)/i);
        if (qMatch?.[1]) code = qMatch[1].toUpperCase();
        if (!code) {
          const pMatch = cleaned.match(/(PQ-[A-Za-z0-9_-]+)/i);
          if (pMatch?.[1]) code = pMatch[1].toUpperCase();
        }
        if (code) {
          setOrderNo(code);
          try {
            localStorage.setItem('pichiqr_active_order', code);
            const u = new URL(window.location.href);
            u.searchParams.set('order', code);
            window.history.replaceState({}, '', u.toString());
          } catch {}
        }
      } catch {}
    });
  }, []);

  function handleSendAnother() {
    setOrderNo('');
    setMessage('');
    setDuplicateCount(0);
    setApprovedAmount(null);
    setPlacedIsService(false);
    setName('');
    setPaymentMethod('counter');
  }

  const sheetCount = (entry: CustomerFile) =>
    entry.sides === 'double' ? Math.ceil(entry.pages / 2) : entry.pages;

  const printSheets = useMemo(
    () => entries.reduce((sum, e) => sum + sheetCount(e) * e.copies, 0),
    [entries]
  );

  const rate = (kind: 'bw' | 'color', side: 'single' | 'double') => {
    if (!shop) return kind === 'bw' ? 3 : 5;
    return kind === 'bw'
      ? side === 'double'
        ? shop.bw_double_price
        : shop.bw_single_price
      : side === 'double'
      ? shop.color_double_price
      : shop.color_single_price;
  };

  const estimate = useMemo(
    () =>
      mode === 'service'
        ? 0
        : entries.reduce(
            (sum, e) => sum + rate(e.printType, e.sides) * sheetCount(e) * e.copies,
            0
          ),
    [mode, entries, shop]
  );

  function handleFiles(list: FileList | null) {
    if (!list) return;
    const incoming = Array.from(list);
    const invalid = incoming.filter((f) => !isPdf(f) && !isImage(f) && !isDocText(f));
    if (invalid.length) {
      setMessage(
        `Unsupported file: ${invalid
          .map((f) => f.name)
          .join(', ')}. Supported formats: PDF, JPG, JPEG, PNG, GIF, WEBP, HEIC, HEIF, AVIF, BMP, TIFF, DOC, DOCX, TXT, RTF.`
      );
      return;
    }
    if (incoming.some((f) => f.size > 20 * 1024 * 1024)) {
      setMessage('Each file must be 20 MB or smaller.');
      return;
    }

    const existingSignatures = new Set(
      entries.map((e) => `${e.file.name.toLowerCase()}::${e.file.size}`)
    );
    const deduped: File[] = [];
    let skippedDupes = 0;
    for (const f of incoming) {
      const sig = `${f.name.toLowerCase()}::${f.size}`;
      if (existingSignatures.has(sig)) {
        skippedDupes++;
      } else {
        existingSignatures.add(sig);
        deduped.push(f);
      }
    }
    setDuplicateCount(skippedDupes);

    if (entries.length + deduped.length > 30) {
      setMessage('You can upload up to 30 files per submission.');
      return;
    }
    if (!deduped.length) return;

    setMessage('');
    const nowTs = Date.now();
    Promise.all(
      deduped.map(async (file, i) => {
        const pdfFile = isPdf(file);
        return {
          id: makeUploadId() + i,
          file,
          printType: pdfFile ? ('bw' as const) : ('color' as const),
          sides: pdfFile ? ('double' as const) : ('single' as const),
          pages: await getPageCount(file),
          copies: 1,
          addedAt: nowTs + i,
        };
      })
    )
      .then((add) => {
        setEntries((old) => {
          const next = [...old, ...add];
          setPreviewIndex(Math.max(0, next.length - add.length));
          return next;
        });
        window.setTimeout(() => {
          detailsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      })
      .catch((err) => setMessage(err.message || 'Could not read one of the files.'));
  }

  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [combineImagesMode, setCombineImagesMode] = useState<boolean>(false);
  const [fileThumbUrls, setFileThumbUrls] = useState<Record<string, string>>({});
  const [prevCustomerModalOpen, setPrevCustomerModalOpen] = useState<boolean>(false);
  const [prevOrderCodeInput, setPrevOrderCodeInput] = useState<string>('PQ-');
  const [prevOrderLoading, setPrevOrderLoading] = useState<boolean>(false);
  const [prevOrderStatus, setPrevOrderStatus] = useState<string>('');
  const [isFileDropActive, setIsFileDropActive] = useState<boolean>(false);
  const [prevOrderPreview, setPrevOrderPreview] = useState<{
    orderNumber: string;
    customerName: string;
    items: Array<{
      file_name: string;
      file_path: string;
      print_type: 'bw' | 'color';
      sides: 'single' | 'double';
      pages: number;
      copies: number;
      unit_price: number;
      line_total: number;
    }>;
  } | null>(null);
  const [prevExtraFiles, setPrevExtraFiles] = useState<File[]>([]);
  const [prevSubmitting, setPrevSubmitting] = useState<boolean>(false);

  useEffect(() => {
    const nextMap: Record<string, string> = {};
    for (const item of entries) {
      if (isImage(item.file)) {
        nextMap[item.id] = URL.createObjectURL(item.file);
      }
    }
    setFileThumbUrls(nextMap);
    return () => {
      Object.values(nextMap).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [entries]);

  async function combineSelectedImagesOnOnePage() {
    if (!shop) return;
    const chosen = entries.filter(
      (e) => selectedFileIds.includes(e.id) && isImage(e.file) && e.pages === 1
    );
    if (chosen.length < 2) {
      setMessage('Select 2 or more images to combine onto 1 page (PDFs and multi-page docs are excluded).');
      return;
    }
    try {
      const loadedImages = await Promise.all(
        chosen.map(
          (c) =>
            new Promise<HTMLImageElement>((resolve, reject) => {
              const img = new Image();
              const url = URL.createObjectURL(c.file);
              img.onload = () => {
                URL.revokeObjectURL(url);
                resolve(img);
              };
              img.onerror = (e) => {
                URL.revokeObjectURL(url);
                reject(e);
              };
              img.src = url;
            })
        )
      );

      // A4 canvas at high print clarity (2480 x 3508)
      const pageW = 2480;
      const pageH = 3508;
      const margin = 60;
      const gap = 40;
      const count = loadedImages.length;
      const cols = count === 2 ? 1 : 2;
      const rows = Math.ceil(count / cols);
      const cellW = Math.floor((pageW - margin * 2 - gap * (cols - 1)) / cols);
      const cellH = Math.floor((pageH - margin * 2 - gap * (rows - 1)) / rows);

      const canvas = document.createElement('canvas');
      canvas.width = pageW;
      canvas.height = pageH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, pageW, pageH);

      loadedImages.forEach((img, idx) => {
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        const dx = margin + c * (cellW + gap);
        const dy = margin + r * (cellH + gap);
        const scale = Math.min(cellW / img.width, cellH / img.height);
        const dw = Math.max(1, Math.round(img.width * scale));
        const dh = Math.max(1, Math.round(img.height * scale));
        const ox = dx + Math.round((cellW - dw) / 2);
        const oy = dy + Math.round((cellH - dh) / 2);
        ctx.drawImage(img, ox, oy, dw, dh);
      });

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to create combined page'))), 'image/png');
      });
      const combinedFile = new File(
        [blob],
        `combined-${count}images-${Date.now().toString().slice(-5)}.png`,
        { type: 'image/png' }
      );
      const combinedEntry: CustomerFile = {
        id: makeUploadId() + '-cmb',
        file: combinedFile,
        printType: chosen[0].printType,
        sides: 'single',
        pages: 1,
        copies: 1,
        addedAt: Date.now(),
      };
      const idsToRemove = new Set(chosen.map((c) => c.id));
      setEntries((old) => [...old.filter((x) => !idsToRemove.has(x.id)), combinedEntry]);
      setSelectedFileIds([]);
      setCombineImagesMode(false);
      setMessage(`Combined ${count} images onto 1 single page!`);
    } catch (err: any) {
      setMessage(err?.message || 'Could not combine the selected images.');
    }
  }

  async function lookupPreviousOrderByCode() {
    if (!shop) return;
    const cleaned = prevOrderCodeInput.trim().toUpperCase();
    if (!cleaned || cleaned === 'PQ-') {
      setPrevOrderStatus('Enter a previous order code like PQ-4332033.');
      return;
    }
    setPrevOrderLoading(true);
    setPrevOrderStatus('');
    setPrevOrderPreview(null);
    try {
      const { data: ord, error: ordErr } = await supabase
        .from('orders')
        .select('id, order_number, customer_name, created_at')
        .eq('shop_id', shop.id)
        .eq('order_number', cleaned)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (ordErr) throw ordErr;
      if (!ord?.id) {
        setPrevOrderStatus(`No previous order found for code "${cleaned}".`);
        return;
      }

      const { data: oldItems, error: itemsErr } = await supabase
        .from('order_items')
        .select('file_name, file_path, print_type, sides, pages, copies, unit_price, line_total')
        .eq('order_id', ord.id);
      if (itemsErr) throw itemsErr;

      const normalizedItems = (oldItems || []).map((it: any) => ({
        file_name: it.file_name || 'document.pdf',
        file_path: it.file_path || '',
        print_type: (it.print_type === 'color' ? 'color' : 'bw') as 'bw' | 'color',
        sides: (it.sides === 'double' ? 'double' : 'single') as 'single' | 'double',
        pages: Number(it.pages) || 1,
        copies: Number(it.copies) || 1,
        unit_price: Number(it.unit_price) || 0,
        line_total: Number(it.line_total) || 0,
      }));

      setPrevOrderPreview({
        orderNumber: ord.order_number,
        customerName: ord.customer_name || 'Previous Customer',
        items: normalizedItems,
      });
      setPrevOrderStatus(
        `Found order ${ord.order_number} with ${normalizedItems.length} previous file(s). You can send them again as a new order.`
      );
    } catch (err: any) {
      setPrevOrderStatus(err?.message || 'Could not look up previous order code.');
    } finally {
      setPrevOrderLoading(false);
    }
  }

  
  async function appendExtraFilesToExistingOrder() {
    if (!shop || !prevOrderPreview || prevExtraFiles.length === 0) return;
    setPrevSubmitting(true);
    setPrevOrderStatus('');
    try {
      const targetOrderNo = prevOrderPreview.orderNumber;
      const { data: ordRow, error: ordErr } = await supabase
        .from('orders')
        .select('id, order_number, customer_name, total_amount')
        .eq('shop_id', shop.id)
        .eq('order_number', targetOrderNo)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (ordErr) throw ordErr;
      if (!ordRow?.id) throw new Error(`Order ${targetOrderNo} was not found.`);

      let addedTotal = 0;
      for (const extra of prevExtraFiles) {
        const isPdfFile = isPdf(extra);
        const bytes = isPdfFile
          ? new Uint8Array(await extra.arrayBuffer())
          : await imageToA4Pdf(extra, 'portrait', false);
        const blob = pdfBytesToBlob(bytes);
        const safe = extra.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const outName = isPdfFile ? extra.name : `${safe}.pdf`;
        const storagePath = `${shop.id}/${makeUploadId()}-${safe}.pdf`;

        const { error: uErr } = await supabase.storage
          .from('print-files')
          .upload(storagePath, blob, { upsert: false, contentType: 'application/pdf' });
        if (uErr) throw uErr;

        if ((window as any).pichiqrDesktop?.isDesktop && (window as any).pichiqrDesktop?.saveOriginalFile) {
          const reader = new FileReader();
          const b64: string = await new Promise((resolve, reject) => {
            reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          await (window as any).pichiqrDesktop.saveOriginalFile({
            orderNumber: targetOrderNo,
            firstName: prevOrderPreview.customerName || 'Customer',
            fileName: outName,
            base64Data: b64,
          });
        }

        const unit = rate('color', 'single');
        const line = unit * 1;
        addedTotal += line;

        const { error: insErr } = await supabase.from('order_items').insert({
          order_id: ordRow.id,
          file_name: outName,
          file_path: storagePath,
          print_type: 'color',
          sides: 'single',
          pages: 1,
          copies: 1,
          unit_price: unit,
          line_total: line,
        });
        if (insErr) throw insErr;
      }

      const nextAmount = Number(ordRow.total_amount || 0) + addedTotal;
      await supabase
        .from('orders')
        .update({ total_amount: nextAmount })
        .eq('id', ordRow.id);

      setOrderNo(targetOrderNo);
      setPrevCustomerModalOpen(false);
      setPrevOrderPreview(null);
      setPrevExtraFiles([]);
      setMessage(`Added ${prevExtraFiles.length} extra file(s) to existing order ${targetOrderNo}!`);
    } catch (err: any) {
      setPrevOrderStatus(err?.message || 'Could not append extra files to order.');
    } finally {
      setPrevSubmitting(false);
    }
  }

  async function submitPreviousCustomerReorder() {
    if (!shop || !prevOrderPreview) return;
    setPrevSubmitting(true);
    setPrevOrderStatus('');
    try {
      const combinedRows = prevOrderPreview.items.map((it) => ({
        file_name: it.file_name,
        file_path: it.file_path,
        print_type: it.print_type,
        sides: it.sides,
        pages: it.pages,
        copies: it.copies,
        unit_price: it.unit_price,
        line_total: it.line_total,
      }));

      for (const extra of prevExtraFiles) {
        const isPdfFile = isPdf(extra);
        const bytes = isPdfFile
          ? new Uint8Array(await extra.arrayBuffer())
          : await imageToA4Pdf(extra, 'portrait', false);
        const blob = pdfBytesToBlob(bytes);
        const safe = extra.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const outName = isPdfFile ? extra.name : `${safe}.pdf`;
        const storagePath = `${shop.id}/${makeUploadId()}-${safe}.pdf`;
        const { error: uErr } = await supabase.storage
          .from('print-files')
          .upload(storagePath, blob, { upsert: false, contentType: 'application/pdf' });
        if (uErr) throw uErr;
        const unit = rate('color', 'single');
        const line = unit * 1;
        combinedRows.push({
          file_name: outName,
          file_path: storagePath,
          print_type: 'color',
          sides: 'single',
          pages: 1,
          copies: 1,
          unit_price: unit,
          line_total: line,
        });
      }

      const newOrderNumber = `PQ-${Date.now().toString().slice(-7)}`;
      const encodedName = encodeCustomerNameForRpc(
        `${name.trim() || 'Returning Customer'} (Reorder from ${prevOrderPreview.orderNumber})`,
        'print',
        serviceKind,
        `Reorder from ${prevOrderPreview.orderNumber}`
      );

      const { data: newOrderId, error } = await supabase.rpc('submit_customer_order', {
        p_shop_id: shop.id,
        p_order_number: newOrderNumber,
        p_customer_name: encodedName,
        p_customer_phone: null,
        p_payment_method: paymentMethod,
        p_items: combinedRows,
      });
      if (error) throw error;
      if (!newOrderId) throw new Error('Could not create new reorder.');

      setOrderNo(newOrderNumber);
      setPrevCustomerModalOpen(false);
      setPrevOrderPreview(null);
      setPrevExtraFiles([]);
      setMessage(`New reorder ${newOrderNumber} submitted with old files!`);
    } catch (err: any) {
      setPrevOrderStatus(err?.message || 'Failed to submit previous customer reorder.');
    } finally {
      setPrevSubmitting(false);
    }
  }

  function applyPrintTypeToSelected(nextType: 'bw' | 'color') {
    if (selectedFileIds.length === 0) return;
    setEntries((old) =>
      old.map((item) => (selectedFileIds.includes(item.id) ? { ...item, printType: nextType } : item))
    );
  }

  function applyPrintTypeToAll(nextType: 'bw' | 'color') {
    setEntries((old) => old.map((item) => ({ ...item, printType: nextType })));
  }

  function applyCopiesToAll() {
    const clamped = Math.max(1, Math.min(100, Number(bulkCopiesValue) || 1));
    setEntries((old) => old.map((item) => ({ ...item, copies: clamped })));
  }

async function uploadFileResumableOrDirect(
  storagePath: string,
  body: Blob | File,
  contentType: string,
  onBytes: (deltaBytes: number) => void
): Promise<void> {
  const supabaseUrl = (import.meta as any).env?.VITE_SUPABASE_URL as string | undefined;
  const supabaseAnonKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY as string | undefined;
  const totalBytes = body.size || 1;
  let lastReported = 0;

  if (supabaseUrl && supabaseAnonKey && totalBytes > 1024 * 1024) {
    try {
      if (!(window as any).tus) {
        await new Promise<void>((res, rej) => {
          const sc = document.createElement('script');
          sc.src = 'https://cdn.jsdelivr.net/npm/tus-js-client@4.1.0/dist/tus.min.js';
          sc.onload = () => res();
          sc.onerror = () => rej(new Error('tus client load failed'));
          document.head.appendChild(sc);
        });
      }
      const Tus = (window as any).tus;
      await new Promise<void>((resolve, reject) => {
        const upload = new Tus.Upload(body, {
          endpoint: `${supabaseUrl.replace(/\/$/, '')}/storage/v1/upload/resumable`,
          retryDelays: [0, 800, 1800, 3500],
          removeFingerprintOnSuccess: true,
          chunkSize: 1024 * 1024,
          headers: {
            authorization: `Bearer ${supabaseAnonKey}`,
            apikey: supabaseAnonKey,
            'x-upsert': 'false',
          },
          metadata: {
            bucketName: 'print-files',
            objectName: storagePath,
            contentType,
            cacheControl: '3600',
          },
          onProgress: (bytesUploaded: number) => {
            const delta = Math.max(0, bytesUploaded - lastReported);
            lastReported = bytesUploaded;
            if (delta > 0) onBytes(delta);
          },
          onError: (err: any) => reject(err),
          onSuccess: () => {
            const rem = Math.max(0, totalBytes - lastReported);
            lastReported = totalBytes;
            if (rem > 0) onBytes(rem);
            resolve();
          },
        });
        upload.start();
      });
      return;
    } catch {
      // Fall back cleanly to standard Supabase Storage upload
    }
  }

  const { error: upErr } = await supabase.storage
    .from('print-files')
    .upload(storagePath, body, { upsert: false, contentType });
  if (upErr) throw upErr;
  const rem = Math.max(0, totalBytes - lastReported);
  if (rem > 0) onBytes(rem);
}

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage('');
    if (!configured) {
      setMessage('Shop ordering is not connected yet.');
      return;
    }
    if (!shop || !entries.length || !name.trim()) {
      setMessage('Please enter your name and select at least one file.');
      return;
    }
    if (mode === 'print' && paymentMethod === 'upi' && !shop.upi_id) {
      setMessage(t.upiNotConfigured);
      return;
    }
    if (entries.some((f) => f.file.size > 20 * 1024 * 1024)) {
      setMessage('Each file must be 20 MB or smaller.');
      return;
    }
    setBusy(true);
    try {
      const rows: any[] = [];
      let total = 0;

      if (mode === 'service') {
        for (const item of entries) {
          const safe = item.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          const path = `${shop.id}/${makeUploadId()}-${safe}`;
          const contentType =
            item.file.type || (isPdf(item.file) ? 'application/pdf' : 'image/jpeg');
          const { error: upErr } = await supabase.storage
            .from('print-files')
            .upload(path, item.file, { upsert: false, contentType });
          if (upErr) throw upErr;
          rows.push({
            file_name: item.file.name,
            file_path: path,
            print_type: 'bw',
            sides: 'single',
            pages: item.pages,
            copies: item.copies || 1,
            unit_price: 0,
            line_total: 0,
          });
        }
      } else {
        for (const item of entries) {
          const bytes = isPdf(item.file)
            ? new Uint8Array(await item.file.arrayBuffer())
            : await imageToA4Pdf(item.file, 'portrait', item.printType === 'bw');
          const blob = pdfBytesToBlob(bytes);
          const safe = item.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          const outputName = isPdf(item.file) ? item.file.name : `${safe}.pdf`;
          const path = `${shop.id}/${makeUploadId()}-${safe}.pdf`;
          const { error: upErr } = await supabase.storage
            .from('print-files')
            .upload(path, blob, { upsert: false, contentType: 'application/pdf' });
          if (upErr) throw upErr;
          const unit = rate(item.printType, item.sides);
          const sheets = sheetCount(item);
          const line = unit * sheets * item.copies;
          total += line;
          rows.push({
            file_name: outputName,
            file_path: path,
            print_type: item.printType,
            sides: item.sides,
            pages: item.pages,
            copies: item.copies,
            unit_price: unit,
            line_total: line,
          });
        }
      }

      if (rows.length > 30) throw new Error('Too many files in a single submission.');
      const orderNumber = `PQ-${Date.now().toString().slice(-7)}`;
      const encodedName = encodeCustomerNameForRpc(name, mode, serviceKind, serviceNote);
      const effectivePayment = mode === 'service' ? 'counter' : paymentMethod;
      const { data: orderId, error } = await supabase.rpc('submit_customer_order', {
        p_shop_id: shop.id,
        p_order_number: orderNumber,
        p_customer_name: encodedName,
        p_customer_phone: null,
        p_payment_method: effectivePayment,
        p_items: rows,
      });
      if (error) throw error;
      if (!orderId) {
        throw new Error('The shop did not return an order confirmation. Please try again.');
      }
      setOrderNo(orderNumber);
      setPlacedTotal(total);
      setApprovedAmount(null);
      setPlacedIsService(mode === 'service');
      setEntries([]);
      setDuplicateCount(0);
      setServiceNote('');
    } catch (err: any) {
      setMessage(err.message || 'Could not submit. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function buildUpiUri(amountToPay: number): string {
    if (!shop?.upi_id) return '';
    return `upi://pay?pa=${encodeURIComponent(shop.upi_id)}&pn=${encodeURIComponent(
      shop.name
    )}&am=${Number(amountToPay).toFixed(2)}&cu=INR&tn=${encodeURIComponent(`PrintQR ${orderNo}`)}`;
  }

  function shareOrderViaWhatsApp() {
    const finalAmt = approvedAmount !== null ? approvedAmount : placedTotal;
    const customerLabel = name.trim() || 'Customer';
    const serviceText = getServiceLabel(serviceKind, customerLabel);
    const summary = placedIsService
      ? `PrintQR Service Docs (${shop?.name || 'Shop'})\nRef No: ${orderNo}\nCustomer: ${customerLabel}\nService: ${serviceText}${
          serviceNote.trim() ? ` (${serviceNote.trim()})` : ''
        }`
      : `PrintQR Order (${shop?.name || 'Shop'})\nOrder No: ${orderNo}\nCustomer: ${customerLabel}\nAmount: ${money(
          finalAmt
        )}\nPayment: ${paymentMethod === 'upi' ? 'UPI' : 'Cash at counter'}`;
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(summary)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  if (!configured) {
    return (
      <main className="narrow">
        <SetupNotice />
      </main>
    );
  }
  if (!shop) {
    return (
      <main className="narrow">
        <div className="panel">
          <h2>Shop not found</h2>
          <p>This QR link may be incorrect or the shop is not active.</p>
        </div>
      </main>
    );
  }

  const effectiveUpiAmount = approvedAmount !== null ? approvedAmount : null;
  const upiHref =
    paymentMethod === 'upi' && effectiveUpiAmount !== null && shop.upi_id
      ? buildUpiUri(effectiveUpiAmount)
      : '';

  return (
    <main className="narrow wide-customer" ref={topAnchorRef}>
      <div className="shophead">
        <div className="shopbadge">
          <Store />
        </div>
        <div style={{ flex: 1 }}>
          <div className="eyebrow">{t.onlineOrder}</div>
          <h1>{shop.name}</h1>
          <p>{t.subtitle}</p>
        </div>
        {langConfirmed && !orderNo && (
          <button
            type="button"
            className="btn secondary smallbtn"
            onClick={dialBackToTop}
            title={t.stepLanguage}
          >
            <ChevronUp size={15} /> {t.stepLanguage}
          </button>
        )}
      </div>

      {orderNo ? (
        <div className="success panel">
          <Check size={36} />
          <h2>{t.orderReceivedTitle}</h2>
          <p>
            {placedIsService
              ? t.serviceReceivedMsg(orderNo)
              : t.orderNumberMsg(
                  orderNo,
                  money(approvedAmount !== null ? approvedAmount : placedTotal)
                )}
          </p>

          {!placedIsService && paymentMethod === 'upi' ? (
            effectiveUpiAmount !== null && upiHref ? (
              <>
                <p>{t.upiApprovedInstruction(money(effectiveUpiAmount))}</p>
                <a className="btn primary full" href={upiHref}>
                  {t.payUpiBtn(money(effectiveUpiAmount))}
                </a>
                <div className="qr">
                  <QRCodeSVG value={upiHref} size={184} level="H" includeMargin />
                </div>
                <p className="tiny muted">{t.upiFallback(shop.upi_id || '')}</p>
                <button
                  type="button"
                  className="btn secondary full"
                  onClick={() => navigator.clipboard?.writeText(shop.upi_id || '')}
                >
                  {t.copyUpiBtn}
                </button>
              </>
            ) : (
              <div className="format-note" style={{ textAlign: 'center', padding: '14px' }}>
                <b>{t.waitUntilFinalized}</b>
              </div>
            )
          ) : (
            <div className="format-note" style={{ textAlign: 'center', padding: '14px' }}>
              <b>{t.waitUntilFinalized}</b>
              <div style={{ marginTop: '4px' }}>{t.counterInstruction}</div>
            </div>
          )}

          {shopNeedsMoreDocs && (
            <div
              className="format-note"
              style={{
                border: '2px solid #d97706',
                background: '#fffbeb',
                padding: '12px',
                borderRadius: '10px',
                textAlign: 'left',
                display: 'grid',
                gap: '8px',
              }}
            >
              <strong style={{ color: '#92400e' }}>
                Shop requested remaining / additional documents
              </strong>
              <p className="tiny" style={{ margin: 0, color: '#78350f' }}>
                Upload the missing files below to attach them directly to Order #{orderNo}.
              </p>
              <input
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.txt,.rtf,image/*,.heic,.heif,.gif"
                disabled={extraUploading}
                onChange={async (ev) => {
                  const picked = ev.target.files;
                  if (!picked || picked.length === 0 || !shop || !orderNo) return;
                  setExtraUploading(true);
                  setExtraUploadStatus('');
                  try {
                    const { data: ordRow } = await supabase
                      .from('orders')
                      .select('id')
                      .eq('shop_id', shop.id)
                      .eq('order_number', orderNo)
                      .maybeSingle();
                    if (!ordRow?.id) throw new Error('Order reference not found.');

                    for (const f of Array.from(picked)) {
                      const isPdfFile = f.type.includes('pdf') || f.name.toLowerCase().endsWith('.pdf');
                      const bytes = isPdfFile
                        ? new Uint8Array(await f.arrayBuffer())
                        : await imageToA4Pdf(f, 'portrait', false);
                      const blob = pdfBytesToBlob(bytes);
                      const safe = f.name.replace(/[^a-zA-Z0-9._-]/g, '_');
                      const outName = isPdfFile ? f.name : `${safe}.pdf`;
                      const storagePath = `${shop.id}/${makeUploadId()}-${safe}.pdf`;
                      const { error: uErr } = await supabase.storage
                        .from('print-files')
                        .upload(storagePath, blob, { upsert: false, contentType: 'application/pdf' });
                      if (uErr) throw uErr;

                      await supabase.from('order_items').insert({
                        order_id: ordRow.id,
                        file_name: outName,
                        file_path: storagePath,
                        print_type: 'color',
                        sides: 'single',
                        pages: 1,
                        copies: 1,
                        unit_price: 0,
                        line_total: 0,
                      });
                    }
                    await supabase
                      .from('orders')
                      .update({ status: 'new' })
                      .eq('id', ordRow.id);
                    setShopNeedsMoreDocs(false);
                    setExtraUploadStatus(`Uploaded ${picked.length} remaining file(s) to the shop!`);
                  } catch (err: any) {
                    setExtraUploadStatus(err?.message || 'Could not upload remaining files.');
                  } finally {
                    setExtraUploading(false);
                  }
                }}
              />
              {extraUploading && <small>Uploading remaining files...</small>}
              {extraUploadStatus && (
                <small style={{ fontWeight: 700, color: '#047857' }}>{extraUploadStatus}</small>
              )}
              <button
                type="button"
                className="btn secondary"
                style={{ fontSize: '15px', padding: '10px 14px' }}
                onClick={() => { setTargetCodeStatus(''); setTargetOrderCodePageOpen(true); }}
              >
                Send documents to an order code (e.g. PQ-123456)
              </button>
            </div>
          )}

          <button type="button" className="btn secondary full" onClick={shareOrderViaWhatsApp}>
            <MessageCircle size={16} /> {t.sendWhatsappBtn}
          </button>

          <button type="button" className="btn primary full" onClick={handleSendAnother}>
            {t.anotherOrderBtn}
          </button>

          <ConfirmationBannerAd placement="below" />
      {prevCustomerModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            zIndex: 9999,
          }}
        >
          <div
            style={{
              background: '#ffffff',
              color: '#0f172a',
              borderRadius: '14px',
              padding: '20px',
              width: '100%',
              maxWidth: '480px',
              maxHeight: '88vh',
              overflowY: 'auto',
              boxShadow: '0 20px 40px rgba(0,0,0,0.22)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <h3 style={{ margin: 0, fontSize: '18px' }}>Send again for previous customers only</h3>
              <button
                type="button"
                className="btn secondary smallbtn"
                onClick={() => setPrevCustomerModalOpen(false)}
              >
                Close
              </button>
            </div>
            <p style={{ margin: '8px 0 12px', fontSize: '13px', color: '#475569' }}>
              Enter your previous order code (for example <b>PQ-4332033</b>). The shop owner will receive a <b>new order</b> containing your old files (plus any new files you add).
            </p>

            <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
              <input
                type="text"
                value={prevOrderCodeInput}
                onChange={(e) => setPrevOrderCodeInput(e.target.value.toUpperCase())}
                placeholder="PQ-4332033"
                style={{
                  flex: 1,
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '14px',
                  fontWeight: 700,
                }}
              />
              <button
                type="button"
                className="btn primary smallbtn"
                disabled={prevOrderLoading}
                onClick={lookupPreviousOrderByCode}
              >
                {prevOrderLoading ? 'Searching…' : 'Find order'}
              </button>
            </div>

            {prevOrderStatus && (
              <div style={{ marginBottom: '10px', fontSize: '13px', fontWeight: 600, color: '#0f172a' }}>
                {prevOrderStatus}
              </div>
            )}

            {prevOrderPreview && (
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px', background: '#f8fafc' }}>
                <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                  Previous Order: {prevOrderPreview.orderNumber} ({prevOrderPreview.items.length} file(s))
                </div>
                <ul style={{ margin: '0 0 10px', paddingLeft: '18px', fontSize: '12px', color: '#334155' }}>
                  {prevOrderPreview.items.map((it, idx) => (
                    <li key={`${it.file_path}-${idx}`}>
                      {it.file_name} — {it.print_type === 'bw' ? 'B&W' : 'Colour'}, {it.copies} copy/copies
                    </li>
                  ))}
                </ul>

                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '6px' }}>
                  Optional: Add extra new files to include in this new order
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.doc,.docx,.txt,.rtf,image/*,.heic,.heif,.gif"
                    onChange={(e) => setPrevExtraFiles(e.target.files ? Array.from(e.target.files) : [])}
                    style={{ display: 'block', marginTop: '4px' }}
                  />
                </label>

                <button
                  type="button"
                  className="btn primary full"
                  disabled={prevSubmitting}
                  onClick={submitPreviousCustomerReorder}
                >
                  {prevSubmitting ? 'Sending new order…' : 'Send as new order with old files'}
                </button>
                  <button
                    type="button"
                    className="btn secondary smallbtn"
                    disabled={prevSubmitting || prevExtraFiles.length === 0}
                    onClick={appendExtraFilesToExistingOrder}
                  >
                    {prevSubmitting ? 'Adding...' : `Add Extra Files to ${prevOrderPreview.orderNumber}`}
                  </button>
              </div>
            )}
          </div>
        </div>
      )}
        </div>
      ) : (
        <form
          className="panel form customer-form"
          onSubmit={submit}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (langConfirmed) handleFiles(e.dataTransfer.files);
          }}
        >
          {/* Dial Step 1: Language Selector */}
          <div className="field">
            <label>{t.stepLanguage}</label>
            <div
              className="choice"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: '8px',
              }}
            >
              <button
                type="button"
                className={activeLang === 'en' && langConfirmed ? 'chosen' : ''}
                onClick={() => selectLanguageAndDial('en')}
              >
                <b>English</b>
              </button>
              <button
                type="button"
                className={activeLang === 'te' && langConfirmed ? 'chosen' : ''}
                onClick={() => selectLanguageAndDial('te')}
              >
                <b>తెలుగు</b>
              </button>
              <button
                type="button"
                className={activeLang === 'hi' && langConfirmed ? 'chosen' : ''}
                onClick={() => selectLanguageAndDial('hi')}
              >
                <b>हिंदी</b>
              </button>
            </div>
            {!langConfirmed && (
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: '10px' }}>
                <button
                  type="button"
                  className="btn secondary smallbtn"
                  onClick={() => selectLanguageAndDial(activeLang)}
                >
                  <ArrowDown size={15} /> {t.nextArrowHint}
                </button>
              </div>
            )}
          </div>

          {/* Dial Steps 2–4: Dimmed/locked until language step is dialed */}
          <div
            ref={modeSectionRef}
            style={{
              opacity: langConfirmed ? 1 : 0.35,
              pointerEvents: langConfirmed ? 'auto' : 'none',
              transition: 'opacity 220ms ease',
              display: 'grid',
              gap: '16px',
            }}
          >
            <div className="field">
              <label>{t.stepMode}</label>
              <div className="choice">
                <button
                  type="button"
                  className={mode === 'print' ? 'chosen' : ''}
                  onClick={() => {
                    setMode('print');
                    setMessage('');
                  }}
                >
                  <b>{t.modePrint}</b>
                  <span>PDF & photo</span>
                </button>
                <button
                  type="button"
                  className={mode === 'service' ? 'chosen' : ''}
                  onClick={() => {
                    setMode('service');
                    setMessage('');
                  }}
                >
                  <b>{t.modeService}</b>
                  <span>PAN, Aadhaar / Voter, Passport</span>
                </button>
              </div>
            </div>

            {mode === 'service' && (
              <>
                <div className="field">
                  <label>{t.serviceTypeLabel}</label>
                  <div className="choice">
                    <button
                      type="button"
                      className={serviceKind === 'pan' ? 'chosen' : ''}
                      onClick={() => setServiceKind('pan')}
                    >
                      <b>{t.servicePan}</b>
                    </button>
                    <button
                      type="button"
                      className={serviceKind === 'voter' ? 'chosen' : ''}
                      onClick={() => setServiceKind('voter')}
                    >
                      <b>{t.serviceVoter}</b>
                    </button>
                    <button
                      type="button"
                      className={serviceKind === 'passport' ? 'chosen' : ''}
                      onClick={() => setServiceKind('passport')}
                    >
                      <b>{t.servicePassport}</b>
                    </button>
                    <button
                      type="button"
                      className={serviceKind === 'other' ? 'chosen' : ''}
                      onClick={() => setServiceKind('other')}
                    >
                      <b>{t.serviceOther}</b>
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label>{t.serviceNoteLabel}</label>
                  <input
                    value={serviceNote}
                    onChange={(e) => setServiceNote(e.target.value)}
                    placeholder={t.serviceNotePlaceholder}
                  />
                </div>
                <small className="muted">{t.serviceUploadHint}</small>
              </>
            )}

            <div ref={filesSectionRef} className="field">
              <label>{t.stepFiles}</label>
              <div
                className="choice"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                  gap: '8px',
                }}
              >
                <label className="uploadbox" style={{ textAlign: 'center', padding: '16px 8px' }}>
                  <ImageIcon size={22} />
                  <b>{t.choosePhotosBtn}</b>
                  <span>JPG, PNG, WEBP</span>
                  <input
                    type="file"
                    multiple
                    accept="image/*,.heic,.heif,.gif,.webp,.avif,.bmp,.tiff,.doc,.docx,.txt,.rtf"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      handleFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>

                <label className="uploadbox" style={{ textAlign: 'center', padding: '16px 8px' }}>
                  <Camera size={22} />
                  <b>{t.takePhotoBtn}</b>
                  <span>Snap page / ID</span>
                  <input
                    type="file"
                    accept="image/*,.heic,.heif,.gif,.webp,.avif,.bmp,.tiff,.doc,.docx,.txt,.rtf"
                    capture="environment"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      handleFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>

                <label className="uploadbox" style={{ textAlign: 'center', padding: '16px 8px' }}>
                  <FileText size={22} />
                  <b>{t.chooseDocsBtn}</b>
                  <span>PDF documents</span>
                  <input
                    type="file"
                    multiple
                    accept="application/pdf,.pdf,.doc,.docx,.txt,.rtf,image/*,.heic,.heif,.gif"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      handleFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              <small className="muted tiny" style={{ display: 'block', marginTop: '6px' }}>
                {t.whatsappQuickHint}
              </small>
              {duplicateCount > 0 && (
                <div className="format-note" style={{ marginTop: '8px' }}>
                  {t.duplicateNotice(duplicateCount)}
                </div>
              )}
              <div className="format-note" style={{ marginTop: '8px' }}>
                {t.formatNote}
              </div>
            </div>

            {entries.length > 0 && (
              <>
                <div className="field" style={{ marginTop: '4px' }}>
                  <label style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>
                    Check file images, colours &amp; paper sides
                  </label>
                  <small className="muted tiny">
                    Select Colour to send original uploaded colours, or B&amp;W to convert to black &amp; white automatically.
                  </small>
                </div>

                <section className="preview-panel">
                  <div className="section-heading">
                    <div>
                      <b>{t.filePreview}</b>
                      <small>{t.previewHint}</small>
                    </div>
                    <span className="count-pill">
                      {previewIndex + 1} / {entries.length}
                    </span>
                  </div>
                  <div className="preview-stage">
                    {previewUrl &&
                      (isPdf(entries[previewIndex].file) ? (
                        <iframe title="Uploaded PDF preview" src={previewUrl} />
                      ) : (
                        <img src={previewUrl} alt={entries[previewIndex].file.name} />
                      ))}
                  </div>
                  <div className="preview-controls">
                    <button
                      type="button"
                      className="btn secondary smallbtn"
                      disabled={previewIndex === 0}
                      onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))}
                    >
                      {t.previous}
                    </button>
                    <input
                      aria-label="Preview file number"
                      type="range"
                      min="0"
                      max={Math.max(0, entries.length - 1)}
                      value={previewIndex}
                      onChange={(e) => setPreviewIndex(Number(e.target.value))}
                    />
                    <button
                      type="button"
                      className="btn secondary smallbtn"
                      disabled={previewIndex === entries.length - 1}
                      onClick={() => setPreviewIndex((i) => Math.min(entries.length - 1, i + 1))}
                    >
                      {t.next}
                    </button>
                  </div>
                  <div className="current-file">
                    <b>{entries[previewIndex].file.name}</b>
                    <span>{t.pageCount(entries[previewIndex].pages)}</span>
                  </div>
                </section>

                <section className="field">
                  <div className="section-heading">
                    <div>
                      <b>{t.uploadedFiles}</b>
                    </div>
                    <span className="count-pill">{t.filesCount(entries.length)}</span>
                  </div>

                  {entries.length > 1 && mode === 'print' && (
                    <div
                      style={{
                        display: 'flex',
                        gap: '8px',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        marginBottom: '8px',
                      }}
                    >
                      <button
                        type="button"
                        className="btn secondary smallbtn"
                        onClick={() => applyPrintTypeToAll('bw')}
                      >
                        {t.applyAllBw}
                      </button>
                      <button
                        type="button"
                        className="btn secondary smallbtn"
                        onClick={() => applyPrintTypeToAll('color')}
                      >
                        {t.applyAllColor}
                      </button>
                      <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={bulkCopiesValue}
                          onChange={(e) => setBulkCopiesValue(e.target.value)}
                          aria-label={t.applyCopiesAll}
                          style={{
                            width: '52px',
                            height: '30px',
                            borderRadius: '8px',
                            border: '1px solid #d9deea',
                            padding: '0 6px',
                          }}
                        />
                        <button
                          type="button"
                          className="btn secondary smallbtn"
                          onClick={applyCopiesToAll}
                        >
                          {t.applyCopiesAll}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="customer-file-list">
                    {mode === 'print' && entries.filter((e) => isImage(e.file) && e.pages === 1).length >= 2 && (
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px',
                          flexWrap: 'wrap',
                          marginBottom: '8px',
                          padding: '8px 10px',
                          borderRadius: '10px',
                          background: 'rgba(255,255,255,0.04)',
                          border: '1px solid rgba(255,255,255,0.1)',
                        }}
                      >
                        {!combineImagesMode ? (
                          <button
                            type="button"
                            className="btn secondary smallbtn"
                            onClick={() => {
                              setSelectedFileIds([]);
                              setCombineImagesMode(true);
                            }}
                          >
                            రెండు images కలపాలంటే · Combine 2+ images on 1 page
                          </button>
                        ) : (
                          <>
                            <small style={{ color: '#cbd5e1' }}>
                              Tick 2, 3, or more images to put on <b>1 page</b> (PDFs &amp; docs excluded)
                            </small>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="btn primary smallbtn"
                                disabled={selectedFileIds.length < 2}
                                onClick={combineSelectedImagesOnOnePage}
                              >
                                Combine ({selectedFileIds.length}) on 1 page
                              </button>
                              <button
                                type="button"
                                className="btn secondary smallbtn"
                                onClick={() => {
                                  setSelectedFileIds([]);
                                  setCombineImagesMode(false);
                                }}
                              >
                                Cancel
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {entries.map((entry, index) => {
                      const canCombine = isImage(entry.file) && entry.pages === 1;
                      const isSelectedForCombine = selectedFileIds.includes(entry.id);
                      const thumbUrl = fileThumbUrls[entry.id];
                      return (
                        <div className="customer-file" key={entry.id}>
                          {combineImagesMode && (
                            canCombine ? (
                              <input
                                type="checkbox"
                                checked={isSelectedForCombine}
                                onChange={(e) => {
                                  setSelectedFileIds((prev) =>
                                    e.target.checked
                                      ? Array.from(new Set([...prev, entry.id]))
                                      : prev.filter((id) => id !== entry.id)
                                  );
                                }}
                                aria-label={`Select ${entry.file.name} to combine onto 1 page`}
                              />
                            ) : (
                              <span
                                style={{
                                  fontSize: '10px',
                                  color: '#94a3b8',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                PDF/Doc
                              </span>
                            )
                          )}

                          <button
                            type="button"
                            className="file-name-button"
                            onClick={() => setPreviewIndex(index)}
                          >
                            {thumbUrl ? (
                              <img
                                src={thumbUrl}
                                alt={entry.file.name}
                                style={{
                                  width: '34px',
                                  height: '34px',
                                  objectFit: 'cover',
                                  borderRadius: '6px',
                                  border: '1px solid #cbd5e1',
                                  flexShrink: 0,
                                }}
                              />
                            ) : (
                              <FileText size={17} />
                            )}
                            <span>
                              {entry.file.name}
                              <small>
                                #{index + 1} · {t.pageCount(entry.pages)} ·{' '}
                                {entry.sides === 'double' ? t.doubleSideShort : t.singleSideShort} ·{' '}
                                {entry.printType === 'bw' ? 'Black & White' : 'Colour'}
                              </small>
                            </span>
                          </button>

                          {mode === 'print' && entry.pages > 1 && (
                            <select
                              aria-label={`Paper sides for ${entry.file.name}`}
                              value={entry.sides}
                              onChange={(e) =>
                                setEntries((old) =>
                                  old.map((x) =>
                                    x.id === entry.id
                                      ? { ...x, sides: e.target.value as 'single' | 'double' }
                                      : x
                                  )
                                )
                              }
                            >
                              <option value="single">Single-side</option>
                              <option value="double">Double-side</option>
                            </select>
                          )}

                          {mode === 'print' && (
                            <button
                              type="button"
                              className={`btn smallbtn ${entry.printType === 'color' ? 'primary' : 'secondary'}`}
                              aria-label={`Toggle print colour for ${entry.file.name}`}
                              onClick={() =>
                                setEntries((old) =>
                                  old.map((x) =>
                                    x.id === entry.id
                                      ? { ...x, printType: x.printType === 'bw' ? 'color' : 'bw' }
                                      : x
                                  )
                                )
                              }
                            >
                              {entry.printType === 'color' ? t.color : t.bw}
                            </button>
                          )}

                          <label
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '11px',
                              fontWeight: 700,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            <span>{t.copiesShort}:</span>
                            <input
                              type="number"
                              min={1}
                              max={100}
                              aria-label={`Copies for ${entry.file.name}`}
                              value={entry.copies}
                              onChange={(e) => {
                                const nextCopies = Math.max(
                                  1,
                                  Math.min(100, Number(e.target.value) || 1)
                                );
                                setEntries((old) =>
                                  old.map((x) => (x.id === entry.id ? { ...x, copies: nextCopies } : x))
                                );
                              }}
                              style={{
                                width: '48px',
                                height: '28px',
                                borderRadius: '6px',
                                border: '1px solid #d9deea',
                                padding: '0 6px',
                              }}
                            />
                          </label>

                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={`${t.removeFile}: ${entry.file.name}`}
                            onClick={() => {
                              setEntries((old) => old.filter((x) => x.id !== entry.id));
                              setSelectedFileIds((prev) => prev.filter((id) => id !== entry.id));
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </>
            )}

            <div ref={detailsSectionRef} style={{ display: 'grid', gap: '14px' }}>
              <label>{t.stepDetails}</label>

              {mode === 'print' && entries.length > 0 && (
                <>
                  <div className="total">
                    <span>{t.estSheets}</span>
                    <b>{printSheets}</b>
                  </div>
                  <div className="total">
                    <span>{t.estTotal}</span>
                    <b>{money(estimate)}</b>
                  </div>

                  <div className="field">
                    <label>{t.paymentLabel}</label>
                    <div className="choice">
                      <button
                        type="button"
                        className={paymentMethod === 'upi' ? 'chosen' : ''}
                        onClick={() => setPaymentMethod('upi')}
                      >
                        <b>{t.upiOption}</b>
                        <span>{t.upiDesc}</span>
                      </button>
                      <button
                        type="button"
                        className={paymentMethod === 'counter' ? 'chosen' : ''}
                        onClick={() => setPaymentMethod('counter')}
                      >
                        <b>{t.counterOption}</b>
                        <span>{t.counterDesc}</span>
                      </button>
                    </div>
                    {paymentMethod === 'upi' && !shop?.upi_id && (
                      <small className="message">{t.upiNotConfigured}</small>
                    )}
                  </div>
                </>
              )}

              <div className="field">
                <label>{t.yourName}</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t.namePlaceholder}
                />
              </div>

              {mode === 'print' && <small className="muted">{t.footerNote}</small>}
              {message && <p className="message">{message}</p>}

              <button
                className="btn primary full"
                disabled={
                  busy ||
                  !entries.length ||
                  (mode === 'print' && paymentMethod === 'upi' && !shop?.upi_id)
                }
              >
                {busy
                  ? t.submittingBtn
                  : mode === 'service'
                  ? t.serviceSubmitBtn
                  : t.submitBtn}{' '}
                <Upload size={17} />
              </button>
            </div>
          </div>
        </form>
      )}
    </main>
  );
}

function Admin() {
  const [session, setSession] = useState<any>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shop, setShop] = useState<Shop | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [earnings, setEarnings] = useState<Earning[]>([]);
  const [expandedCompletedIds, setExpandedCompletedIds] = useState<Record<string, boolean>>({});
  const [dailyResetAt, setDailyResetAt] = useState<string>(() => localStorage.getItem('printqr_daily_reset_at') || '');
  const [monthlyResetAt, setMonthlyResetAt] = useState<string>(() => localStorage.getItem('printqr_monthly_reset_at') || '');
  const [offlineAmountInput, setOfflineAmountInput] = useState<string>('');
  const [offlineNoteInput, setOfflineNoteInput] = useState<string>('');
  const [offlineEntries, setOfflineEntries] = useState<
    Array<{ id: string; amount: number; note: string; created_at: string }>
  >(() => {
    try {
      const raw = localStorage.getItem('printqr_offline_entries');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('printqr_offline_entries', JSON.stringify(offlineEntries));
    } catch {}
  }, [offlineEntries]);

  const nowDate = new Date();
  const todayKey = nowDate.toISOString().slice(0, 10);
  const monthKey = nowDate.toISOString().slice(0, 7);
  const todayOfflineTotal = offlineEntries
    .filter((e) => (e.created_at || '').slice(0, 10) === todayKey)
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const monthOfflineTotal = offlineEntries
    .filter((e) => (e.created_at || '').slice(0, 7) === monthKey)
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const allOfflineTotal = offlineEntries.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const saveOfflineEntry = () => {
    const val = Number(offlineAmountInput);
    if (!Number.isFinite(val) || val <= 0) return;
    const entry = {
      id: `off_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      amount: Math.round(val * 100) / 100,
      note: offlineNoteInput.trim() || 'Offline sale',
      created_at: new Date().toISOString(),
    };
    setOfflineEntries((prev) => [entry, ...prev]);
    setOfflineAmountInput('');
    setOfflineNoteInput('');
  };

  const deleteOfflineEntry = (id: string) => {
    setOfflineEntries((prev) => prev.filter((e) => e.id !== id));
  };
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);
  const [checkedOrderItems, setCheckedOrderItems] = useState<Record<string, string[]>>({});
  const [skippableAdOpen, setSkippableAdOpen] = useState<boolean>(false);
  const [skippableCountdown, setSkippableCountdown] = useState<number>(3);
  const [error, setError] = useState('');
  const [newShop, setNewShop] = useState('');
  const [loading, setLoading] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [letterPrice, setLetterPrice] = useState<string>("4");
  const [legalPrice, setLegalPrice] = useState<string>("6");

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [offlineHistoryOpen, setOfflineHistoryOpen] = useState(false);
  const [fileRoutingMap, setFileRoutingMap] = useState<Record<string, 'pending' | 'quick' | 'advanced' | 'omitted'>>({});
  const [returnOrderCode, setReturnOrderCode] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('order') || localStorage.getItem('pichiqr_last_order_code') || '';
    } catch { return ''; }
  });
  const [previewDoc, setPreviewDoc] = useState<{
    orderId: string;
    itemId: string;
    name: string;
    filePath?: string;
    url?: string;
  } | null>(null);
  const [previewSignedUrl, setPreviewSignedUrl] = useState<string>('');
  const [lastSelectedItemId, setLastSelectedItemId] = useState<string | null>(null);
  const [hiddenDangerMenuOpen, setHiddenDangerMenuOpen] = useState(false);
  const [confirmPurgeAllFiles, setConfirmPurgeAllFiles] = useState(false);
  const [purgingAllFiles, setPurgingAllFiles] = useState(false);
  const [highlightedOrderId, setHighlightedOrderId] = useState<string | null>(null);

  const [rates, setRates] = useState({
    bw_single_price: '3',
    color_single_price: '5',
    bw_double_price: '3',
    color_double_price: '5',
    upi_id: '',
  });
  const [earnedResetSince, setEarnedResetSince] = useState<string>(
    () => localStorage.getItem('printqr-earned-reset-since') || ''
  );
  const [confirmResetEarned, setConfirmResetEarned] = useState(false);
  const [expandedCompletedOrders, setExpandedCompletedOrders] = useState<Record<string, boolean>>({});
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<string>(
    () => localStorage.getItem('printqr-voice') || ''
  );

  const [presets, setPresets] = useState<CounterPreset[]>(() => {
    try {
      const saved = localStorage.getItem('printqr-counter-presets');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage parse error
    }
    return DEFAULT_PRESETS;
  });
  const [presetNameInput, setPresetNameInput] = useState('');

  const [mergeSelection, setMergeSelection] = useState<Record<string, string[]>>({});
  const [sheetEditorMap, setSheetEditorMap] = useState<Record<string, SheetEditorOptions>>({});
  const [mergingOrderId, setMergingOrderId] = useState<string | null>(null);
  const [directPrintData, setDirectPrintData] = useState<DirectPrintSheetData | null>(null);
  const [finalPriceMap, setFinalPriceMap] = useState<Record<string, string>>({});

  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const hasLoadedOrdersRef = useRef(false);
  const qrPosterRef = useRef<HTMLDivElement | null>(null);
  const orderCardRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    if (!configured) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return;
    loadShop();
  }, [session]);

  useEffect(() => {
    if (!shop) return;
    const channel = supabase
      .channel(`shop-orders-${shop.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `shop_id=eq.${shop.id}` },
        () => {
          void loadOrders(shop.id);
          void loadEarnings(shop.id);
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [shop?.id]);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const updateVoices = () => setVoices(window.speechSynthesis.getVoices());
    updateVoices();
    window.speechSynthesis.onvoiceschanged = updateVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  useEffect(() => {
    localStorage.setItem('printqr-voice', selectedVoice);
  }, [selectedVoice]);

  useEffect(() => {
    try {
      localStorage.setItem('printqr-counter-presets', JSON.stringify(presets));
    } catch {
      // Ignore storage quota errors
    }
  }, [presets]);

  function computeItemLineTotal(item: OrderItem, currentShop: Shop | null): number {
    const sheets =
      item.sides === 'double' ? Math.ceil((item.pages || 1) / 2) : item.pages || 1;
    const unit = currentShop
      ? item.print_type === 'bw'
        ? item.sides === 'double'
          ? Number(currentShop.bw_double_price ?? currentShop.bw_price ?? 3)
          : Number(currentShop.bw_single_price ?? currentShop.bw_price ?? 3)
        : item.sides === 'double'
        ? Number(currentShop.color_double_price ?? currentShop.color_price ?? 5)
        : Number(currentShop.color_single_price ?? currentShop.color_price ?? 5)
      : Number(item.unit_price || 3);
    return Number((unit * sheets * (item.copies || 1)).toFixed(2));
  }

  function computeOrderItemsTotal(items: OrderItem[], currentShop: Shop | null): number {
    return Number(
      items.reduce((sum, it) => sum + computeItemLineTotal(it, currentShop), 0).toFixed(2)
    );
  }

  async function loadShop() {
    const { data, error: shopErr } = await supabase
      .from('shop_members')
      .select(
        'shop:shops(id,name,slug,bw_price,color_price,bw_single_price,color_single_price,bw_double_price,color_double_price,upi_id)'
      )
      .eq('user_id', session.user.id)
      .limit(1)
      .maybeSingle();
    if (shopErr) {
      setError(shopErr.message);
      return;
    }
    if (data?.shop) {
      const s = data.shop as unknown as Shop;
      setShop(s);
      setRates({
        bw_single_price: String(s.bw_single_price ?? s.bw_price ?? 3),
        color_single_price: String(s.color_single_price ?? s.color_price ?? 5),
        bw_double_price: String(s.bw_double_price ?? s.bw_price ?? 3),
        color_double_price: String(s.color_double_price ?? s.color_price ?? 5),
        upi_id: s.upi_id || '',
      });
      await Promise.all([loadOrders(s.id), loadEarnings(s.id)]);
    }
  }

  async function loadOrders(shopId: string) {
    setLoading(true);
    setError('');
    let all: Order[] = [];
    let from = 0;
    const pageSize = 1000;
    while (true) {
      const { data, error: ordErr } = await supabase
        .from('orders')
        .select('*,items:order_items(*)')
        .eq('shop_id', shopId)
        .order('created_at', { ascending: false })
        .range(from, from + pageSize - 1);
      if (ordErr) {
        setError(ordErr.message);
        break;
      }
      const batch = (data || []) as Order[];
      all = all.concat(batch);
      if (batch.length < pageSize) break;
      from += pageSize;
    }

    const incomingNew = all.filter((o) => !knownOrderIdsRef.current.has(o.id) && o.status === 'new');
    knownOrderIdsRef.current = new Set(all.map((o) => o.id));
    if (hasLoadedOrdersRef.current && incomingNew.length > 0) {
      const latest = incomingNew[0];
      const info = parseCustomerDisplay(latest.customer_name);
      setHighlightedOrderId(latest.id);
      window.setTimeout(() => {
        const el = orderCardRefs.current[latest.id];
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
      window.setTimeout(() => {
        setHighlightedOrderId((cur) => (cur === latest.id ? null : cur));
      }, 4500);
      speakUrgentAlert(
        `Annaa urgent! Kotha print order vachindhi from ${info.displayName}.`,
        selectedVoice
      );
    }
    hasLoadedOrdersRef.current = true;
    setOrders(all);
    setLoading(false);
  }

  async function loadEarnings(shopId: string) {
    let all: Earning[] = [];
    let from = 0;
    const pageSize = 1000;
    while (true) {
      const { data, error: earnErr } = await supabase
        .from('shop_earnings')
        .select('amount,paid_at')
        .eq('shop_id', shopId)
        .order('paid_at', { ascending: false })
        .range(from, from + pageSize - 1);
      if (earnErr) {
        setError(earnErr.message);
        return;
      }
      const batch = (data || []) as Earning[];
      all = all.concat(batch);
      if (batch.length < pageSize) break;
      from += pageSize;
    }
    setEarnings(all);
  }

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const { error: authErr } = await supabase.auth.signInWithPassword({ email, password });
    if (authErr) setError(authErr.message);
  }

  async function signInWithGoogle() {
    setError('');
    const { error: authErr } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/admin` },
    });
    if (authErr) setError(authErr.message);
  }

  async function forgotPassword() {
    setError('');
    if (!email) {
      setError('Please enter your email address first.');
      return;
    }
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: 'https://printqr-multishop.netlify.app/reset-password',
    });
    if (resetErr) setError(resetErr.message);
    else alert('Password reset email sent. Please check your inbox.');
  }

  async function createShop(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const slug = newShop
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const { error: createErr } = await supabase.rpc('create_shop_for_current_user', {
      shop_name: newShop.trim(),
      shop_slug: slug,
    });
    if (createErr) {
      setError(createErr.message);
      return;
    }
    await loadShop();
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!shop) return;
    setSavingSettings(true);
    setError('');
    const payload = {
      bw_single_price: Number(rates.bw_single_price),
      color_single_price: Number(rates.color_single_price),
      bw_double_price: Number(rates.bw_double_price),
      color_double_price: Number(rates.color_double_price),
      bw_price: Number(rates.bw_single_price),
      color_price: Number(rates.color_single_price),
      upi_id: rates.upi_id.trim() || null,
    };
    if (
      Object.values(payload).some(
        (v) => typeof v === 'number' && (!Number.isFinite(v) || v < 0)
      )
    ) {
      setError('Rates must be valid non-negative amounts.');
      setSavingSettings(false);
      return;
    }
    const { error: updErr } = await supabase.from('shops').update(payload).eq('id', shop.id);
    if (updErr) setError(updErr.message);
    else {
      setShop({ ...shop, ...payload });
      setError('Shop settings saved.');
    }
    setSavingSettings(false);
  }

  function resetEarnedCounter() {
    const nowIso = new Date().toISOString();
    setEarnedResetSince(nowIso);
    localStorage.setItem('printqr-earned-reset-since', nowIso);
    setConfirmResetEarned(false);
    setError('Earned amount counter reset to ₹0 from this point onward.');
  }

  function restoreAllEarnedHistory() {
    setEarnedResetSince('');
    localStorage.removeItem('printqr-earned-reset-since');
    setConfirmResetEarned(false);
  }

  async function status(id: string, nextStatus: string) {
    const { error: stErr } = await supabase.from('orders').update({ status: nextStatus }).eq('id', id);
    if (stErr) setError(stErr.message);
    else if (shop) await loadOrders(shop.id);
  }

  async function markPaid(order: Order) {
    const { error: payErr } = await supabase
      .from('orders')
      .update({ payment_status: 'paid', paid_at: new Date().toISOString() })
      .eq('id', order.id);
    if (payErr) setError(payErr.message);
    else if (shop) await Promise.all([loadOrders(shop.id), loadEarnings(shop.id)]);
  }

  async function updateItemSidesAndRecalculate(
    order: Order,
    item: OrderItem,
    nextSides: 'single' | 'double'
  ) {
    if (!shop) return;
    setError('');
    const updatedItems = (order.items || []).map((it) =>
      it.id === item.id ? { ...it, sides: nextSides } : it
    );
    const nextTotal = computeOrderItemsTotal(updatedItems, shop);
    const nextLineTotal = computeItemLineTotal({ ...item, sides: nextSides }, shop);
    const nextUnitPrice =
      item.print_type === 'bw'
        ? nextSides === 'double'
          ? shop.bw_double_price
          : shop.bw_single_price
        : nextSides === 'double'
        ? shop.color_double_price
        : shop.color_single_price;

    setOrders((prev) =>
      prev.map((o) =>
        o.id === order.id
          ? {
              ...o,
              total: nextTotal,
              items: updatedItems.map((it) =>
                it.id === item.id
                  ? { ...it, sides: nextSides, unit_price: nextUnitPrice, line_total: nextLineTotal }
                  : it
              ),
            }
          : o
      )
    );
    setFinalPriceMap((prev) => ({ ...prev, [order.id]: String(nextTotal) }));

    await supabase
      .from('order_items')
      .update({
        sides: nextSides,
        unit_price: nextUnitPrice,
        line_total: nextLineTotal,
      })
      .eq('id', item.id);

    const { error: ordErr } = await supabase
      .from('orders')
      .update({ total: nextTotal })
      .eq('id', order.id);
    if (ordErr) setError(ordErr.message);
  }

  async function deleteOrder(order: Order) {
    if (!shop) return;
    const info = parseCustomerDisplay(order.customer_name);
    const confirmed = window.confirm(
      `Permanently delete order ${order.order_number} (${info.displayName})? This removes the customer details and every uploaded file from Supabase Storage. Any payment already received stays in anonymous shop earnings. This cannot be undone.`
    );
    if (!confirmed) return;
    setDeletingOrderId(order.id);
    setError('');
    try {
      const paths = (order.items || []).map((item) => item.file_path).filter(Boolean);
      if (paths.length) {
        const { error: storageError } = await supabase.storage.from('print-files').remove(paths);
        if (storageError) {
          setError(
            `Files could not be deleted from Supabase Storage. The order was kept. ${storageError.message}`
          );
          return;
        }
      }
      const { error: deleteError } = await supabase
        .from('orders')
        .delete()
        .eq('id', order.id)
        .eq('shop_id', shop.id);
      if (!deleteError && window.pichiqrDesktop?.deleteOrderFolder) {
        await window.pichiqrDesktop.deleteOrderFolder({ orderNumber: order.order_number, firstName: info.displayName }).catch(() => {});
      }
      if (deleteError) {
        setError(
          `The files were removed, but the order record could not be deleted. Please retry or contact support. ${deleteError.message}`
        );
        return;
      }
      setOrders((current) => current.filter((item) => item.id !== order.id));
      setError(
        'Order, customer details and uploaded files deleted. Anonymous paid earnings were preserved.'
      );
    } finally {
      setDeletingOrderId(null);
    }
  }

  async function purgeAllShopUploadedFiles() {
    if (!shop) return;
    setPurgingAllFiles(true);
    setError('');
    try {
      const allPaths = Array.from(
        new Set(
          orders.flatMap((o) => (o.items || []).map((it) => it.file_path).filter(Boolean))
        )
      );

      for (let i = 0; i < allPaths.length; i += 100) {
        const chunk = allPaths.slice(i, i + 100);
        const { error: remErr } = await supabase.storage.from('print-files').remove(chunk);
        if (remErr) {
          setError(`Could not remove some stored files: ${remErr.message}`);
          return;
        }
      }

      const orderIds = orders.map((o) => o.id);
      if (orderIds.length > 0) {
        await supabase.from('orders').delete().in('id', orderIds).eq('shop_id', shop.id);
      }

      setOrders([]);
      setMergeSelection({});
      setConfirmPurgeAllFiles(false);
      setHiddenDangerMenuOpen(false);
      setError(
        `Cleared ${allPaths.length} uploaded file(s) and cleaned up order files. Paid earnings history was kept.`
      );
    } finally {
      setPurgingAllFiles(false);
    }
  }

  async function finalizeOrderAmount(order: Order, requestUpiPayment: boolean) {
    if (!shop) return;
    setError('');
    const rawEntered = finalPriceMap[order.id];
    const parsedAmt =
      rawEntered !== undefined && rawEntered.trim() !== '' ? Number(rawEntered) : Number(order.total);
    if (!Number.isFinite(parsedAmt) || parsedAmt < 0) {
      setError('Please enter a valid final amount.');
      return;
    }
    const finalTotal = Number(parsedAmt.toFixed(2));
    const nextStatus = requestUpiPayment ? 'processing' : order.status;
    const { error: updErr } = await supabase
      .from('orders')
      .update({ total: finalTotal, status: nextStatus })
      .eq('id', order.id);
    if (updErr) {
      setError(updErr.message);
      return;
    }
    setError(
      requestUpiPayment
        ? `Final amount ${money(finalTotal)} sent to customer for UPI payment.`
        : `Final amount ${money(finalTotal)} saved for cash/counter verification.`
    );
    await loadOrders(shop.id);
  }

  function getOrderSheetOpts(orderId: string): SheetEditorOptions {
    return sheetEditorMap[orderId] || DEFAULT_SHEET_EDITOR;
  }

  function updateOrderSheetOpts(orderId: string, patch: Partial<SheetEditorOptions>) {
    setSheetEditorMap((prev) => ({
      ...prev,
      [orderId]: { ...getOrderSheetOpts(orderId), ...patch },
    }));
  }

  function applyPresetToOrder(orderId: string, preset: CounterPreset) {
    setSheetEditorMap((prev) => ({
      ...prev,
      [orderId]: {
        ...getOrderSheetOpts(orderId),
        enabled: true,
        paperSize: preset.paperSize,
        layout: preset.layout,
        rotationDeg: preset.rotationDeg,
        fitMode: preset.fitMode,
        verticalAlign: preset.verticalAlign,
        brightness: preset.brightness,
        contrast: preset.contrast,
        forceBw: preset.forceBw,
      },
    }));
  }

  function saveCurrentOrderAsPreset(orderId: string) {
    const opts = getOrderSheetOpts(orderId);
    const label =
      presetNameInput.trim() ||
      `${opts.paperSize} ${opts.layout === 'id-vertical' ? '2-in-1 V' : opts.layout === 'id-horizontal' ? '2-in-1 H' : 'Pages'}`;
    const nextPreset: CounterPreset = {
      id: `preset-${Date.now()}`,
      name: label,
      paperSize: opts.paperSize,
      layout: opts.layout,
      rotationDeg: opts.rotationDeg,
      fitMode: opts.fitMode,
      verticalAlign: opts.verticalAlign,
      brightness: opts.brightness,
      contrast: opts.contrast,
      forceBw: opts.forceBw,
    };
    setPresets((prev) => [nextPreset, ...prev.slice(0, 7)]);
    setPresetNameInput('');
    setError(`Saved counter preset "${label}".`);
  }

  function toggleMergeItem(orderId: string, itemId: string) {
    setMergeSelection((prev) => {
      const cur = prev[orderId] || [];
      const next = cur.includes(itemId) ? cur.filter((id) => id !== itemId) : [...cur, itemId];
      return { ...prev, [orderId]: next };
    });
  }

  async function buildPreparedSheetAssets(order: Order, opts: SheetEditorOptions) {
    const allItems = order.items || [];
    const chosenIds = mergeSelection[order.id] || [];
    const rawList =
      chosenIds.length > 0 ? allItems.filter((it) => chosenIds.includes(it.id)) : allItems;
    if (rawList.length < 1) {
      throw new Error('No files available in this order to prepare.');
    }

    const itemsToProcess =
      opts.swapOrder && rawList.length === 2 ? [rawList[1], rawList[0]] : rawList;

    const { PDFDocument } = await import('pdf-lib');
    const slots: { label: string; jpgBytes: Uint8Array; dataUrl: string; aspectRatio: number }[] =
      [];

    for (const item of itemsToProcess) {
      const { data, error: urlErr } = await supabase.storage
        .from('print-files')
        .createSignedUrl(item.file_path, 120);
      if (urlErr) throw urlErr;
      const resp = await fetch(data.signedUrl);
      const buf = new Uint8Array(await resp.arrayBuffer());
      const looksPdf =
        isPdf({ name: item.file_name }) ||
        (buf.length >= 4 &&
          buf[0] === 0x25 &&
          buf[1] === 0x50 &&
          buf[2] === 0x44 &&
          buf[3] === 0x46);

      const useGrayscale = item.print_type === 'bw' || opts.forceBw;

      if (looksPdf) {
        const srcDoc = await PDFDocument.load(buf);
        const pageIndices = parsePageFilterIndices(opts.pageFilter, srcDoc.getPageCount());
        for (const pIdx of pageIndices) {
          const singlePagePdf = await PDFDocument.create();
          const [copied] = await singlePagePdf.copyPages(srcDoc, [pIdx]);
          singlePagePdf.addPage(copied);
          const singleBytes = await singlePagePdf.save();

          // Render single PDF page onto canvas via browser/pdf-lib fallback
          const blobUrl = URL.createObjectURL(pdfBytesToBlob(singleBytes));
          try {
            const canvas = document.createElement('canvas');
            canvas.width = 1190;
            canvas.height = 1684;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              ctx.fillStyle = '#334155';
              ctx.font = '600 22px system-ui, sans-serif';
              ctx.fillText(`${item.file_name} (Page ${pIdx + 1})`, 40, 56);
            }
            const rawJpg = await imageAsJpeg(
              new Blob([new Uint8Array(singleBytes)], { type: 'application/pdf' }).slice(0, 0).size
                ? new Blob([])
                : pdfBytesToBlob(singleBytes),
              false
            ).catch(() => new Uint8Array());

            if (rawJpg.length > 0) {
              const processed = await rotateAndAdjustJpegBytes(rawJpg, {
                rotationDeg: opts.rotationDeg,
                brightness: opts.brightness,
                contrast: opts.contrast,
                grayscale: useGrayscale,
              });
              slots.push({
                label: `${item.file_name} · P${pIdx + 1}`,
                ...processed,
              });
            }
          } finally {
            URL.revokeObjectURL(blobUrl);
          }
        }
      } else {
        const baseJpg = await imageAsJpeg(
          new Blob([new Uint8Array(buf)]),
          false,
          0.94,
          1800,
          { brightness: 100, contrast: 100 }
        );
        const processed = await rotateAndAdjustJpegBytes(baseJpg, {
          rotationDeg: opts.rotationDeg,
          brightness: opts.brightness,
          contrast: opts.contrast,
          grayscale: useGrayscale,
        });
        slots.push({
          label: item.file_name,
          ...processed,
        });
      }
    }

    return { itemsToProcess, slots };
  }

  async function openDirectBrowserPrintSheet(order: Order) {
    setError('');
    const opts = getOrderSheetOpts(order.id);
    setMergingOrderId(order.id);
    try {
      const { slots } = await buildPreparedSheetAssets(order, opts);
      if (slots.length === 0) {
        setError('No printable pages/images found for the selected filter.');
        return;
      }

      const pages: DirectPrintSheetData['pages'] = [];
      if (opts.layout === 'merge-pages') {
        slots.forEach((slot, idx) => {
          pages.push({
            index: idx,
            slots: [slot],
            layout: 'merge-pages',
            verticalAlign: opts.verticalAlign,
            fitMode: opts.fitMode,
          });
        });
      } else {
        for (let i = 0; i < slots.length; i += 2) {
          pages.push({
            index: i / 2,
            slots: slots.slice(i, i + 2),
            layout: opts.layout,
            verticalAlign: opts.verticalAlign,
            fitMode: opts.fitMode,
          });
        }
      }

      setDirectPrintData({
        title: `Print Sheet · ${order.order_number}`,
        subtitle: parseCustomerDisplay(order.customer_name).displayName,
        paperSize: opts.paperSize,
        pages,
      });
    } catch (err: any) {
      setError(err.message || 'Could not prepare direct print sheet.');
    } finally {
      setMergingOrderId(null);
    }
  }

  async function openCombinedPrintSheet(order: Order) {
    setError('');
    const allItems = order.items || [];
    const chosenIds = mergeSelection[order.id] || [];
    const rawList =
      chosenIds.length > 0 ? allItems.filter((it) => chosenIds.includes(it.id)) : allItems;
    if (rawList.length < 1) {
      setError('Select at least 1 file in this order to prepare a print sheet.');
      return;
    }

    const opts = getOrderSheetOpts(order.id);
    const itemsToMerge =
      opts.swapOrder && rawList.length === 2 ? [rawList[1], rawList[0]] : rawList;
    setMergingOrderId(order.id);
    try {
      const { PDFDocument, degrees } = await import('pdf-lib');
      const outPdf = await PDFDocument.create();
      const paperMm = PAPER_DIMENSIONS_MM[opts.paperSize];
      const ptPerMm = 72 / 25.4;
      const pw = paperMm.w * ptPerMm;
      const ph = paperMm.h * ptPerMm;

      const loadedPages: { jpgBytes: Uint8Array; label: string }[] = [];
      for (const item of itemsToMerge) {
        const { data, error: urlErr } = await supabase.storage
          .from('print-files')
          .createSignedUrl(item.file_path, 120);
        if (urlErr) throw urlErr;
        const resp = await fetch(data.signedUrl);
        const buf = new Uint8Array(await resp.arrayBuffer());
        const looksPdf =
          isPdf({ name: item.file_name }) ||
          (buf.length >= 4 &&
            buf[0] === 0x25 &&
            buf[1] === 0x50 &&
            buf[2] === 0x44 &&
            buf[3] === 0x46);
        const useGrayscale = item.print_type === 'bw' || opts.forceBw;

        if (looksPdf) {
          const src = await PDFDocument.load(buf);
          const indices = parsePageFilterIndices(opts.pageFilter, src.getPageCount());
          for (const pIdx of indices) {
            const tmpDoc = await PDFDocument.create();
            const [copied] = await tmpDoc.copyPages(src, [pIdx]);
            tmpDoc.addPage(copied);
            const singleBytes = await tmpDoc.save();
            const converted = await imageAsJpeg(
              pdfBytesToBlob(singleBytes),
              useGrayscale,
              0.94,
              1800,
              { brightness: opts.brightness, contrast: opts.contrast }
            ).catch(() => new Uint8Array());
            if (converted.length > 0) {
              const rotated = await rotateAndAdjustJpegBytes(converted, {
                rotationDeg: opts.rotationDeg,
                brightness: 100,
                contrast: 100,
                grayscale: false,
              });
              loadedPages.push({
                jpgBytes: rotated.jpgBytes,
                label: `${item.file_name} P${pIdx + 1}`,
              });
            }
          }
        } else {
          const rawJpg = await imageAsJpeg(
            new Blob([new Uint8Array(buf)]),
            useGrayscale,
            0.94,
            1800,
            { brightness: opts.brightness, contrast: opts.contrast }
          );
          const rotated = await rotateAndAdjustJpegBytes(rawJpg, {
            rotationDeg: opts.rotationDeg,
            brightness: 100,
            contrast: 100,
            grayscale: false,
          });
          loadedPages.push({
            jpgBytes: rotated.jpgBytes,
            label: item.file_name,
          });
        }
      }

      const applyFit = (boxW: number, boxH: number, contentW: number, contentH: number) => {
        const scale =
          opts.fitMode === 'cover'
            ? Math.max(boxW / contentW, boxH / contentH)
            : Math.min(boxW / contentW, boxH / contentH);
        return { w: contentW * scale, h: contentH * scale };
      };

      if (opts.layout === 'merge-pages') {
        for (const entry of loadedPages) {
          const jpg = await outPdf.embedJpg(entry.jpgBytes);
          const page = outPdf.addPage([pw, ph]);
          const margin = 24;
          const { w, h } = applyFit(pw - margin * 2, ph - margin * 2, jpg.width, jpg.height);
          const yPos = opts.verticalAlign === 'top' ? ph - margin - h : (ph - h) / 2;
          page.drawImage(jpg, {
            x: (pw - w) / 2,
            y: yPos,
            width: w,
            height: h,
            rotate: degrees(0),
          });
        }
      } else {
        const slotsPerSheet = 2;
        const margin = 28;
        const gap = 20;
        for (let i = 0; i < loadedPages.length; i += slotsPerSheet) {
          const page = outPdf.addPage([pw, ph]);
          const pair = loadedPages.slice(i, i + slotsPerSheet);
          for (let slot = 0; slot < pair.length; slot++) {
            const entry = pair[slot];
            const boxW =
              opts.layout === 'id-vertical' ? pw - margin * 2 : (pw - margin * 2 - gap) / 2;
            const boxH =
              opts.layout === 'id-vertical' ? (ph - margin * 2 - gap) / 2 : ph - margin * 2;
            const boxX = opts.layout === 'id-vertical' ? margin : margin + slot * (boxW + gap);
            const boxY =
              opts.layout === 'id-vertical'
                ? slot === 0
                  ? ph - margin - boxH
                  : margin
                : opts.verticalAlign === 'top'
                ? ph - margin - boxH
                : margin;

            const jpg = await outPdf.embedJpg(entry.jpgBytes);
            const { w, h } = applyFit(boxW, boxH, jpg.width, jpg.height);
            const drawY =
              opts.verticalAlign === 'top' ? boxY + boxH - h : boxY + (boxH - h) / 2;
            page.drawImage(jpg, {
              x: boxX + (boxW - w) / 2,
              y: drawY,
              width: w,
              height: h,
            });
          }
        }
      }

      const mergedBytes = await outPdf.save();
      const blobUrl = URL.createObjectURL(pdfBytesToBlob(mergedBytes));
      const w = window.open(blobUrl, '_blank');
      if (!w) setError('Please allow pop-ups in your browser to open the combined print PDF.');
    } catch (err: any) {
      setError(err.message || 'Could not combine selected files.');
    } finally {
      setMergingOrderId(null);
    }
  }

  async function printFile(item: OrderItem) {
    const { data, error: urlErr } = await supabase.storage
      .from('print-files')
      .createSignedUrl(item.file_path, 120);
    if (urlErr) {
      setError(urlErr.message);
      return;
    }
    const w = window.open(data.signedUrl, '_blank');
    if (!w) setError('Please allow pop-ups to open the print document.');
  }

  async function downloadFile(item: OrderItem) {
    setError('');
    const { data, error: urlErr } = await supabase.storage
      .from('print-files')
      .createSignedUrl(item.file_path, 120);
    if (urlErr) {
      setError(urlErr.message);
      return;
    }
    const resp = await fetch(data.signedUrl);
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.file_name;
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadFloralQrPoster(shopName: string, shopSlug: string, shopUrl: string) {
    const svgEl = qrPosterRef.current?.querySelector('.qr svg') as SVGElement | null;
    if (!svgEl) return;
    const posterSvg = buildFloralQrPosterSvg({
      shopName,
      shopUrl,
      qrSvgElement: svgEl,
    });
    const blob = new Blob([posterSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${shopSlug}-floral-qr.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function copyRemoteUploadInvite() {
    if (!shop) return;
    const shopUrl = `${window.location.origin}/s/${shop.slug}`;
    const msg = `Hello, this is ${shop.name}. Please upload the print/service files here: ${shopUrl}\nTip: Please enter the customer's name (the person at our counter) in "Your name" so we can match it immediately.`;
    navigator.clipboard?.writeText(msg);
    setError('Copied remote family / WhatsApp upload link message.');
  }

  function messageCustomerWhatsApp(order: Order) {
    const info = parseCustomerDisplay(order.customer_name);
    const phoneDigits = formatWhatsAppPhone(order.customer_phone);
    const text = `Hello ${info.displayName}, your request ${order.order_number} at ${
      shop?.name || 'our shop'
    } is being processed. Total: ${money(order.total)}.`;
    const url = phoneDigits
      ? `https://api.whatsapp.com/send?phone=${phoneDigits}&text=${encodeURIComponent(text)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  if (!configured) {
    return (
      <main className="narrow">
        <SetupNotice />
        <div className="panel">
          <h2>Admin dashboard</h2>
          <p>After connecting Supabase, shop owners can sign in here.</p>
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="narrow">
        <form className="panel form" onSubmit={login}>
          <div className="eyebrow">SHOP OWNER ACCESS</div>
          <h1>Admin login</h1>
          <p className="muted">Sign in with your shop owner account.</p>
          <div className="field">
            <label>Email</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label>Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {error && <p className="message">{error}</p>}
          <button className="btn primary full">Sign in</button>
          <button type="button" className="btn secondary full" onClick={signInWithGoogle}>
            Continue with Google
          </button>
          <button type="button" className="btn full" onClick={forgotPassword}>
            Forgot password?
          </button>
          <p className="muted tiny">
            New shop owners: create an account or sign in with Google, then set up your shop.
          </p>
        </form>
      </main>
    );
  }

  if (!shop) {
    return (
      <main className="narrow">
        <form className="panel form" onSubmit={createShop}>
          <div className="eyebrow">GET STARTED</div>
          <h1>Create your shop</h1>
          <p className="muted">Your shop gets its own customer link and QR code.</p>
          <div className="field">
            <label>Shop name</label>
            <input
              required
              value={newShop}
              onChange={(e) => setNewShop(e.target.value)}
              placeholder="e.g. Sri Lakshmi Xerox"
            />
          </div>
          {error && <p className="message">{error}</p>}
          <button className="btn primary full">
            Create shop <Plus size={16} />
          </button>
          <button type="button" className="btn secondary full" onClick={() => supabase.auth.signOut()}>
            Sign out
          </button>
        </form>
      </main>
    );
  }

  const today = new Date();
  const resetCutoffMs = earnedResetSince ? new Date(earnedResetSince).getTime() : 0;
  const activeEarnings =
    resetCutoffMs > 0
      ? earnings.filter((e) => new Date(e.paid_at).getTime() >= resetCutoffMs)
      : earnings;
  const todayEarnings = activeEarnings
    .filter((e) => new Date(e.paid_at).toDateString() === today.toDateString())
    .reduce((sum, e) => sum + Number(e.amount), 0);
  const monthEarnings = activeEarnings
    .filter((e) => {
      const d = new Date(e.paid_at);
      return d.getMonth() === today.getMonth() && d.getFullYear() === today.getFullYear();
    })
    .reduce((sum, e) => sum + Number(e.amount), 0);
  const rawAllEarnings = activeEarnings.reduce((sum, e) => sum + Number(e.amount), 0);
  const combinedTodayEarnings = todayEarnings + todayOfflineTotal;
  const combinedMonthEarnings = monthEarnings + monthOfflineTotal;
  const allEarnings = rawAllEarnings + allOfflineTotal;
  const url = `${window.location.origin}/s/${shop.slug}`;

  return (
    <main className="dashboard">
      <DirectPrintModal sheetData={directPrintData} onClose={() => setDirectPrintData(null)} />

      <div className="dashhead">
        <div>
          <div className="eyebrow">SHOP DASHBOARD</div>
          <h1>{shop.name}</h1>
          <p className="muted">Manage incoming print orders and service documents.</p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="btn secondary"
            onClick={copyRemoteUploadInvite}
          >
            <Copy size={15} /> Copy upload invite
          </button>
          <button type="button" className="btn secondary" onClick={() => { const text = `Hello, this is ${shop.name}. Please upload the print/service files here: ${url}\nTip: Please enter the customer's name (the person at our counter) in "Your name" so we can match it immediately.`; window.open(`https://api.whatsapp.com/send?text=` + encodeURIComponent(text), '_blank', 'noopener,noreferrer'); }}><MessageCircle size={15} /> Send via WhatsApp</button>
          <button
            type="button"
            className="btn secondary"
            onClick={() =>
              speakUrgentAlert('Annaa urgent! Kotha print order vachindhi.', selectedVoice)
            }
          >
            <Volume2 size={16} /> Test alert
          </button>
          <button className="btn secondary" onClick={() => supabase.auth.signOut()}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </div>

      <section className="panel" style={{ marginBottom: '16px', display: 'grid', gap: '14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <b style={{ fontSize: '15px' }}>Offline Entry (Counter Sale)</b>
            <p className="tiny muted" style={{ margin: '2px 0 0' }}>
              Tap, type amount, and press Enter ? saves to History, Daily &amp; Monthly totals.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <div style={{ background: 'var(--pink-tint)', border: '1px solid rgba(217,91,140,.22)', borderRadius: '12px', padding: '8px 14px', textAlign: 'right' }}>
              <span className="tiny muted" style={{ display: 'block', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase' }}>Daily Offline</span>
              <b style={{ fontSize: '20px', fontVariantNumeric: 'tabular-nums', color: 'var(--pink-deep)' }}>?{todayOfflineTotal.toFixed(0)}</b>
            </div>
            <div style={{ background: '#f7f8fb', border: '1px solid #e4e8f0', borderRadius: '12px', padding: '8px 14px', textAlign: 'right' }}>
              <span className="tiny muted" style={{ display: 'block', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase' }}>Monthly Offline</span>
              <b style={{ fontSize: '20px', fontVariantNumeric: 'tabular-nums' }}>?{monthOfflineTotal.toFixed(0)}</b>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="number"
            inputMode="decimal"
            min="1"
            step="1"
            placeholder="0"
            value={offlineAmountInput}
            onChange={(e) => setOfflineAmountInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                saveOfflineEntry();
              }
            }}
            style={{
              width: '180px',
              height: '64px',
              fontSize: '34px',
              fontWeight: 800,
              fontFamily: 'Manrope, sans-serif',
              fontVariantNumeric: 'tabular-nums',
              padding: '0 16px',
              borderRadius: '14px',
              border: '2px solid var(--pink)',
              background: 'rgba(255,255,255,.92)',
              color: '#172033',
              outline: 'none',
            }}
          />
          <input
            type="text"
            placeholder="Note (e.g. Xerox, Lamination, Print)"
            value={offlineNoteInput}
            onChange={(e) => setOfflineNoteInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                saveOfflineEntry();
              }
            }}
            style={{
              flex: '1 1 200px',
              height: '64px',
              fontSize: '15px',
              padding: '0 14px',
              borderRadius: '14px',
              border: '1px solid #d9deea',
              background: 'rgba(255,255,255,.85)',
              outline: 'none',
            }}
          />
          <button
            type="button"
            className="btn primary"
            style={{ height: '64px', padding: '0 24px', fontSize: '16px', borderRadius: '14px' }}
            onClick={saveOfflineEntry}
          >
            + Save Entry
          </button>
        </div>

        {offlineEntries.length > 0 && (
          <div style={{ borderTop: '1px solid #edf0f5', paddingTop: '10px', display: 'grid', gap: '6px' }}>
            <button
              type="button"
              className="btn secondary smallbtn"
              style={{ justifySelf: 'start' }}
              onClick={() => setOfflineHistoryOpen((v) => !v)}
            >
              {offlineHistoryOpen ? 'Hide' : 'Show'} Recent History ({offlineEntries.length})
            </button>
            {offlineHistoryOpen && (
              <div style={{ display: 'grid', gap: '6px', maxHeight: '190px', overflowY: 'auto', paddingTop: '4px' }}>
            {offlineEntries.slice(0, 15).map((entry) => (
              <div
                key={entry.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '8px 12px',
                  borderRadius: '10px',
                  background: 'rgba(247,248,251,.85)',
                  border: '1px solid #edf0f5',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <b style={{ fontSize: '13px' }}>{entry.note}</b>
                  <small className="muted" style={{ display: 'block', fontSize: '11px' }}>
                    {new Date(entry.created_at).toLocaleString()}
                  </small>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <b style={{ fontSize: '18px', fontVariantNumeric: 'tabular-nums', color: 'var(--pink-deep)' }}>
                    ?{Number(entry.amount).toFixed(0)}
                  </b>
                  <button
                    type="button"
                    className="btn danger smallbtn"
                    title="Delete entry"
                    onClick={() => deleteOfflineEntry(entry.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
                </div>
        )}
</section>

      {previewDoc && (
        <section className="panel" style={{ marginBottom: '16px', display: 'grid', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div>
              <b style={{ fontSize: '14px' }}>Document Preview: {previewDoc.name}</b>
              <small className="muted" style={{ display: 'block', fontSize: '11px' }}>
                Hover or click any document to inspect before printing ? Hold Shift + click checkboxes to select a range
              </small>
            </div>
            <button
              type="button"
              className="btn secondary smallbtn"
              onClick={() => setPreviewDoc(null)}
            >
              Close Preview
            </button>
          </div>
          {previewSignedUrl ? (
            previewDoc.name.toLowerCase().endsWith('.pdf') ? (
              <iframe
                src={previewSignedUrl}
                title={previewDoc.name}
                style={{ width: '100%', height: '360px', borderRadius: '12px', border: '1px solid #e2e8f0', background: '#fff' }}
              />
            ) : (
              <img
                src={previewSignedUrl}
                alt={previewDoc.name}
                style={{ maxWidth: '100%', maxHeight: '360px', objectFit: 'contain', borderRadius: '12px', border: '1px solid #e2e8f0', background: '#f8fafc' }}
              />
            )
          ) : (
            <p className="tiny muted" style={{ margin: 0 }}>Loading document preview...</p>
          )}
        </section>
      )}

      <div className="dashgrid">
        <section className="panel qrpanel" ref={qrPosterRef}>
          <h3>
            <QrCode size={18} /> Your shop QR code
          </h3>
          <div className="qr">
            <QRCodeSVG value={url} size={180} level="H" includeMargin />
          </div>
          <a href={url} target="_blank" rel="noreferrer" className="link tiny" style={{ wordBreak: "break-all" }}>{url}</a>
          <button
            type="button"
            className="btn secondary smallbtn"
            onClick={() => {
              navigator.clipboard?.writeText(url);
              setError('Shop link copied to clipboard.');
            }}
          >
            <Copy size={14} /> Copy shop link
          </button>
          <a href={url} target="_blank" rel="noreferrer" className="link">
            Open customer page <ExternalLink size={14} />
          </a>
          <button
            type="button"
            className="btn secondary full"
            onClick={() => downloadFloralQrPoster(shop.name, shop.slug, url)}
          >
            Download QR code
          </button>
        </section>

        <div style={{ display: 'grid', gap: '12px', alignContent: 'start' }}>
          <div className="panel" style={{ padding: '14px 16px' }}>
            <button
              type="button"
              className="btn secondary full"
              style={{ justifyContent: 'space-between' }}
              onClick={() => setAnalyticsOpen((o) => !o)}
            >
              <span>Analytics & Earnings</span>
              {analyticsOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {analyticsOpen && (
              <div className="metrics" style={{ marginTop: '12px' }}>
                <div>
                  <span>Total orders</span>
                  <b>{orders.length}</b>
                </div>
                <div>
                  <span>New orders</span>
                  <b>{orders.filter((o) => o.status === 'new').length}</b>
                </div>
                <div>
                  <span>Today's earnings</span>
                  <div style={{ display: 'grid', gap: '2px' }}>
                      <b>{money(combinedTodayEarnings)}</b>
                      <small className="muted">Online {money(todayEarnings)} + Offline {money(todayOfflineTotal)}</small>
                    </div>
                </div>
                <div>
                  <span>This month's earnings</span>
                  <div style={{ display: 'grid', gap: '2px' }}>
                      <b>{money(combinedMonthEarnings)}</b>
                      <small className="muted">Online {money(monthEarnings)} + Offline {money(monthOfflineTotal)}</small>
                    </div>
                </div>
                <div>
                  <span>Earned since reset</span>
                  <b>{money(allEarnings)}</b>
                </div>
                <div>
                  <span>Awaiting payment</span>
                  <b>
                    {
                      orders.filter((o) => o.payment_status !== 'paid' && o.status !== 'cancelled')
                        .length
                    }
                  </b>
                </div>
                <div
                  style={{
                    gridColumn: '1 / -1',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    flexWrap: 'wrap',
                    paddingTop: '6px',
                  }}
                >
                  <small className="muted tiny">
                    {earnedResetSince
                      ? `Counter reset on ${new Date(earnedResetSince).toLocaleString()}`
                      : 'Showing all recorded earnings'}
                  </small>
                  {!confirmResetEarned ? (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn secondary smallbtn"
                        onClick={() => setConfirmResetEarned(true)}
                      >
                        Reset earned amount
                      </button>
                      {earnedResetSince && (
                        <button
                          type="button"
                          className="btn secondary smallbtn"
                          onClick={restoreAllEarnedHistory}
                        >
                          Show full history
                        </button>
                      )}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn danger smallbtn"
                        onClick={resetEarnedCounter}
                      >
                        Confirm reset to ₹0
                      </button>
                      <button
                        type="button"
                        className="btn secondary smallbtn"
                        onClick={() => setConfirmResetEarned(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="panel" style={{ padding: '14px 16px' }}>
            <button
              type="button"
              className="btn secondary full"
              style={{ justifyContent: 'space-between' }}
              onClick={() => setSettingsOpen((o) => !o)}
            >
              <span>Shop Settings</span>
              {settingsOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {settingsOpen && (
              <form className="form" style={{ marginTop: '12px' }} onSubmit={saveSettings}>
                <p className="muted tiny">
                  Reference A4 rates. Final order total, big paper, or bulk discounts can be set per
                  order below.
                </p>
                <div className="rate-grid">
                  <label>
                    B&W single-side (₹)
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={rates.bw_single_price}
                      onChange={(e) => setRates((v) => ({ ...v, bw_single_price: e.target.value }))}
                    />
                  </label>
                  <label>
                    Colour single-side (₹)
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={rates.color_single_price}
                      onChange={(e) =>
                        setRates((v) => ({ ...v, color_single_price: e.target.value }))
                      }
                    />
                  </label>
                  <label>
                    B&W double-side (₹)
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={rates.bw_double_price}
                      onChange={(e) => setRates((v) => ({ ...v, bw_double_price: e.target.value }))}
                    />
                  </label>
                  <label>
                    Colour double-side (₹)
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={rates.color_double_price}
                      onChange={(e) =>
                        setRates((v) => ({ ...v, color_double_price: e.target.value }))
                      }
                    />
                  </label>
                </div>
                <div className="field">
                  <label>Shop UPI ID</label>
                  <input
                    value={rates.upi_id}
                    onChange={(e) => setRates((v) => ({ ...v, upi_id: e.target.value }))}
                    placeholder="yourshop@upi"
                  />
                </div>
                <div className="field">
                  <label>Order alert voice</label>
                  <select
                    value={selectedVoice}
                    onChange={(e) => setSelectedVoice(e.target.value)}
                  >
                    <option value="">Auto (best Telugu / Indian English voice)</option>
                    {voices.map((v) => (
                      <option key={`${v.name}-${v.lang}`} value={v.name}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                  <small className="muted tiny">
                    Custom voice-over recordings can be added here in a future update.
                  </small>
                </div>
                <div className="rate-grid" style={{ marginTop: "8px" }}><label>Letter paper rate (₹)<input type="number" min="0" step="0.5" value={letterPrice} onChange={(e) => setLetterPrice(e.target.value)} /></label><label>Legal paper rate (₹)<input type="number" min="0" step="0.5" value={legalPrice} onChange={(e) => setLegalPrice(e.target.value)} /></label></div>
                <button className="btn primary" disabled={savingSettings}>
                  {savingSettings ? 'Saving…' : 'Save shop settings'}
                </button>
              </form>
            )}
          </div>

          <div className="panel" style={{ padding: '14px 16px' }}>
            <button
              type="button"
              className="btn secondary full"
              style={{ justifyContent: 'space-between' }}
              onClick={() => {
                setHiddenDangerMenuOpen((o) => !o);
                setConfirmPurgeAllFiles(false);
              }}
            >
              <span>
                <ShieldAlert size={14} style={{ verticalAlign: 'text-bottom', marginRight: '6px' }} />
                Storage & Cleanup Tools
              </span>
              {hiddenDangerMenuOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {hiddenDangerMenuOpen && (
              <div style={{ marginTop: '12px', display: 'grid', gap: '8px' }}>
                <p className="muted tiny">
                  Quickly clear all uploaded customer files and active order entries at the end of the
                  day without deleting recorded earnings.
                </p>
                {!confirmPurgeAllFiles ? (
                  <button
                    type="button"
                    className="btn danger smallbtn"
                    onClick={() => setConfirmPurgeAllFiles(true)}
                  >
                    <Trash2 size={14} /> Delete all uploaded files
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn danger smallbtn"
                      disabled={purgingAllFiles}
                      onClick={purgeAllShopUploadedFiles}
                    >
                      {purgingAllFiles ? 'Deleting all files…' : 'Confirm delete all files'}
                    </button>
                    <button
                      type="button"
                      className="btn secondary smallbtn"
                      onClick={() => setConfirmPurgeAllFiles(false)}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="ordershead">
        <h2>Orders & service files</h2>
        <button
          className="btn secondary"
          onClick={() => Promise.all([loadOrders(shop.id), loadEarnings(shop.id)])}
        >
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {error && <p className="message">{error}</p>}

      {loading ? (
        <p className="muted">Loading orders…</p>
      ) : orders.length === 0 ? (
        <div className="panel empty">
          <Clock3 size={28} />
          <h3>No orders yet</h3>
          <p>Orders and service files sent through your QR code will appear here.</p>
        </div>
      ) : (
        <div className="orderlist">
          {orders.map((o, orderIdx) => {
            const serialNumber = orderIdx + 1;
            const info = parseCustomerDisplay(o.customer_name);
            const orderItems = o.items || [];
            const checkedIds = mergeSelection[o.id] || [];
            const sheetOpts = getOrderSheetOpts(o.id);
            const totalCopies = orderItems.reduce((sum, it) => sum + (it.copies || 1), 0);
            const totalPages = orderItems.reduce(
              (sum, it) => sum + (it.pages || 1) * (it.copies || 1),
              0
            );
            const bwCount = orderItems
              .filter((it) => it.print_type === 'bw')
              .reduce((sum, it) => sum + (it.pages || 1) * (it.copies || 1), 0);
            const colorCount = orderItems
              .filter((it) => it.print_type !== 'bw')
              .reduce((sum, it) => sum + (it.pages || 1) * (it.copies || 1), 0);
            const currentFinalInput =
              finalPriceMap[o.id] !== undefined ? finalPriceMap[o.id] : String(o.total ?? 0);

            return (
              <article
                ref={(el) => {
                  orderCardRefs.current[o.id] = el;
                }}
                className="panel order"
                key={o.id}
                style={
                  highlightedOrderId === o.id
                    ? { outline: '2px solid #2563eb', boxShadow: '0 0 0 4px rgba(37, 99, 235, 0.16)' }
                    : undefined
                }
              >
                <div className="orderinfo">
                  <div>
                    <span className="count-pill" style={{ marginRight: '6px' }}>
                      #{serialNumber}
                    </span>
                    <b>{o.order_number}</b>
                    <span className={`status ${o.status}`}>{o.status}</span>
                    {info.isService && <span className="status">{info.serviceLabel}</span>}
                    {!info.isService && (
                      <span className="status">
                        {o.payment_status === 'paid' ? 'paid' : 'awaiting owner final amount'}
                      </span>
                    )}
                  </div>
                  <p>
                    {info.displayName}
                    {info.serviceNote ? ` · Note: ${info.serviceNote}` : ''}
                  </p>
                  <small>
                    {new Date(o.created_at).toLocaleString()} ·{' '}
                    {info.isService
                      ? 'Service documents'
                      : o.payment_method === 'upi'
                      ? 'UPI'
                      : 'Cash at counter'}
                    {!info.isService &&
                      ` · Copies: ${totalCopies} · Pages: ${totalPages} (B&W: ${bwCount}, Colour: ${colorCount})`}
                  </small>
                </div>

                <div className="orderamount">
                  <b>{info.isService ? 'Service' : money(o.total)}</b>
                </div>

                <div className="orderdetails" style={{ display: o.status === 'completed' && !expandedCompletedOrders[o.id] ? 'none' : 'grid', gap: '10px', width: '100%', fontSize: '16px' }}>
                  {orderItems.map((item) => (
                    <div className="admin-item" key={item.id}>
                      <div className="itemrow">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {orderItems.length >= 2 && (
                            <input
      type="checkbox"
      aria-label={`Select ${item.file_name}`}
      checked={checkedIds.includes(item.id)}
      onClick={(e) => {
        if (e.shiftKey && lastSelectedItemId) {
          e.preventDefault();
          const ids = orderItems.map((it) => it.id);
          const start = ids.indexOf(lastSelectedItemId);
          const end = ids.indexOf(item.id);
          if (start !== -1 && end !== -1) {
            const [lo, hi] = start < end ? [start, end] : [end, start];
            const rangeIds = ids.slice(lo, hi + 1);
            setCheckedOrderItems((prev) => ({
              ...prev,
              [o.id]: Array.from(new Set([...(prev[o.id] || []), ...rangeIds])),
            }));
            setLastSelectedItemId(item.id);
            return;
          }
        }
        setLastSelectedItemId(item.id);
        toggleMergeItem(o.id, item.id);
        setPreviewDoc({
          orderId: o.id,
          itemId: item.id,
          name: item.file_name,
          filePath: item.file_path,
        });
      }}
      onChange={() => {}}
    />
                          )}
                          <div>
                            <FileText size={16} />
                            <span
      style={{ cursor: 'pointer', fontWeight: previewDoc?.itemId === item.id ? 700 : 500, color: previewDoc?.itemId === item.id ? 'var(--pink-deep)' : 'inherit' }}
      onMouseEnter={() =>
        setPreviewDoc({
          orderId: o.id,
          itemId: item.id,
          name: item.file_name,
          filePath: item.file_path,
        })
      }
      onClick={() =>
        setPreviewDoc({
          orderId: o.id,
          itemId: item.id,
          name: item.file_name,
          filePath: item.file_path,
        })
      }
    >
      {item.file_name}
    </span>
                            <small>
                              {item.pages} page(s) · {item.copies} copy(ies) ·{' '}
                              {item.sides === 'double' ? 'Double-side' : 'Single-side'} ·{' '}
                              {item.print_type === 'bw' ? 'B&W' : 'Colour'}
                            </small>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                          {!info.isService && (
                            <button
                              type="button"
                              className="btn secondary smallbtn"
                              onClick={() =>
                                updateItemSidesAndRecalculate(
                                  o,
                                  item,
                                  item.sides === 'double' ? 'single' : 'double'
                                )
                              }
                            >
                              {item.sides === 'double' ? '2-Side → 1-Side' : '1-Side → 2-Side'}
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn primary smallbtn"
                            onClick={() => printFile(item)}
                          >
                            Open <Printer size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn secondary smallbtn"
                            onClick={() => downloadFile(item)}
                          >
                            <Download size={14} /> Download
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}

                  {orderItems.length >= 1 && (
                    <div className="grid-tools" style={{ marginTop: 0 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <b>
                          <Layers
                            size={14}
                            style={{ verticalAlign: 'text-bottom', marginRight: '5px' }}
                          />
                          PichiQR Print Workspace
                          {checkedIds.length > 0 ? ` ? ${checkedIds.length} selected` : ''}
                        </b>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                          <span className={`status ${o.status === 'completed' ? 'completed' : 'new'}`}>
                            {o.status === 'completed' ? 'Printed' : 'Unprinted'}
                          </span>
                          <button
                            type="button"
                            className="btn secondary smallbtn"
                            onClick={() => updateOrderSheetOpts(o.id, { enabled: !sheetOpts.enabled })}
                          >
                            {sheetOpts.enabled ? 'Close Quick Print' : 'Quick Print'}
                          </button>
                          <button
                            type="button"
                            className="btn secondary smallbtn"
                            onClick={() => {
                              setFileRoutingMap((prev) => ({ ...prev, [o.id]: 'omitted' }));
                            }}
                          >
                            Omit from Organize
                          </button>
                          <button
                            type="button"
                            className="btn secondary smallbtn"
                            onClick={() => {
                              setFileRoutingMap((prev) => ({ ...prev, [o.id]: 'quick' }));
                              window.print();
                            }}
                          >
                            Print at a Time
                          </button>
                          {fileRoutingMap[o.id] && (
                            <span className="status new" style={{ pointerEvents: 'none', userSelect: 'none' }}>
                              {fileRoutingMap[o.id] === 'omitted'
                                ? 'OMITTED'
                                : fileRoutingMap[o.id] === 'quick'
                                ? 'IN QUICK PRINT'
                                : fileRoutingMap[o.id] === 'advanced'
                                ? 'IN ADVANCED PRINT'
                                : 'NOT PRINTED YET'}
                            </span>
                          )}
                          <Link
                            to={`/organize/${o.id}`}
                            className="btn primary smallbtn"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                          >
                            <Sparkles size={13} /> Advanced Print
                          </Link>
                          {window.pichiqrDesktop?.isDesktop && (
                            <button
                              type="button"
                              className="btn secondary smallbtn"
                              onClick={async () => {
                                const info = parseCustomerDisplay(o.customer_name);
                                const folderInfo = await window.pichiqrDesktop?.ensureOrderFolder({
                                  orderNumber: o.order_number,
                                  firstName: info.displayName,
                                });
                                if (folderInfo?.orderDir) {
                                  await window.pichiqrDesktop?.openFolder(folderInfo.orderDir);
                                }
                              }}
                            >
                              Open Folder
                            </button>
                          )}
                        </div>
                      </div>

                      {sheetOpts.enabled && (
                        <div style={{ marginTop: '10px' }}>
                          <PrintStudio
                            supabase={supabase}
                            files={orderItems.map((it): StudioSourceFile => ({
                              id: String(it.id),
                              name: it.file_name || 'document.pdf',
                              filePath: it.file_path || '',
                              printType: it.print_type,
                              sides: it.sides,
                              copies: it.copies || 1,
                              pages: it.pages || 1,
                            }))}
                            onApplyTotal={(calculatedTotal) => {
                              setFinalPriceMap((prev) => ({
                                ...prev,
                                [o.id]: String(calculatedTotal),
                              }));
                            }}
                            onClose={() =>
                              updateOrderSheetOpts(o.id, { enabled: false })
                            }
                          />
                        </div>
                      )}

                      {false && sheetOpts.enabled && (
                        <div style={{ marginTop: '10px', display: 'grid', gap: '10px' }}>
                          {/* Saved Counter Presets */}
                          <div
                            style={{
                              display: 'flex',
                              gap: '6px',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                            }}
                          >
                            <span className="tiny muted" style={{ fontWeight: 700 }}>
                              Presets:
                            </span>
                            {presets.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                className="btn secondary smallbtn"
                                onClick={() => applyPresetToOrder(o.id, p)}
                              >
                                {p.name}
                              </button>
                            ))}
                            <input
                              type="text"
                              placeholder="New preset name…"
                              value={presetNameInput}
                              onChange={(e) => setPresetNameInput(e.target.value)}
                              style={{
                                height: '30px',
                                borderRadius: '8px',
                                border: '1px solid #d9deea',
                                padding: '0 8px',
                                fontSize: '11px',
                                width: '130px',
                              }}
                            />
                            <button
                              type="button"
                              className="btn secondary smallbtn"
                              onClick={() => saveCurrentOrderAsPreset(o.id)}
                            >
                              Save Preset
                            </button>
                          </div>

                          {/* Paper Size + Layout + Page Filter */}
                          <div
                            style={{
                              display: 'flex',
                              gap: '8px',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                            }}
                          >
                            <label style={{ fontSize: '11px', fontWeight: 700 }}>
                              Paper:{' '}
                              <select
                                value={sheetOpts.paperSize}
                                onChange={(e) =>
                                  updateOrderSheetOpts(o.id, {
                                    paperSize: e.target.value as PaperSizeKey,
                                  })
                                }
                                style={{
                                  height: '34px',
                                  borderRadius: '8px',
                                  padding: '0 8px',
                                  border: '1px solid #d9deea',
                                  fontSize: '11px',
                                }}
                              >
                                {(Object.keys(PAPER_DIMENSIONS_MM) as PaperSizeKey[]).map((pk) => (
                                  <option key={pk} value={pk}>
                                    {pk}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <select
                              value={sheetOpts.layout}
                              onChange={(e) =>
                                updateOrderSheetOpts(o.id, { layout: e.target.value as MergeLayout })
                              }
                              style={{
                                height: '34px',
                                borderRadius: '8px',
                                padding: '0 8px',
                                border: '1px solid #d9deea',
                                fontSize: '11px',
                              }}
                            >
                              <option value="id-vertical">2-in-1 Vertical (Top & Bottom)</option>
                              <option value="id-horizontal">2-in-1 Side-by-Side</option>
                              <option value="merge-pages">Combine into pages</option>
                            </select>

                            <label style={{ fontSize: '11px', fontWeight: 700 }}>
                              PDF Pages:{' '}
                              <input
                                type="text"
                                placeholder="All (e.g. 1, 3-4)"
                                value={sheetOpts.pageFilter}
                                onChange={(e) =>
                                  updateOrderSheetOpts(o.id, { pageFilter: e.target.value })
                                }
                                style={{
                                  height: '34px',
                                  width: '118px',
                                  borderRadius: '8px',
                                  padding: '0 8px',
                                  border: '1px solid #d9deea',
                                  fontSize: '11px',
                                }}
                              />
                            </label>
                          </div>

                          {/* Transform & Cleanup Actions */}
                          <div
                            style={{
                              display: 'flex',
                              gap: '8px',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                            }}
                          >
                            <button
                              type="button"
                              className="btn secondary smallbtn"
                              onClick={() =>
                                updateOrderSheetOpts(o.id, {
                                  verticalAlign:
                                    sheetOpts.verticalAlign === 'top' ? 'center' : 'top',
                                })
                              }
                            >
                              {sheetOpts.verticalAlign === 'top'
                                ? 'Align: Top of page'
                                : 'Align: Center'}
                            </button>

                            <button
                              type="button"
                              className="btn secondary smallbtn"
                              onClick={() =>
                                updateOrderSheetOpts(o.id, { swapOrder: !sheetOpts.swapOrder })
                              }
                            >
                              <ArrowLeftRight size={13} />{' '}
                              {sheetOpts.swapOrder ? 'Swapped' : 'Swap order'}
                            </button>

                            <button
                              type="button"
                              className="btn secondary smallbtn"
                              onClick={() =>
                                updateOrderSheetOpts(o.id, {
                                  rotationDeg: ((sheetOpts.rotationDeg + 90) %
                                    360) as SheetEditorOptions['rotationDeg'],
                                })
                              }
                            >
                              <RotateCw size={13} /> Rotate ({sheetOpts.rotationDeg}°)
                            </button>

                            <button
                              type="button"
                              className="btn secondary smallbtn"
                              onClick={() =>
                                updateOrderSheetOpts(o.id, {
                                  fitMode: sheetOpts.fitMode === 'contain' ? 'cover' : 'contain',
                                })
                              }
                            >
                              {sheetOpts.fitMode === 'contain' ? 'Fit all' : 'Fill box'}
                            </button>

                            <button
                              type="button"
                              className="btn secondary smallbtn"
                              onClick={() =>
                                updateOrderSheetOpts(o.id, { forceBw: !sheetOpts.forceBw })
                              }
                            >
                              {sheetOpts.forceBw ? 'B&W cleanup: ON' : 'B&W cleanup: OFF'}
                            </button>

                            <button
                              type="button"
                              className="btn primary smallbtn"
                              disabled={mergingOrderId === o.id}
                              onClick={() => openDirectBrowserPrintSheet(o)}
                            >
                              <Printer size={14} />{' '}
                              {mergingOrderId === o.id
                                ? 'Preparing…'
                                : 'Print in app (no Acrobat)'}
                            </button>

                            <button
                              type="button"
                              className="btn secondary smallbtn"
                              disabled={mergingOrderId === o.id}
                              onClick={() => openCombinedPrintSheet(o)}
                            >
                              Open PDF sheet
                            </button>
                          </div>

                          {/* Brightness & Contrast Sliders */}
                          <div
                            style={{
                              display: 'flex',
                              gap: '14px',
                              flexWrap: 'wrap',
                              fontSize: '11px',
                            }}
                          >
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Sliders size={13} /> Brightness {sheetOpts.brightness}%{' '}
                              <input
                                type="range"
                                min={75}
                                max={135}
                                value={sheetOpts.brightness}
                                onChange={(e) =>
                                  updateOrderSheetOpts(o.id, {
                                    brightness: Number(e.target.value),
                                  })
                                }
                              />
                            </label>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              Contrast {sheetOpts.contrast}%{' '}
                              <input
                                type="range"
                                min={80}
                                max={150}
                                value={sheetOpts.contrast}
                                onChange={(e) =>
                                  updateOrderSheetOpts(o.id, { contrast: Number(e.target.value) })
                                }
                              />
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {!info.isService && (
                    <div
                      style={{
                        display: 'flex',
                        gap: '10px',
                        flexWrap: 'wrap',
                        alignItems: 'end',
                      }}
                    >
                      <label
                        style={{
                          display: 'grid',
                          gap: '4px',
                          fontSize: '11px',
                          fontWeight: 700,
                          color: '#475467',
                        }}
                      >
                        Final total amount (₹ · auto-updates on 1/2-side or custom)
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={currentFinalInput}
                          onChange={(e) =>
                            setFinalPriceMap((prev) => ({ ...prev, [o.id]: e.target.value }))
                          }
                          style={{
                            height: '36px',
                            width: '185px',
                            border: '1px solid #d9deea',
                            borderRadius: '8px',
                            padding: '0 10px',
                          }}
                        />
                      </label>

                      {o.payment_method === 'upi' ? (
                        <button
                          type="button"
                          className="btn primary smallbtn"
                          onClick={() => finalizeOrderAmount(o, true)}
                        >
                          Verify & request UPI amount
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn secondary smallbtn"
                          onClick={() => finalizeOrderAmount(o, false)}
                        >
                          Save cash amount
                        </button>
                      )}

                      {o.payment_status !== 'paid' && (
                        <button
                          type="button"
                          className="btn secondary smallbtn"
                          onClick={() => markPaid(o)}
                        >
                          {o.payment_method === 'upi'
                            ? 'Mark UPI paid'
                            : 'Verify payment in cash'}
                        </button>
                      )}
                    </div>
                  )}

                  <div className="statusactions">
                    <button
                      className="btn secondary smallbtn"
                      onClick={() => status(o.id, 'processing')}
                    >
                      Mark processing
                    </button>
                    <button
                      className="btn primary smallbtn"
                      onClick={() => status(o.id, 'completed')}
                    >
                      Complete <Check size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn secondary smallbtn"
                      onClick={() => messageCustomerWhatsApp(o)}
                    >
                      <MessageCircle size={14} /> WhatsApp customer
                    </button>
                    <button
                      className="btn danger smallbtn"
                      onClick={() => status(o.id, 'cancelled')}
                    >
                      Cancel
                    </button>
                    <button
                      className="btn danger smallbtn"
                      disabled={deletingOrderId === o.id}
                      onClick={() => deleteOrder(o)}
                    >
                      <Trash2 size={14} />
                      {deletingOrderId === o.id ? 'Deleting…' : 'Delete order'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <div style={{ height: '80px' }} />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '10px',
          margin: '18px 0 10px',
        }}
      >
        <div className="panel" style={{ padding: '12px', textAlign: 'center', fontSize: '12px' }}>
          <strong>Sponsor Slot 1</strong> · PrintQR Shop Partner Banner
        </div>
        <div className="panel" style={{ padding: '12px', textAlign: 'center', fontSize: '12px' }}>
          <strong>Sponsor Slot 2</strong> · Paper &amp; Toner Supplies
        </div>
        <div
          className="panel"
          style={{
            padding: '12px',
            textAlign: 'center',
            fontSize: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <span>
            <strong>Sponsor Slot 3</strong> · Promo Banner
          </span>
          <button
            type="button"
            className="btn secondary smallbtn"
            onClick={() => {
              setSkippableCountdown(3);
              setSkippableAdOpen(true);
            }}
          >
            Preview Skippable Ad
          </button>
        </div>
      </div>

      {skippableAdOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.72)',
            zIndex: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            className="panel"
            style={{
              width: 'min(640px, 95vw)',
              display: 'grid',
              gap: '12px',
              padding: '16px',
              background: '#ffffff',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>Featured Partner Showcase</strong>
              <button
                type="button"
                className="btn primary smallbtn"
                onClick={() => setSkippableAdOpen(false)}
              >
                {skippableCountdown > 0 ? `Skip Ad (${skippableCountdown}s)` : 'Skip Ad ✕'}
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div
                style={{
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  padding: '18px',
                  background: '#f8fafc',
                  textAlign: 'center',
                  fontSize: '12px',
                }}
              >
                <strong>Skippable Banner #1</strong>
                <div className="muted tiny" style={{ marginTop: '4px' }}>
                  Bulk A4 / Legal Paper &amp; Ink Deals
                </div>
              </div>
              <div
                style={{
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  padding: '18px',
                  background: '#f8fafc',
                  textAlign: 'center',
                  fontSize: '12px',
                }}
              >
                <strong>Skippable Banner #2</strong>
                <div className="muted tiny" style={{ marginTop: '4px' }}>
                  High-Speed Copier Maintenance
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      
      <OwnerStickyAd />
    </main>
  );
}

function ResetPassword() {
  const [checking, setChecking] = useState(true);
  const [recoverySession, setRecoverySession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let mounted = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session) {
        setRecoverySession(true);
        setChecking(false);
      }
    });

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const query = new URLSearchParams(window.location.search);
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const isRecoveryLink =
        query.get('type') === 'recovery' ||
        hash.get('type') === 'recovery' ||
        query.has('code');
      if (data.session && isRecoveryLink) {
        setRecoverySession(true);
      }
      setChecking(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  async function updatePassword(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Your password must contain at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    setBusy(true);
    const { error: updErr } = await supabase.auth.updateUser({ password });
    if (updErr) setError(updErr.message);
    else setSuccess(true);
    setBusy(false);
  }

  if (checking) {
    return (
      <main className="narrow">
        <div className="panel">
          <p>Verifying your password reset link…</p>
        </div>
      </main>
    );
  }

  if (!recoverySession) {
    return (
      <main className="narrow">
        <div className="panel">
          <h2>Invalid or expired reset link</h2>
          <p className="muted">
            Please request a new password reset email from the admin login page.
          </p>
          <button className="btn primary full" onClick={() => navigate('/admin')}>
            Back to admin login
          </button>
        </div>
      </main>
    );
  }

  if (success) {
    return (
      <main className="narrow">
        <div className="panel success">
          <Check size={36} />
          <h2>Password updated!</h2>
          <p>You can now continue to your shop admin dashboard.</p>
          <button className="btn primary full" onClick={() => navigate('/admin')}>
            Continue to admin
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="narrow">
      <form className="panel form" onSubmit={updatePassword}>
        <div className="eyebrow">ACCOUNT SECURITY</div>
        <h1>Set a new password</h1>
        <p className="muted">Choose a new password for your PrintQR shop owner account.</p>
        <div className="field">
          <label>New password</label>
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
          />
        </div>
        <div className="field">
          <label>Confirm new password</label>
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Enter the password again"
          />
        </div>
        {error && <p className="message">{error}</p>}
        <button className="btn primary full" disabled={busy}>
          {busy ? 'Updating password…' : 'Update password'}
        </button>
      </form>
    </main>
  );
}

export default function App() {
  useEffect(() => {
    if (
      'serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost')
    ) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/s/:slug" element={<ShopPage />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/organize/:orderId" element={<OrganizePage />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="*" element={<Home />} />
      </Routes>
      <footer>PrintQR · Simple online ordering for independent Xerox shops</footer>
    </>
  );
}