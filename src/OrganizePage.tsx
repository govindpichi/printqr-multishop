import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Layers } from 'lucide-react';
import { supabase, configured } from './supabase';
import PageStudio from './PageStudio';
import { clearStudioDraft, type StudioSourceFile } from './PrintStudio';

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
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '12px' }}>
        <button type="button" className="btn secondary smallbtn" onClick={() => navigate('/admin')}>
          Back to Admin
        </button>
        {typeof order?.total === 'number' && (
          <span className="tiny" style={{ fontWeight: 700 }}>
            Current Order Total: ₹{order.total.toFixed(2)}
          </span>
        )}
      </div>

      {loading ? (
        <div className="card" style={{ padding: '24px', textAlign: 'center' }}>
          Loading order files into Organize Studio...
        </div>
      ) : (
        <PageStudio files={files} onClose={() => navigate('/admin')} />
      )}
    </div>
  );
};
export default OrganizePage;

