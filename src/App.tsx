import { useEffect, useMemo, useState } from 'react';
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { supabase, configured } from './supabase';
import { Printer, QrCode, Upload, FileText, Store, LayoutDashboard, LogOut, Plus, Check, Clock3, RefreshCw, ExternalLink, Trash2 } from 'lucide-react';

type Shop = {id:string;name:string;slug:string;bw_price:number;color_price:number};
type Order = {id:string;order_number:string;customer_name:string;customer_phone:string|null;status:string;total:number;created_at:string;items?:OrderItem[]};
type OrderItem = {id:string;file_name:string;file_path:string;print_type:string;pages:number;copies:number;unit_price:number;line_total:number};
const money=(n:number)=>`₹${Number(n).toFixed(2).replace(/\.00$/,'')}`;
// Works on mobile browsers opening the shop over local Wi-Fi HTTP, where randomUUID may be unavailable.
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
function SetupNotice(){return <div className="notice"><b>Backend setup required</b><p>This project is ready to connect, but it needs your own free Supabase project credentials and database setup before real orders can be received.</p><a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Create a Supabase project <ExternalLink size={14}/></a></div>}
function Header(){return <header className="top"><Link to="/" className="brand"><span className="brandicon"><Printer size={19}/></span>PrintQR</Link><nav><Link to="/admin">Shop admin</Link><a href="https://supabase.com" target="_blank" rel="noreferrer">Powered by Supabase</a></nav></header>}
function Home(){return <main className="hero"><div className="eyebrow">PRINTING, WITHOUT THE QUEUE</div><h1>Your documents.<br/><span>Ready to print.</span></h1><p>Scan your local Xerox shop's QR code, upload your files and send your print order in minutes.</p><div className="heroactions"><Link className="btn primary" to="/admin">Set up a shop <Plus size={17}/></Link><a className="btn secondary" href="#how">How it works</a></div><div className="steps" id="how"><div><QrCode/><b>Scan QR</b><small>Open your shop page</small></div><div><Upload/><b>Upload files</b><small>Choose print settings</small></div><div><Printer/><b>Collect prints</b><small>Shop prepares your order</small></div></div></main>}
function ShopPage(){const {slug=''}=useParams();const [shop,setShop]=useState<Shop|null>(null);const [files,setFiles]=useState<File[]>([]);const [type,setType]=useState<'bw'|'color'>('bw');const [copiesText,setCopiesText]=useState('1');const copies=Math.max(1,Math.min(100,Number(copiesText)||1));const [name,setName]=useState('');const [phone,setPhone]=useState('');const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [orderNo,setOrderNo]=useState('');
 useEffect(()=>{if(!configured)return;supabase.from('shops').select('id,name,slug,bw_price,color_price').eq('slug',slug).eq('active',true).single().then(({data})=>setShop(data as Shop|null));},[slug]);
 const estimate=useMemo(()=>files.reduce((s,f)=>s+((f.type==='application/pdf'?1:1)*(type==='bw'?(shop?.bw_price??3):(shop?.color_price??5))*copies),0),[files,type,copies,shop]);
 async function submit(e:React.FormEvent){e.preventDefault();setMessage('');if(!configured){setMessage('Shop ordering is not connected yet. Please try again after the owner finishes setup.');return;}if(!shop||!files.length||!name.trim()){setMessage('Please add your name and at least one file.');return;}if(files.some(f=>f.size>20*1024*1024)){setMessage('Each file must be 20 MB or smaller.');return;}setBusy(true);try{const rows:any[]=[];let total=0;for(const f of files){const safe=f.name.replace(/[^a-zA-Z0-9._-]/g,'_');const path=`${shop.id}/${makeUploadId()}-${safe}`;const {error:upErr}=await supabase.storage.from('print-files').upload(path,f,{upsert:false,contentType:f.type||'application/octet-stream'});if(upErr)throw upErr;const unit=type==='bw'?shop.bw_price:shop.color_price;const pages=1;const line=unit*pages*copies;total+=line;rows.push({file_name:f.name,file_path:path,print_type:type,pages,copies,unit_price:unit,line_total:line});}const orderNumber=`PQ-${Date.now().toString().slice(-7)}`;const {data:orderId,error}=await supabase.rpc('submit_customer_order',{p_shop_id:shop.id,p_order_number:orderNumber,p_customer_name:name.trim(),p_customer_phone:phone.trim()||null,p_total:total,p_items:rows});if(error)throw error;if(!orderId)throw new Error('The shop did not return an order confirmation. Please contact the shop before submitting again.');setOrderNo(orderNumber);setFiles([]);setMessage('Your order has been sent to the shop.');}catch(err:any){setMessage(err.message||'Could not submit order. Please try again.');}finally{setBusy(false);}}
 if(!configured)return <main className="narrow"><SetupNotice/></main>;if(!shop)return <main className="narrow"><div className="panel"><h2>Shop not found</h2><p>This QR link may be incorrect or the shop is not active.</p></div></main>;
 return <main className="narrow"><div className="shophead"><div className="shopbadge"><Store/></div><div><div className="eyebrow">ONLINE PRINT ORDER</div><h1>{shop.name}</h1><p>Upload your documents and send them directly to this shop.</p></div></div>{orderNo?<div className="success panel"><Check size={36}/><h2>Order received!</h2><p>Your order number is <b>{orderNo}</b>. Show it at the shop when collecting your prints.</p><button className="btn secondary" onClick={()=>{setOrderNo('');setMessage('');}}>Place another order</button></div>:<form className="panel form" onSubmit={submit}><label className="uploadbox"><Upload size={25}/><b>Choose documents or photos</b><span>PDF, JPG, PNG · max 20 MB per file</span><input type="file" multiple accept="application/pdf,image/jpeg,image/png" onChange={e=>setFiles(Array.from(e.target.files||[]))}/></label>{files.length>0&&<div className="filelist">{files.map((f,i)=><div className="file" key={i}><FileText size={17}/><span>{f.name}</span><button type="button" onClick={()=>setFiles(files.filter((_,j)=>j!==i))}><Trash2 size={15}/></button></div>)}</div>}<div className="field"><label>Printing type</label><div className="choice"><button type="button" className={type==='bw'?'chosen':''} onClick={()=>setType('bw')}>Black & white <b>{money(shop.bw_price)}/page</b></button><button type="button" className={type==='color'?'chosen':''} onClick={()=>setType('color')}>Colour <b>{money(shop.color_price)}/page</b></button></div></div><div className="field"><label>Copies</label><input type="number" min="1" max="100" step="1" inputMode="numeric" value={copiesText} onChange={e=>setCopiesText(e.target.value)} onBlur={()=>setCopiesText(String(Math.max(1,Math.min(100,Number(copiesText)||1))))}/></div><div className="field"><label>Your name</label><input required value={name} onChange={e=>setName(e.target.value)} placeholder="Name"/></div><div className="field"><label>Phone number (optional)</label><input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="For order updates" inputMode="tel"/></div><div className="total"><span>Estimated total*</span><b>{money(estimate)}</b></div><small className="muted">*Initial estimate assumes one page per uploaded file. The shop confirms the actual page count and final price.</small>{message&&<p className="message">{message}</p>}<button className="btn primary full" disabled={busy||!files.length}>{busy?'Sending order…':'Send print order'} <Upload size={17}/></button></form>}</main>}
function Admin(){const [session,setSession]=useState<any>(null);const [email,setEmail]=useState('');const [password,setPassword]=useState('');const [shop,setShop]=useState<Shop|null>(null);const [orders,setOrders]=useState<Order[]>([]);const [error,setError]=useState('');const [newShop,setNewShop]=useState('');const [loading,setLoading]=useState(false);const [selected,setSelected]=useState<Order|null>(null);const nav=useNavigate();
 useEffect(()=>{if(!configured)return;supabase.auth.getSession().then(({data})=>setSession(data.session));const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>setSession(s));return()=>subscription.unsubscribe();},[]);
 useEffect(()=>{if(!session)return;loadShop();},[session]);
 useEffect(()=>{if(!shop)return;const channel=supabase.channel(`shop-orders-${shop.id}`).on('postgres_changes',{event:'*',schema:'public',table:'orders',filter:`shop_id=eq.${shop.id}`},()=>loadOrders(shop.id)).subscribe();return()=>{supabase.removeChannel(channel);};},[shop?.id]);
 async function loadShop(){const {data}=await supabase.from('shop_members').select('shop:shops(id,name,slug,bw_price,color_price)').eq('user_id',session.user.id).limit(1).maybeSingle();if(data?.shop){const s=data.shop as unknown as Shop;setShop(s);loadOrders(s.id);}}
 async function loadOrders(shopId:string){setLoading(true);const {data,error}=await supabase.from('orders').select('*,items:order_items(*)').eq('shop_id',shopId).order('created_at',{ascending:false}).limit(100);if(error)setError(error.message);else setOrders((data||[]) as Order[]);setLoading(false);}
 async function login(e:React.FormEvent){e.preventDefault();setError('');const {error}=await supabase.auth.signInWithPassword({email,password});if(error)setError(error.message);}

 
async function forgotPassword() {
  setError('');

  if (!email) {
    setError('Please enter your email address first.');
    return;
  }

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: 'https://printqr-multishop.netlify.app/reset-password',
  });

  if (error) {
    setError(error.message);
  } else {
    alert('Password reset email sent. Please check your inbox.');
  }
}
 async function createShop(e:React.FormEvent){e.preventDefault();setError('');const slug=newShop.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');const {error}=await supabase.rpc('create_shop_for_current_user',{shop_name:newShop.trim(),shop_slug:slug});if(error){setError(error.message);return;}await loadShop();}
 async function status(id:string,status:string){const {error}=await supabase.from('orders').update({status}).eq('id',id);if(error)setError(error.message);else if(shop)loadOrders(shop.id);}
 async function printFile(item:OrderItem){const {data,error}=await supabase.storage.from('print-files').createSignedUrl(item.file_path,120);if(error){setError(error.message);return;}const w=window.open(data.signedUrl,'_blank');if(!w)setError('Please allow pop-ups to open the print document.');}
 if(!configured)return <main className="narrow"><SetupNotice/><div className="panel"><h2>Admin dashboard</h2><p>After connecting Supabase, shop owners can sign in here.</p></div></main>;
 if(!session)return <main className="narrow"><form className="panel form" onSubmit={login}><div className="eyebrow">SHOP OWNER ACCESS</div><h1>Admin login</h1><p className="muted">Sign in with your shop owner account.</p><div className="field"><label>Email</label><input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></div><div className="field"><label>Password</label><input type="password" required value={password} onChange={e=>setPassword(e.target.value)}/></div>{error&&<p className="message">{error}</p>}<button className="btn primary full">Sign in</button>
 
 <button
  type="button"
  className="btn full"
  onClick={forgotPassword}
>
  Forgot password?
</button><p className="muted tiny">New shop owners: create an account in Supabase Auth first, then sign in.</p></form></main>;
 if(!shop)return <main className="narrow"><form className="panel form" onSubmit={createShop}><div className="eyebrow">GET STARTED</div><h1>Create your shop</h1><p className="muted">Your shop gets its own customer link and QR code.</p><div className="field"><label>Shop name</label><input required value={newShop} onChange={e=>setNewShop(e.target.value)} placeholder="e.g. Sri Lakshmi Xerox"/></div>{error&&<p className="message">{error}</p>}<button className="btn primary full">Create shop <Plus size={16}/></button><button type="button" className="btn secondary full" onClick={()=>supabase.auth.signOut()}>Sign out</button></form></main>;
 const url=`${window.location.origin}/s/${shop.slug}`;return <main className="dashboard"><div className="dashhead"><div><div className="eyebrow">SHOP DASHBOARD</div><h1>{shop.name}</h1><p className="muted">Manage incoming print orders.</p></div><button className="btn secondary" onClick={()=>supabase.auth.signOut()}><LogOut size={16}/> Sign out</button></div><div className="dashgrid"><section className="panel qrpanel"><h3><QrCode size={18}/> Your shop QR code</h3><div className="qr"><QRCodeSVG value={url} size={180} level="H" includeMargin/></div><p className="tiny muted">Print this QR and display it at your shop.</p><a href={url} target="_blank" rel="noreferrer" className="link">Open customer page <ExternalLink size={14}/></a><button className="btn secondary full" onClick={()=>{const svg=document.querySelector('.qr svg') as SVGElement|null;if(!svg)return;const blob=new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`${shop.slug}-qr.svg`;a.click();URL.revokeObjectURL(a.href);}}>Download QR code</button></section><section className="panel metrics"><div><span>Total orders</span><b>{orders.length}</b></div><div><span>New orders</span><b>{orders.filter(o=>o.status==='new').length}</b></div><div><span>Completed sales</span><b>{money(orders.filter(o=>o.status==='completed').reduce((s,o)=>s+Number(o.total),0))}</b></div><div><span>Pricing</span><b>{money(shop.bw_price)} / {money(shop.color_price)}</b></div></section></div><div className="ordershead"><h2>Orders</h2><button className="btn secondary" onClick={()=>loadOrders(shop.id)}><RefreshCw size={15}/> Refresh</button></div>{error&&<p className="message">{error}</p>}{loading?<p className="muted">Loading orders…</p>:orders.length===0?<div className="panel empty"><Clock3 size={28}/><h3>No orders yet</h3><p>Orders sent through your QR code will appear here.</p></div>:<div className="orderlist">{orders.map(o=><article className="panel order" key={o.id}><div className="orderinfo"><div><b>{o.order_number}</b><span className={`status ${o.status}`}>{o.status}</span></div><p>{o.customer_name}{o.customer_phone?` · ${o.customer_phone}`:''}</p><small>{new Date(o.created_at).toLocaleString()}</small></div><div className="orderamount"><b>{money(o.total)}</b><button className="btn secondary smallbtn" onClick={()=>setSelected(selected?.id===o.id?null:o)}>Details</button></div>{selected?.id===o.id&&<div className="orderdetails">{(o.items||[]).map(item=><div className="itemrow" key={item.id}><div><FileText size={16}/><span>{item.file_name}</span><small>{item.print_type==='bw'?'B&W':'Colour'} · {item.pages} page(s) · {item.copies} copies</small></div><button className="btn primary smallbtn" onClick={()=>printFile(item)}>Open to print <Printer size={14}/></button></div>)}<div className="statusactions"><button className="btn secondary smallbtn" onClick={()=>status(o.id,'processing')}>Mark processing</button><button className="btn primary smallbtn" onClick={()=>status(o.id,'completed')}>Complete order <Check size={14}/></button><button className="btn danger smallbtn" onClick={()=>status(o.id,'cancelled')}>Cancel</button></div></div>}</article>)}</div>}</main>;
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