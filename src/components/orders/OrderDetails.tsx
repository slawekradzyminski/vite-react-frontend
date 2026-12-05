import { Link, useParams } from 'react-router';
import { OrderFulfilment } from './OrderFulfilment';
import { OrderVat } from './OrderVat';
import { isDeliveryEnabled, isWarehouseEnabled } from '../../lib/runtimeConfig';
import { commerceTransport } from '../../lib/commerceTransport';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { adminOrders, orders } from '../../lib/api';
import { responseStatus, serverMessage } from '../../lib/requestErrors';
import { ReservationCountdown } from './ReservationCountdown';
import type { OrderStatus } from '../../types/order';
import { Role } from '../../types/auth';
import { useState } from 'react';
import { useToast } from '../../hooks/useToast';
import { Surface } from '../ui/surface';
import { Badge } from '../ui/badge';
import { OrderPaymentSection } from '../payments/OrderPaymentPanel';
import { usePaymentInProgress } from '../../hooks/usePaymentInProgress';
import { formatPoints, orderCardLine } from '../../lib/payment';
import { useMoney } from '../../hooks/useMoney';
import { parseRouteId } from '../../lib/routeIds';
import { retryServerErrors } from '../../lib/requestErrors';
import { useMe } from '../../hooks/useMe';
import { ModalDialog } from '../ui/dialog';
import { Button } from '../ui/button';

export const OrderDetails = () => {
  const { formatMoney } = useMoney();
  const { id } = useParams<{ id: string }>();
  // An id that is not a positive safe integer cannot name an order: it is "not found" without a request.
  const orderId = parseRouteId(id) ?? 0;
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // Fetch order details
  const {
    data: orderData,
    isLoading: isLoadingOrder,
    isError: isOrderError,
    error: orderError,
    isFetching: isFetchingOrder,
    refetch: refetchOrder,
  } = useQuery({
    queryKey: ['order', orderId],
    queryFn: () => orders.getOrderById(orderId),
    enabled: orderId > 0,
    retry: retryServerErrors,
  });

  // Fetch user data to check if admin
  const { data: userData } = useMe();

  const isAdmin = userData?.data?.roles?.includes(Role.ADMIN);
  const order = orderData?.data;
  // A card payment that is still processing may capture at any moment: no cancel until it settles.
  const paymentInProgress = usePaymentInProgress(order);

  // State to track the selected status in the dropdown
  const [selectedStatus, setSelectedStatus] = useState<OrderStatus | null>(null);
  // In-app confirmation instead of window.confirm (X-30): styled, testable, and announced as a dialog.
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  // Cancel order mutation
  const cancelOrderMutation = useMutation({
    mutationFn: (orderId: number) => orders.cancelOrder(orderId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['order', orderId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      toast({
        title: 'Order Cancelled',
        description: `Order #${orderId} has been cancelled successfully.`,
        variant: 'success',
      });
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to cancel the order. Please try again.',
        variant: 'error',
      });
    },
  });

  // Lab time control: ends the stock reservation of a PENDING order now (admin only).
  const expireReservationMutation = useMutation({
    mutationFn: (orderId: number) => adminOrders.expireReservation(orderId),
    onSuccess: (response) => {
      queryClient.setQueryData(['order', orderId], response);
      queryClient.invalidateQueries({ queryKey: ['order', orderId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      toast({
        title: 'Reservation expired',
        description: `Order #${orderId} was cancelled and its stock restored.`,
        variant: 'success',
      });
    },
    onError: (error) => {
      toast({
        title: 'Error',
        description: serverMessage(error, 'Unable to expire the reservation.'),
        variant: 'error',
      });
    },
  });

  // Update order status mutation
  const updateStatusMutation = useMutation({
    mutationFn: ({ orderId, status }: { orderId: number; status: OrderStatus }) => 
      orders.updateOrderStatus(orderId, status),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['order', orderId] });
      if (variables.status === 'CANCELLED') {
        queryClient.invalidateQueries({ queryKey: ['products'] });
        queryClient.invalidateQueries({ queryKey: ['inventory'] });
      }
      toast({
        title: 'Status Updated',
        description: `Order status has been updated to ${variables.status}.`,
        variant: 'success',
      });
      setSelectedStatus(null);
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to update order status. Please try again.',
        variant: 'error',
      });
    },
  });

  const effectiveSelectedStatus = selectedStatus ?? order?.status ?? null;
  const isUpdateDisabled =
    updateStatusMutation.isPending || !order || !effectiveSelectedStatus || effectiveSelectedStatus === order.status;

  const handleCancelOrder = () => {
    setConfirmingCancel(true);
  };

  const confirmCancelOrder = () => {
    setConfirmingCancel(false);
    cancelOrderMutation.mutate(orderId);
  };

  const handleStatusChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newStatus = e.target.value as OrderStatus;
    setSelectedStatus(newStatus);
  };
  
  const handleUpdateStatus = () => {
    if (effectiveSelectedStatus && effectiveSelectedStatus !== order?.status) {
      updateStatusMutation.mutate({ orderId, status: effectiveSelectedStatus });
    }
  };

  const getStatusVariant = (status: string) => {
    switch (status) {
      case 'PENDING':
        return 'warning';
      case 'PAID':
        return 'default';
      case 'SHIPPED':
        return 'outline';
      case 'DELIVERED':
        return 'success';
      case 'CANCELLED':
        return 'error';
      default:
        return 'default';
    }
  };

  if (isLoadingOrder) {
    return <Surface variant="muted" padding="message" className="text-center text-slate-500" data-testid="order-details-loading">Loading order details...</Surface>;
  }

  // Only an invalid id or a 404 means the order does not exist. Any other failure (5xx, network,
  // timeout) is shown as an error the user can retry, not as "Order not found".
  if (!order && isOrderError && responseStatus(orderError) !== 404) {
    return (
      <Surface variant="muted" padding="message" className="text-center" data-testid="order-details-error">
        <h1 className="text-lg font-semibold text-red-700" role="alert" data-testid="order-details-error-message">Unable to load the order</h1>
        <p className="mt-2 text-sm text-slate-500">The server could not be reached or failed to answer. Please try again.</p>
        <Button className="mt-4" onClick={() => refetchOrder()} disabled={isFetchingOrder} data-testid="order-details-retry">
          {isFetchingOrder ? 'Retrying...' : 'Retry'}
        </Button>
      </Surface>
    );
  }

  if (!order) {
    return (
      <Surface variant="muted" padding="message" className="text-center text-slate-500" data-testid="order-details-not-found">
        <h1 className="text-lg font-semibold text-slate-700">Order not found</h1>
      </Surface>
    );
  }

  return (
    <Surface variant="default" padding="lg" className="min-w-0" data-testid="order-details">
      <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">Order detail</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950" data-testid="order-details-title">Order #{order.id}</h1>
        </div>
        <Badge
          variant={getStatusVariant(order.status)}
          className="w-fit text-sm font-medium"
          data-testid="order-details-status"
        >
          {order.status}
        </Badge>
      </div>

      <ReservationCountdown order={order} onDeadline={() => { void refetchOrder(); }} />

      <Surface variant="inset" padding="md" className="mb-6" data-testid="order-details-items-section">
        <h2 className="mb-3 text-lg font-semibold text-slate-950" data-testid="order-details-items-title">Items</h2>
        <div className="space-y-4" data-testid="order-details-items-list">
          {order.items.map((item) => (
            <div key={item.id} className="flex min-w-0 flex-col items-start gap-2 border-b border-stone-200 pb-3 last:border-b-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between" data-testid={`order-item-${item.id}`}>
              <div className="min-w-0">
                <p className="[overflow-wrap:anywhere] font-medium text-slate-900" data-testid={`order-item-name-${item.id}`}>{item.productName}</p>
                <p className="text-sm text-slate-500" data-testid={`order-item-price-details-${item.id}`}>{formatMoney(item.unitPrice)} x {item.quantity}</p>
              </div>
              <p className="shrink-0 self-end font-medium text-slate-900 sm:self-auto" data-testid={`order-item-total-${item.id}`}>{formatMoney(item.totalPrice)}</p>
            </div>
          ))}
        </div>
        {order.discountAmount != null && order.discountAmount > 0 && (
          <div className="mt-4 space-y-1 border-t border-stone-200 pt-3 text-sm" data-testid="order-details-discount">
            <div className="flex items-center justify-between"><span className="text-slate-600">Subtotal</span><span data-testid="order-details-subtotal">{formatMoney(order.subtotalAmount ?? order.totalAmount)}</span></div>
            <div className="flex items-center justify-between"><span className="text-slate-600">Coupon {order.couponCode}</span><span className="text-emerald-700" data-testid="order-details-discount-amount">−{formatMoney(order.discountAmount)}</span></div>
          </div>
        )}
        <div className="mt-4 flex items-center justify-between border-t border-stone-200 pt-3" data-testid="order-details-total">
          <p className="font-semibold text-slate-700">Total</p>
          <p className="font-bold text-lg text-slate-950" data-testid="order-details-total-amount">{formatMoney(order.totalAmount)}</p>
        </div>
        {((order.giftCardAmount ?? 0) > 0 || (order.pointsAmount ?? 0) > 0) && (
          // Gift card and points pay part of the total; without these lines Total and Payment disagree.
          <div className="mt-2 space-y-1 text-sm" data-testid="order-details-tenders">
            {(order.giftCardAmount ?? 0) > 0 && (
              <div className="flex items-center justify-between"><span className="text-slate-600">Gift card {order.giftCardCode}</span><span className="text-emerald-700" data-testid="order-details-gift-card">−{formatMoney(order.giftCardAmount ?? 0)}</span></div>
            )}
            {(order.pointsAmount ?? 0) > 0 && (
              <div className="flex items-center justify-between"><span className="text-slate-600">{formatPoints(order.pointsRedeemed ?? 0)} loyalty points</span><span className="text-emerald-700" data-testid="order-details-points">−{formatMoney(order.pointsAmount ?? 0)}</span></div>
            )}
            <div className="flex items-center justify-between font-medium"><span className="text-slate-700" data-testid="order-details-card-label">{orderCardLine(order).label}</span><span className="text-slate-950" data-testid="order-details-card-amount">{formatMoney(orderCardLine(order).amount)}</span></div>
          </div>
        )}
        <OrderVat order={order} />
      </Surface>

      <Surface variant="inset" padding="md" className="mb-6" data-testid="order-details-shipping-section">
        <h2 className="mb-3 text-lg font-semibold text-slate-950" data-testid="order-details-shipping-title">Shipping Address</h2>
        <div className="[overflow-wrap:anywhere] text-slate-700" data-testid="order-details-shipping-address">
          <p data-testid="order-details-address-street">{order.shippingAddress.street}</p>
          <p data-testid="order-details-address-city-state">
            {order.shippingAddress.city}, {order.shippingAddress.state} {order.shippingAddress.zipCode}
          </p>
          <p data-testid="order-details-address-country">{order.shippingAddress.country}</p>
        </div>
      </Surface>

      <OrderPaymentSection order={order} />

      {/* Warehouse tracking and returns are REST-only; GraphQL mode keeps every storefront call on /graphql. */}
      {isWarehouseEnabled() && commerceTransport === 'rest' && <OrderFulfilment order={order} />}

      {/* delivery-service books a delivery once the order is paid; its page is a micro-frontend. */}
      {isDeliveryEnabled() && commerceTransport === 'rest' && order.status !== 'PENDING' && (
        <Link
          to={`/orders/${order.id}/delivery`}
          className="self-start text-sm font-medium text-slate-700 underline underline-offset-4 hover:text-slate-950"
          data-testid="order-details-delivery-link"
        >
          Courier delivery status
        </Link>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" data-testid="order-details-actions">
        {order.status === 'PENDING' && !paymentInProgress && (
          <button
            onClick={handleCancelOrder}
            className="self-start rounded-full border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-100"
            disabled={cancelOrderMutation.isPending}
            data-testid="order-details-cancel-button"
          >
            {cancelOrderMutation.isPending ? 'Cancelling...' : 'Cancel Order'}
          </button>
        )}
        <ModalDialog
          open={confirmingCancel}
          title={`Cancel order #${order.id}?`}
          description="Are you sure you want to cancel this order? Reserved items go back into stock."
          onClose={() => setConfirmingCancel(false)}
          data-testid="order-cancel-dialog"
        >
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmingCancel(false)} data-testid="order-cancel-dialog-keep">
              Keep order
            </Button>
            {/* red-700 on white text: the shared destructive colour misses the 4.5:1 contrast minimum. */}
            <Button type="button" variant="destructive" className="bg-red-700 text-white hover:bg-red-800" onClick={confirmCancelOrder} data-testid="order-cancel-dialog-confirm">
              Cancel order
            </Button>
          </div>
        </ModalDialog>

        {isAdmin && (
          <div className="flex w-full flex-col gap-2 sm:ml-auto sm:w-auto sm:flex-row sm:items-center" data-testid="order-details-admin-controls">
            {order.status === 'PENDING' && (
              <Button
                type="button"
                variant="outline"
                onClick={() => expireReservationMutation.mutate(orderId)}
                disabled={expireReservationMutation.isPending}
                data-testid="order-details-expire-reservation"
              >
                {expireReservationMutation.isPending ? 'Expiring…' : 'Expire reservation now'}
              </Button>
            )}
            <label htmlFor="order-details-status-select" className="text-sm font-medium text-slate-700">Order status</label>
            <select
              id="order-details-status-select"
              value={effectiveSelectedStatus ?? ''}
              onChange={handleStatusChange}
              className="h-11 w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 text-sm text-slate-900 outline-none transition focus:border-slate-300 focus:bg-white sm:w-auto"
              disabled={updateStatusMutation.isPending}
              data-testid="order-details-status-select"
            >
              <option value="PENDING">Pending</option>
              <option value="PAID">Paid</option>
              <option value="SHIPPED">Shipped</option>
              <option value="DELIVERED">Delivered</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            <button
              onClick={handleUpdateStatus}
              className="w-full rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-stone-50 transition hover:bg-slate-800 disabled:bg-stone-300 sm:w-auto"
              disabled={isUpdateDisabled}
              data-testid="order-details-update-status-button"
            >
              {updateStatusMutation.isPending ? 'Updating...' : 'Update'}
            </button>
          </div>
        )}
      </div>
    </Surface>
  );
};

export default OrderDetails;
