import type { PaymentMethod, PaymentStatus } from './printqrTypes';

export interface PaymentAuditEntry {
  id: string;
  timestamp: string;
  actor: 'owner' | 'system';
  previousFinalAmount: number;
  newFinalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  reason?: string;
}

export interface OrderPaymentRecord {
  orderCode: string; // e.g. PQ-123456
  estimatedAmount: number;
  finalAmount: number;
  discountAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  upiId?: string;
  auditTrail: PaymentAuditEntry[];
}

export function buildUpiIntentUrl(
  upiId: string,
  payeeName: string,
  amount: number,
  orderCode: string
): string {
  const params = new URLSearchParams({
    pa: upiId.trim(),
    pn: payeeName.trim() || 'PrintQR Shop',
    am: Math.max(0, amount).toFixed(2),
    cu: 'INR',
    tn: `PrintQR ${orderCode}`,
  });
  return `upi://pay?${params.toString()}`;
}

export function reviseOrderFinalAmount(
  record: OrderPaymentRecord,
  newFinalAmount: number,
  paymentMethod: PaymentMethod,
  paymentStatus: PaymentStatus,
  reason?: string
): OrderPaymentRecord {
  const safeAmount = Math.max(0, Math.round(newFinalAmount * 100) / 100);
  const discountAmount = Math.round((record.estimatedAmount - safeAmount) * 100) / 100;
  const entry: PaymentAuditEntry = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actor: 'owner',
    previousFinalAmount: record.finalAmount,
    newFinalAmount: safeAmount,
    paymentMethod,
    paymentStatus,
    reason,
  };

  return {
    ...record,
    finalAmount: safeAmount,
    discountAmount,
    paymentMethod,
    paymentStatus,
    auditTrail: [...record.auditTrail, entry],
  };
}
