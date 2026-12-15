import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Layers } from 'lucide-react';
import { OwnerStickyAd } from './OwnerStickyAd';
import { supabase, configured } from './supabase';
import PrintStudio, { clearStudioDraft, type StudioSourceFile } from './PrintStudio';

interface OrderItemRow {
  id: string;
  file_name?: string;
  file_path?: string;
  print_type?: string;
  sides?: string;
  copies?: number;
  pages?: number;
}

interface OrderRecord {
  id: string;
  order_number?: string | number;
  customer_name?: string;
  customer_phone?: string;
  total?: number;
  status?: string;
  items?: OrderItemRow[];
}

export const OrganizePage: React.FC = () => {
  const { orderId } = useParams<{ orderId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [bwRate, setBwRate] = useState<number>(2);
  const [colorRate, setColorRate] = useState<number>(10);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [savedBanner, setSavedBanner] = useState<string>('');

  const fetchOrder = useCallback(async (isRefresh = false) => {
    if (!configured || !orderId) {
      setError('Missing order ID or Supabase configuration.');
      setLoading(false);
      return;
    }

    if (searchParams.get('fresh') === '1') {
      clearStudioDraft(orderId);
      setSearchParams({}, { replace: true });
    }

    if (!isRefresh) setLoading(true);
    setError('');

    const { data, error: fetchErr } = await supabase
      .from('orders')
      .select('*,items:order_items(*)')
      .eq('id', orderId)
      .maybeSingle();

    if (fetchErr || !data) {
      setError(fetchErr?.message || 'Order not found.');
      setLoading(false);
      return;
    }

    setOrder(data as OrderRecord);

    if (data.shop_id) {
      const { data: shopData } = await supabase
        .from('shops')
        .select('bw_price,color_price')
        .eq('id', data.shop_id)
        .maybeSingle();
      if (shopData) {
        if (typeof shopData.bw_price === 'number') setBwRate(shopData.bw_price);
        if (typeof shopData.color_price === 'number') setColorRate(shopData.color_price);
      }
    }

    setLoading(false);
  }, [orderId, searchParams, setSearchParams]);

  useEffect(() => {
    void fetchOrder(false);
  }, [fetchOrder]);

  async function handleApplyTotal(calculatedTotal: number) {
    if (!order) return;
    setError('');
    setSavedBanner('');

    const { error: updErr } = await supabase
      .from('orders')
      .update({ total: calculatedTotal })
      .eq('id', order.id);

    if (updErr) {
      setError(updErr.message);
      return;
    }

    setOrder((prev) => (prev ? { ...prev, total: calculatedTotal } : prev));
    setSavedBanner(`Saved ₹${calculatedTotal.toFixed(2)} to Order #${order.order_number ?? ''}`);
  }

  async function handleRequestMoreDocs() {
    if (!order) return;
    setError('');
    const { error: reqErr } = await supabase
      .from('orders')
      .update({ status: 'need_more_docs' })
      .eq('id', order.id);
    if (reqErr) {
      setError(reqErr.message);
      return;
    }
    setOrder((prev) => (prev ? { ...prev, status: 'need_more_docs' } : prev));
    setSavedBanner(`Requested remaining docs — Customer Code: ${order.order_number ?? ''}`);
  }

  const files: StudioSourceFile[] = (order?.items ?? []).map((it) => ({
    id: String(it.id),
    name: it.file_name || 'document.pdf',
    filePath: it.file_path || '',
    printType: it.print_type === 'bw' ? 'bw' : 'color',
    sides: it.sides || 'single',
    copies: it.copies || 1,
    pages: it.pages || 1,
  }));

  return (
    <div style={{ maxWidth: '1440px', margin: '0 auto', padding: '12px 16px 24px' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '12px',
          padding: '10px 14px',
          marginBottom: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <Link
            to="/admin"
            className="btn secondary smallbtn"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
          >
            <ArrowLeft size={14} />
            Back to Orders
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Layers size={16} />
            <strong>
              Organize Studio {order?.order_number ? `· Order #${order.order_number}` : ''}
            </strong>
          </div>
          {order?.customer_name && (
            <span className="muted tiny">
              {order.customer_name}
              {order.customer_phone ? ` (${order.customer_phone})` : ''}
            </span>
          )}

            <OwnerStickyAd slotCount={3} />
        <div
          style={{
            background: '#1e293b',
            color: '#f8fafc',
            border: '1px solid #334155',
            borderRadius: '8px',
            padding: '6px 10px',
            fontSize: '11px',
            textAlign: 'center',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          <strong>Ad Slot 2</strong> · High-Speed Laser &amp; Ink
        </div>
        <div
          style={{
            background: '#1e293b',
            color: '#f8fafc',
            border: '1px solid #334155',
            borderRadius: '8px',
            padding: '6px 10px',
            fontSize: '11px',
            textAlign: 'center',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          <strong>Ad Slot 3</strong> · Bulk Paper &amp; Supplies
        </div>
      </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {typeof order?.total === 'number' && (
            <span className="tiny" style={{ fontWeight: 700 }}>
              Current Order Total: ₹{order.total.toFixed(2)}
            </span>
          )}

      {/* Anchored Bottom 3-Slot Ad Strip on Organize Page */}
      <div
        style={{
          position: 'fixed',
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 45,
          background: 'rgba(15, 23, 42, 0.95)',
          borderTop: '1px solid #334155',
          padding: '6px 12px',
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: '8px',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            background: '#1e293b',
            color: '#f8fafc',
            border: '1px solid #334155',
            borderRadius: '8px',
            padding: '6px 10px',
            fontSize: '11px',
            textAlign: 'center',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          <strong>Ad Slot 1</strong> · PrintQR Studio Partner
        </div>
        <div
          style={{
            background: '#1e293b',
            color: '#f8fafc',
            border: '1px solid #334155',
            borderRadius: '8px',
            padding: '6px 10px',
            fontSize: '11px',
            textAlign: 'center',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          <strong>Ad Slot 2</strong> · High-Speed Laser &amp; Ink
        </div>
        <div
          style={{
            background: '#1e293b',
            color: '#f8fafc',
            border: '1px solid #334155',
            borderRadius: '8px',
            padding: '6px 10px',
            fontSize: '11px',
            textAlign: 'center',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          <strong>Ad Slot 3</strong> · Bulk Paper &amp; Supplies
        </div>
      </div>
          {savedBanner && (
            <span
              className="tiny"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                color: '#047857',
                fontWeight: 700,
              }}
            >
              <CheckCircle2 size={14} />
              {savedBanner}
            </span>
          )}

      {/* Anchored Bottom 3-Slot Ad Strip on Organize Page */}
      <div
        style={{
          position: 'fixed',
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 45,
          background: 'rgba(15, 23, 42, 0.95)',
          borderTop: '1px solid #334155',
          padding: '6px 12px',
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: '8px',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            background: '#1e293b',
            color: '#f8fafc',
            border: '1px solid #334155',
            borderRadius: '8px',
            padding: '6px 10px',
            fontSize: '11px',
            textAlign: 'center',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          <strong>Ad Slot 1</strong> · PrintQR Studio Partner
        </div>
        <div
          style={{
            background: '#1e293b',
            color: '#f8fafc',
            border: '1px solid #334155',
            borderRadius: '8px',
            padding: '6px 10px',
            fontSize: '11px',
            textAlign: 'center',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          <strong>Ad Slot 2</strong> · High-Speed Laser &amp; Ink
        </div>
        <div
          style={{
            background: '#1e293b',
            color: '#f8fafc',
            border: '1px solid #334155',
            borderRadius: '8px',
            padding: '6px 10px',
            fontSize: '11px',
            textAlign: 'center',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          <strong>Ad Slot 3</strong> · Bulk Paper &amp; Supplies
        </div>
      </div>
      </div>

      {error && (
        <div className="alert error" style={{ marginBottom: '12px' }}>
          {error}
        </div>
      )}

      {loading ? (
        <div className="card" style={{ padding: '24px', textAlign: 'center' }}>
          Loading order files into Organize Studio...
        </div>
      ) : (
        <PrintStudio
          supabase={supabase}
          orderId={order?.id}
          files={files}
          bwRate={bwRate}
          colorRate={colorRate}
          onApplyTotal={handleApplyTotal}
          onRequestMoreDocs={handleRequestMoreDocs}
          onRefreshFiles={() => fetchOrder(true)}
          onClose={() => navigate('/admin')}
        />
      )}

      <OwnerStickyAd slotCount={3} />
    </div>
  );
};

export default OrganizePage;
