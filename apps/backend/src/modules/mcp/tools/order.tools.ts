import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { OrderService } from '../../orders/orders.service.js';
import { executeTool } from '../mcp.errors.js';
import { cancelInput, orderOutput, placeInput, placedOutput, previewInput, previewOutput, trackInput } from '../mcp.schemas.js';
import { AppError } from '../../../shared/errors/app-error.js';

export function registerOrderTools(server: McpServer, userId: string, orders: OrderService, requestId: string): void {
  server.registerTool('preview_order', {
    description: 'Quote your cart and create a five-minute confirmation ID. This does not approve or place an order.',
    inputSchema: previewInput, outputSchema: previewOutput,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  }, async (args) => executeTool(() => orders.preview(userId, args), { operation: 'preview_order', requestId }));

  server.registerTool('place_order', {
    description: 'Place an order after explicit customer approval using a valid confirmationId and approval=PLACE_ORDER. Above INR 2000, a first call returns an extraApprovalToken challenge; obtain a separate customer approval before calling again with extraApproval=CONFIRM_HIGH_VALUE and the token.',
    inputSchema: placeInput, outputSchema: placedOutput,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  }, async (args) => executeTool(() => orders.place(userId, args), { operation: 'place_order', requestId }));

  server.registerTool('track_order', {
    description: 'Track one of your orders by orderId or confirmationId, including status history and estimated delivery time. Supply exactly one identifier.',
    inputSchema: trackInput, outputSchema: orderOutput,
    annotations: { readOnlyHint: true },
  }, async ({ orderId, confirmationId }) => executeTool(() => {
    if (Boolean(orderId) === Boolean(confirmationId)) throw AppError.badRequest('Supply exactly one of orderId or confirmationId.', undefined, 'INVALID_ORDER_LOOKUP');
    return orderId ? orders.get(userId, orderId) : orders.getByConfirmation(userId, confirmationId!);
  }));

  server.registerTool('cancel_order', {
    description: 'Cancel one of your PLACED or ACCEPTED orders; later states cannot be cancelled.',
    inputSchema: cancelInput, outputSchema: orderOutput,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  }, async ({ orderId, reason }) => executeTool(() => orders.cancel(userId, orderId, reason)));
}
