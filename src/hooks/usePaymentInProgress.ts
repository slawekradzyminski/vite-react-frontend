import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { payments } from '../lib/api';
import { isPaymentEnabled } from '../lib/runtimeConfig';
import type { Order } from '../types/order';

const SETTLING_POLL_MS = 2000;

/** The order's card payments (newest first), polled while one of them is still processing. */
export function useOrderPayments(order: Pick<Order, 'id'> | undefined, enabled = true) {
  return useQuery({
    queryKey: ['payments', order?.id],
    queryFn: () => payments.forOrder(order?.id ?? 0),
    enabled: enabled && order !== undefined,
    retry: false,
    refetchInterval: (query) => (query.state.data?.data?.[0]?.status === 'PROCESSING' ? SETTLING_POLL_MS : false),
  });
}

/**
 * True while the latest card payment of a PENDING order is still PROCESSING: the provider may
 * capture it at any moment, so the order can be neither paid again nor cancelled until it settles.
 */
export function usePaymentInProgress(order: Pick<Order, 'id' | 'status'> | undefined) {
  const queryClient = useQueryClient();
  const pending = order?.status === 'PENDING';
  const paymentsQuery = useOrderPayments(order, isPaymentEnabled() && pending);
  const processing = pending && paymentsQuery.data?.data?.[0]?.status === 'PROCESSING';
  // Once it settles the order may have become PAID; show that instead of the stale PENDING.
  const wasProcessing = useRef(false);
  useEffect(() => {
    if (wasProcessing.current && !processing && order) void queryClient.invalidateQueries({ queryKey: ['order', order.id] });
    wasProcessing.current = processing;
  }, [processing, order, queryClient]);
  return processing;
}
