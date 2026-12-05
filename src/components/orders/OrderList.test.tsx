import type { Mock } from 'vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { OrderList } from './OrderList';
import { orders } from '../../lib/api';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrderStatus } from '../../types/order';

vi.mock('../../lib/api', () => ({
  orders: {
    getUserOrders: vi.fn(),
  },
}));

describe('OrderList', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });
  });

  const renderWithProviders = () => {
    return render(
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <OrderList />
        </BrowserRouter>
      </QueryClientProvider>
    );
  };

  it('renders loading state initially', async () => {
    // given
    (orders.getUserOrders as Mock).mockReturnValue(new Promise(() => {}));
    
    // when
    renderWithProviders();
    
    // then
    expect(screen.getByText('Loading orders...')).toBeInTheDocument();
  });

  it('renders error state when API call fails', async () => {
    // given
    (orders.getUserOrders as Mock).mockRejectedValueOnce(new Error('Failed to fetch'));
    
    // when
    renderWithProviders();
    
    // then
    await waitFor(() => {
      expect(screen.getByText('Error loading orders')).toBeInTheDocument();
    });
  });

  it('renders empty state when no orders are returned', async () => {
    // given
    (orders.getUserOrders as Mock).mockResolvedValueOnce({
      data: {
        content: [],
        totalPages: 0,
        totalElements: 0,
        size: 10,
        number: 0,
      },
    });
    
    // when
    renderWithProviders();
    
    // then
    await waitFor(() => {
      expect(screen.getByText("You don't have any orders yet.")).toBeInTheDocument();
    });
  });

  it('renders orders list when orders are returned', async () => {
    // given
    const mockOrders = {
      data: {
        content: [
          {
            id: 1,
            status: 'PENDING' as OrderStatus,
            totalAmount: 39.98,
            createdAt: '2023-01-01T12:00:00Z',
            items: [
              {
                id: 1,
                productId: 1,
                productName: 'Test Product',
                quantity: 2,
                unitPrice: 19.99,
                totalPrice: 39.98,
              }
            ],
          },
          {
            id: 2,
            status: 'DELIVERED' as OrderStatus,
            totalAmount: 59.97,
            createdAt: '2023-01-02T12:00:00Z',
            items: [
              {
                id: 2,
                productId: 2,
                productName: 'Another Product',
                quantity: 3,
                unitPrice: 19.99,
                totalPrice: 59.97,
              }
            ],
          },
        ],
        totalPages: 1,
        totalElements: 3,
        size: 10,
        number: 0,
      },
    };
    
    (orders.getUserOrders as Mock).mockResolvedValueOnce(mockOrders);
    
    // when
    renderWithProviders();
    
    // then
    await waitFor(() => {
      expect(screen.getByText('Your Orders')).toBeInTheDocument();
      expect(screen.getByText('Order #1')).toBeInTheDocument();
      expect(screen.getByText('Order #2')).toBeInTheDocument();
      expect(screen.getByText('PENDING')).toBeInTheDocument();
      expect(screen.getByText('DELIVERED')).toBeInTheDocument();
      expect(screen.getByText('Total: $39.98')).toBeInTheDocument();
      expect(screen.getByText('Total: $59.97')).toBeInTheDocument();
      expect(screen.getAllByText('View Details →').length).toBe(2);
    });
  });

  it('counts the units of each order', async () => {
    // given
    const line = { productId: 1, productName: 'Test Product', quantity: 1, unitPrice: 10, totalPrice: 10 };
    (orders.getUserOrders as Mock).mockResolvedValueOnce({
      data: {
        content: [
          { id: 1, status: 'PENDING' as OrderStatus, totalAmount: 10, createdAt: '2023-01-01T12:00:00Z', items: [{ ...line, id: 1 }] },
          { id: 2, status: 'PAID' as OrderStatus, totalAmount: 20, createdAt: '2023-01-02T12:00:00Z', items: [{ ...line, id: 2 }, { ...line, id: 3, productId: 2 }] },
          { id: 3, status: 'PAID' as OrderStatus, totalAmount: 20, createdAt: '2023-01-03T12:00:00Z', items: [{ ...line, id: 4, quantity: 2, totalPrice: 20 }] },
        ],
        totalPages: 1,
        totalElements: 2,
        size: 10,
        number: 0,
      },
    });

    // when
    renderWithProviders();

    // then
    expect(await screen.findByTestId('order-items-count-1')).toHaveTextContent(/^1 item$/);
    expect(screen.getByTestId('order-items-count-2')).toHaveTextContent(/^2 items$/);
    // One line of two units is two items, not one (explore finding C33).
    expect(screen.getByTestId('order-items-count-3')).toHaveTextContent(/^2 items$/);
  });

  it('filters orders by status when status filter is changed', async () => {
    // given
    const mockOrders = {
      data: {
        content: [
          {
            id: 1,
            status: 'PENDING' as OrderStatus,
            totalAmount: 39.98,
            createdAt: '2023-01-01T12:00:00Z',
            items: [{ id: 1, productId: 1, quantity: 2 }],
          },
        ],
        totalPages: 1,
        totalElements: 1,
        size: 10,
        number: 0,
      },
    };
    
    (orders.getUserOrders as Mock).mockResolvedValue(mockOrders);
    
    // when
    renderWithProviders();
    
    // then
    await waitFor(() => {
      expect(orders.getUserOrders).toHaveBeenCalledWith(0, 10, undefined);
    });
    
    // when - change filter to PENDING
    const statusFilter = await screen.findByLabelText(/filter by status/i);

    fireEvent.change(statusFilter, { target: { value: 'PENDING' } });
    
    // then
    await waitFor(() => {
      expect(orders.getUserOrders).toHaveBeenCalledWith(0, 10, 'PENDING');
    });
    
    // when - change filter back to ALL
    fireEvent.change(statusFilter, { target: { value: 'ALL' } });
    
    // then
    await waitFor(() => {
      expect(orders.getUserOrders).toHaveBeenCalledWith(0, 10, undefined);
    });
  });

  it('changes page when pagination controls are clicked', async () => {
    // given
    const mockOrders = {
      data: {
        content: [
          {
            id: 1,
            status: 'PENDING' as OrderStatus,
            totalAmount: 39.98,
            createdAt: '2023-01-01T12:00:00Z',
            items: [{ id: 1, productId: 1, quantity: 2 }],
          },
        ],
        totalPages: 3,
        totalElements: 25,
        size: 10,
        number: 0,
      },
    };
    
    (orders.getUserOrders as Mock).mockResolvedValue(mockOrders);
    
    // when
    renderWithProviders();
    
    // then
    await waitFor(() => {
      expect(orders.getUserOrders).toHaveBeenCalledWith(0, 10, undefined);
    });
    
    // when - click on page 2
    const pageTwoButton = await screen.findByText('2');

    fireEvent.click(pageTwoButton);
    
    // then
    await waitFor(() => {
      expect(orders.getUserOrders).toHaveBeenCalledWith(1, 10, undefined);
    });
    
    // when - click on next button
    const nextButton = await screen.findByText('Next');

    fireEvent.click(nextButton);
    
    // then
    await waitFor(() => {
      expect(orders.getUserOrders).toHaveBeenCalledWith(2, 10, undefined);
    });
    
    // when - click on previous button
    const previousButton = await screen.findByText('Previous');

    fireEvent.click(previousButton);
    
    // then
    await waitFor(() => {
      expect(orders.getUserOrders).toHaveBeenCalledWith(1, 10, undefined);
    });
  });

  it('disables previous button on first page', async () => {
    // given
    const mockOrders = {
      data: {
        content: [
          {
            id: 1,
            status: 'PENDING' as OrderStatus,
            totalAmount: 39.98,
            createdAt: '2023-01-01T12:00:00Z',
            items: [{ id: 1, productId: 1, quantity: 2 }],
          },
        ],
        totalPages: 3,
        totalElements: 25,
        size: 10,
        number: 0,
      },
    };
    
    (orders.getUserOrders as Mock).mockResolvedValue(mockOrders);
    
    // when
    renderWithProviders();
    
    // then
    const previousButton = await screen.findByText('Previous');
    const nextButton = await screen.findByText('Next');

    expect(previousButton).toBeDisabled();
    expect(nextButton).not.toBeDisabled();
  });

  it('disables next button on last page', async () => {
    // given
    const mockOrders = {
      data: {
        content: [
          {
            id: 1,
            status: 'PENDING' as OrderStatus,
            totalAmount: 39.98,
            createdAt: '2023-01-01T12:00:00Z',
            items: [{ id: 1, productId: 1, quantity: 2 }],
          },
        ],
        totalPages: 3,
        totalElements: 25,
        size: 10,
        number: 2, // Last page (0-indexed)
      },
    };
    
    (orders.getUserOrders as Mock).mockResolvedValue(mockOrders);
    
    // when
    renderWithProviders();
    
    // then
    await waitFor(() => {
      expect(orders.getUserOrders).toHaveBeenCalledWith(0, 10, undefined);
    });

    const pageThreeButton = await screen.findByText('3');
    fireEvent.click(pageThreeButton);

    await waitFor(() => {
      expect(orders.getUserOrders).toHaveBeenCalledWith(2, 10, undefined);
    });

    const nextButton = await screen.findByText('Next');
    const previousButton = await screen.findByText('Previous');

    expect(nextButton).toBeDisabled();
    expect(previousButton).not.toBeDisabled();
  });

  it('resets to page 0 when filter changes', async () => {
    // given
    const mockOrders = {
      data: {
        content: [
          {
            id: 1,
            status: 'PENDING' as OrderStatus,
            totalAmount: 39.98,
            createdAt: '2023-01-01T12:00:00Z',
            items: [{ id: 1, productId: 1, quantity: 2 }],
          },
        ],
        totalPages: 3,
        totalElements: 25,
        size: 10,
        number: 0,
      },
    };
    
    (orders.getUserOrders as Mock).mockResolvedValue(mockOrders);
    
    // when
    renderWithProviders();
    
    // then
    await waitFor(() => {
      expect(orders.getUserOrders).toHaveBeenCalledWith(0, 10, undefined);
    });
    
    // when - go to page 2
    const pageTwoButton = await screen.findByText('2');

    fireEvent.click(pageTwoButton);
    
    // then
    await waitFor(() => {
      expect(orders.getUserOrders).toHaveBeenCalledWith(1, 10, undefined);
    });
    
    // when - change filter
    const statusFilter = await screen.findByLabelText(/filter by status/i);

    fireEvent.change(statusFilter, { target: { value: 'DELIVERED' } });
    
    // then - should reset to page 0
    await waitFor(() => {
      expect(orders.getUserOrders).toHaveBeenCalledWith(0, 10, 'DELIVERED');
    });
  });

  describe('awaiting payment hint', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    const twoOrders = {
      data: {
        content: [
          { id: 1, status: 'PENDING' as OrderStatus, totalAmount: 10, createdAt: '2023-01-01T12:00:00Z', items: [] },
          { id: 2, status: 'PAID' as OrderStatus, totalAmount: 20, createdAt: '2023-01-02T12:00:00Z', items: [] },
        ],
        totalPages: 1,
        totalElements: 2,
      },
    };

    it('marks pending orders as awaiting payment', async () => {
      // given
      (orders.getUserOrders as Mock).mockResolvedValueOnce(twoOrders);

      // when
      renderWithProviders();

      // then
      expect(await screen.findByTestId('order-awaiting-payment-1')).toHaveTextContent('Awaiting payment');
      expect(screen.getByTestId('order-status-1')).toHaveTextContent('PENDING');
      expect(screen.queryByTestId('order-awaiting-payment-2')).not.toBeInTheDocument();
    });

    it('shows no hint when a build disables payment-service', async () => {
      // given
      vi.stubEnv('VITE_PAYMENT_ENABLED', 'false');
      (orders.getUserOrders as Mock).mockResolvedValueOnce(twoOrders);

      // when
      renderWithProviders();

      // then
      expect(await screen.findByTestId('order-status-1')).toBeInTheDocument();
      expect(screen.queryByTestId('order-awaiting-payment-1')).not.toBeInTheDocument();
    });
  });
});
