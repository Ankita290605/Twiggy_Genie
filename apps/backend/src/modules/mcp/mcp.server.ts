import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CartService } from '../cart/cart.service.js';
import type { OrderService } from '../orders/orders.service.js';
import type { MenuService, RestaurantService } from '../restaurants/restaurants.service.js';
import { registerCartTools } from './tools/cart.tools.js';
import { registerOrderTools } from './tools/order.tools.js';
import { registerRestaurantTools } from './tools/restaurant.tools.js';
import type { ProfileService } from '../profile/profile.service.js';
import { registerPreferenceTools } from './tools/preference.tools.js';

export interface McpServices { restaurants: RestaurantService; menu: MenuService; cart: CartService; orders: OrderService; profiles: ProfileService; }

/** New server per HTTP request keeps verified identity request-scoped in stateless mode. */
export function createMcpServer(userId: string, services: McpServices, requestId: string): McpServer {
  const server = new McpServer({ name: 'twiggy-genie', version: '0.1.0' }, { capabilities: { tools: {} }, maxToolInputElements: 250 });
  registerRestaurantTools(server, userId, services.restaurants, services.menu);
  registerCartTools(server, userId, services.cart);
  registerOrderTools(server, userId, services.orders, requestId);
  registerPreferenceTools(server, userId, services.profiles);
  return server;
}
