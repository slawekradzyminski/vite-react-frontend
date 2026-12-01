import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { OrderDeliveryPage } from './orderDeliveryPage';
import { DeliveriesPage } from '../deliveries/deliveriesPage';

vi.mock('../../components/microfrontends/RemoteElement', () => ({
  RemoteElement: (props: { tag: string; src: string; attributes?: Record<string, string>; testId: string }) => (
    <div data-testid={props.testId} data-tag={props.tag} data-src={props.src} data-order={props.attributes?.['order-id'] ?? ''} />
  ),
}));
vi.mock('../notFound/notFoundPage', () => ({ NotFoundPage: () => <p>page:NotFound</p> }));

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/orders/:id/delivery" element={<OrderDeliveryPage />} />
        <Route path="/deliveries" element={<DeliveriesPage />} />
      </Routes>
    </MemoryRouter>,
  );

describe('delivery pages', () => {
  it('mounts the tracking element for the order with a link back', () => {
    at('/orders/17/delivery');
    const remote = screen.getByTestId('order-delivery-remote');
    expect(remote).toHaveAttribute('data-tag', 'awesome-delivery-tracking');
    expect(remote).toHaveAttribute('data-order', '17');
    expect(remote.getAttribute('data-src')).toMatch(/\/mfe\/delivery\/remote\.js$/);
    expect(screen.getByTestId('order-delivery-back-link')).toHaveAttribute('href', '/orders/17');
    expect(document.title).toContain('Delivery of order #17');
  });

  it('answers an invalid order id with the not-found page', () => {
    at('/orders/abc/delivery');
    expect(screen.getByText('page:NotFound')).toBeInTheDocument();
  });

  it('mounts the delivery list', () => {
    at('/deliveries');
    expect(screen.getByTestId('deliveries-remote')).toHaveAttribute('data-tag', 'awesome-delivery-list');
  });
});
