import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { CheckoutDialog } from '../src/features/checkout/CheckoutDialog';
import { CartPanel } from '../src/features/cart/CartPanel';
import { ProfileEditor } from '../src/features/profile/ProfileEditor';
import { useWorkspace } from '../src/providers/WorkspaceProvider';
import { useAuth } from '../src/providers/AuthProvider';
import { api } from '../src/lib/api/client';

vi.mock('../src/providers/WorkspaceProvider', () => ({ useWorkspace: vi.fn() }));
vi.mock('../src/providers/AuthProvider', () => ({ useAuth: vi.fn() }));
vi.mock('../src/components/ui/ThemeSelect', () => ({ ThemeSelect: () => null }));
vi.mock('../src/lib/api/client', async (load) => ({ ...await load<typeof import('../src/lib/api/client')>(), api: { updateProfile: vi.fn(), cart: vi.fn(), conversation: vi.fn() }, queryKeys: { profile: ['profile'], cart: ['cart'], conversation: (id: string) => ['conversation', id] } }));

const profile = { userId: 'u1', diet: 'veg' as const, allergens: [], city: 'Bengaluru', deliveryAddress: 'Old address', latitude: 12.9, longitude: 77.6, locationSource: 'user', defaultBudget: 500, preferredSpiceLevel: null, preferredCuisines: [], dislikedIngredients: [] };
const preview = { confirmationId: 'server-confirmation', expiresAt: new Date(Date.now() + 60000).toISOString(), cartVersion: 1, restaurant: { id: 'R001', name: 'Garden Table', city: 'Bengaluru', isOpen: true }, items: [{ dishId: 'D0001', name: 'Dosa', quantity: 1, unitPrice: '90.00', subtotal: '90.00', issues: [] }], totalAmount: '90.00', estimatedDeliveryMinutes: 30, estimatedDeliveryAt: new Date(Date.now() + 1800000).toISOString(), deliveryAddress: 'Old address', requiresExtraConfirmation: false };
const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;

beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.mocked(useAuth).mockReturnValue({ session: { user: { id: 'u1', name: 'Test', email: 'test@example.test', accountType: 'standard' }, profile }, loading: false, login: vi.fn(), signup: vi.fn(), logout: vi.fn(), setProfile: vi.fn() });
});

describe('checkout and location UI', () => {
  it('dismisses checkout with X or Escape without cancelling server approval', () => {
    const setPreview = vi.fn();
    const action = vi.fn();
    vi.mocked(useWorkspace).mockReturnValue({ preview, previewStage: 'normal', setPreview, action, liveTurn: null, setCartOpen: vi.fn() } as unknown as ReturnType<typeof useWorkspace>);
    const first = render(<CheckoutDialog />);
    fireEvent.click(screen.getByRole('button', { name: 'Close Review your order' }));
    expect(setPreview).toHaveBeenCalledWith(null);
    expect(action).not.toHaveBeenCalled();
    first.unmount();
    render(<CheckoutDialog />);
    fireEvent(screen.getByRole('dialog', { name: 'Review your order' }), new Event('cancel', { bubbles: true, cancelable: true }));
    expect(setPreview).toHaveBeenCalledTimes(2);
    expect(action).not.toHaveBeenCalled();
  });

  it('cancels server approval only when the user explicitly chooses to edit the cart', async () => {
    const setPreview = vi.fn();
    const setCartOpen = vi.fn();
    const action = vi.fn(async () => ({ events: [] }));
    vi.mocked(useWorkspace).mockReturnValue({ preview, previewStage: 'normal', setPreview, action, liveTurn: null, setCartOpen } as unknown as ReturnType<typeof useWorkspace>);
    render(<CheckoutDialog />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel checkout & edit cart' }));
    await waitFor(() => expect(action).toHaveBeenCalledWith({ type: 'cancel_checkout' }));
    expect(setPreview).toHaveBeenCalledWith(null);
    expect(setCartOpen).toHaveBeenCalledWith(true);
  });

  it('shows the exact overage for the active conversation without changing the persistent cart', async () => {
    vi.mocked(useWorkspace).mockReturnValue({ activeId: 'active-conversation', action: vi.fn(), actionBusy: false, setMenuId: vi.fn(), setCartOpen: vi.fn() } as unknown as ReturnType<typeof useWorkspace>);
    vi.mocked(api.cart).mockResolvedValue({ id: 'cart-1', version: 4, restaurant: { id: 'R001', name: 'Garden Table', city: 'Bengaluru', isOpen: true }, items: [{ dishId: 'D0001', name: 'Dosa', quantity: 9, unitPrice: '260.00', subtotal: '2340.00', issues: [] }], totalAmount: '2340.00', issues: [], eta: null, defaultBudget: '500.00' });
    vi.mocked(api.conversation).mockResolvedValue({ conversation: { id: 'active-conversation', title: 'Current order', createdAt: '2026-12-27T00:00:00.000Z', updatedAt: '2026-12-27T00:00:00.000Z', pendingApproval: null, messages: [], constraints: { maxBudget: 1000, allergens: [], diet: null, maxEtaMinutes: null, cuisine: null, spiceLevel: null }, destination: null } });
    render(<MemoryRouter><CartPanel /></MemoryRouter>, { wrapper });
    expect((await screen.findByRole('alert')).textContent).toMatch(/exceeds this conversation's budget by ₹1340\.00.*Reduce quantities, remove items/i);
    expect(api.cart).toHaveBeenCalledOnce();
  });
  it.each(['normal', 'high_value'] as const)('%s approval sends one explicit chat turn and no direct order write', async (stage) => {
    const sendMessage = vi.fn(async () => undefined);
    vi.mocked(useWorkspace).mockReturnValue({ preview: { ...preview, requiresExtraConfirmation: stage === 'high_value' }, previewStage: stage, setPreview: vi.fn(), sendMessage, action: vi.fn(), liveTurn: null, setCartOpen: vi.fn() } as unknown as ReturnType<typeof useWorkspace>);
    render(<CheckoutDialog />);
    expect(screen.getByText('server-confirmation'.slice(0, 8), { exact: false })).toBeTruthy();
    if (stage === 'high_value') expect(screen.getByText(/second, separate approval/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: stage === 'high_value' ? 'Confirm again & place' : 'Confirm order' }));
    await waitFor(() => expect(sendMessage).toHaveBeenCalledOnce());
    expect(sendMessage).toHaveBeenCalledWith('Yes, place my order.');
  });

  it('blocks repeat approval clicks while a server turn is in progress', async () => {
    const sendMessage = vi.fn(() => new Promise<void>(() => undefined));
    vi.mocked(useWorkspace).mockReturnValue({ preview: { ...preview, totalAmount: '2000.01', requiresExtraConfirmation: true }, previewStage: 'high_value', setPreview: vi.fn(), sendMessage, action: vi.fn(), liveTurn: null, setCartOpen: vi.fn() } as unknown as ReturnType<typeof useWorkspace>);
    render(<CheckoutDialog />);
    const confirm = screen.getByRole('button', { name: 'Confirm again & place' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(sendMessage).toHaveBeenCalledOnce();
    expect(confirm).toHaveProperty('disabled', true);
  });

  it('disables approval when the server preview has expired', () => {
    const sendMessage = vi.fn();
    vi.mocked(useWorkspace).mockReturnValue({ preview: { ...preview, expiresAt: new Date(Date.now() - 1000).toISOString() }, previewStage: 'normal', setPreview: vi.fn(), sendMessage, action: vi.fn(), liveTurn: null, setCartOpen: vi.fn() } as unknown as ReturnType<typeof useWorkspace>);
    render(<CheckoutDialog />);
    const confirm = screen.getByRole('button', { name: 'Confirm order' });
    expect(confirm).toHaveProperty('disabled', true);
    fireEvent.click(confirm);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('handles denied geolocation and clears stale coordinates when the address changes', async () => {
    const setProfile = vi.fn();
    vi.mocked(useAuth).mockReturnValue({ ...vi.mocked(useAuth)(), setProfile });
    vi.mocked(useWorkspace).mockReturnValue({ setPreview: vi.fn() } as unknown as ReturnType<typeof useWorkspace>);
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: (_ok: unknown, fail: (reason: { code: number }) => void) => fail({ code: 1 }) } });
    vi.mocked(api.updateProfile).mockResolvedValue({ profile: { ...profile, deliveryAddress: 'New address', latitude: null, longitude: null } });
    render(<ProfileEditor />, { wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Use my current location' }));
    expect(screen.getByRole('alert').textContent).toContain('permission was denied');
    fireEvent.change(screen.getByLabelText('Delivery address'), { target: { value: 'New address' } });
    fireEvent.click(screen.getByText(/I confirm this is the address/));
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(api.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ deliveryAddress: 'New address', latitude: null, longitude: null })));
  });
});
