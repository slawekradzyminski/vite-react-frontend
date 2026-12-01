import { RemoteElement } from '../../components/microfrontends/RemoteElement';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getDeliveryApiBaseUrl, getDeliveryMfeUrl } from '../../lib/runtimeConfig';

// Every delivery (admin and warehouse roles), rendered by delivery-service's micro-frontend.
export function DeliveriesPage() {
  useDocumentTitle('Deliveries');
  return (
    <div className="space-y-6 pb-10" data-testid="deliveries-page">
      <RemoteElement
        src={getDeliveryMfeUrl()}
        tag="awesome-delivery-list"
        eventPrefix="delivery"
        apiBaseUrl={getDeliveryApiBaseUrl()}
        testId="deliveries-remote"
        unavailableMessage="Deliveries are unavailable right now. Please try again in a moment."
      />
    </div>
  );
}
