import { Link, useParams } from 'react-router';
import { RemoteElement } from '../../components/microfrontends/RemoteElement';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getDeliveryApiBaseUrl, getDeliveryMfeUrl } from '../../lib/runtimeConfig';
import { parseRouteId } from '../../lib/routeIds';
import { NotFoundPage } from '../notFound/notFoundPage';

// The delivery of one order, rendered by delivery-service's micro-frontend.
export function OrderDeliveryPage() {
  const { id } = useParams<{ id: string }>();
  const orderId = parseRouteId(id);
  useDocumentTitle(orderId === null ? 'Delivery' : `Delivery of order #${orderId}`);
  if (orderId === null) {
    return <NotFoundPage />;
  }
  return (
    <div className="space-y-6 pb-10" data-testid="order-delivery-page">
      <Link
        to={`/orders/${orderId}`}
        className="text-sm font-medium text-slate-600 hover:text-slate-950"
        data-testid="order-delivery-back-link"
      >
        ← Order #{orderId}
      </Link>
      <RemoteElement
        src={getDeliveryMfeUrl()}
        tag="awesome-delivery-tracking"
        eventPrefix="delivery"
        apiBaseUrl={getDeliveryApiBaseUrl()}
        attributes={{ 'order-id': String(orderId) }}
        testId="order-delivery-remote"
        unavailableMessage="Delivery tracking is unavailable right now. Please try again in a moment."
      />
    </div>
  );
}
