import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { OrderService } from '../../orders/orders.service.js';
import { executeTool } from '../mcp.errors.js';
import { cancelInput, orderOutput, placeInput, placedOutput, previewInput, previewOutput, trackInput } from '../mcp.schemas.js';

export function registerOrderTools(server: McpServer, userId: string, orders: OrderService): void {
  server.registerTool('preview_order', {
    description: 'Quote your cart and create a five-minute confirmation ID. This does not approve or place an order.',
    inputSchema: previewInput, outputSchema: previewOutput,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  }, async (args) => executeTool(() => orders.preview(userId, args)));

  server.registerTool('place_order', {
    description: 'Place an order after explicit customer approval using a valid confirmationId and approval=PLACE_ORDER. Above INR 2000, a first call returns an extraApprovalToken challenge; obtain a separate customer approval before calling again with extraApproval=CONFIRM_HIGH_VALUE and the token.',
    inputSchema: placeInput, outputSchema: placedOutput,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  }, async (args) => executeTool(() => orders.place(userId, args)));

  server.registerTool('track_order', {
    description: 'Track one of your orders, including status history and estimated delivery time.',
    inputSchema: trackInput, outputSchema: orderOutput,
    annotations: { readOnlyHint: true },
  }, async ({ orderId }) => executeTool(() => orders.get(userId, orderId)));

  server.registerTool('cancel_order', {
    description: 'Cancel one of your PLACED or ACCEPTED orders; later states cannot be cancelled.',
    inputSchema: cancelInput, outputSchema: orderOutput,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  }, async ({ orderId, reason }) => executeTool(() => orders.cancel(userId, orderId, reason)));
}
