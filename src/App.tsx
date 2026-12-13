import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { supabase, configured } from './supabase';
import { Printer, QrCode, Upload, FileText, Store, LogOut, Plus, Check, Clock3, RefreshCw, ExternalLink, Trash2, Volume2, MessageCircle, Download, Minimize2, Image as ImageIcon, Layers, RotateCw, ArrowLeftRight, Sliders } from 'lucide-react';
import { OwnerStickyAd } from './OwnerStickyAd';

type Shop = {id:string;name:string;slug:string;bw_price:number;color_price:number;bw_single_price:number;color_single_price:number;bw_double_price:number;color_double_price:number;upi_id:string|null};
type Order = {id:string;order_number:string;customer_name:string;customer_phone:string|null;status:string;total:number;created_at:string;payment_method:string;payment_status:string;paid_at:string|null;items?:OrderItem[]};
type OrderItem = {id:string;file_name:string;file_path:string;print_type:string;sides:string;pages:number;copies:number;unit_price:number;line_total:number};
type Earning = { amount:number; paid_at:string };
type Lang = 'en' | 'te' | 'hi';
type OrderMode = 'print' | 'service';
type ServiceKind = 'pan' | 'voter' | 'passport' | 'other';
type CompressPreset = 'balanced' | 'compact' | 'small';
type MergeLayout = 'id-vertical' | 'id-horizontal' | 'merge-pages';

const AD_KEY = '2756e85de994311245de8de64f3cd0c9';
const AD_SCRIPT_SRC = 'https://bauval.org/22/2756e85de994311245de8de64f3cd0c9';

const SERVICE_TAG_PREFIX = '[[SVC:';
const SERVICE_TAG_SUFFIX = ']]';

function encodeCustomerNameForRpc(rawName: string, mode: OrderMode, serviceKind: ServiceKind, serviceNote: string): string {
  const cleanName = rawName.trim();
  if (mode !== 'service') return cleanName;
  const payload = JSON.stringify({
    kind: serviceKind,
    note: serviceNote.trim().slice(0, 120),
    name: cleanName,
  });
  return `${SERVICE_TAG_PREFIX}${payload}${SERVICE_TAG_SUFFIX} ${cleanName}`.trim();
}

function parseCustomerDisplay(storedName: string): { isService: boolean; serviceLabel: string; serviceNote: string; displayName: string } {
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
    const kindMap: Record<string, string> = {
      pan: 'PAN Card',
      voter: 'Voter ID',
      passport: 'Passport',
      other: 'Application / Service',
    };
    return {
      isService: true,
      serviceLabel: kindMap[parsed.kind] || 'Application / Service',
      serviceNote: typeof parsed.note === 'string' ? parsed.note : '',
      displayName: (typeof parsed.name === 'string' && parsed.name.trim()) || trailingName || 'Customer',
    };
  } catch {
    return { isService: true, serviceLabel: 'Application / Service', serviceNote: '', displayName: trailingName || storedName };
  }
}

const CUSTOMER_COPY: Record<Lang, {
  onlineOrder: string;
  subtitle: string;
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
  chooseDocsBtn: string;
  fileRules: string;
  formatNote: string;
  filePreview: string;
  previewHint: string;
  bwPreview: string;
  colorPreview: string;
  bwNote: string;
  colorNote: string;
  previous: string;
  next: string;
  pageCount: (n: number) => string;
  duplexTitle: string;
  duplexHint: string;
  sheetLabel: (cur: number, total: number) => string;
  prevSheet: string;
  nextSheet: string;
  frontPage: (n: number) => string;
  backPage: (n: number) => string;
  blankBackTitle: string;
  blankBackDesc: string;
  uploadedFiles: string;
  uploadedHint: string;
  filesCount: (n: number) => string;
  bw: string;
  color: string;
  removeFile: string;
  sidesQuestion: string;
  singleSide: string;
  singleSideDesc: string;
  doubleSide: string;
  doubleSideDesc: string;
  chooseSideMsg: string;
  copiesLabel: string;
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
  phoneLabel: string;
  phonePlaceholder: string;
  footerNote: string;
  submittingBtn: string;
  submitBtn: string;
  orderReceivedTitle: string;
  orderNumberMsg: (orderNo: string, total: string) => string;
  serviceReceivedMsg: (orderNo: string) => string;
  upiInstruction: string;
  payUpiBtn: string;
  upiFallback: (upiId: string) => string;
  copyUpiBtn: string;
  counterInstruction: string;
  sendWhatsappBtn: string;
  anotherOrderBtn: string;
}> = {
  en: {
    onlineOrder: 'SHOP COUNTER ORDER',
    subtitle: 'Send print files or documents for services like PAN, Voter ID, or Passport.',
    modePrint: 'Print order',
    modeService: 'Service documents',
    serviceTypeLabel: 'What service is this for?',
    servicePan: 'PAN Card',
    serviceVoter: 'Voter ID',
    servicePassport: 'Passport',
    serviceOther: 'Other service',
    serviceNoteLabel: 'Service note (optional)',
    serviceNotePlaceholder: 'e.g. Photo + sign scan, new PAN, address update',
    serviceUploadHint: 'Upload ID photos, signatures, or PDFs so the shop can upload them directly on the portal.',
    serviceSubmitBtn: 'Send service documents',
    choosePhotosBtn: 'Choose Photos (Gallery)',
    chooseDocsBtn: 'Choose PDF / Docs',
    fileRules: 'PDF, JPG, JPEG, PNG, WEBP, BMP · max 20 MB each · up to 30 files',
    formatNote: 'Tip: Pick multiple photos from your gallery, check 2 photos to request putting both on 1 page, or pick PDFs directly. Big paper (A3/Legal) or bulk discounts are adjusted by the shop counter.',
    filePreview: 'Page & file preview',
    previewHint: 'Use the slider or buttons to check every uploaded page/photo.',
    bwPreview: 'B&W preview',
    colorPreview: 'Colour preview',
    bwNote: 'Shown in grayscale preview. Shop counter can combine ID sides or adjust layout.',
    colorNote: 'Original colour appearance is shown.',
    previous: 'Previous',
    next: 'Next',
    pageCount: (n) => `${n} page(s)`,
    duplexTitle: 'Double-side sheet preview',
    duplexHint: 'Check front and back pages for each sheet.',
    sheetLabel: (cur, total) => `Sheet ${cur} / ${total}`,
    prevSheet: 'Previous sheet',
    nextSheet: 'Next sheet',
    frontPage: (n) => `FRONT · PAGE ${n}`,
    backPage: (n) => `BACK · PAGE ${n}`,
    blankBackTitle: 'Blank back',
    blankBackDesc: 'No second page on this sheet.',
    uploadedFiles: 'Your uploaded files',
    uploadedHint: 'Tick 2 photos to request combining both on 1 page, and pick B&W or Colour.',
    filesCount: (n) => `${n} file(s)`,
    bw: 'B&W',
    color: 'Colour',
    removeFile: 'Remove file',
    sidesQuestion: 'Print on which sides?',
    singleSide: 'Single-side',
    singleSideDesc: 'One side per sheet',
    doubleSide: 'Double-side',
    doubleSideDesc: 'Front & back of sheet',
    chooseSideMsg: 'Please choose single-side or double-side printing.',
    copiesLabel: 'Number of copies',
    estSheets: 'Estimated print sheets (before copies)',
    estTotal: 'Estimated total (A4 standard)',
    paymentLabel: 'Payment method',
    upiOption: 'Pay using UPI',
    upiDesc: 'GPay, PhonePe, Paytm & more',
    counterOption: 'Pay at counter',
    counterDesc: 'Pay when collecting prints',
    upiNotConfigured: 'UPI is not set up for this shop yet. Please choose Pay at counter.',
    yourName: 'Your name',
    namePlaceholder: 'Enter your name',
    phoneLabel: 'Phone number (optional)',
    phonePlaceholder: 'For order updates',
    footerNote: 'Files go straight to the shop counter. ID combining, A3/Legal paper, or bulk discounts are handled at the counter.',
    submittingBtn: 'Preparing and sending…',
    submitBtn: 'Send print order',
    orderReceivedTitle: 'Received by shop!',
    orderNumberMsg: (orderNo, total) => `Order number: ${orderNo} · Estimated total: ${total}`,
    serviceReceivedMsg: (orderNo) => `Reference number: ${orderNo} · Documents sent for service processing.`,
    upiInstruction: 'Pay via UPI app, then show your payment confirmation to the shop.',
    payUpiBtn: 'Pay using UPI',
    upiFallback: (upiId) => `If UPI app does not open, scan the QR or copy UPI ID: ${upiId}`,
    copyUpiBtn: 'Copy UPI ID',
    counterInstruction: 'Pay at the counter when you collect or complete your service.',
    sendWhatsappBtn: 'Send details via WhatsApp',
    anotherOrderBtn: 'Send another',
  },
  te: {
    onlineOrder: 'షాప్ కౌంటర్ ఆర్డర్',
    subtitle: 'ప్రింట్ ఫైళ్లు లేదా PAN, ఓటర్ ID, పాస్‌పోర్ట్ వంటి సేవల డాక్యుమెంట్లు పంపండి.',
    modePrint: 'ప్రింట్ ఆర్డర్',
    modeService: 'సర్వీస్ డాక్యుమెంట్లు',
    serviceTypeLabel: 'ఏ సేవ కోసం డాక్యుమెంట్లు?',
    servicePan: 'PAN కార్డ్',
    serviceVoter: 'ఓటర్ ID',
    servicePassport: 'పాస్‌పోర్ట్',
    serviceOther: 'ఇతర సేవ',
    serviceNoteLabel: 'వివరణ / నోట్ (ఐచ్ఛికం)',
    serviceNotePlaceholder: 'ఉదా: ఫోటో + సంతకం, కొత్త PAN, అడ్రస్ మార్పు',
    serviceUploadHint: 'వెబ్‌సైట్‌లో అప్‌లోడ్ చేయడానికి షాప్ వారికి అవసరమైన ఫోటోలు లేదా PDF ఫైళ్లు ఎంచుకోండి.',
    serviceSubmitBtn: 'సర్వీస్ డాక్యుమెంట్లు పంపండి',
    choosePhotosBtn: 'ఫోటోలు ఎంచుకోండి (గ్యాలరీ)',
    chooseDocsBtn: 'PDF / డాక్యుమెంట్లు',
    fileRules: 'PDF, JPG, JPEG, PNG, WEBP, BMP · ఒక్కో ఫైల్ గరిష్టంగా 20 MB · గరిష్టంగా 30 ఫైళ్లు',
    formatNote: 'చిట్కా: ఫోన్ గ్యాలరీ నుండి ఫోటోలు ఎంచుకుని, 2 ఫోటోలను 1 పేజీలో కలపమని టిక్ చేయండి లేదా PDF ఎంచుకోండి. పెద్ద పేపర్ లేదా బల్క్ డిస్కౌంట్ షాప్ వద్ద చూసుకుంటారు.',
    filePreview: 'పేజీ & ఫైల్ ప్రివ్యూ',
    previewHint: 'ప్రతి ఫైల్‌ను చూడటానికి స్లైడర్ లేదా బటన్లు ఉపయోగించండి.',
    bwPreview: 'B&W ప్రివ్యూ',
    colorPreview: 'కలర్ ప్రివ్యూ',
    bwNote: 'గ్రేస్కేల్ ప్రివ్యూ చూపిస్తుంది. ID కార్డ్ రెండు వైపులా షాప్ వద్ద ఒకే పేజీలో కలిపి ప్రింట్ చేస్తారు.',
    colorNote: 'అసలు రంగులు అలాగే కనిపిస్తాయి.',
    previous: 'మునుపటిది',
    next: 'తదుపరిది',
    pageCount: (n) => `${n} పేజీ(లు)`,
    duplexTitle: 'డబుల్ సైడ్ షీట్ ప్రివ్యూ',
    duplexHint: 'ప్రతి షీట్ ముందు, వెనుక పేజీలను చూడండి.',
    sheetLabel: (cur, total) => `షీట్ ${cur} / ${total}`,
    prevSheet: 'మునుపటి షీట్',
    nextSheet: 'తదుపరి షీట్',
    frontPage: (n) => `ముందు · పేజీ ${n}`,
    backPage: (n) => `వెనుక · పేజీ ${n}`,
    blankBackTitle: 'ఖాళీ వెనుక పేజీ',
    blankBackDesc: 'ఈ షీట్ వెనుక రెండో పేజీ లేదు.',
    uploadedFiles: 'మీరు అప్‌లోడ్ చేసిన ఫైళ్లు',
    uploadedHint: '2 ఫోటోలను 1 పేజీలో కలపడానికి టిక్ చేయండి మరియు B&W లేదా కలర్ ఎంచుకోండి.',
    filesCount: (n) => `${n} ఫైళ్లు`,
    bw: 'B&W',
    color: 'కలర్',
    removeFile: 'ఫైల్ తీసివేయండి',
    sidesQuestion: 'ఏ వైపు ప్రింట్ చేయాలి?',
    singleSide: 'సింగిల్ సైడ్',
    singleSideDesc: 'షీట్‌కు ఒక వైపు మాత్రమే',
    doubleSide: 'డబుల్ సైడ్',
    doubleSideDesc: 'షీట్ ముందు & వెనుక',
    chooseSideMsg: 'దయచేసి సింగిల్ సైడ్ లేదా డబుల్ సైడ్ ఎంచుకోండి.',
    copiesLabel: 'కాపీల సంఖ్య',
    estSheets: 'అంచనా ప్రింట్ షీట్లు (కాపీలకు ముందు)',
    estTotal: 'అంచనా మొత్తం (A4 సాధారణం)',
    paymentLabel: 'చెల్లింపు విధానం',
    upiOption: 'UPI ద్వారా చెల్లించండి',
    upiDesc: 'GPay, PhonePe, Paytm మొదలైనవి',
    counterOption: 'కౌంటర్ వద్ద చెల్లించండి',
    counterDesc: 'ప్రింట్లు తీసుకునేటప్పుడు చెల్లించండి',
    upiNotConfigured: 'ఈ షాప్‌కు ఇంకా UPI సెట్ చేయలేదు. దయచేసి కౌంటర్ వద్ద చెల్లింపు ఎంచుకోండి.',
    yourName: 'మీ పేరు',
    namePlaceholder: 'మీ పేరు రాయండి',
    phoneLabel: 'ఫోన్ నంబర్ (ఐచ్ఛికం)',
    phonePlaceholder: 'ఆర్డర్ అప్‌డేట్ కోసం',
    footerNote: 'ఫైళ్లు నేరుగా షాప్ కౌంటర్‌కు వెళ్తాయి. ID కలపడం, పెద్ద పేపర్ లేదా బల్క్ డిస్కౌంట్ షాప్ వద్ద చూసుకుంటారు.',
    submittingBtn: 'సిద్ధం చేసి పంపుతోంది…',
    submitBtn: 'ప్రింట్ ఆర్డర్ పంపండి',
    orderReceivedTitle: 'షాప్‌కు అందింది!',
    orderNumberMsg: (orderNo, total) => `ఆర్డర్ నంబర్: ${orderNo} · అంచనా మొత్తం: ${total}`,
    serviceReceivedMsg: (orderNo) => `రిఫరెన్స్ నంబర్: ${orderNo} · సర్వీస్ డాక్యుమెంట్లు పంపబడ్డాయి.`,
    upiInstruction: 'UPI యాప్‌లో చెల్లించిన తర్వాత పేమెంట్ స్క్రీన్ షాప్ వారికి చూపించండి.',
    payUpiBtn: 'UPI ద్వారా చెల్లించండి',
    upiFallback: (upiId) => `UPI యాప్ ఓపెన్ కాకపోతే QR స్కాన్ చేయండి లేదా UPI ID కాపీ చేయండి: ${upiId}`,
    copyUpiBtn: 'UPI ID కాపీ చేయండి',
    counterInstruction: 'పని పూర్తయినప్పుడు లేదా ప్రింట్లు తీసుకునేటప్పుడు కౌంటర్ వద్ద చెల్లించండి.',
    sendWhatsappBtn: 'WhatsApp ద్వారా వివరాలు పంపండి',
    anotherOrderBtn: 'మరోటి పంపండి',
  },
  hi: {
    onlineOrder: 'शॉप काउंटर ऑर्डर',
    subtitle: 'प्रिंट फ़ाइलें या PAN, वोटर ID, पासपोर्ट जैसी सेवाओं के दस्तावेज़ भेजें।',
    modePrint: 'प्रिंट ऑर्डर',
    modeService: 'सर्विस दस्तावेज़',
    serviceTypeLabel: 'किस सेवा के लिए दस्तावेज़ हैं?',
    servicePan: 'PAN कार्ड',
    serviceVoter: 'वोटर ID',
    servicePassport: 'पासपोर्ट',
    serviceOther: 'अन्य सेवा',
    serviceNoteLabel: 'नोट (वैकल्पिक)',
    serviceNotePlaceholder: 'जैसे: फोटो + साइन स्कैन, नया PAN, पता बदलना',
    serviceUploadHint: 'पोर्टल पर अपलोड करने के लिए ज़रूरी फ़ोटो या PDF फ़ाइलें चुनें।',
    serviceSubmitBtn: 'सर्विस दस्तावेज़ भेजें',
    choosePhotosBtn: 'फ़ोटो चुनें (गैलरी)',
    chooseDocsBtn: 'PDF / दस्तावेज़',
    fileRules: 'PDF, JPG, JPEG, PNG, WEBP, BMP · प्रति फ़ाइल अधिकतम 20 MB · अधिकतम 30 फ़ाइलें',
    formatNote: 'टिप: गैलरी से फ़ोटो चुनें और 2 फ़ोटो को 1 पेज में जोड़ने के लिए बॉक्स टिक करें या PDF चुनें। बड़ा पेपर या बल्क छूट काउंटर पर तय होती है।',
    filePreview: 'पेज और फ़ाइल प्रीव्यू',
    previewHint: 'हर फ़ाइल देखने के लिए स्लाइडर या बटन का उपयोग करें।',
    bwPreview: 'B&W प्रीव्यू',
    colorPreview: 'कलर प्रीव्यू',
    bwNote: 'ग्रेस्केल प्रीव्यू दिख रहा है। ID कार्ड के दोनों तरफ़ शॉप पर एक पेज में जोड़े जा सकते हैं।',
    colorNote: 'मूल रंग वैसा ही दिखेगा।',
    previous: 'पिछला',
    next: 'अगला',
    pageCount: (n) => `${n} पेज`,
    duplexTitle: 'डबल-साइड शीट प्रीव्यू',
    duplexHint: 'हर शीट के आगे और पीछे के पेज देखें।',
    sheetLabel: (cur, total) => `शीट ${cur} / ${total}`,
    prevSheet: 'पिछली शीट',
    nextSheet: 'अगली शीट',
    frontPage: (n) => `आगे · पेज ${n}`,
    backPage: (n) => `पीछे · पेज ${n}`,
    blankBackTitle: 'पीछे का पेज खाली',
    blankBackDesc: 'इस शीट के पीछे दूसरा पेज नहीं है।',
    uploadedFiles: 'आपकी अपलोड की गई फ़ाइलें',
    uploadedHint: '2 फ़ोटो को 1 पेज में जोड़ने के लिए बॉक्स टिक करें और B&W या कलर चुनें।',
    filesCount: (n) => `${n} फ़ाइल`,
    bw: 'B&W',
    color: 'कलर',
    removeFile: 'फ़ाइल हटाएं',
    sidesQuestion: 'किस तरफ़ प्रिंट करना है?',
    singleSide: 'सिंगल-साइड',
    singleSideDesc: 'शीट के एक तरफ़',
    doubleSide: 'डबल-साइड',
    doubleSideDesc: 'शीट के आगे और पीछे',
    chooseSideMsg: 'कृपया सिंगल-साइड या डबल-साइड प्रिंट चुनें।',
    copiesLabel: 'कॉपी की संख्या',
    estSheets: 'अनुमानित प्रिंट शीट (कॉपी से पहले)',
    estTotal: 'अनुमानित कुल राशि (A4 सामान्य)',
    paymentLabel: 'भुगतान का तरीका',
    upiOption: 'UPI से भुगतान करें',
    upiDesc: 'GPay, PhonePe, Paytm आदि',
    counterOption: 'काउंटर पर भुगतान करें',
    counterDesc: 'प्रिंट लेते समय भुगतान करें',
    upiNotConfigured: 'इस शॉप के लिए अभी UPI सेट नहीं है। कृपया काउंटर पर भुगतान चुनें।',
    yourName: 'आपका नाम',
    namePlaceholder: 'अपना नाम लिखें',
    phoneLabel: 'फ़ोन नंबर (वैकल्पिक)',
    phonePlaceholder: 'ऑर्डर अपडेट के लिए',
    footerNote: 'फ़ाइलें सीधे शॉप काउंटर पर भेजी जाती हैं। ID जोड़ना, बड़ा पेपर या बल्क छूट शॉप पर की जाती है।',
    submittingBtn: 'तैयार और भेजा जा रहा है…',
    submitBtn: 'प्रिंट ऑर्डर भेजें',
    orderReceivedTitle: 'शॉप को मिल गया!',
    orderNumberMsg: (orderNo, total) => `ऑर्डर नंबर: ${orderNo} · अनुमानित कुल: ${total}`,
    serviceReceivedMsg: (orderNo) => `रेफ़रेंस नंबर: ${orderNo} · सर्विस दस्तावेज़ भेज दिए गए हैं।`,
    upiInstruction: 'UPI ऐप से भुगतान करें और सफल भुगतान स्क्रीन शॉप मालिक को दिखाएं।',
    payUpiBtn: 'UPI से भुगतान करें',
    upiFallback: (upiId) => `यदि UPI ऐप न खुले तो QR स्कैन करें या UPI ID कॉपी करें: ${upiId}`,
    copyUpiBtn: 'UPI ID कॉपी करें',
    counterInstruction: 'काउंटर पर भुगतान करें।',
    sendWhatsappBtn: 'WhatsApp पर विवरण भेजें',
    anotherOrderBtn: 'दूसरा भेजें',
  },
};

const money=(n:number)=>`₹${Number(n).toFixed(2).replace(/\.00$/,'')}`;

const makeUploadId=()=>{
  const c=globalThis.crypto;
  if(c && typeof c.randomUUID==='function') return c.randomUUID();
  if(c && typeof c.getRandomValues==='function'){
    const bytes=new Uint8Array(16); c.getRandomValues(bytes);
    bytes[6]=(bytes[6]&0x0f)|0x40; bytes[8]=(bytes[8]&0x3f)|0x80;
    const h=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,ch=>{const r=Math.random()*16|0;return (ch==='x'?r:(r&3|8)).toString(16);});
};

function formatWhatsAppPhone(raw?: string|null): string {
  if(!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if(!digits) return '';
  if(digits.length === 10) return `91${digits}`;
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
    notes.forEach(n => {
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
    setTimeout(() => { ctx.close().catch(() => {}); }, 1300);
  } catch {
    // Ignore audio context errors when blocked before user gesture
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
        voices.find(v => preferredVoiceName && v.name === preferredVoiceName) ||
        voices.find(v => /te(-|_)?IN|telugu/i.test(`${v.lang} ${v.name}`)) ||
        voices.find(v => /en(-|_)?IN|india/i.test(`${v.lang} ${v.name}`)) ||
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
    // Ignore speech synthesis errors on unsupported browsers
  }
}

function SetupNotice(){return <div className="notice"><b>Backend setup required</b><p>This project is ready to connect, but it needs your own free Supabase project credentials and database setup before real orders can be received.</p><a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Create a Supabase project <ExternalLink size={14}/></a></div>}

function Header(){
 const [theme,setTheme]=useState<'light'|'dark'>(()=>(localStorage.getItem('printqr-theme') as 'light'|'dark')||'light');
 const [installPrompt,setInstallPrompt]=useState<any>(null);
 useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('printqr-theme',theme);},[theme]);
 useEffect(()=>{const handler=(event:Event)=>{event.preventDefault();setInstallPrompt(event);};window.addEventListener('beforeinstallprompt',handler);return()=>window.removeEventListener('beforeinstallprompt',handler);},[]);
 async function install(){if(!installPrompt)return;await installPrompt.prompt();setInstallPrompt(null);}
 return <header className="top"><Link to="/" className="brand"><span className="brandicon"><Printer size={19}/></span>PrintQR</Link><nav><Link to="/admin">Shop admin</Link><button type="button" className="nav-tool" aria-label="Toggle dark mode" onClick={()=>setTheme(t=>t==='dark'?'light':'dark')}>{theme==='dark'?'☀️':'🌙'} <span>{theme==='dark'?'Light':'Dark'}</span></button>{installPrompt&&<button type="button" className="nav-tool install-tool" onClick={install}>＋ Install app</button>}</nav></header>
}

function Home(){return <main className="hero"><div className="eyebrow">PRINTING, WITHOUT THE QUEUE</div><h1>Your documents.<br/><span>Ready to print.</span></h1><p>Scan your local Xerox shop's QR code, upload your files and send your print order in minutes.</p><div className="heroactions"><Link className="btn primary" to="/admin">Set up a shop <Plus size={17}/></Link><a className="btn secondary" href="#how">How it works</a></div><div className="steps" id="how"><div><QrCode/><b>Scan QR</b><small>Open your shop page</small></div><div><Upload/><b>Upload files</b><small>Choose print settings</small></div><div><Printer/><b>Collect prints</b><small>Shop prepares your order</small></div></div></main>}

type CustomerFile = {
  id: string;
  file: File;
  printType: 'bw' | 'color';
  pages: number;
  combineChecked?: boolean;
  combineGroupId?: string;
};

type SheetEditorOptions = {
  swapOrder: boolean;
  rotationDeg: 0 | 90 | 180 | 270;
  fitMode: 'contain' | 'cover';
  brightness: number;
  contrast: number;
  forceBw: boolean;
};

const DEFAULT_SHEET_EDITOR: SheetEditorOptions = {
  swapOrder: false,
  rotationDeg: 0,
  fitMode: 'contain',
  brightness: 100,
  contrast: 100,
  forceBw: false,
};

const A4_PORTRAIT: [number, number] = [595.28, 841.89];

function pdfBytesToBlob(bytes: Uint8Array): Blob {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Blob([buffer], { type: 'application/pdf' });
}

const isPdf = (f: { name: string; type?: string }) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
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
        el.onerror = () => reject(new Error('Could not decode image file. If it is an iPhone HEIC photo, please save or screenshot it as JPG/PNG first.'));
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
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not convert image.'))), 'image/jpeg', quality)
  );
  return new Uint8Array(await blob.arrayBuffer());
}

async function compressImageBlob(file: File, preset: CompressPreset): Promise<{ blob: Blob; fileName: string }> {
  const presetMap: Record<CompressPreset, { quality: number; maxDim?: number; suffix: string }> = {
    balanced: { quality: 0.78, maxDim: 1800, suffix: '-compressed' },
    compact: { quality: 0.58, maxDim: 1400, suffix: '-compact' },
    small: { quality: 0.42, maxDim: 1080, suffix: '-small' },
  };
  const cfg = presetMap[preset];
  const bytes = await imageAsJpeg(file, false, cfg.quality, cfg.maxDim);
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const base = file.name.replace(/\.[^.]+$/, '');
  return {
    blob: new Blob([buffer], { type: 'image/jpeg' }),
    fileName: `${base}${cfg.suffix}.jpg`,
  };
}

async function getPageCount(file: File): Promise<number> {
  if (!isPdf(file)) return 1;
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: false });
  return doc.getPageCount();
}

async function imageToA4Pdf(file: File, orientation: 'portrait' | 'landscape' = 'portrait', grayscale=false): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const [pw, ph] = orientation === 'portrait' ? A4_PORTRAIT : [A4_PORTRAIT[1], A4_PORTRAIT[0]];
  const page = pdf.addPage([pw, ph]);
  const jpg = await pdf.embedJpg(await imageAsJpeg(file,grayscale));
  const margin = 24, scale = Math.min((pw - margin*2)/jpg.width, (ph - margin*2)/jpg.height);
  const w = jpg.width*scale, h = jpg.height*scale;
  page.drawImage(jpg, { x:(pw-w)/2, y:(ph-h)/2, width:w, height:h });
  return pdf.save();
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

function CustomerBottomAd() {
  const [hidden, setHidden] = useState(false);
  const srcDoc = useMemo(() => buildBannerSrcDoc(), []);

  if (hidden) return null;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 40,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        background: 'rgba(255, 255, 255, 0.96)',
        borderTop: '1px solid #e2e8f0',
        boxShadow: '0 -2px 10px rgba(0, 0, 0, 0.08)',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '336px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '2px 8px 0',
          fontSize: '10px',
          color: '#94a3b8',
        }}
      >
        <span>Ad</span>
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
            color: '#64748b',
          }}
        >
          ×
        </button>
      </div>
      <iframe
        title="Customer order page banner ad"
        srcDoc={srcDoc}
        sandbox="allow-scripts allow-same-origin"
        width={320}
        height={50}
        scrolling="no"
        frameBorder="0"
        style={{
          width: '320px',
          height: '50px',
          marginBottom: '4px',
          border: 'none',
        }}
      />
    </div>
  );
}

function CustomerPopupAd({ open, onClose }: { open: boolean; onClose: () => void }) {
  const srcDoc = useMemo(() => buildBannerSrcDoc(), []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sponsored notice"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(0, 0, 0, 0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
    >
      <div
        className="panel"
        style={{
          width: '100%',
          maxWidth: '420px',
          position: 'relative',
          padding: '18px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <span className="eyebrow">SPONSORED</span>
          <button
            type="button"
            className="btn secondary smallbtn"
            onClick={onClose}
            aria-label="Skip popup"
          >
            Skip ×
          </button>
        </div>

        <div
          style={{
            minHeight: '140px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px dashed rgba(128,128,128,0.35)',
            borderRadius: '12px',
            padding: '12px',
          }}
        >
          <iframe
            title="Order confirmation sponsored banner"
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
      </div>
    </div>
  );
}

function ShopPage(){
 const {slug=''}=useParams();
 const [lang,setLang]=useState<Lang>(()=>{
  const saved=localStorage.getItem('printqr-lang');
  return saved==='te'||saved==='hi'||saved==='en'?saved:'en';
 });
 const t=CUSTOMER_COPY[lang];
 const [mode,setMode]=useState<OrderMode>('print');
 const [serviceKind,setServiceKind]=useState<ServiceKind>('pan');
 const [serviceNote,setServiceNote]=useState('');
 const [shop,setShop]=useState<Shop|null>(null);
 const [entries,setEntries]=useState<CustomerFile[]>([]);
 const [previewIndex,setPreviewIndex]=useState(0);
 const [duplexSheet,setDuplexSheet]=useState(0);
 const [copiesText,setCopiesText]=useState('1');
 const copies=Math.max(1,Math.min(100,Number(copiesText)||1));
 const [name,setName]=useState(''); const [phone,setPhone]=useState('');
 const [busy,setBusy]=useState(false); const [message,setMessage]=useState(''); const [orderNo,setOrderNo]=useState('');
 const [placedTotal,setPlacedTotal]=useState(0);
 const [placedIsService,setPlacedIsService]=useState(false);
 const [paymentUri,setPaymentUri]=useState('');
 const [sides,setSides]=useState<'single'|'double'|''>('');
 const [paymentMethod,setPaymentMethod]=useState<'upi'|'counter'>('counter');
 const [previewUrl,setPreviewUrl]=useState('');
 const [popupOpen,setPopupOpen]=useState(false);

 useEffect(()=>{localStorage.setItem('printqr-lang',lang);},[lang]);
 useEffect(()=>{if(!configured)return;supabase.from('shops').select('id,name,slug,bw_price,color_price,bw_single_price,color_single_price,bw_double_price,color_double_price,upi_id').eq('slug',slug).eq('active',true).single().then(({data})=>setShop(data as Shop|null));},[slug]);
 useEffect(()=>{const current=entries[previewIndex]; if(!current){setPreviewUrl('');return;} const url=URL.createObjectURL(current.file);setPreviewUrl(url);return()=>URL.revokeObjectURL(url);},[entries,previewIndex]);
 useEffect(()=>{if(previewIndex>=entries.length)setPreviewIndex(Math.max(0,entries.length-1));},[entries.length,previewIndex]);
 useEffect(()=>{setDuplexSheet(0);},[previewIndex]);

 const checkedPhotos=useMemo(()=>entries.filter(e=>isImage(e.file)&&e.combineChecked&&!e.combineGroupId),[entries]);

 function togglePhotoCombineCheck(id:string){
  setEntries(old=>old.map(e=>e.id===id?{...e,combineChecked:!e.combineChecked}:e));
 }

 function requestCombineTwoPhotosOnOnePage(){
  if(checkedPhotos.length!==2)return;
  const [idA,idB]=checkedPhotos.map(e=>e.id);
  const groupId=`pair-${Date.now().toString().slice(-5)}`;
  setEntries(old=>old.map(e=>(e.id===idA||e.id===idB)?{...e,combineChecked:false,combineGroupId:groupId}:e));
 }

 function uncombineGroup(groupId:string){
  setEntries(old=>old.map(e=>e.combineGroupId===groupId?{...e,combineGroupId:undefined,combineChecked:false}:e));
 }

 const combineRequestSummary=useMemo(()=>{
  const groups=new Map<string,string[]>();
  entries.forEach(e=>{
   if(e.combineGroupId){
    const arr=groups.get(e.combineGroupId)||[];
    arr.push(e.file.name);
    groups.set(e.combineGroupId,arr);
   }
  });
  if(groups.size===0)return '';
  const parts=Array.from(groups.values()).map(names=>names.join(' + '));
  return `2 photos on 1 page requested (${parts.join('; ')})`;
 },[entries]);

 const sheetCount=(pages:number)=>sides==='double'?Math.ceil(pages/2):pages;
 const printSheets=useMemo(()=>entries.reduce((n,e)=>n+sheetCount(e.pages),0),[entries,sides]);
 const rate=(kind:'bw'|'color',side:'single'|'double')=>{if(!shop)return kind==='bw'?3:5;return kind==='bw'?(side==='double'?shop.bw_double_price:shop.bw_single_price):(side==='double'?shop.color_double_price:shop.color_single_price);};
 const estimate=useMemo(()=>mode==='service'?0:entries.reduce((sum,e)=>sum+rate(e.printType,sides==='double'?'double':'single')*sheetCount(e.pages)*copies,0),[mode,entries,sides,copies,shop]);

 function handleFiles(list: FileList|null){
  if(!list)return;
  const incoming=Array.from(list);
  const invalid=incoming.filter(f=>!isPdf(f)&&!isImage(f));
  if(invalid.length){setMessage(`Unsupported file: ${invalid.map(f=>f.name).join(', ')}. Supported formats: PDF, JPG, JPEG, PNG, WEBP, BMP.`);return;}
  if(incoming.some(f=>f.size>20*1024*1024)){setMessage('Each file must be 20 MB or smaller.');return;}
  if(entries.length+incoming.length>30){setMessage('You can upload up to 30 files per submission.');return;}
  setMessage('');
  Promise.all(incoming.map(async(file,i)=>({id:makeUploadId()+i,file,printType:'color' as const,pages:await getPageCount(file),combineChecked:false}))).then(add=>setEntries(old=>[...old,...add])).catch(err=>setMessage(err.message||'Could not read one of the files.'));
 }

 async function submit(e:React.FormEvent){
  e.preventDefault();
  setMessage('');
  if(!configured){setMessage('Shop ordering is not connected yet.');return;}
  if(!shop||!entries.length||!name.trim()){setMessage('Please enter your name and select at least one file.');return;}
  if(mode==='print'){
   if(!sides){setMessage(t.chooseSideMsg);return;}
   if(paymentMethod==='upi'&&!shop.upi_id){setMessage(t.upiNotConfigured);return;}
  }
  if(entries.some(f=>f.file.size>20*1024*1024)){setMessage('Each file must be 20 MB or smaller.');return;}
  setBusy(true);
  try{
   const rows:any[]=[];
   let total=0;

   if(mode==='service'){
    for(const item of entries){
     const safe=item.file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
     const path=`${shop.id}/${makeUploadId()}-${safe}`;
     const contentType=item.file.type||(isPdf(item.file)?'application/pdf':'image/jpeg');
     const {error:upErr}=await supabase.storage.from('print-files').upload(path,item.file,{upsert:false,contentType});
     if(upErr)throw upErr;
     const tagPrefix=item.combineGroupId?'[2-on-1-page] ':'';
     rows.push({file_name:`${tagPrefix}${item.file.name}`,file_path:path,print_type:'color',sides:'single',pages:item.pages,copies:1,unit_price:0,line_total:0});
    }
   }else{
    for(const item of entries){
     const bytes=isPdf(item.file)?new Uint8Array(await item.file.arrayBuffer()):await imageToA4Pdf(item.file,'portrait',item.printType==='bw');
     const blob=pdfBytesToBlob(bytes);
     const safe=item.file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
     const rawName=isPdf(item.file)?item.file.name:`${safe}.pdf`;
     const outputName=item.combineGroupId?`[2-on-1-page] ${rawName}`:rawName;
     const path=`${shop.id}/${makeUploadId()}-${safe}.pdf`;
     const {error:upErr}=await supabase.storage.from('print-files').upload(path,blob,{upsert:false,contentType:'application/pdf'});
     if(upErr)throw upErr;
     const unit=rate(item.printType,sides||'single');
     const sheets=sheetCount(item.pages);
     const line=unit*sheets*copies;
     total+=line;
     rows.push({file_name:outputName,file_path:path,print_type:item.printType,sides:sides||'single',pages:item.pages,copies,unit_price:unit,line_total:line});
    }
   }

   if(rows.length>30)throw new Error('Too many files in a single submission.');
   const orderNumber=`PQ-${Date.now().toString().slice(-7)}`;
   const combinedNote=[serviceNote.trim(),combineRequestSummary].filter(Boolean).join(' · ');
   const encodedName=encodeCustomerNameForRpc(name,mode,serviceKind,combinedNote);
   const effectivePayment=mode==='service'?'counter':paymentMethod;
   const {data:orderId,error}=await supabase.rpc('submit_customer_order',{p_shop_id:shop.id,p_order_number:orderNumber,p_customer_name:encodedName,p_customer_phone:phone.trim()||null,p_payment_method:effectivePayment,p_items:rows});
   if(error)throw error;
   if(!orderId)throw new Error('The shop did not return an order confirmation. Please contact the shop before submitting again.');
   setOrderNo(orderNumber);
   setPlacedTotal(total);
   setPlacedIsService(mode==='service');
   if(mode==='print'&&paymentMethod==='upi'&&shop.upi_id){
    const uri=`upi://pay?pa=${encodeURIComponent(shop.upi_id)}&pn=${encodeURIComponent(shop.name)}&am=${total.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`PrintQR ${orderNumber}`)}`;
    setPaymentUri(uri);
   }else setPaymentUri('');
   setEntries([]);
   setServiceNote('');
   setPopupOpen(true);
  }catch(err:any){setMessage(err.message||'Could not submit. Please try again.');}
  finally{setBusy(false);}
 }

 function shareOrderViaWhatsApp(){
  const summary = placedIsService
    ? `PrintQR Service Docs (${shop?.name||'Shop'})\nRef No: ${orderNo}\nCustomer: ${name.trim()||'Customer'}\nService: ${serviceKind.toUpperCase()}${serviceNote.trim()?` (${serviceNote.trim()})`:''}`
    : `PrintQR Order (${shop?.name||'Shop'})\nOrder No: ${orderNo}\nCustomer: ${name.trim()||'Customer'}\nEstimated Total: ${money(placedTotal)}\nPayment: ${paymentMethod==='upi'?'UPI':'Pay at counter'}`;
  const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(summary)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
 }

 if(!configured)return <main className="narrow"><SetupNotice/></main>;
 if(!shop)return <main className="narrow"><div className="panel"><h2>Shop not found</h2><p>This QR link may be incorrect or the shop is not active.</p></div></main>;

 return <main className="narrow wide-customer">
  <div className="shophead">
   <div className="shopbadge"><Store/></div>
   <div style={{flex:1}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:'8px',flexWrap:'wrap'}}>
     <div className="eyebrow">{t.onlineOrder}</div>
     <div style={{display:'flex',gap:'6px'}}>
      <button type="button" className={`btn smallbtn ${lang==='en'?'primary':'secondary'}`} onClick={()=>setLang('en')}>English</button>
      <button type="button" className={`btn smallbtn ${lang==='te'?'primary':'secondary'}`} onClick={()=>setLang('te')}>తెలుగు</button>
      <button type="button" className={`btn smallbtn ${lang==='hi'?'primary':'secondary'}`} onClick={()=>setLang('hi')}>हिंदी</button>
     </div>
    </div>
    <h1>{shop.name}</h1>
    <p>{t.subtitle}</p>
   </div>
  </div>

  {orderNo?<div className="success panel">
   <Check size={36}/><h2>{t.orderReceivedTitle}</h2>
   <p>{placedIsService?t.serviceReceivedMsg(orderNo):t.orderNumberMsg(orderNo, money(placedTotal))}</p>
   {!placedIsService&&(paymentMethod==='upi'&&paymentUri?<>
    <p>{t.upiInstruction}</p>
    <a className="btn primary full" href={paymentUri}>{t.payUpiBtn}</a>
    <div className="qr"><QRCodeSVG value={paymentUri} size={190} level="H" includeMargin/></div>
    <p className="tiny muted">{t.upiFallback(shop?.upi_id||'')}</p>
    <button type="button" className="btn secondary full" onClick={()=>navigator.clipboard?.writeText(shop?.upi_id||'')}>{t.copyUpiBtn}</button>
   </>:<p>{t.counterInstruction}</p>)}
   {placedIsService&&<p>{t.counterInstruction}</p>}
   <button type="button" className="btn secondary full" onClick={shareOrderViaWhatsApp}><MessageCircle size={16}/> {t.sendWhatsappBtn}</button>
   <button className="btn primary full" onClick={()=>{setOrderNo('');setMessage('');setSides('');setPaymentUri('');setPlacedIsService(false);}}>{t.anotherOrderBtn}</button>
  </div>:
  <>
   <form className="panel form customer-form" onSubmit={submit}>
    <div className="field">
     <div className="choice">
      <button type="button" className={mode==='print'?'chosen':''} onClick={()=>{setMode('print');setMessage('');}}><b>{t.modePrint}</b><span>PDF & photo printing</span></button>
      <button type="button" className={mode==='service'?'chosen':''} onClick={()=>{setMode('service');setMessage('');}}><b>{t.modeService}</b><span>PAN, Voter, Passport & forms</span></button>
     </div>
    </div>

    {mode==='service'&&<>
     <div className="field">
      <label>{t.serviceTypeLabel}</label>
      <div className="choice">
       <button type="button" className={serviceKind==='pan'?'chosen':''} onClick={()=>setServiceKind('pan')}><b>{t.servicePan}</b></button>
       <button type="button" className={serviceKind==='voter'?'chosen':''} onClick={()=>setServiceKind('voter')}><b>{t.serviceVoter}</b></button>
       <button type="button" className={serviceKind==='passport'?'chosen':''} onClick={()=>setServiceKind('passport')}><b>{t.servicePassport}</b></button>
       <button type="button" className={serviceKind==='other'?'chosen':''} onClick={()=>setServiceKind('other')}><b>{t.serviceOther}</b></button>
      </div>
     </div>
     <div className="field"><label>{t.serviceNoteLabel}</label><input value={serviceNote} onChange={e=>setServiceNote(e.target.value)} placeholder={t.serviceNotePlaceholder}/></div>
     <small className="muted">{t.serviceUploadHint}</small>
    </>}

    <div className="choice">
     <label className="uploadbox" style={{textAlign:'center',padding:'20px 10px'}}>
      <ImageIcon size={24}/>
      <b>{t.choosePhotosBtn}</b>
      <span>JPG, PNG, WEBP</span>
      <input
       type="file"
       multiple
       accept="image/*"
       style={{display:'none'}}
       onChange={e=>{handleFiles(e.target.files);e.target.value='';}}
      />
     </label>
     <label className="uploadbox" style={{textAlign:'center',padding:'20px 10px'}}>
      <FileText size={24}/>
      <b>{t.chooseDocsBtn}</b>
      <span>PDF documents</span>
      <input
       type="file"
       multiple
       accept="application/pdf,.pdf"
       style={{display:'none'}}
       onChange={e=>{handleFiles(e.target.files);e.target.value='';}}
      />
     </label>
    </div>
    <div className="format-note">{t.formatNote}</div>

    {entries.length>0&&<>
     <section className="preview-panel">
      <div className="section-heading"><div><b>{t.filePreview}</b><small>{t.previewHint}</small></div><span className="count-pill">{previewIndex+1} / {entries.length}</span></div>
      <div className={`preview-stage ${mode==='print'&&entries[previewIndex]?.printType==='bw'?'preview-bw':''}`}>{previewUrl&&(isPdf(entries[previewIndex].file)?<iframe title="Uploaded PDF preview" src={previewUrl} />:<img src={previewUrl} alt={entries[previewIndex].file.name}/> )}</div>
      {mode==='print'&&<div className="preview-mode-note"><span className={entries[previewIndex]?.printType==='bw'?'mode-bw':'mode-color'}>{entries[previewIndex]?.printType==='bw'?t.bwPreview:t.colorPreview}</span><small>{entries[previewIndex]?.printType==='bw'?t.bwNote:t.colorNote}</small></div>}
      <div className="preview-controls"><button type="button" className="btn secondary smallbtn" disabled={previewIndex===0} onClick={()=>setPreviewIndex(i=>Math.max(0,i-1))}>{t.previous}</button><input aria-label="Preview file number" type="range" min="0" max={Math.max(0,entries.length-1)} value={previewIndex} onChange={e=>setPreviewIndex(Number(e.target.value))}/><button type="button" className="btn secondary smallbtn" disabled={previewIndex===entries.length-1} onClick={()=>setPreviewIndex(i=>Math.min(entries.length-1,i+1))}>{t.next}</button></div>
      <div className="current-file"><b>{entries[previewIndex].file.name}</b><span>{t.pageCount(entries[previewIndex].pages)}</span></div>
     </section>

     {mode==='print'&&sides==='double'&&<section className="duplex-preview">
      <div className="section-heading"><div><b>{t.duplexTitle}</b><small>{t.duplexHint}</small></div><span className="count-pill">{t.sheetLabel(duplexSheet+1, Math.max(1,Math.ceil(entries[previewIndex].pages/2)))}</span></div>
      <div className="duplex-controls"><button type="button" className="btn secondary smallbtn" disabled={duplexSheet===0} onClick={()=>setDuplexSheet(n=>Math.max(0,n-1))}>{t.prevSheet}</button><input aria-label="Double-side sheet number" type="range" min="0" max={Math.max(0,Math.ceil(entries[previewIndex].pages/2)-1)} value={duplexSheet} onChange={e=>setDuplexSheet(Number(e.target.value))}/><button type="button" className="btn secondary smallbtn" disabled={duplexSheet>=Math.ceil(entries[previewIndex].pages/2)-1} onClick={()=>setDuplexSheet(n=>Math.min(Math.ceil(entries[previewIndex].pages/2)-1,n+1))}>{t.nextSheet}</button></div>
      <div className="duplex-pages">
       <div className="duplex-page"><b>{t.frontPage(duplexSheet*2+1)}</b>{isPdf(entries[previewIndex].file)?<iframe title="Front side page preview" src={`${previewUrl}#page=${duplexSheet*2+1}&toolbar=0&navpanes=0`}/>:<img src={previewUrl} alt="Front side preview"/>}</div>
       <div className="duplex-page"><b>{t.backPage(duplexSheet*2+2)}</b>{duplexSheet*2+2>entries[previewIndex].pages?<div className="blank-back">{t.blankBackTitle}<br/><small>{t.blankBackDesc}</small></div>:<iframe title="Back side page preview" src={`${previewUrl}#page=${duplexSheet*2+2}&toolbar=0&navpanes=0`}/>}</div>
      </div>
     </section>}

     <section className="field">
      <div className="section-heading"><div><b>{t.uploadedFiles}</b><small>{mode==='print'?t.uploadedHint:t.serviceUploadHint}</small></div><span className="count-pill">{t.filesCount(entries.length)}</span></div>
      {checkedPhotos.length===2&&<div className="format-note" style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'8px',flexWrap:'wrap',marginBottom:'8px'}}>
       <span>Put these 2 checked photos together on 1 page?</span>
       <button type="button" className="btn primary smallbtn" onClick={requestCombineTwoPhotosOnOnePage}>Request 2 photos on 1 page</button>
      </div>}
      {combineRequestSummary&&<div className="format-note" style={{marginBottom:'8px'}}>✓ {combineRequestSummary}</div>}
      <div className="customer-file-list">{entries.map((entry,index)=><div className="customer-file" key={entry.id}>
       <div style={{display:'flex',alignItems:'center',gap:'8px',flex:1,minWidth:0}}>
        {isImage(entry.file)&&!entry.combineGroupId&&<label style={{display:'flex',alignItems:'center',gap:'4px',fontSize:'11px',fontWeight:600,cursor:'pointer',whiteSpace:'nowrap'}}><input type="checkbox" checked={Boolean(entry.combineChecked)} onChange={()=>togglePhotoCombineCheck(entry.id)}/><span>1 page</span></label>}
        <button type="button" className="file-name-button" onClick={()=>setPreviewIndex(index)}><FileText size={17}/><span>{entry.file.name}<small>{t.pageCount(entry.pages)}{entry.combineGroupId?' · 2 photos on 1 page requested':''}</small></span></button>
       </div>
       {entry.combineGroupId&&<button type="button" className="btn secondary smallbtn" onClick={()=>uncombineGroup(entry.combineGroupId!)}>Separate</button>}
       {mode==='print'&&<select aria-label={`Print type for ${entry.file.name}`} value={entry.printType} onChange={e=>setEntries(old=>old.map(x=>x.id===entry.id?{...x,printType:e.target.value as 'bw'|'color'}:x))}><option value="bw">{t.bw}</option><option value="color">{t.color}</option></select>}
       <button type="button" className="remove-file" aria-label={t.removeFile} onClick={()=>setEntries(old=>old.filter(x=>x.id!==entry.id))}><Trash2 size={15}/></button>
      </div>)}</div>
     </section>

     {mode==='print'&&<>
      <div className="field">
       <label>{t.sidesQuestion}</label>
       <div className="choice">
        <button type="button" className={sides==='single'?'chosen':''} onClick={()=>setSides('single')}><b>{t.singleSide}</b><span>{t.singleSideDesc}</span></button>
        <button type="button" className={sides==='double'?'chosen':''} onClick={()=>setSides('double')}><b>{t.doubleSide}</b><span>{t.doubleSideDesc}</span></button>
       </div>
       {!sides&&<small className="message">{t.chooseSideMsg}</small>}
      </div>

      <div className="field"><label>{t.copiesLabel}</label><input type="number" min="1" max="100" step="1" inputMode="numeric" value={copiesText} onChange={e=>setCopiesText(e.target.value)} onBlur={()=>setCopiesText(String(copies))}/></div>
      <div className="total"><span>{t.estSheets}</span><b>{printSheets}</b></div>
      <div className="total"><span>{t.estTotal}</span><b>{money(estimate)}</b></div>

      <div className="field">
       <label>{t.paymentLabel}</label>
       <div className="choice">
        <button type="button" className={paymentMethod==='upi'?'chosen':''} onClick={()=>setPaymentMethod('upi')}><b>{t.upiOption}</b><span>{t.upiDesc}</span></button>
        <button type="button" className={paymentMethod==='counter'?'chosen':''} onClick={()=>setPaymentMethod('counter')}><b>{t.counterOption}</b><span>{t.counterDesc}</span></button>
       </div>
       {paymentMethod==='upi'&&!shop?.upi_id&&<small className="message">{t.upiNotConfigured}</small>}
      </div>
     </>}
    </>}

    <div className="field"><label>{t.yourName}</label><input required value={name} onChange={e=>setName(e.target.value)} placeholder={t.namePlaceholder}/></div>
    <div className="field"><label>{t.phoneLabel}</label><input value={phone} onChange={e=>setPhone(e.target.value)} placeholder={t.phonePlaceholder} inputMode="tel"/></div>
    {mode==='print'&&<small className="muted">{t.footerNote}</small>}
    {message&&<p className="message">{message}</p>}
    <button className="btn primary full" disabled={busy||!entries.length||(mode==='print'&&(!sides||(paymentMethod==='upi'&&!shop?.upi_id)))}>{busy?t.submittingBtn:(mode==='service'?t.serviceSubmitBtn:t.submitBtn)} <Upload size={17}/></button>
   </form>
   <div style={{ height: '76px' }} />
   <CustomerBottomAd />
  </>}

  <CustomerPopupAd open={popupOpen} onClose={() => setPopupOpen(false)} />
 </main>;
}

function Admin(){
 const [session,setSession]=useState<any>(null);
 const [email,setEmail]=useState(''); const [password,setPassword]=useState('');
 const [shop,setShop]=useState<Shop|null>(null); const [orders,setOrders]=useState<Order[]>([]); const [earnings,setEarnings]=useState<Earning[]>([]); const [deletingOrderId,setDeletingOrderId]=useState<string|null>(null);
 const [error,setError]=useState(''); const [newShop,setNewShop]=useState(''); const [loading,setLoading]=useState(false);
 const [selected,setSelected]=useState<Order|null>(null); const [savingSettings,setSavingSettings]=useState(false);
 const [rates,setRates]=useState({bw_single_price:'3',color_single_price:'5',bw_double_price:'3',color_double_price:'5',upi_id:''});
 const [bulkMinPages,setBulkMinPages]=useState<string>(()=>localStorage.getItem('printqr-bulk-min-pages')||'20');
 const [bulkPerPageOff,setBulkPerPageOff]=useState<string>(()=>localStorage.getItem('printqr-bulk-per-page-off')||'0.5');
 const [earnedResetSince,setEarnedResetSince]=useState<string>(()=>localStorage.getItem('printqr-earned-reset-since')||'');
 const [confirmResetEarned,setConfirmResetEarned]=useState(false);
 const [voices,setVoices]=useState<SpeechSynthesisVoice[]>([]);
 const [selectedVoice,setSelectedVoice]=useState<string>(()=>localStorage.getItem('printqr-voice')||'');
 const [compressPreset,setCompressPreset]=useState<CompressPreset>('balanced');
 const [compressingItemId,setCompressingItemId]=useState<string|null>(null);
 const [mergeSelection,setMergeSelection]=useState<Record<string,string[]>>({});
 const [mergeLayout,setMergeLayout]=useState<MergeLayout>('id-vertical');
 const [sheetEditorMap,setSheetEditorMap]=useState<Record<string,SheetEditorOptions>>({});
 const [mergingOrderId,setMergingOrderId]=useState<string|null>(null);
 const [bulkDiscountMap,setBulkDiscountMap]=useState<Record<string,string>>({});
 const knownOrderIdsRef=useRef<Set<string>>(new Set());
 const hasLoadedOrdersRef=useRef(false);

 useEffect(()=>{if(!configured)return;supabase.auth.getSession().then(({data})=>setSession(data.session));const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>setSession(s));return()=>subscription.unsubscribe();},[]);
 useEffect(()=>{if(!session)return;loadShop();},[session]);
 useEffect(()=>{if(!shop)return;const channel=supabase.channel(`shop-orders-${shop.id}`).on('postgres_changes',{event:'*',schema:'public',table:'orders',filter:`shop_id=eq.${shop.id}`},()=>{void loadOrders(shop.id);void loadEarnings(shop.id);}).subscribe();return()=>{supabase.removeChannel(channel);};},[shop?.id]);

 useEffect(()=>{
  if(!('speechSynthesis' in window))return;
  const updateVoices=()=>setVoices(window.speechSynthesis.getVoices());
  updateVoices();
  window.speechSynthesis.onvoiceschanged=updateVoices;
  return()=>{window.speechSynthesis.onvoiceschanged=null;};
 },[]);

 useEffect(()=>{
  localStorage.setItem('printqr-voice',selectedVoice);
 },[selectedVoice]);

 async function loadShop(){
  const {data,error}=await supabase.from('shop_members').select('shop:shops(id,name,slug,bw_price,color_price,bw_single_price,color_single_price,bw_double_price,color_double_price,upi_id)').eq('user_id',session.user.id).limit(1).maybeSingle();
  if(error){setError(error.message);return;}
  if(data?.shop){
   const s=data.shop as unknown as Shop;
   setShop(s);
   setRates({bw_single_price:String(s.bw_single_price??s.bw_price??3),color_single_price:String(s.color_single_price??s.color_price??5),bw_double_price:String(s.bw_double_price??s.bw_price??3),color_double_price:String(s.color_double_price??s.color_price??5),upi_id:s.upi_id||''});
   await Promise.all([loadOrders(s.id),loadEarnings(s.id)]);
  }
 }

 async function loadOrders(shopId:string){
  setLoading(true);setError('');
  let all:Order[]=[];let from=0;const pageSize=1000;
  while(true){
   const {data,error}=await supabase.from('orders').select('*,items:order_items(*)').eq('shop_id',shopId).order('created_at',{ascending:false}).range(from,from+pageSize-1);
   if(error){setError(error.message);break;}
   const batch=(data||[]) as Order[];
   all=all.concat(batch);
   if(batch.length<pageSize)break;
   from+=pageSize;
  }
  const incomingNew=all.filter(o=>!knownOrderIdsRef.current.has(o.id)&&o.status==='new');
  knownOrderIdsRef.current=new Set(all.map(o=>o.id));
  if(hasLoadedOrdersRef.current && incomingNew.length>0){
   const latest=incomingNew[0];
   const info=parseCustomerDisplay(latest.customer_name);
   speakUrgentAlert(`Annaa urgent! Kotha print order vachindhi from ${info.displayName}.`,selectedVoice);
  }
  hasLoadedOrdersRef.current=true;
  setOrders(all);setLoading(false);
 }

 async function loadEarnings(shopId:string){
  let all:Earning[]=[];let from=0;const pageSize=1000;
  while(true){
   const {data,error}=await supabase.from('shop_earnings').select('amount,paid_at').eq('shop_id',shopId).order('paid_at',{ascending:false}).range(from,from+pageSize-1);
   if(error){setError(error.message);return;}
   const batch=(data||[]) as Earning[];
   all=all.concat(batch);
   if(batch.length<pageSize)break;
   from+=pageSize;
  }
  setEarnings(all);
 }

 async function login(e:React.FormEvent){e.preventDefault();setError('');const {error}=await supabase.auth.signInWithPassword({email,password});if(error)setError(error.message);}

 async function signInWithGoogle(){
  setError('');
  const {error}=await supabase.auth.signInWithOAuth({
   provider:'google',
   options:{redirectTo:`${window.location.origin}/admin`},
  });
  if(error)setError(error.message);
 }

 async function forgotPassword(){
  setError('');
  if(!email){setError('Please enter your email address first.');return;}
  const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:'https://printqr-multishop.netlify.app/reset-password'});
  if(error)setError(error.message);else alert('Password reset email sent. Please check your inbox.');
 }

 async function createShop(e:React.FormEvent){
  e.preventDefault();setError('');
  const slug=newShop.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
  const {error}=await supabase.rpc('create_shop_for_current_user',{shop_name:newShop.trim(),shop_slug:slug});
  if(error){setError(error.message);return;}
  await loadShop();
 }

 async function saveSettings(e:React.FormEvent){
  e.preventDefault();if(!shop)return;
  setSavingSettings(true);setError('');
  const payload={bw_single_price:Number(rates.bw_single_price),color_single_price:Number(rates.color_single_price),bw_double_price:Number(rates.bw_double_price),color_double_price:Number(rates.color_double_price),bw_price:Number(rates.bw_single_price),color_price:Number(rates.color_single_price),upi_id:rates.upi_id.trim()||null};
  if(Object.values(payload).some(v=>typeof v==='number'&&(!Number.isFinite(v)||v<0))){setError('Rates must be valid non-negative amounts.');setSavingSettings(false);return;}
  localStorage.setItem('printqr-bulk-min-pages',String(Math.max(1,Number(bulkMinPages)||20)));
  localStorage.setItem('printqr-bulk-per-page-off',String(Math.max(0,Number(bulkPerPageOff)||0)));
  const {error}=await supabase.from('shops').update(payload).eq('id',shop.id);
  if(error)setError(error.message);
  else{setShop({...shop,...payload});setError('Shop settings & bulk discount rules saved.');}
  setSavingSettings(false);
 }

 function resetEarnedCounter(){
  const nowIso=new Date().toISOString();
  setEarnedResetSince(nowIso);
  localStorage.setItem('printqr-earned-reset-since',nowIso);
  setConfirmResetEarned(false);
  setError('Earned amount counter reset to ₹0 from this point onward.');
 }

 function restoreAllEarnedHistory(){
  setEarnedResetSince('');
  localStorage.removeItem('printqr-earned-reset-since');
  setConfirmResetEarned(false);
 }

 async function status(id:string,nextStatus:string){
  const {error}=await supabase.from('orders').update({status:nextStatus}).eq('id',id);
  if(error)setError(error.message);else if(shop)await loadOrders(shop.id);
 }

 async function markPaid(order:Order){
  const {error}=await supabase.from('orders').update({payment_status:'paid',paid_at:new Date().toISOString()}).eq('id',order.id);
  if(error)setError(error.message);else if(shop)await Promise.all([loadOrders(shop.id),loadEarnings(shop.id)]);
 }

 async function deleteOrder(order:Order){
  if(!shop)return;
  const info=parseCustomerDisplay(order.customer_name);
  const confirmed=window.confirm(`Permanently delete order ${order.order_number} (${info.displayName})? This removes the customer details and every uploaded file from Supabase Storage. Any payment already received stays in anonymous shop earnings. This cannot be undone.`);
  if(!confirmed)return;
  setDeletingOrderId(order.id);setError('');
  try{
   const paths=(order.items||[]).map(item=>item.file_path).filter(Boolean);
   if(paths.length){
    const {error:storageError}=await supabase.storage.from('print-files').remove(paths);
    if(storageError){setError(`Files could not be deleted from Supabase Storage. The order was kept. ${storageError.message}`);return;}
   }
   const {error:deleteError}=await supabase.from('orders').delete().eq('id',order.id).eq('shop_id',shop.id);
   if(deleteError){setError(`The files were removed, but the order record could not be deleted. Please retry or contact support. ${deleteError.message}`);return;}
   setOrders(current=>current.filter(item=>item.id!==order.id));
   if(selected?.id===order.id)setSelected(null);
   setError('Order, customer details and uploaded files deleted. Anonymous paid earnings were preserved.');
  }finally{setDeletingOrderId(null);}
 }

 async function saveOrderItems(order:Order){
  if(!shop)return;
  setError('');
  let newTotal=0;
  for(const item of order.items||[]){
   const side=item.sides==='double'?'double':'single';
   const kind=item.print_type==='color'?'color':'bw';
   const defaultUnit=kind==='bw'?(side==='double'?shop.bw_double_price:shop.bw_single_price):(side==='double'?shop.color_double_price:shop.color_single_price);
   const unit=Number.isFinite(Number(item.unit_price)) && Number(item.unit_price)>=0 ? Number(item.unit_price) : defaultUnit;
   const sheets=side==='double'?Math.ceil(item.pages/2):item.pages;
   const line=Number((unit*sheets*item.copies).toFixed(2));
   newTotal+=line;
   const {error}=await supabase.from('order_items').update({print_type:kind,sides:side,copies:item.copies,unit_price:unit,line_total:line}).eq('id',item.id);
   if(error){setError(error.message);return;}
  }
  const totalPagesInOrder=(order.items||[]).reduce((sum,it)=>sum+(it.pages||1)*(it.copies||1),0);
  const minPagesRule=Math.max(1,Number(bulkMinPages)||20);
  const offPerPageRule=Math.max(0,Number(bulkPerPageOff)||0);
  const autoBulk=totalPagesInOrder>=minPagesRule?Number((totalPagesInOrder*offPerPageRule).toFixed(2)):0;
  const manualDisc=bulkDiscountMap[order.id]!==undefined && bulkDiscountMap[order.id]!==''
    ? Math.max(0,Number(bulkDiscountMap[order.id])||0)
    : autoBulk;
  const finalTotal=Math.max(0,Number((newTotal-manualDisc).toFixed(2)));
  const {error}=await supabase.from('orders').update({total:finalTotal}).eq('id',order.id);
  if(error)setError(error.message);
  else{setSelected(null);await loadOrders(shop.id);}
 }

 function getOrderSheetOpts(orderId:string): SheetEditorOptions {
  return sheetEditorMap[orderId] || DEFAULT_SHEET_EDITOR;
 }

 function updateOrderSheetOpts(orderId:string, patch:Partial<SheetEditorOptions>) {
  setSheetEditorMap(prev=>({...prev,[orderId]:{...getOrderSheetOpts(orderId),...patch}}));
 }

 function toggleMergeItem(orderId:string, itemId:string){
  setMergeSelection(prev=>{
   const cur=prev[orderId]||[];
   const next=cur.includes(itemId)?cur.filter(id=>id!==itemId):[...cur,itemId];
   return {...prev,[orderId]:next};
  });
 }

 async function openCombinedPrintSheet(order:Order){
  setError('');
  const allItems=order.items||[];
  const chosenIds=mergeSelection[order.id]||[];
  const rawList=chosenIds.length>0 ? allItems.filter(it=>chosenIds.includes(it.id)) : allItems;
  if(rawList.length<2){
   setError('Select at least 2 files in this order to combine onto a print sheet.');
   return;
  }
  const opts=getOrderSheetOpts(order.id);
  const itemsToMerge=opts.swapOrder && rawList.length===2 ? [rawList[1],rawList[0]] : rawList;
  setMergingOrderId(order.id);
  try{
   const { PDFDocument, degrees } = await import('pdf-lib');
   const outPdf = await PDFDocument.create();
   const [pw, ph] = A4_PORTRAIT;

   const loaded: { item: OrderItem; bytes: Uint8Array; isPdfDoc: boolean }[] = [];
   for(const item of itemsToMerge){
    const {data,error}=await supabase.storage.from('print-files').createSignedUrl(item.file_path,120);
    if(error)throw error;
    const resp=await fetch(data.signedUrl);
    const buf=new Uint8Array(await resp.arrayBuffer());
    const looksPdf = isPdf({ name: item.file_name }) || (buf.length>=4 && buf[0]===0x25 && buf[1]===0x50 && buf[2]===0x44 && buf[3]===0x46);
    loaded.push({ item, bytes: buf, isPdfDoc: looksPdf });
   }

   const applyFit = (boxW:number, boxH:number, contentW:number, contentH:number) => {
    const scale = opts.fitMode==='cover'
      ? Math.max(boxW/contentW, boxH/contentH)
      : Math.min(boxW/contentW, boxH/contentH);
    const w = contentW*scale;
    const h = contentH*scale;
    return { w, h };
   };

   if(mergeLayout==='merge-pages'){
    for(const entry of loaded){
     if(entry.isPdfDoc){
      const src=await PDFDocument.load(entry.bytes);
      const copied=await outPdf.copyPages(src,src.getPageIndices());
      copied.forEach(p=>{
       if(opts.rotationDeg)p.setRotation(degrees(opts.rotationDeg));
       outPdf.addPage(p);
      });
     }else{
      const jpgBytes=await imageAsJpeg(new Blob([new Uint8Array(entry.bytes)]),entry.item.print_type==='bw'||opts.forceBw,0.94,undefined,{brightness:opts.brightness,contrast:opts.contrast});
      const jpg=await outPdf.embedJpg(jpgBytes);
      const page=outPdf.addPage([pw,ph]);
      const margin=24;
      const {w,h}=applyFit(pw-margin*2,ph-margin*2,jpg.width,jpg.height);
      page.drawImage(jpg,{x:(pw-w)/2,y:(ph-h)/2,width:w,height:h,rotate:degrees(opts.rotationDeg)});
     }
    }
   }else{
    const slotsPerSheet = 2;
    const margin = 28;
    const gap = 20;
    for(let i=0;i<loaded.length;i+=slotsPerSheet){
     const page=outPdf.addPage([pw,ph]);
     const pair=loaded.slice(i,i+slotsPerSheet);
     for(let slot=0;slot<pair.length;slot++){
      const entry=pair[slot];
      const boxW = mergeLayout==='id-vertical' ? pw - margin*2 : (pw - margin*2 - gap)/2;
      const boxH = mergeLayout==='id-vertical' ? (ph - margin*2 - gap)/2 : ph - margin*2;
      const boxX = mergeLayout==='id-vertical' ? margin : margin + slot*(boxW+gap);
      const boxY = mergeLayout==='id-vertical' ? (slot===0 ? ph - margin - boxH : margin) : margin;

      if(entry.isPdfDoc){
       const src=await PDFDocument.load(entry.bytes);
       const [embeddedPage]=await outPdf.embedPages([src.getPages()[0]]);
       const {w,h}=applyFit(boxW,boxH,embeddedPage.width,embeddedPage.height);
       page.drawPage(embeddedPage,{x:boxX+(boxW-w)/2,y:boxY+(boxH-h)/2,width:w,height:h});
      }else{
       const jpgBytes=await imageAsJpeg(new Blob([new Uint8Array(entry.bytes)]),entry.item.print_type==='bw'||opts.forceBw,0.94,undefined,{brightness:opts.brightness,contrast:opts.contrast});
       const jpg=await outPdf.embedJpg(jpgBytes);
       const {w,h}=applyFit(boxW,boxH,jpg.width,jpg.height);
       page.drawImage(jpg,{x:boxX+(boxW-w)/2,y:boxY+(boxH-h)/2,width:w,height:h});
      }
     }
    }
   }

   const mergedBytes=await outPdf.save();
   const blobUrl=URL.createObjectURL(pdfBytesToBlob(mergedBytes));
   const w=window.open(blobUrl,'_blank');
   if(!w)setError('Please allow pop-ups in your browser to open the combined print sheet.');
  }catch(err:any){
   setError(err.message||'Could not combine selected files.');
  }finally{
   setMergingOrderId(null);
  }
 }

 async function printFile(item:OrderItem){
  const {data,error}=await supabase.storage.from('print-files').createSignedUrl(item.file_path,120);
  if(error){setError(error.message);return;}
  const w=window.open(data.signedUrl,'_blank');
  if(!w)setError('Please allow pop-ups to open the print document.');
 }

 async function downloadFile(item:OrderItem){
  setError('');
  const {data,error}=await supabase.storage.from('print-files').createSignedUrl(item.file_path,120);
  if(error){setError(error.message);return;}
  const resp=await fetch(data.signedUrl);
  const blob=await resp.blob();
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;
  a.download=item.file_name;
  a.click();
  URL.revokeObjectURL(url);
 }

 async function compressAndDownload(item:OrderItem){
  setError('');
  if(!isImage({ name: item.file_name, type: '' })){
   setError('Built-in file compression currently supports image files (JPG, PNG, WEBP). For PDFs, use Open / Download and compress in your PDF tool if needed.');
   return;
  }
  setCompressingItemId(item.id);
  try{
   const {data,error}=await supabase.storage.from('print-files').createSignedUrl(item.file_path,120);
   if(error)throw error;
   const resp=await fetch(data.signedUrl);
   const rawBlob=await resp.blob();
   const sourceFile=new File([rawBlob],item.file_name,{type:rawBlob.type||'image/jpeg'});
   const {blob:compressedBlob,fileName}=await compressImageBlob(sourceFile,compressPreset);
   const url=URL.createObjectURL(compressedBlob);
   const a=document.createElement('a');
   a.href=url;
   a.download=fileName;
   a.click();
   URL.revokeObjectURL(url);
   const kb=Math.max(1,Math.round(compressedBlob.size/1024));
   setError(`Downloaded ${fileName} (~${kb} KB).`);
  }catch(err:any){
   setError(err.message||'Could not compress file.');
  }finally{
   setCompressingItemId(null);
  }
 }

 function messageCustomerWhatsApp(order:Order){
  const info=parseCustomerDisplay(order.customer_name);
  const phoneDigits=formatWhatsAppPhone(order.customer_phone);
  const text=`Hello ${info.displayName}, your request ${order.order_number} at ${shop?.name||'our shop'} is ready / being processed. Total: ${money(order.total)}.`;
  const url=phoneDigits
    ? `https://api.whatsapp.com/send?phone=${phoneDigits}&text=${encodeURIComponent(text)}`
    : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
  window.open(url,'_blank','noopener,noreferrer');
 }

 if(!configured)return <main className="narrow"><SetupNotice/><div className="panel"><h2>Admin dashboard</h2><p>After connecting Supabase, shop owners can sign in here.</p></div></main>;

 if(!session)return <main className="narrow"><form className="panel form" onSubmit={login}><div className="eyebrow">SHOP OWNER ACCESS</div><h1>Admin login</h1><p className="muted">Sign in with your shop owner account.</p><div className="field"><label>Email</label><input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></div><div className="field"><label>Password</label><input type="password" required value={password} onChange={e=>setPassword(e.target.value)}/></div>{error&&<p className="message">{error}</p>}<button className="btn primary full">Sign in</button><button type="button" className="btn secondary full" onClick={signInWithGoogle}>Continue with Google</button><button type="button" className="btn full" onClick={forgotPassword}>Forgot password?</button><p className="muted tiny">New shop owners: create an account or sign in with Google, then set up your shop.</p></form></main>;

 if(!shop)return <main className="narrow"><form className="panel form" onSubmit={createShop}><div className="eyebrow">GET STARTED</div><h1>Create your shop</h1><p className="muted">Your shop gets its own customer link and QR code.</p><div className="field"><label>Shop name</label><input required value={newShop} onChange={e=>setNewShop(e.target.value)} placeholder="e.g. Sri Lakshmi Xerox"/></div>{error&&<p className="message">{error}</p>}<button className="btn primary full">Create shop <Plus size={16}/></button><button type="button" className="btn secondary full" onClick={()=>supabase.auth.signOut()}>Sign out</button></form></main>;

 const today=new Date();
 const resetCutoffMs=earnedResetSince?new Date(earnedResetSince).getTime():0;
 const activeEarnings=resetCutoffMs>0
  ? earnings.filter(e=>new Date(e.paid_at).getTime()>=resetCutoffMs)
  : earnings;
 const todayEarnings=activeEarnings.filter(e=>new Date(e.paid_at).toDateString()===today.toDateString()).reduce((sum,e)=>sum+Number(e.amount),0);
 const monthEarnings=activeEarnings.filter(e=>{const d=new Date(e.paid_at);return d.getMonth()===today.getMonth()&&d.getFullYear()===today.getFullYear();}).reduce((sum,e)=>sum+Number(e.amount),0);
 const allEarnings=activeEarnings.reduce((sum,e)=>sum+Number(e.amount),0);
 const url=`${window.location.origin}/s/${shop.slug}`;

 return <main className="dashboard">
  <div className="dashhead"><div><div className="eyebrow">SHOP DASHBOARD</div><h1>{shop.name}</h1><p className="muted">Manage incoming print orders and service documents.</p></div><div style={{display:'flex',gap:'8px',flexWrap:'wrap',alignItems:'center'}}><button type="button" className="btn secondary" onClick={()=>speakUrgentAlert('Annaa urgent! Kotha print order vachindhi.',selectedVoice)}><Volume2 size={16}/> Test alert</button><button className="btn secondary" onClick={()=>supabase.auth.signOut()}><LogOut size={16}/> Sign out</button></div></div>
  <div className="dashgrid">
   <section className="panel qrpanel"><h3><QrCode size={18}/> Your shop QR code</h3><div className="qr"><QRCodeSVG value={url} size={180} level="H" includeMargin/></div><p className="tiny muted">Print this QR and display it at your shop.</p><a href={url} target="_blank" rel="noreferrer" className="link">Open customer page <ExternalLink size={14}/></a><button className="btn secondary full" onClick={()=>{const svg=document.querySelector('.qr svg') as SVGElement|null;if(!svg)return;const blob=new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`${shop.slug}-qr.svg`;a.click();URL.revokeObjectURL(a.href);}}>Download QR code</button></section>
   <section className="panel metrics">
    <div><span>Total orders</span><b>{orders.length}</b></div>
    <div><span>New orders</span><b>{orders.filter(o=>o.status==='new').length}</b></div>
    <div><span>Today's earnings</span><b>{money(todayEarnings)}</b></div>
    <div><span>This month's earnings</span><b>{money(monthEarnings)}</b></div>
    <div><span>Earned since reset</span><b>{money(allEarnings)}</b></div>
    <div><span>Awaiting payment</span><b>{orders.filter(o=>o.payment_status!=='paid'&&o.status!=='cancelled').length}</b></div>
    <div style={{gridColumn:'1 / -1',display:'flex',alignItems:'center',justifyContent:'space-between',gap:'8px',flexWrap:'wrap',paddingTop:'6px'}}>
     <small className="muted tiny">{earnedResetSince?`Counter reset on ${new Date(earnedResetSince).toLocaleString()}`:'Showing all recorded earnings'}</small>
     {!confirmResetEarned?(
      <div style={{display:'flex',gap:'6px',flexWrap:'wrap'}}>
       <button type="button" className="btn secondary smallbtn" onClick={()=>setConfirmResetEarned(true)}>Reset earned amount</button>
       {earnedResetSince&&<button type="button" className="btn secondary smallbtn" onClick={restoreAllEarnedHistory}>Show full history</button>}
      </div>
     ):(
      <div style={{display:'flex',gap:'6px',flexWrap:'wrap'}}>
       <button type="button" className="btn danger smallbtn" onClick={resetEarnedCounter}>Confirm reset to ₹0</button>
       <button type="button" className="btn secondary smallbtn" onClick={()=>setConfirmResetEarned(false)}>Cancel</button>
      </div>
     )}
    </div>
   </section>
  </div>

  <form className="panel form settings-panel" onSubmit={saveSettings}>
   <div><div className="eyebrow">SHOP SETTINGS</div><h2>Printing rates, bulk page threshold, UPI & alert voice</h2><p className="muted tiny">All rates are charged per physical A4 sheet. Double-side means front and back of one sheet.</p></div>
   <div className="rate-grid">
    <label>B&W single-side (₹)<input type="number" min="0" step="0.01" value={rates.bw_single_price} onChange={e=>setRates(v=>({...v,bw_single_price:e.target.value}))}/></label>
    <label>Colour single-side (₹)<input type="number" min="0" step="0.01" value={rates.color_single_price} onChange={e=>setRates(v=>({...v,color_single_price:e.target.value}))}/></label>
    <label>B&W double-side (₹)<input type="number" min="0" step="0.01" value={rates.bw_double_price} onChange={e=>setRates(v=>({...v,bw_double_price:e.target.value}))}/></label>
    <label>Colour double-side (₹)<input type="number" min="0" step="0.01" value={rates.color_double_price} onChange={e=>setRates(v=>({...v,color_double_price:e.target.value}))}/></label>
   </div>
   <div className="rate-grid">
    <label>Min pages for bulk discount<input type="number" min="1" step="1" value={bulkMinPages} onChange={e=>setBulkMinPages(e.target.value)}/></label>
    <label>Bulk discount per page (₹ off)<input type="number" min="0" step="0.1" value={bulkPerPageOff} onChange={e=>setBulkPerPageOff(e.target.value)}/></label>
   </div>
   <div className="field"><label>Shop UPI ID</label><input value={rates.upi_id} onChange={e=>setRates(v=>({...v,upi_id:e.target.value}))} placeholder="yourshop@upi"/></div>
   <div className="field"><label>Order alert voice</label><select value={selectedVoice} onChange={e=>setSelectedVoice(e.target.value)}><option value="">Auto (best Telugu / Indian English voice)</option>{voices.map(v=><option key={`${v.name}-${v.lang}`} value={v.name}>{v.name} ({v.lang})</option>)}</select></div>
   <button className="btn primary" disabled={savingSettings}>{savingSettings?'Saving…':'Save shop settings'}</button>
  </form>

  <div className="ordershead">
   <h2>Orders & service files</h2>
   <div style={{display:'flex',gap:'8px',alignItems:'center',flexWrap:'wrap'}}>
    <label className="tiny muted" style={{display:'flex',alignItems:'center',gap:'6px'}}>
     Image compress:
     <select value={compressPreset} onChange={e=>setCompressPreset(e.target.value as CompressPreset)}>
      <option value="balanced">Balanced (1800px · 78%)</option>
      <option value="compact">Compact (1400px · 58%)</option>
      <option value="small">Small / Portal (1080px · 42%)</option>
     </select>
    </label>
    <button className="btn secondary" onClick={()=>Promise.all([loadOrders(shop.id),loadEarnings(shop.id)])}><RefreshCw size={15}/> Refresh</button>
   </div>
  </div>
  {error&&<p className="message">{error}</p>}
  {loading?<p className="muted">Loading orders…</p>:orders.length===0?<div className="panel empty"><Clock3 size={28}/><h3>No orders yet</h3><p>Orders and service files sent through your QR code will appear here.</p></div>:<div className="orderlist">
   {orders.map(o=>{
    const info=parseCustomerDisplay(o.customer_name);
    const orderItems=o.items||[];
    const checkedIds=mergeSelection[o.id]||[];
    const sheetOpts=getOrderSheetOpts(o.id);
    const orderPagesCount=orderItems.reduce((sum,it)=>sum+(it.pages||1)*(it.copies||1),0);
    const minPagesRule=Math.max(1,Number(bulkMinPages)||20);
    const offPerPageRule=Math.max(0,Number(bulkPerPageOff)||0);
    const meetsBulkThreshold=!info.isService && orderPagesCount>=minPagesRule && offPerPageRule>0;
    const suggestedBulkDiscount=meetsBulkThreshold?Number((orderPagesCount*offPerPageRule).toFixed(2)):0;

    return <article className="panel order" key={o.id}>
     <div className="orderinfo">
      <div>
       <b>{o.order_number}</b>
       <span className={`status ${o.status}`}>{o.status}</span>
       {info.isService&&<span className="status">{info.serviceLabel}</span>}
       {!info.isService&&<span className="status">{o.payment_status==='paid'?'paid':'payment pending'}</span>}
       {meetsBulkThreshold&&<span className="status">Bulk eligible ({orderPagesCount}p · save {money(suggestedBulkDiscount)})</span>}
      </div>
      <p>{info.displayName}{o.customer_phone?` · ${o.customer_phone}`:''}{info.serviceNote?` · Note: ${info.serviceNote}`:''}</p>
      <small>{new Date(o.created_at).toLocaleString()} · {info.isService?'Service documents':(o.payment_method==='upi'?'UPI':'Pay at counter')}</small>
     </div>
     <div className="orderamount"><b>{info.isService?'Service':money(o.total)}</b><button className="btn secondary smallbtn" onClick={()=>setSelected(selected?.id===o.id?null:o)}>Details / files</button></div>
     {selected?.id===o.id&&<div className="orderdetails">
      {orderItems.length>=2&&<div className="grid-tools" style={{marginTop:0}}>
       <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'8px',flexWrap:'wrap'}}>
        <b><Layers size={14} style={{verticalAlign:'text-bottom',marginRight:'5px'}}/>Print sheet editor (combine without downloading)</b>
        <span className="tiny muted">{checkedIds.length>0?`${checkedIds.length} selected`:'All files in order'}</span>
       </div>
       <div style={{display:'flex',gap:'8px',flexWrap:'wrap',alignItems:'center'}}>
        <select value={mergeLayout} onChange={e=>setMergeLayout(e.target.value as MergeLayout)} style={{height:'34px',borderRadius:'8px',padding:'0 8px',border:'1px solid #d9deea',fontSize:'11px'}}>
         <option value="id-vertical">2-in-1 A4 Vertical (Top & Bottom ID)</option>
         <option value="id-horizontal">2-in-1 A4 Side-by-Side</option>
         <option value="merge-pages">Merge all into 1 multi-page PDF</option>
        </select>
        <button type="button" className="btn secondary smallbtn" onClick={()=>updateOrderSheetOpts(o.id,{swapOrder:!sheetOpts.swapOrder})}><ArrowLeftRight size={13}/> {sheetOpts.swapOrder?'Swapped':'Swap order'}</button>
        <button type="button" className="btn secondary smallbtn" onClick={()=>updateOrderSheetOpts(o.id,{rotationDeg:((sheetOpts.rotationDeg+90)%360) as SheetEditorOptions['rotationDeg']})}><RotateCw size={13}/> Rotate ({sheetOpts.rotationDeg}°)</button>
        <button type="button" className="btn secondary smallbtn" onClick={()=>updateOrderSheetOpts(o.id,{fitMode:sheetOpts.fitMode==='contain'?'cover':'contain'})}>{sheetOpts.fitMode==='contain'?'Fit all':'Fill box'}</button>
        <button type="button" className="btn secondary smallbtn" onClick={()=>updateOrderSheetOpts(o.id,{forceBw:!sheetOpts.forceBw})}>{sheetOpts.forceBw?'B&W cleanup: ON':'B&W cleanup: OFF'}</button>
        <button type="button" className="btn primary smallbtn" disabled={mergingOrderId===o.id} onClick={()=>openCombinedPrintSheet(o)}>
         <Printer size={14}/> {mergingOrderId===o.id?'Combining…':'Open combined print sheet'}
        </button>
       </div>
       <div style={{display:'flex',gap:'14px',flexWrap:'wrap',marginTop:'8px',fontSize:'11px'}}>
        <label style={{display:'flex',alignItems:'center',gap:'6px'}}><Sliders size={13}/> Brightness {sheetOpts.brightness}% <input type="range" min={75} max={135} value={sheetOpts.brightness} onChange={e=>updateOrderSheetOpts(o.id,{brightness:Number(e.target.value)})}/></label>
        <label style={{display:'flex',alignItems:'center',gap:'6px'}}>Contrast {sheetOpts.contrast}% <input type="range" min={80} max={150} value={sheetOpts.contrast} onChange={e=>updateOrderSheetOpts(o.id,{contrast:Number(e.target.value)})}/></label>
       </div>
      </div>}

      {orderItems.map((item,index)=><div className="admin-item" key={item.id}>
       <div className="itemrow">
        <div style={{display:'flex',alignItems:'center',gap:'8px'}}>
         {orderItems.length>=2&&<input type="checkbox" aria-label={`Select ${item.file_name} to combine`} checked={checkedIds.includes(item.id)} onChange={()=>toggleMergeItem(o.id,item.id)}/>}
         <div><FileText size={16}/><span>{item.file_name}</span><small>{item.pages} page(s) · {item.sides==='double'?'Double-side':'Single-side'} · {money(item.unit_price)}/sheet</small></div>
        </div>
        <div style={{display:'flex',gap:'6px',flexWrap:'wrap'}}>
         <button type="button" className="btn primary smallbtn" onClick={()=>printFile(item)}>Open <Printer size={14}/></button>
         <button type="button" className="btn secondary smallbtn" onClick={()=>downloadFile(item)}><Download size={14}/> Download</button>
         {isImage({ name: item.file_name, type: '' })&&<button type="button" className="btn secondary smallbtn" disabled={compressingItemId===item.id} onClick={()=>compressAndDownload(item)}><Minimize2 size={14}/>{compressingItemId===item.id?'Compressing…':'Compress & save'}</button>}
        </div>
       </div>
       {!info.isService&&<div className="admin-edit-grid">
        <label>Colour mode<select value={item.print_type} onChange={e=>setOrders(old=>old.map(x=>x.id===o.id?{...x,items:(x.items||[]).map((it,i)=>i===index?{...it,print_type:e.target.value}:it)}:x))}><option value="bw">B&W</option><option value="color">Colour</option></select></label>
        <label>Sides<select value={item.sides||'single'} onChange={e=>setOrders(old=>old.map(x=>x.id===o.id?{...x,items:(x.items||[]).map((it,i)=>i===index?{...it,sides:e.target.value}:it)}:x))}><option value="single">Single-side</option><option value="double">Double-side</option></select></label>
        <label>Copies<input type="number" min="1" max="100" value={item.copies} onChange={e=>setOrders(old=>old.map(x=>x.id===o.id?{...x,items:(x.items||[]).map((it,i)=>i===index?{...it,copies:Math.max(1,Math.min(100,Number(e.target.value)||1))}:it)}:x))}/></label>
        <label>Rate / sheet (₹ · A3/Legal/Bulk)<input type="number" min="0" step="0.5" value={item.unit_price} onChange={e=>setOrders(old=>old.map(x=>x.id===o.id?{...x,items:(x.items||[]).map((it,i)=>i===index?{...it,unit_price:Math.max(0,Number(e.target.value)||0)}:it)}:x))}/></label>
        <label>Paper preset
         <select
          value=""
          onChange={e=>{
           const mult=Number(e.target.value);
           if(!mult)return;
           const base=item.print_type==='bw'?(item.sides==='double'?shop.bw_double_price:shop.bw_single_price):(item.sides==='double'?shop.color_double_price:shop.color_single_price);
           const updatedRate=Number((base*mult).toFixed(2));
           setOrders(old=>old.map(x=>x.id===o.id?{...x,items:(x.items||[]).map((it,i)=>i===index?{...it,unit_price:updatedRate}:it)}:x));
          }}
         >
          <option value="">Set paper size…</option>
          <option value="1">A4 Standard (1×)</option>
          <option value="1.5">Legal Paper (1.5×)</option>
          <option value="2">A3 Big Paper (2×)</option>
         </select>
        </label>
       </div>}
      </div>)}

      {!info.isService&&<div style={{display:'flex',gap:'10px',flexWrap:'wrap',alignItems:'end'}}>
       <label style={{display:'grid',gap:'4px',fontSize:'11px',fontWeight:700,color:'#475467'}}>
        Bulk discount (₹ off{meetsBulkThreshold?` · auto ${money(suggestedBulkDiscount)}`:''})
        <input
         type="number"
         min="0"
         step="1"
         placeholder={meetsBulkThreshold?String(suggestedBulkDiscount):'0'}
         value={bulkDiscountMap[o.id] ?? (meetsBulkThreshold?String(suggestedBulkDiscount):'')}
         onChange={e=>setBulkDiscountMap(prev=>({...prev,[o.id]:e.target.value}))}
         style={{height:'36px',width:'160px',border:'1px solid #d9deea',borderRadius:'8px',padding:'0 10px'}}
        />
       </label>
       <button className="btn primary smallbtn" onClick={()=>saveOrderItems(orders.find(x=>x.id===o.id)||o)}>Save rates / bulk discount & recalculate total</button>
      </div>}

      <div className="statusactions">
       <button className="btn secondary smallbtn" onClick={()=>status(o.id,'processing')}>Mark processing</button>
       {!info.isService&&o.payment_status!=='paid'&&<button className="btn secondary smallbtn" onClick={()=>markPaid(o)}>Verify payment & mark paid</button>}
       <button className="btn primary smallbtn" onClick={()=>status(o.id,'completed')}>Complete <Check size={14}/></button>
       <button type="button" className="btn secondary smallbtn" onClick={()=>messageCustomerWhatsApp(o)}><MessageCircle size={14}/> WhatsApp customer</button>
       <button className="btn danger smallbtn" onClick={()=>status(o.id,'cancelled')}>Cancel</button>
       <button className="btn danger smallbtn" disabled={deletingOrderId===o.id} onClick={()=>deleteOrder(o)}><Trash2 size={14}/>{deletingOrderId===o.id?'Deleting…':'Delete order & customer data'}</button>
      </div>
     </div>}
    </article>;
   })}
  </div>}
  <div style={{ height: '80px' }} />
  <OwnerStickyAd />
 </main>;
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
      const hash = new URLSearchParams(
        window.location.hash.replace(/^#/, '')
      );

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

    const { error } = await supabase.auth.updateUser({
      password,
    });

    if (error) {
      setError(error.message);
    } else {
      setSuccess(true);
    }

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
          <button
            className="btn primary full"
            onClick={() => navigate('/admin')}
          >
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
          <button
            className="btn primary full"
            onClick={() => navigate('/admin')}
          >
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
        <p className="muted">
          Choose a new password for your PrintQR shop owner account.
        </p>

        <div className="field">
          <label>New password</label>
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={e => setPassword(e.target.value)}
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
            onChange={e => setConfirmPassword(e.target.value)}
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
  useEffect(()=>{if('serviceWorker' in navigator && (location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('/sw.js').catch(()=>{});},[]);
  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/s/:slug" element={<ShopPage />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="*" element={<Home />} />
      </Routes>
      <footer>
        PrintQR · Simple online ordering for independent Xerox shops
      </footer>
    </>
  );
}