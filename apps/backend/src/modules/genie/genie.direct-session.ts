import { AppError } from '../../shared/errors/app-error.js';
import type { McpServices } from '../mcp/mcp.server.js';
import { addInput, menuInput, previewInput, removeInput, updateInput, viewInput } from '../mcp/mcp.schemas.js';
import type { GenieMcpToolName } from './genie.mcp-client.js';

/** Deterministic browser actions use the same guarded commerce services as MCP tools. */
export class GenieDirectSession {
  constructor(private readonly userId: string, private readonly services: McpServices) {}

  async call(name: GenieMcpToolName, args: Record<string, unknown> = {}, signal?: AbortSignal): Promise<Record<string, unknown>> {
    if (signal?.aborted) throw AppError.serviceUnavailable('The action timed out.', 'GENIE_TIMEOUT');
    const { cart, menu, orders } = this.services;
    switch (name) {
      case 'get_menu': {
        const { restaurantId, dishId, ...filters } = menuInput.parse(args);
        if (Boolean(restaurantId) === Boolean(dishId)) throw AppError.badRequest('Supply exactly one of restaurantId or dishId.', undefined, 'INVALID_MENU_LOOKUP');
        const found = dishId ? await menu.findDish(this.userId, dishId, filters) : await menu.list(this.userId, restaurantId!, filters);
        const { description: _untrustedDescription, ...restaurant } = found.restaurant;
        return { ...found, restaurant };
      }
      case 'view_cart': viewInput.parse(args); return cart.get(this.userId);
      case 'add_to_cart': return cart.add(this.userId, addInput.parse(args));
      case 'update_cart_item': {
        const { dishId, quantity } = updateInput.parse(args);
        return cart.setQuantity(this.userId, dishId, quantity);
      }
      case 'remove_from_cart': return cart.remove(this.userId, removeInput.parse(args).dishId);
      case 'clear_cart': viewInput.parse(args); return cart.clear(this.userId);
      case 'preview_order': return orders.preview(this.userId, previewInput.parse(args));
      default: throw AppError.badRequest('This action requires the authenticated MCP workflow.', undefined, 'DIRECT_TOOL_UNAVAILABLE');
    }
  }
}
