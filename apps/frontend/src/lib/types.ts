export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type ThemeChoice = 'light' | 'dark' | 'system';
export interface User { id: string; name: string; email: string; accountType: 'standard' | 'eval' }
export interface Profile {
  userId: string; deliveryAddress: string | null; city: string | null; latitude: number | null; longitude: number | null;
  locationSource: string | null; diet: Diet; allergens: string[]; defaultBudget: number | null;
  preferredSpiceLevel: number | null; preferredCuisines: string[]; dislikedIngredients: string[];
}
export interface Restaurant { id: string; name: string; city: string; cuisine: string; rating: number; isOpen: boolean; orderable: boolean }
export interface Dish {
  id: string; restaurantId: string; restaurantName?: string; name: string; price: string; vegType: string;
  spiceLevel: number; allergens: string[]; available: boolean; estimatedDeliveryMinutes?: number | null;
  eta?: { estimatedDeliveryMinutes: number };
}
export interface SearchResult { items: Array<{ restaurant: Restaurant; matchingDishes: Dish[] }>; page: number; hasMore: boolean }
export interface MenuResult { restaurant: Restaurant; items: Dish[]; page: number; hasMore: boolean }
export interface CartItem { dishId: string; name: string; quantity: number; unitPrice: string; subtotal: string; issues: string[] }
export interface Cart { id: string | null; version: number; restaurant: Pick<Restaurant, 'id' | 'name' | 'city' | 'isOpen'> | null; items: CartItem[]; totalAmount: string; eta: { estimatedDeliveryMinutes: number } | null; issues: string[]; defaultBudget: string | null; deliveryAddress?: string; destinationApproximate?: boolean }
export interface Preview { confirmationId: string; expiresAt: string; cartVersion: number; restaurant: Cart['restaurant']; items: CartItem[]; totalAmount: string; estimatedDeliveryMinutes: number; estimatedDeliveryAt: string; deliveryAddress?: string; destinationApproximate?: boolean; requiresExtraConfirmation: boolean }
export type OrderStatus = 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
export interface Order { id: string; status: OrderStatus; totalAmount: string; deliveryAddress: string; estimatedDeliveryAt: string; createdAt: string; nextStatusAt: string | null; items: Array<{ dishId: string; name: string; quantity: number; subtotal: string }>; history: Array<{ newStatus: OrderStatus; previousStatus: OrderStatus | null; createdAt: string }> }
export interface ConversationSummary { id: string; title: string; createdAt: string; updatedAt: string }
export interface ActiveConstraints { diet: Diet | null; allergens: string[]; maxBudget: number | null; maxEtaMinutes: number | null; cuisine: string | null; spiceLevel: number | null }
export interface ConversationDetail extends ConversationSummary { pendingApproval: { state: string; expiresAt: string; totalAmount: string } | null; constraints?: ActiveConstraints; destination?: { city: string; deliveryAddress: string } | null; messages: Array<{ id: string; role: 'user' | 'assistant' | 'tool'; content: { text?: string; calls?: Array<{ kind: string; tool: string; toolCallId: string; code?: string; durationMs?: number }>; presentations?: Array<{ kind: 'catalogue'; toolCallId: string; data: { restaurants?: Restaurant[]; dishes?: Dish[] } }> }; createdAt: string }> }
export interface GenieEvent { kind: 'tool_start' | 'tool_result' | 'tool_failure' | 'catalogue' | 'cart_updated' | 'destination_updated' | 'confirmation_required' | 'order_placed' | 'order_updated' | 'execution_error' | 'complete'; toolCallId?: string; tool?: string; code?: string; data?: Record<string, unknown> }
export type GenieAction = { type: 'add'; dishId: string; quantity?: number; replaceCart?: boolean } | { type: 'set_quantity'; dishId: string; quantity: number } | { type: 'remove'; dishId: string } | { type: 'clear' } | { type: 'preview' } | { type: 'cancel_checkout' };
