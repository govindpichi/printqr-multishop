import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { supabase, configured } from './supabase';
import { Printer, QrCode, Upload, FileText, Store, LogOut, Plus, Check, Clock3, RefreshCw, ExternalLink, Trash2, Search, Copy, Share2, Volume2, VolumeX } from 'lucide-react';

type Shop = {id:string;name:string;slug:string;bw_price:number;color_price:number;bw_single_price:number;color_single_price:number;bw_double_price:number;color_double_price:number;upi_id:string|null};
type Order = {id:string;order_number:string;customer_name:string;customer_phone:string|null;status:string;total:number;created_at:string;payment_method:string;payment_status:string;paid_at:string|null;items?:OrderItem[]};
type OrderItem = {id:string;file_name:string;file_path:string;print_type:string;sides:string;pages:number;copies:number;unit_price:number;line_total:number};
type Earning = { amount:number; paid_at:string };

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

function playOrderChime(){
  try{
    const AudioCtx=window.AudioContext||(window as any).webkitAudioContext;
    if(!AudioCtx)return;
    const ctx=new AudioCtx();
    const osc=ctx.createOscillator();
    const gain=ctx.createGain();
    osc.type='sine';
    osc.frequency.setValueAtTime(660,ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880,ctx.currentTime+0.14);
    gain.gain.setValueAtTime(0.12,ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001,ctx.currentTime+0.35);
    osc.connect(gain);gain.connect(ctx.destination);
    osc.start();osc.stop(ctx.currentTime+0.36);
    setTimeout(()=>ctx.close().catch(()=>{}),500);
  }catch{}
}

function speakNewOrder(orderNumber?:string,_customerName?:string){
  playOrderChime();
  try{
    if(!('speechSynthesis' in window))return;
    window.speechSynthesis.cancel();
    const numPart=orderNumber?` ${orderNumber.replace(/-/g,' ')}`:'';
    const utter=new SpeechSynthesisUtterance(`Annaa order vachindhi!${numPart}`);
    utter.rate=1.06;
    utter.pitch=1.18;
    window.speechSynthesis.speak(utter);
  }catch{}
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

type CustomerFile = { id: string; file: File; printType: 'bw' | 'color'; pages: number };
type LayoutGroup = { id: string; fileIds: string[]; columns: number; rows: number; orientation: 'portrait' | 'landscape'; margin: number; gap: number };

const A4_PORTRAIT: [number, number] = [595.28, 841.89];

function pdfBytesToBlob(bytes: Uint8Array): Blob {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Blob([buffer], { type: 'application/pdf' });
}

const isPdf = (f: File) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
const isImage = (f: File) => ['image/jpeg','image/png','image/webp'].includes(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);

async function imageAsJpeg(file: File, grayscale=false): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width; canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser could not prepare this image.');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0); bitmap.close();
  if(grayscale){const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);for(let i=0;i<pixels.data.length;i+=4){const y=0.2126*pixels.data[i]+0.7152*pixels.data[i+1]+0.0722*pixels.data[i+2];pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=y;}ctx.putImageData(pixels,0,0);}
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Could not convert image.')), 'image/jpeg', 0.94));
  return new Uint8Array(await blob.arrayBuffer());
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

async function makeGridPdf(files: CustomerFile[], columns: number, rows: number, orientation: 'portrait'|'landscape', margin=24, gap=10): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const [pw, ph] = orientation === 'portrait' ? A4_PORTRAIT : [A4_PORTRAIT[1], A4_PORTRAIT[0]];
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([pw, ph]);
  const cellW = (pw - margin*2 - gap*(columns-1))/columns;
  const cellH = (ph - margin*2 - gap*(rows-1))/rows;
  for (let i=0; i<files.length; i++) {
    const f = files[i].file;
    if (isPdf(f)) {
      const source = await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption:false });
      if (source.getPageCount() !== 1) throw new Error(`“${f.name}” has ${source.getPageCount()} pages. Multi-page PDFs must stay as individual prints; only single-page PDFs can be placed in a grid.`);
      const [embedded] = await pdf.embedPdf(await f.arrayBuffer());
      const col = i % columns, row = Math.floor(i/columns);
      const x = margin + col*(cellW+gap), y = ph-margin-(row+1)*cellH-row*gap;
      const scale = Math.min(cellW/embedded.width, cellH/embedded.height);
      const w=embedded.width*scale, h=embedded.height*scale;
      page.drawPage(embedded,{x:x+(cellW-w)/2,y:y+(cellH-h)/2,width:w,height:h});
    } else {
      const jpg = await pdf.embedJpg(await imageAsJpeg(f,files[i].printType==='bw'));
      const col = i % columns, row = Math.floor(i/columns);
      const x = margin + col*(cellW+gap), y = ph-margin-(row+1)*cellH-row*gap;
      const scale = Math.min(cellW/jpg.width, cellH/jpg.height);
      const w=jpg.width*scale, h=jpg.height*scale;
      page.drawImage(jpg,{x:x+(cellW-w)/2,y:y+(cellH-h)/2,width:w,height:h});
    }
  }
  return pdf.save();
}

function ShopPage(){
 const {slug=''}=useParams();
 const [shop,setShop]=useState<Shop|null>(null);
 const [entries,setEntries]=useState<CustomerFile[]>([]);
 const [groups,setGroups]=useState<LayoutGroup[]>([]);
 const [selectedIds,setSelectedIds]=useState<string[]>([]);
 const [previewIndex,setPreviewIndex]=useState(0);
 const [duplexSheet,setDuplexSheet]=useState(0);
 const [customCols,setCustomCols]=useState(2);
 const [customRows,setCustomRows]=useState(2);
 const [orientation,setOrientation]=useState<'portrait'|'landscape'>('portrait');
 const [gridMargin,setGridMargin]=useState(24);
 const [gridGap,setGridGap]=useState(10);

 const [copiesText,setCopiesText]=useState('1');
 const copies=Math.max(1,Math.min(100,Number(copiesText)||1));
 const [name,setName]=useState(''); const [phone,setPhone]=useState('');
 const [busy,setBusy]=useState(false); const [message,setMessage]=useState(''); const [orderNo,setOrderNo]=useState('');
 const [placedTotal,setPlacedTotal]=useState(0);
 const [paymentUri,setPaymentUri]=useState('');
 const [sides,setSides]=useState<'single'|'double'|''>('');
 const [paymentMethod,setPaymentMethod]=useState<'upi'|'counter'>('counter');
 const [previewUrl,setPreviewUrl]=useState('');
 const [layoutPreviewUrl,setLayoutPreviewUrl]=useState('');
 const [layoutPreviewTitle,setLayoutPreviewTitle]=useState('');

 useEffect(()=>{if(!configured)return;supabase.from('shops').select('id,name,slug,bw_price,color_price,bw_single_price,color_single_price,bw_double_price,color_double_price,upi_id').eq('slug',slug).eq('active',true).single().then(({data})=>setShop(data as Shop|null));},[slug]);
 useEffect(()=>{const current=entries[previewIndex]; if(!current){setPreviewUrl('');return;} const url=URL.createObjectURL(current.file);setPreviewUrl(url);return()=>URL.revokeObjectURL(url);},[entries,previewIndex]);
 useEffect(()=>{if(previewIndex>=entries.length)setPreviewIndex(Math.max(0,entries.length-1));},[entries.length,previewIndex]);
 useEffect(()=>{setDuplexSheet(0);},[previewIndex]);

 const groupedIds=useMemo(()=>new Set(groups.flatMap(g=>g.fileIds)),[groups]);
 const ungrouped=entries.filter(e=>!groupedIds.has(e.id));
 const sheetCount=(pages:number)=>sides==='double'?Math.ceil(pages/2):pages;
 const printSheets=ungrouped.reduce((n,e)=>n+sheetCount(e.pages),0)+groups.length;
 const rate=(kind:'bw'|'color',side:'single'|'double')=>{if(!shop)return kind==='bw'?3:5;return kind==='bw'?(side==='double'?shop.bw_double_price:shop.bw_single_price):(side==='double'?shop.color_double_price:shop.color_single_price);};
 const estimate=groups.reduce((sum,g)=>{const members=entries.filter(e=>g.fileIds.includes(e.id));const kind=members.some(e=>e.printType==='color')?'color':'bw';return sum+rate(kind,'single')*copies;},0)+ungrouped.reduce((sum,e)=>sum+rate(e.printType,sides==='double'?'double':'single')*sheetCount(e.pages)*copies,0);

 function handleFiles(list: FileList|null){
  if(!list)return;
  const incoming=Array.from(list);
  const invalid=incoming.filter(f=>!isPdf(f)&&!isImage(f));
  if(invalid.length){setMessage(`Unsupported file: ${invalid.map(f=>f.name).join(', ')}. Free-first support: PDF, JPG, JPEG, PNG and WEBP. Convert Word, Excel or PowerPoint files to PDF before uploading.`);return;}
  if(incoming.some(f=>f.size>20*1024*1024)){setMessage('Each file must be 20 MB or smaller.');return;}
  if(entries.length+incoming.length>30){setMessage('You can upload up to 30 files per order.');return;}
  setMessage('');
  Promise.all(incoming.map(async(file,i)=>({id:makeUploadId()+i,file,printType:'bw' as const,pages:await getPageCount(file)}))).then(add=>setEntries(old=>[...old,...add])).catch(err=>setMessage(err.message||'Could not read one of the files.'));
 }

 function toggleSelected(id:string){setSelectedIds(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);}

 function createGroup(cols:number,rows:number,layoutOrientation=orientation){
  const picked=entries.filter(e=>selectedIds.includes(e.id)&&!groupedIds.has(e.id));
  if(picked.length<2){setMessage('Select at least two ungrouped files to combine on one A4 sheet.');return;}
  if(picked.length>cols*rows){setMessage(`This grid has ${cols*rows} spaces. Choose a larger grid for ${picked.length} files.`);return;}
  setGroups(old=>[...old,{id:makeUploadId(),fileIds:picked.map(e=>e.id),columns:cols,rows,orientation:layoutOrientation,margin:gridMargin,gap:gridGap}]);
  setSelectedIds([]);
  setMessage('Files combined into one A4 sheet.');
 }

 function removeGroup(id:string){setGroups(old=>old.filter(g=>g.id!==id));}

 function moveGroupFile(groupId:string,index:number,direction:number){
  setGroups(old=>old.map(g=>{
   if(g.id!==groupId)return g;
   const next=[...g.fileIds];
   const target=index+direction;
   if(target<0||target>=next.length)return g;
   [next[index],next[target]]=[next[target],next[index]];
   return {...g,fileIds:next};
  }));
 }

 async function previewGroup(group:LayoutGroup){
  try{
   setMessage('Preparing A4 preview…');
   const members=entries.filter(e=>group.fileIds.includes(e.id));
   const bytes=await makeGridPdf(members,group.columns,group.rows,group.orientation,group.margin,group.gap);
   const url=URL.createObjectURL(pdfBytesToBlob(bytes));
   if(layoutPreviewUrl)URL.revokeObjectURL(layoutPreviewUrl);
   setLayoutPreviewUrl(url);
   setLayoutPreviewTitle(`A4 sheet preview · ${members.length} files`);
   setMessage('');
  }catch(err:any){setMessage(err.message||'Could not create the A4 preview.');}
 }

 async function submit(e:React.FormEvent){
  e.preventDefault();
  setMessage('');
  if(!configured){setMessage('Shop ordering is not connected yet.');return;}
  if(!shop||!entries.length||!name.trim()){setMessage('Please add your name and at least one file.');return;}
  if(!sides){setMessage('Please choose single-side or double-side printing.');return;}
  if(paymentMethod==='upi'&&!shop.upi_id){setMessage('This shop has not added its UPI ID yet. Please choose pay at the counter.');return;}
  if(entries.some(f=>f.file.size>20*1024*1024)){setMessage('Each file must be 20 MB or smaller.');return;}
  setBusy(true);
  try{
   const rows:any[]=[];
   let total=0;

   for(const group of groups){
    const members=entries.filter(e=>group.fileIds.includes(e.id));
    const bytes=await makeGridPdf(members,group.columns,group.rows,group.orientation,group.margin,group.gap);
    const blob=pdfBytesToBlob(bytes);
    const fileName=`A4-grid-${members.length}-files.pdf`;
    const path=`${shop.id}/${makeUploadId()}-${fileName}`;
    const {error:upErr}=await supabase.storage.from('print-files').upload(path,blob,{upsert:false,contentType:'application/pdf'});
    if(upErr)throw upErr;
    const printType=members.some(e=>e.printType==='color')?'color':'bw';
    const unit=rate(printType,'single');
    const line=unit*copies;
    total+=line;
    rows.push({file_name:fileName,file_path:path,print_type:printType,sides:'single',pages:1,copies,unit_price:unit,line_total:line});
   }

   for(const item of ungrouped){
    const bytes=isPdf(item.file)?new Uint8Array(await item.file.arrayBuffer()):await imageToA4Pdf(item.file,'portrait',item.printType==='bw');
    const blob=pdfBytesToBlob(bytes);
    const safe=item.file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
    const outputName=isPdf(item.file)?item.file.name:`${safe}.pdf`;
    const path=`${shop.id}/${makeUploadId()}-${safe}.pdf`;
    const {error:upErr}=await supabase.storage.from('print-files').upload(path,blob,{upsert:false,contentType:'application/pdf'});
    if(upErr)throw upErr;
    const unit=rate(item.printType,sides);
    const sheets=sheetCount(item.pages);
    const line=unit*sheets*copies;
    total+=line;
    rows.push({file_name:outputName,file_path:path,print_type:item.printType,sides,pages:item.pages,copies,unit_price:unit,line_total:line});
   }

   if(rows.length>30)throw new Error('This order creates more than 30 print items. Please combine some files into A4 grids.');
   const orderNumber=`PQ-${Date.now().toString().slice(-7)}`;
   const {data:orderId,error}=await supabase.rpc('submit_customer_order',{p_shop_id:shop.id,p_order_number:orderNumber,p_customer_name:name.trim(),p_customer_phone:phone.trim()||null,p_payment_method:paymentMethod,p_items:rows});
   if(error)throw error;
   if(!orderId)throw new Error('The shop did not return an order confirmation. Please contact the shop before submitting again.');
   setOrderNo(orderNumber);
   setPlacedTotal(total);
   if(paymentMethod==='upi'&&shop.upi_id){
    const uri=`upi://pay?pa=${encodeURIComponent(shop.upi_id)}&pn=${encodeURIComponent(shop.name)}&am=${total.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`PrintQR ${orderNumber}`)}`;
    setPaymentUri(uri);
   }else setPaymentUri('');
   setEntries([]);
   setGroups([]);
   setMessage('Your order has been sent to the shop.');
  }catch(err:any){setMessage(err.message||'Could not submit order. Please try again.');}
  finally{setBusy(false);}
 }

 if(!configured)return <main className="narrow"><SetupNotice/></main>;
 if(!shop)return <main className="narrow"><div className="panel"><h2>Shop not found</h2><p>This QR link may be incorrect or the shop is not active.</p></div></main>;

 return <main className="narrow wide-customer">
  <div className="shophead"><div className="shopbadge"><Store/></div><div><div className="eyebrow">ONLINE PRINT ORDER</div><h1>{shop.name}</h1><p>Upload files, arrange your A4 sheets and preview before ordering.</p></div></div>

  {orderNo?<div className="success panel">
   <Check size={36}/><h2>Order received!</h2>
   <p>Your order number is <b>{orderNo}</b>. Total: <b>{money(placedTotal)}</b>.</p>
   {paymentMethod==='upi'&&paymentUri?<>
    <p>Complete payment in your UPI app, then show the successful payment screen to the shop admin.</p>
    <a className="btn primary full" href={paymentUri}>Pay using UPI</a>
    <div className="qr"><QRCodeSVG value={paymentUri} size={190} level="H" includeMargin/></div>
    <p className="tiny muted">If the UPI app does not open, scan this QR code from another device or copy the shop UPI ID: <b>{shop?.upi_id}</b></p>
    <button type="button" className="btn secondary full" onClick={()=>navigator.clipboard?.writeText(shop?.upi_id||'')}>Copy UPI ID</button>
   </>:<p>Pay at the counter when you collect your prints.</p>}
   <button className="btn secondary" onClick={()=>{setOrderNo('');setMessage('');setSides('');setPaymentUri('');}}>Place another order</button>
  </div>:
  <form className="panel form customer-form" onSubmit={submit}>
   <label className="uploadbox"><Upload size={25}/><b>Choose documents or photos</b><span>PDF, JPG, JPEG, PNG, WEBP · max 20 MB each · up to 30 files</span><input type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp" onChange={e=>handleFiles(e.target.files)}/></label>
   <div className="format-note">Free-first format support: PDF and common image formats. For Word, Excel or PowerPoint, save/export as PDF before uploading.</div>

   {entries.length>0&&<>
    <section className="preview-panel">
     <div className="section-heading"><div><b>File preview</b><small>Move the slider to inspect every uploaded file.</small></div><span className="count-pill">{previewIndex+1} / {entries.length}</span></div>
     <div className={`preview-stage ${entries[previewIndex]?.printType==='bw'?'preview-bw':''}`}>{previewUrl&&(isPdf(entries[previewIndex].file)?<iframe title="Uploaded PDF preview" src={previewUrl} />:<img src={previewUrl} alt={entries[previewIndex].file.name}/> )}</div>
     {previewUrl&&isPdf(entries[previewIndex].file)&&<div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}><small className="muted tiny">On older phones where inline PDF preview looks blank, open the file directly:</small><a className="btn secondary smallbtn" href={previewUrl} target="_blank" rel="noreferrer">Open PDF <ExternalLink size={12}/></a></div>}
     <div className="preview-mode-note"><span className={entries[previewIndex]?.printType==='bw'?'mode-bw':'mode-color'}>{entries[previewIndex]?.printType==='bw'?'B&W preview':'Colour preview'}</span><small>{entries[previewIndex]?.printType==='bw'?'The preview is shown in grayscale. PDF files are sent unchanged; set the shop printer to grayscale when printing. Image files are converted to grayscale in the print-ready PDF.':'The original colour appearance is preserved.'}</small></div>
     <div className="preview-controls"><button type="button" className="btn secondary smallbtn" disabled={previewIndex===0} onClick={()=>setPreviewIndex(i=>Math.max(0,i-1))}>Previous</button><input aria-label="Preview file number" type="range" min="0" max={Math.max(0,entries.length-1)} value={previewIndex} onChange={e=>setPreviewIndex(Number(e.target.value))}/><button type="button" className="btn secondary smallbtn" disabled={previewIndex===entries.length-1} onClick={()=>setPreviewIndex(i=>Math.min(entries.length-1,i+1))}>Next</button></div>
     <div className="current-file"><b>{entries[previewIndex].file.name}</b><span>{entries[previewIndex].pages} page(s)</span></div>
    </section>

    {sides==='double'&&<section className="duplex-preview">
     <div className="section-heading"><div><b>Double-side sheet preview</b><small>See the front and back pages of each physical sheet.</small></div><span className="count-pill">Sheet {duplexSheet+1} / {Math.max(1,Math.ceil(entries[previewIndex].pages/2))}</span></div>
     <div className="duplex-controls"><button type="button" className="btn secondary smallbtn" disabled={duplexSheet===0} onClick={()=>setDuplexSheet(n=>Math.max(0,n-1))}>Previous sheet</button><input aria-label="Double-side sheet number" type="range" min="0" max={Math.max(0,Math.ceil(entries[previewIndex].pages/2)-1)} value={duplexSheet} onChange={e=>setDuplexSheet(Number(e.target.value))}/><button type="button" className="btn secondary smallbtn" disabled={duplexSheet>=Math.ceil(entries[previewIndex].pages/2)-1} onClick={()=>setDuplexSheet(n=>Math.min(Math.ceil(entries[previewIndex].pages/2)-1,n+1))}>Next sheet</button></div>
     <div className="duplex-pages">
      <div className="duplex-page"><b>FRONT · PAGE {duplexSheet*2+1}</b>{isPdf(entries[previewIndex].file)?<iframe title="Front side page preview" src={`${previewUrl}#page=${duplexSheet*2+1}&toolbar=0&navpanes=0`}/>:<img src={previewUrl} alt="Front side preview"/>}</div>
      <div className="duplex-page"><b>BACK · PAGE {duplexSheet*2+2}</b>{duplexSheet*2+2>entries[previewIndex].pages?<div className="blank-back">Blank back<br/><small>This sheet has no second page.</small></div>:<iframe title="Back side page preview" src={`${previewUrl}#page=${duplexSheet*2+2}&toolbar=0&navpanes=0`}/>}</div>
     </div>
    </section>}

    <section className="field">
     <div className="section-heading"><div><b>Your uploaded files</b><small>Every file starts as an individual print. Select any files to combine.</small></div><span className="count-pill">{entries.length} files</span></div>
     <div className="customer-file-list">{entries.map((entry,index)=><div className={`customer-file ${groupedIds.has(entry.id)?'in-group':''}`} key={entry.id}>
      <input type="checkbox" aria-label={`Select ${entry.file.name} for grid`} checked={selectedIds.includes(entry.id)} disabled={groupedIds.has(entry.id)} onChange={()=>toggleSelected(entry.id)}/>
      <button type="button" className="file-name-button" onClick={()=>setPreviewIndex(index)}><FileText size={17}/><span>{entry.file.name}<small>{entry.pages} page(s) · {groupedIds.has(entry.id)?'In A4 grid':'Individual print'}</small></span></button>
      <select aria-label={`Print type for ${entry.file.name}`} value={entry.printType} disabled={groupedIds.has(entry.id)} onChange={e=>setEntries(old=>old.map(x=>x.id===entry.id?{...x,printType:e.target.value as 'bw'|'color'}:x))}><option value="bw">B&W</option><option value="color">Colour</option></select>
      <button type="button" className="remove-file" aria-label={`Remove ${entry.file.name}`} onClick={()=>{setEntries(old=>old.filter(x=>x.id!==entry.id));setGroups(old=>old.map(g=>({...g,fileIds:g.fileIds.filter(id=>id!==entry.id)})).filter(g=>g.fileIds.length>=2));setSelectedIds(old=>old.filter(id=>id!==entry.id));}}> <Trash2 size={15}/></button>
     </div>)}</div>

     <div className="grid-tools">
      <b>Combine selected files</b>
      <div className="preset-row"><button type="button" className="btn secondary smallbtn" onClick={()=>createGroup(2,1)}>2 in 1</button><button type="button" className="btn secondary smallbtn" onClick={()=>createGroup(2,2)}>2 × 2</button><button type="button" className="btn secondary smallbtn" onClick={()=>createGroup(2,3)}>2 × 3</button><button type="button" className="btn secondary smallbtn" onClick={()=>createGroup(3,3)}>3 × 3</button></div>
      <div className="custom-grid">
       <label>Custom columns<input type="number" min="1" max="6" value={customCols} onChange={e=>setCustomCols(Math.max(1,Math.min(6,Number(e.target.value)||1)))}/></label>
       <label>Rows<input type="number" min="1" max="8" value={customRows} onChange={e=>setCustomRows(Math.max(1,Math.min(8,Number(e.target.value)||1)))}/></label>
       <label>Paper direction<select value={orientation} onChange={e=>setOrientation(e.target.value as 'portrait'|'landscape')}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
       <label>Margin (pt)<input type="number" min="0" max="80" value={gridMargin} onChange={e=>setGridMargin(Math.max(0,Math.min(80,Number(e.target.value)||0)))}/></label>
       <label>Gap (pt)<input type="number" min="0" max="40" value={gridGap} onChange={e=>setGridGap(Math.max(0,Math.min(40,Number(e.target.value)||0)))}/></label>
       <button type="button" className="btn primary smallbtn" onClick={()=>createGroup(customCols,customRows)}>Create custom grid</button>
      </div>
     </div>
    </section>

    {groups.length>0&&<section className="layout-groups">
     <b>Combined A4 sheets</b>
     {groups.map((g,i)=><div className="layout-group" key={g.id}>
      <div>
       <strong>Sheet {i+1} · {g.fileIds.length} files</strong>
       <small>{g.columns} columns × {g.rows} rows · {g.orientation} · {g.margin} pt margin · {g.gap} pt gap</small>
       <div className="group-file-order">{g.fileIds.map((fileId,fileIndex)=>{const file=entries.find(e=>e.id===fileId);return <div className="group-file-row" key={fileId}><span>{fileIndex+1}. {file?.file.name||'File'}</span><button type="button" aria-label="Move file up" disabled={fileIndex===0} onClick={()=>moveGroupFile(g.id,fileIndex,-1)}>↑</button><button type="button" aria-label="Move file down" disabled={fileIndex===g.fileIds.length-1} onClick={()=>moveGroupFile(g.id,fileIndex,1)}>↓</button></div>;})}</div>
       <div className="group-adjust">
        <label>Margin <input aria-label="Grid margin" type="number" min="0" max="80" value={g.margin} onChange={e=>setGroups(old=>old.map(x=>x.id===g.id?{...x,margin:Math.max(0,Math.min(80,Number(e.target.value)||0))}:x))}/></label>
        <label>Gap <input aria-label="Grid gap" type="number" min="0" max="40" value={g.gap} onChange={e=>setGroups(old=>old.map(x=>x.id===g.id?{...x,gap:Math.max(0,Math.min(40,Number(e.target.value)||0))}:x))}/></label>
       </div>
      </div>
      <div className="group-actions"><button type="button" className="btn secondary smallbtn" onClick={()=>previewGroup(g)}>A4 preview</button><button type="button" className="btn danger smallbtn" onClick={()=>removeGroup(g.id)}>Ungroup</button></div>
     </div>)}
    </section>}

    <div className="field">
     <label>Print on which sides?</label>
     <div className="choice">
      <button type="button" className={sides==='single'?'chosen':''} onClick={()=>setSides('single')}><b>Single-side</b><span>One printed side per sheet</span></button>
      <button type="button" className={sides==='double'?'chosen':''} onClick={()=>setSides('double')}><b>Double-side</b><span>Front and back of each sheet</span></button>
     </div>
     {!sides&&<small className="message">Please choose a printing side before continuing.</small>}
     <small className="muted tiny">A4 grids combined on one sheet are treated as one-sided single-sheet prints.</small>
    </div>

    <div className="field"><label>Copies of each print sheet</label><input type="number" min="1" max="100" step="1" inputMode="numeric" value={copiesText} onChange={e=>setCopiesText(e.target.value)} onBlur={()=>setCopiesText(String(copies))}/></div>
    <div className="total"><span>Estimated print sheets (before copies)</span><b>{printSheets}</b></div>
    <div className="total"><span>Estimated total</span><b>{money(estimate)}</b></div>

    <div className="field">
     <label>Payment method</label>
     <div className="choice">
      <button type="button" className={paymentMethod==='upi'?'chosen':''} onClick={()=>setPaymentMethod('upi')}><b>Pay using UPI</b><span>PhonePe, Google Pay, Paytm and others</span></button>
      <button type="button" className={paymentMethod==='counter'?'chosen':''} onClick={()=>setPaymentMethod('counter')}><b>Pay at the counter</b><span>Pay when collecting prints</span></button>
     </div>
     {paymentMethod==='upi'&&!shop?.upi_id&&<small className="message">UPI is not configured by this shop yet. Choose pay at the counter.</small>}
    </div>
   </>}

   <div className="field"><label>Your name</label><input required value={name} onChange={e=>setName(e.target.value)} placeholder="Name"/></div>
   <div className="field"><label>Phone number (optional)</label><input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="For order updates" inputMode="tel"/></div>
   <small className="muted">Each selected grid becomes one A4 PDF sheet. Individual PDFs keep all their pages. Image files are fitted onto A4. A grid can contain images and single-page PDFs; multi-page PDFs stay individual.</small>
   {message&&<p className="message">{message}</p>}
   <button className="btn primary full" disabled={busy||!entries.length||!sides||(paymentMethod==='upi'&&!shop?.upi_id)}>{busy?'Preparing print-ready PDFs and sending…':'Send print order'} <Upload size={17}/></button>
  </form>}

  {layoutPreviewUrl&&<div className="layout-preview-backdrop" role="dialog" aria-modal="true"><div className="layout-preview-dialog"><div className="section-heading"><b>{layoutPreviewTitle}</b><button type="button" className="btn secondary smallbtn" onClick={()=>{URL.revokeObjectURL(layoutPreviewUrl);setLayoutPreviewUrl('');}}>Close</button></div><iframe title="A4 combined print preview" src={layoutPreviewUrl}/><p className="muted tiny">This is the actual PDF sheet that will be sent to the shop.</p></div></div>}
 </main>;
}

function Admin(){
 const [session,setSession]=useState<any>(null);
 const [oauthLoading,setOauthLoading]=useState(false);
 const [shop,setShop]=useState<Shop|null>(null); const [orders,setOrders]=useState<Order[]>([]); const [earnings,setEarnings]=useState<Earning[]>([]); const [deletingOrderId,setDeletingOrderId]=useState<string|null>(null);
 const [error,setError]=useState(''); const [newShop,setNewShop]=useState(''); const [loading,setLoading]=useState(false);
 const [selected,setSelected]=useState<Order|null>(null); const [savingSettings,setSavingSettings]=useState(false);
 const [settingsForm,setSettingsForm]=useState({name:'',bw_single_price:'3',color_single_price:'5',bw_double_price:'3',color_double_price:'5',upi_id:''});
 const [orderSearch,setOrderSearch]=useState('');
 const [statusFilter,setStatusFilter]=useState<'all'|'new'|'processing'|'completed'|'cancelled'>('all');
 const [copiedLink,setCopiedLink]=useState(false);
 const [voiceEnabled,setVoiceEnabled]=useState(()=>localStorage.getItem('printqr-voice-alert')==='on');
 const voiceEnabledRef=useRef(voiceEnabled);
 voiceEnabledRef.current=voiceEnabled;

 useEffect(()=>{localStorage.setItem('printqr-voice-alert',voiceEnabled?'on':'off');},[voiceEnabled]);
 useEffect(()=>{if(!configured)return;supabase.auth.getSession().then(({data})=>setSession(data.session));const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>setSession(s));return()=>subscription.unsubscribe();},[]);
 useEffect(()=>{if(!session)return;loadShop();},[session]);
 useEffect(()=>{
  if(!shop)return;
  const channel=supabase.channel(`shop-orders-${shop.id}`).on('postgres_changes',{event:'*',schema:'public',table:'orders',filter:`shop_id=eq.${shop.id}`},payload=>{
   if(payload.eventType==='INSERT'&&voiceEnabledRef.current){
    const row=payload.new as Partial<Order>;
    speakNewOrder(row.order_number,row.customer_name);
   }
   void loadOrders(shop.id);
   void loadEarnings(shop.id);
  }).subscribe();
  return()=>{supabase.removeChannel(channel);};
 },[shop?.id]);

 async function loadShop(){
  const {data,error}=await supabase.from('shop_members').select('shop:shops(id,name,slug,bw_price,color_price,bw_single_price,color_single_price,bw_double_price,color_double_price,upi_id)').eq('user_id',session.user.id).limit(1).maybeSingle();
  if(error){setError(error.message);return;}
  if(data?.shop){
   const s=data.shop as unknown as Shop;
   setShop(s);
   setSettingsForm({name:s.name||'',bw_single_price:String(s.bw_single_price??s.bw_price??3),color_single_price:String(s.color_single_price??s.color_price??5),bw_double_price:String(s.bw_double_price??s.bw_price??3),color_double_price:String(s.color_double_price??s.color_price??5),upi_id:s.upi_id||''});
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

 async function signInWithGoogle(){
  setError('');
  setOauthLoading(true);
  const {error}=await supabase.auth.signInWithOAuth({
   provider:'google',
   options:{redirectTo:`${window.location.origin}/admin`}
  });
  if(error){
   setError(error.message);
   setOauthLoading(false);
  }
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
  const trimmedName=settingsForm.name.trim();
  if(!trimmedName){setError('Shop name cannot be empty.');return;}
  setSavingSettings(true);setError('');
  const payload={name:trimmedName,bw_single_price:Number(settingsForm.bw_single_price),color_single_price:Number(settingsForm.color_single_price),bw_double_price:Number(settingsForm.bw_double_price),color_double_price:Number(settingsForm.color_double_price),bw_price:Number(settingsForm.bw_single_price),color_price:Number(settingsForm.color_single_price),upi_id:settingsForm.upi_id.trim()||null};
  if([payload.bw_single_price,payload.color_single_price,payload.bw_double_price,payload.color_double_price].some(v=>!Number.isFinite(v)||v<0)){setError('Rates must be valid non-negative amounts.');setSavingSettings(false);return;}
  const {error}=await supabase.from('shops').update(payload).eq('id',shop.id);
  if(error)setError(error.message);
  else{setShop({...shop,...payload});setError('Shop settings saved.');}
  setSavingSettings(false);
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
  const confirmed=window.confirm(`Permanently delete order ${order.order_number}? This removes the customer's name, phone number, order details and every uploaded file from Supabase Storage. Any payment already received stays in anonymous shop earnings. This cannot be undone.`);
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
   const unit=kind==='bw'?(side==='double'?shop.bw_double_price:shop.bw_single_price):(side==='double'?shop.color_double_price:shop.color_single_price);
   const sheets=side==='double'?Math.ceil(item.pages/2):item.pages;
   const line=unit*sheets*item.copies;
   newTotal+=line;
   const {error}=await supabase.from('order_items').update({print_type:kind,sides:side,copies:item.copies,unit_price:unit,line_total:line}).eq('id',item.id);
   if(error){setError(error.message);return;}
  }
  const {error}=await supabase.from('orders').update({total:newTotal}).eq('id',order.id);
  if(error)setError(error.message);
  else{setSelected(null);await loadOrders(shop.id);}
 }

 async function printFile(item:OrderItem){
  const {data,error}=await supabase.storage.from('print-files').createSignedUrl(item.file_path,120);
  if(error){setError(error.message);return;}
  const w=window.open(data.signedUrl,'_blank');
  if(!w)setError('Please allow pop-ups to open the print document.');
 }

 const filteredOrders=useMemo(()=>{
  const q=orderSearch.trim().toLowerCase();
  return orders.filter(o=>{
   if(statusFilter!=='all'&&o.status!==statusFilter)return false;
   if(!q)return true;
   return o.order_number.toLowerCase().includes(q)||o.customer_name.toLowerCase().includes(q)||(o.customer_phone||'').toLowerCase().includes(q);
  });
 },[orders,orderSearch,statusFilter]);

 if(!configured)return <main className="narrow"><SetupNotice/><div className="panel"><h2>Admin dashboard</h2><p>After connecting Supabase, shop owners can sign in here.</p></div></main>;

 if(!session)return (
  <main className="narrow">
   <div className="panel form">
    <div className="eyebrow">SHOP OWNER ACCESS</div>
    <h1>Admin login</h1>
    <p className="muted">Sign in with your Google account to manage your shop or create a new one.</p>
    {error&&<p className="message">{error}</p>}
    <button type="button" className="btn primary full" disabled={oauthLoading} onClick={signInWithGoogle}>
     {oauthLoading ? 'Redirecting to Google…' : 'Continue with Google'}
    </button>
    <p className="muted tiny">New shop owners: sign in with Google to create your shop instantly.</p>
   </div>
  </main>
 );

 if(!shop)return <main className="narrow"><form className="panel form" onSubmit={createShop}><div className="eyebrow">GET STARTED</div><h1>Create your shop</h1><p className="muted">Your shop gets its own customer link and QR code.</p><div className="field"><label>Shop name</label><input required value={newShop} onChange={e=>setNewShop(e.target.value)} placeholder="e.g. Sri Lakshmi Xerox"/></div>{error&&<p className="message">{error}</p>}<button className="btn primary full">Create shop <Plus size={16}/></button><button type="button" className="btn secondary full" onClick={()=>supabase.auth.signOut()}>Sign out</button></form></main>;

 const today=new Date();
 const todayEarnings=earnings.filter(e=>new Date(e.paid_at).toDateString()===today.toDateString()).reduce((sum,e)=>sum+Number(e.amount),0);
 const monthEarnings=earnings.filter(e=>{const d=new Date(e.paid_at);return d.getMonth()===today.getMonth()&&d.getFullYear()===today.getFullYear();}).reduce((sum,e)=>sum+Number(e.amount),0);
 const allEarnings=earnings.reduce((sum,e)=>sum+Number(e.amount),0);
 const url=`${window.location.origin}/s/${shop.slug}`;

 return <main className="dashboard">
  <div className="dashhead">
   <div><div className="eyebrow">SHOP DASHBOARD</div><h1>{shop.name}</h1><p className="muted">Manage incoming print orders.</p></div>
   <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
    <button type="button" className={`btn smallbtn ${voiceEnabled?'primary':'secondary'}`} onClick={()=>{const next=!voiceEnabled;setVoiceEnabled(next);if(next)speakNewOrder();}} title="Speak out when a new order arrives">
     {voiceEnabled?<Volume2 size={15}/>:<VolumeX size={15}/>} {voiceEnabled?'Voice alert ON':'Voice alert OFF'}
    </button>
    <button className="btn secondary" onClick={()=>supabase.auth.signOut()}><LogOut size={16}/> Sign out</button>
   </div>
  </div>
  <div className="dashgrid">
   <section className="panel qrpanel">
    <h3><QrCode size={18}/> Your shop QR code</h3>
    <div className="qr"><QRCodeSVG value={url} size={180} level="H" includeMargin/></div>
    <p className="tiny muted">Print this QR and display it at your shop.</p>
    <a href={url} target="_blank" rel="noreferrer" className="link">Open customer page <ExternalLink size={14}/></a>
    <div style={{display:'grid',gap:8}}>
     <button type="button" className="btn secondary full" onClick={()=>{navigator.clipboard?.writeText(url);setCopiedLink(true);setTimeout(()=>setCopiedLink(false),2000);}}><Copy size={14}/> {copiedLink?'Copied shop link!':'Copy customer link'}</button>
     {typeof navigator!=='undefined'&&'share' in navigator&&<button type="button" className="btn secondary full" onClick={()=>navigator.share({title:shop.name,text:`Send print orders online to ${shop.name}`,url}).catch(()=>{})}><Share2 size={14}/> Share link (WhatsApp)</button>}
     <button className="btn secondary full" onClick={()=>{const svg=document.querySelector('.qr svg') as SVGElement|null;if(!svg)return;const blob=new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`${shop.slug}-qr.svg`;a.click();URL.revokeObjectURL(a.href);}}>Download QR code</button>
    </div>
   </section>
   <section className="panel metrics">
    <div><span>Total orders</span><b>{orders.length}</b></div>
    <div><span>New orders</span><b>{orders.filter(o=>o.status==='new').length}</b></div>
    <div><span>Today's earnings</span><b>{money(todayEarnings)}</b></div>
    <div><span>This month's earnings</span><b>{money(monthEarnings)}</b></div>
    <div><span>All-time earnings</span><b>{money(allEarnings)}</b></div>
    <div><span>Awaiting payment</span><b>{orders.filter(o=>o.payment_status!=='paid'&&o.status!=='cancelled').length}</b></div>
   </section>
  </div>

  <form className="panel form settings-panel" onSubmit={saveSettings}>
   <div><div className="eyebrow">SHOP SETTINGS</div><h2>Shop name, rates & UPI</h2><p className="muted tiny">Renaming your shop updates the dashboard and customer page while keeping your existing QR code working. All rates are per physical A4 sheet.</p></div>
   <div className="field"><label>Shop name</label><input required value={settingsForm.name} onChange={e=>setSettingsForm(v=>({...v,name:e.target.value}))} placeholder="Your shop name"/></div>
   <div className="rate-grid">
    <label>B&W single-side (₹)<input type="number" min="0" step="0.01" value={settingsForm.bw_single_price} onChange={e=>setSettingsForm(v=>({...v,bw_single_price:e.target.value}))}/></label>
    <label>Colour single-side (₹)<input type="number" min="0" step="0.01" value={settingsForm.color_single_price} onChange={e=>setSettingsForm(v=>({...v,color_single_price:e.target.value}))}/></label>
    <label>B&W double-side (₹)<input type="number" min="0" step="0.01" value={settingsForm.bw_double_price} onChange={e=>setSettingsForm(v=>({...v,bw_double_price:e.target.value}))}/></label>
    <label>Colour double-side (₹)<input type="number" min="0" step="0.01" value={settingsForm.color_double_price} onChange={e=>setSettingsForm(v=>({...v,color_double_price:e.target.value}))}/></label>
   </div>
   <div className="field"><label>Shop UPI ID</label><input value={settingsForm.upi_id} onChange={e=>setSettingsForm(v=>({...v,upi_id:e.target.value}))} placeholder="yourshop@upi"/></div>
   <button className="btn primary" disabled={savingSettings}>{savingSettings?'Saving…':'Save shop settings'}</button>
  </form>

  <div className="ordershead"><h2>Orders</h2><button className="btn secondary" onClick={()=>Promise.all([loadOrders(shop.id),loadEarnings(shop.id)])}><RefreshCw size={15}/> Refresh</button></div>

  <div style={{display:'grid',gap:10,marginBottom:14}}>
   <div style={{position:'relative',display:'flex',alignItems:'center'}}>
    <Search size={15} style={{position:'absolute',left:12,opacity:.6}}/>
    <input style={{width:'100%',height:40,border:'1px solid #d9deea',borderRadius:10,padding:'0 12px 0 36px',font:"13px 'DM Sans'"}} value={orderSearch} onChange={e=>setOrderSearch(e.target.value)} placeholder="Search by PQ order number, customer name or phone…"/>
   </div>
   <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
    {(['all','new','processing','completed','cancelled'] as const).map(tab=>(
     <button key={tab} type="button" className={`btn smallbtn ${statusFilter===tab?'primary':'secondary'}`} onClick={()=>setStatusFilter(tab)}>
      {tab==='all'?`All (${orders.length})`:`${tab[0].toUpperCase()+tab.slice(1)} (${orders.filter(o=>o.status===tab).length})`}
     </button>
    ))}
   </div>
  </div>

  {error&&<p className="message">{error}</p>}
  {loading?<p className="muted">Loading orders…</p>:filteredOrders.length===0?<div className="panel empty"><Clock3 size={28}/><h3>{orders.length===0?'No orders yet':'No matching orders'}</h3><p>{orders.length===0?'Orders sent through your QR code will appear here.':'Try clearing your search or switching filter tabs.'}</p></div>:<div className="orderlist">
   {filteredOrders.map(o=><article className="panel order" key={o.id}>
    <div className="orderinfo"><div><b>{o.order_number}</b><span className={`status ${o.status}`}>{o.status}</span><span className="status">{o.payment_status==='paid'?'paid':'payment pending'}</span></div><p>{o.customer_name}{o.customer_phone?` · ${o.customer_phone}`:''}</p><small>{new Date(o.created_at).toLocaleString()} · {o.payment_method==='upi'?'UPI':'Pay at counter'}</small></div>
    <div className="orderamount"><b>{money(o.total)}</b><button className="btn secondary smallbtn" onClick={()=>setSelected(selected?.id===o.id?null:o)}>Details / edit</button></div>
    {selected?.id===o.id&&<div className="orderdetails">
     {(o.items||[]).map((item,index)=><div className="admin-item" key={item.id}>
      <div className="itemrow"><div><FileText size={16}/><span>{item.file_name}</span><small>{item.pages} PDF page(s) · {item.sides==='double'?'Double-side':'Single-side'}</small></div><button className="btn primary smallbtn" onClick={()=>printFile(item)}>Open to print <Printer size={14}/></button></div>
      <div className="admin-edit-grid">
       <label>Colour mode<select value={item.print_type} onChange={e=>setOrders(old=>old.map(x=>x.id===o.id?{...x,items:(x.items||[]).map((it,i)=>i===index?{...it,print_type:e.target.value}:it)}:x))}><option value="bw">B&W</option><option value="color">Colour</option></select></label>
       <label>Sides<select value={item.sides||'single'} onChange={e=>setOrders(old=>old.map(x=>x.id===o.id?{...x,items:(x.items||[]).map((it,i)=>i===index?{...it,sides:e.target.value}:it)}:x))}><option value="single">Single-side</option><option value="double">Double-side</option></select></label>
       <label>Copies<input type="number" min="1" max="100" value={item.copies} onChange={e=>setOrders(old=>old.map(x=>x.id===o.id?{...x,items:(x.items||[]).map((it,i)=>i===index?{...it,copies:Math.max(1,Math.min(100,Number(e.target.value)||1))}:it)}:x))}/></label>
      </div>
     </div>)}
     <button className="btn primary smallbtn" onClick={()=>saveOrderItems(orders.find(x=>x.id===o.id)||o)}>Save print setting changes & recalculate total</button>
     <div className="statusactions">
      <button className="btn secondary smallbtn" onClick={()=>status(o.id,'processing')}>Mark processing</button>
      {o.payment_status!=='paid'&&<button className="btn secondary smallbtn" onClick={()=>markPaid(o)}>Verify payment & mark paid</button>}
      <button className="btn primary smallbtn" onClick={()=>status(o.id,'completed')}>Complete order <Check size={14}/></button>
      <button className="btn danger smallbtn" onClick={()=>status(o.id,'cancelled')}>Cancel</button>
      <button className="btn danger smallbtn" disabled={deletingOrderId===o.id} onClick={()=>deleteOrder(o)}><Trash2 size={14}/>{deletingOrderId===o.id?'Deleting…':'Delete order & customer data'}</button>
     </div>
     <p className="tiny muted">A4 grid files arrive as print-ready PDFs; their customer-created grid arrangement is already flattened and cannot be rearranged here. You can still change colour, sides and copies.</p>
    </div>}
   </article>)}
  </div>}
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
