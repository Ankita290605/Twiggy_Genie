import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CartService } from '../../cart/cart.service.js';
import { executeTool } from '../mcp.errors.js';
import { addInput, cartOutput, removeInput, updateInput, viewInput } from '../mcp.schemas.js';

export function registerCartTools(server: McpServer, userId: string, cart: CartService): void {
  server.registerTool('add_to_cart', {
    description: 'Add a dish to your persistent cart. Refuses unsafe or closed-restaurant dishes and requires replaceCart=true to replace another restaurant.',
    inputSchema: addInput, outputSchema: cartOutput,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  }, async ({ destination, ...input }) => executeTool(() => cart.add(userId, input, destination)));

  server.registerTool('view_cart', {
    description: 'View your cart, exact current-price totals, ETA, and any compatibility issues. Works when the cart is empty.',
    inputSchema: viewInput, outputSchema: cartOutput,
    annotations: { readOnlyHint: true },
  }, async ({ destination }) => executeTool(() => cart.get(userId, destination)));

  server.registerTool('update_cart_item', {
    description: 'Set the quantity of one existing cart dish. Quantity zero removes it and invalidates an older order preview.',
    inputSchema: updateInput, outputSchema: cartOutput,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  }, async ({ dishId, quantity, destination }) => executeTool(() => cart.setQuantity(userId, dishId, quantity, destination)));

  server.registerTool('remove_from_cart', {
    description: 'Remove one dish from your cart and invalidate an older order preview if the cart changes.',
    inputSchema: removeInput, outputSchema: cartOutput,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  }, async ({ dishId, destination }) => executeTool(() => cart.remove(userId, dishId, destination)));

  server.registerTool('clear_cart', {
    description: 'Clear your cart; existing previews become stale when the cart changes.',
    inputSchema: viewInput, outputSchema: cartOutput,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  }, async ({ destination }) => executeTool(() => cart.clear(userId, destination)));
}
