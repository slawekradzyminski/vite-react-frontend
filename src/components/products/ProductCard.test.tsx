import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../test/test-utils';
import { ProductCard } from './ProductCard';
import { Product } from '../../types/product';
import { cart } from '../../lib/api';

const mockNavigate = vi.fn();
const mockQueryClient = vi.hoisted(() => ({ invalidateQueries: vi.fn() }));

vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('@tanstack/react-query', async () => {
  const actual = await vi.importActual('@tanstack/react-query');
  return {
    ...actual,
    useQuery: vi.fn().mockImplementation(({ queryKey }) => {
      if (queryKey[0] === 'cart') {
        return {
          data: {
            data: {
              items: [
                { productId: 1, quantity: 2 }
              ],
              totalItems: 2,
              totalPrice: 39.98
            }
          }
        };
      }
      return { data: null };
    }),
    useQueryClient: () => mockQueryClient
  };
});

vi.mock('../../lib/api', () => ({
  cart: {
    addToCart: vi.fn().mockResolvedValue({ data: { id: 1 } }),
    updateCartItem: vi.fn().mockResolvedValue({ data: { id: 1 } }),
    removeFromCart: vi.fn().mockResolvedValue({ data: { id: 1 } }),
    getCart: vi.fn()
  }
}));

describe('ProductCard', () => {
  const mockProduct: Product = {
    id: 1,
    name: 'Test Product',
    description: 'Test Description',
    price: 19.99,
    stockQuantity: 10,
    category: 'Test Category',
    imageUrl: 'test-image.jpg',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const mockOutOfStockProduct: Product = {
    ...mockProduct,
    id: 2,
    stockQuantity: 0
  };

  const mockProductNoImage: Product = {
    ...mockProduct,
    id: 3,
    imageUrl: ''
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders product information correctly', () => {
    // given
    renderWithProviders(<ProductCard product={mockProduct} />);
    
    // then
    expect(screen.getByText('Test Product')).toBeInTheDocument();
    expect(screen.getByText('$19.99')).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAttribute('src', 'test-image.jpg');
  });

  it('shows the average rating of search results', () => {
    // when
    renderWithProviders(<ProductCard product={{ ...mockProduct, averageRating: 4.25, reviewCount: 12 }} />);

    // then
    expect(screen.getByTestId('product-rating')).toHaveTextContent('★ 4.3 (12)');
    expect(screen.getByLabelText('Rated 4.3 out of 5 from 12 reviews')).toBeInTheDocument();
  });

  it('says when a search result has no reviews and hides ratings for plain products', () => {
    // when
    const { unmount } = renderWithProviders(<ProductCard product={{ ...mockProduct, averageRating: null, reviewCount: 0 }} />);

    // then
    expect(screen.getByTestId('product-rating')).toHaveTextContent('No reviews yet');
    unmount();
    renderWithProviders(<ProductCard product={mockProduct} />);
    expect(screen.queryByTestId('product-rating')).not.toBeInTheDocument();
  });

  it('shows out of stock message when stock is 0', () => {
    // given
    renderWithProviders(<ProductCard product={mockOutOfStockProduct} />);
    
    // then
    expect(screen.getByRole('button', { name: /add to cart/i })).toBeDisabled();
  });

  it('updates cart item when Update Cart button is clicked for product already in cart', async () => {
    // given
    const user = userEvent.setup();
    renderWithProviders(<ProductCard product={mockProduct} />);
    
    // when
    await user.click(screen.getByRole('button', { name: /update cart/i }));
    
    // then
    expect(cart.updateCartItem).toHaveBeenCalledWith(1, {
      quantity: 2
    });
    expect(cart.addToCart).not.toHaveBeenCalled();
  });

  it('removes item from cart when Remove button is clicked', async () => {
    // given
    const user = userEvent.setup();
    renderWithProviders(<ProductCard product={mockProduct} />);
    
    // when
    await user.click(screen.getByRole('button', { name: /remove/i }));
    
    // then
    expect(cart.removeFromCart).toHaveBeenCalledWith(1);
    expect(cart.updateCartItem).not.toHaveBeenCalled();
    expect(cart.addToCart).not.toHaveBeenCalled();
  });

  it('disables the Add to Cart button while adding to cart', async () => {
    // given
    let finishUpdate!: () => void;
    vi.mocked(cart.updateCartItem).mockImplementationOnce(() => new Promise(resolve => {
      finishUpdate = () => resolve({} as Awaited<ReturnType<typeof cart.updateCartItem>>);
    }));
    const user = userEvent.setup();
    renderWithProviders(<ProductCard product={mockProduct} />);
    
    // when
    await user.click(screen.getByRole('button', { name: /update cart/i }));
    
    // then
    await waitFor(() => {
      expect(screen.getByText('Adding...')).toBeInTheDocument();
    });

    finishUpdate();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /update cart/i })).not.toBeDisabled();
    });
  });

  it('navigates to product details page when card is clicked', async () => {
    // given
    const user = userEvent.setup();
    renderWithProviders(<ProductCard product={mockProduct} />);
    
    // when
    await user.click(screen.getByText('Test Description'));
    
    // then
    expect(mockNavigate).toHaveBeenCalledWith(`/products/${mockProduct.id}`, { state: { productsSearch: '' } });
  });

  it('exposes the product name as a keyboard reachable link to the details page', async () => {
    // given
    const user = userEvent.setup();
    renderWithProviders(<ProductCard product={mockProduct} />);
    const link = screen.getByRole('link', { name: 'Test Product' });

    // when
    await user.tab();

    // then
    expect(link).toHaveFocus();
    expect(link).toHaveAttribute('href', '/products/1');
    expect(screen.getByTestId('product-name')).toContainElement(link);
  });

  it('lets the name link navigate without triggering the card handler', async () => {
    // given
    const user = userEvent.setup();
    renderWithProviders(<ProductCard product={mockProduct} />);

    // when
    await user.click(screen.getByRole('link', { name: 'Test Product' }));

    // then
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/products/1');
  });

  it('names quantity and cart controls after the product', async () => {
    // given
    const user = userEvent.setup();
    renderWithProviders(<ProductCard product={mockProduct} />);
    const quantity = screen.getByTestId('product-quantity-value');

    // when
    await user.click(screen.getByRole('button', { name: 'Increase quantity of Test Product' }));

    // then
    expect(screen.getByRole('group', { name: 'Quantity of Test Product' })).toContainElement(quantity);
    expect(quantity).toHaveAttribute('aria-live', 'polite');
    expect(quantity).toHaveTextContent('3');
    expect(screen.getByRole('button', { name: 'Decrease quantity of Test Product' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Test Product from cart' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Update Cart' })).toHaveAccessibleDescription('Test Product');
  });

  it('prevents navigation when Add to Cart button is clicked', async () => {
    // given
    const user = userEvent.setup();
    renderWithProviders(<ProductCard product={mockProduct} />);
    
    // when
    await user.click(screen.getByRole('button', { name: /update cart/i }));
    
    // then
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('prevents navigation when Remove button is clicked', async () => {
    // given
    const user = userEvent.setup();
    renderWithProviders(<ProductCard product={mockProduct} />);
    
    // when
    await user.click(screen.getByRole('button', { name: /remove/i }));
    
    // then
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('prevents navigation when quantity buttons are clicked', async () => {
    // given
    const user = userEvent.setup();
    renderWithProviders(<ProductCard product={mockProduct} />);
    
    // when
    await user.click(screen.getByRole('button', { name: /increase quantity/i }));
    
    // then
    expect(mockNavigate).not.toHaveBeenCalled();
    
    // when
    await user.click(screen.getByRole('button', { name: /decrease quantity/i }));
    
    // then
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shows no image placeholder when imageUrl is not provided', () => {
    // given
    renderWithProviders(<ProductCard product={mockProductNoImage} />);
    
    // then
    expect(screen.getByText('No image available')).toBeInTheDocument();
  });

  it('renders relative image paths without rewriting them', () => {
    renderWithProviders(
      <ProductCard product={{ ...mockProduct, imageUrl: '/images/iphone.png' }} />
    );

    expect(screen.getByRole('img')).toHaveAttribute('src', '/images/iphone.png');
  });

  it('displays current cart quantity for the product', () => {
    // given
    renderWithProviders(<ProductCard product={mockProduct} />);
    
    // then
    expect(screen.getByText('2 in cart')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /update cart/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /remove/i })).toBeInTheDocument();
  });

  it('says "Out of stock" instead of offering quantity controls', () => {
    // when
    renderWithProviders(<ProductCard product={mockOutOfStockProduct} />);

    // then
    expect(screen.getByTestId('product-out-of-stock')).toHaveTextContent('Out of stock');
    expect(screen.queryByTestId('product-increase-quantity')).not.toBeInTheDocument();
    expect(screen.queryByTestId('product-decrease-quantity')).not.toBeInTheDocument();
    expect(screen.getByTestId('product-add-button')).toBeDisabled();
  });

  it('keeps the quantity between 1 and the stock', async () => {
    // given
    const user = userEvent.setup();
    renderWithProviders(<ProductCard product={{ ...mockProduct, id: 9, stockQuantity: 2 }} />);
    const decrease = screen.getByTestId('product-decrease-quantity');
    const increase = screen.getByTestId('product-increase-quantity');

    // then
    expect(decrease).toBeDisabled();

    // when
    await user.click(increase);

    // then
    expect(screen.getByTestId('product-quantity-value')).toHaveTextContent('2');
    expect(increase).toBeDisabled();
    expect(decrease).toBeEnabled();
  });

  it('never turns the add button into a second Remove button for a product in the cart', async () => {
    // given
    const user = userEvent.setup();
    renderWithProviders(<ProductCard product={mockProduct} />);

    // when
    await user.click(screen.getByTestId('product-decrease-quantity')); // 2 -> 1
    await user.click(screen.getByTestId('product-decrease-quantity'));

    // then
    expect(screen.getByTestId('product-quantity-value')).toHaveTextContent('1');
    expect(screen.getByTestId('product-add-button')).toHaveTextContent('Update Cart');
    expect(screen.getAllByRole('button', { name: /remove/i })).toHaveLength(1);
  });

  it('formats prices with thousands separators', () => {
    // when
    renderWithProviders(<ProductCard product={{ ...mockProduct, price: 1999.99 }} />);

    // then
    expect(screen.getByTestId('product-price')).toHaveTextContent('$1,999.99');
  });

  it('lets a product with a single piece left be added', () => {
    // when
    renderWithProviders(<ProductCard product={{ ...mockProduct, id: 8, stockQuantity: 1 }} />);

    // then
    expect(screen.queryByTestId('product-out-of-stock')).not.toBeInTheDocument();
    expect(screen.getByTestId('product-add-button')).toBeEnabled();
  });

  it('decreases a larger quantity one step at a time', async () => {
    // given
    const user = userEvent.setup();
    renderWithProviders(<ProductCard product={{ ...mockProduct, id: 7 }} />);
    await user.click(screen.getByTestId('product-increase-quantity'));
    await user.click(screen.getByTestId('product-increase-quantity')); // 3

    // when
    await user.click(screen.getByTestId('product-decrease-quantity'));

    // then
    expect(screen.getByTestId('product-quantity-value')).toHaveTextContent('2');
  });

  it('refreshes the cart after adding a product', async () => {
    // given
    const user = userEvent.setup();
    renderWithProviders(<ProductCard product={{ ...mockProduct, id: 5 }} />);

    // when
    await user.click(screen.getByTestId('product-add-button'));

    // then
    await waitFor(() => expect(cart.addToCart).toHaveBeenCalledWith({ productId: 5, quantity: 1 }));
    expect(mockQueryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['cart'] });
  });

  it('B26 in bug mode', async () => {
    // given
    window.__APP_CONFIG__ = { mode: 'training' };
    const user = userEvent.setup();
    renderWithProviders(<ProductCard product={{ ...mockProduct, id: 5 }} />);

    // when
    await user.click(screen.getByTestId('product-add-button'));

    // then
    await waitFor(() => expect(cart.addToCart).toHaveBeenCalledWith({ productId: 5, quantity: 1 }));
    expect(mockQueryClient.invalidateQueries).not.toHaveBeenCalled();
  });
});
