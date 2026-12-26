import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MenuService, RestaurantService } from '../../restaurants/restaurants.service.js';
import { executeTool } from '../mcp.errors.js';
import { menuInput, menuOutput, searchInput, searchOutput } from '../mcp.schemas.js';
import { AppError } from '../../../shared/errors/app-error.js';

export function registerRestaurantTools(server: McpServer, userId: string, restaurants: RestaurantService, menu: MenuService): void {
  server.registerTool('search_restaurants', {
    description: 'Find orderable restaurants and compatible dish summaries. Use search for restaurant names or keywords; cuisine is only for cuisine categories. Reuse an existing restaurantId or dishId when already known. Stored diet and allergens always apply; use includeClosed only to inspect unavailable restaurants.',
    inputSchema: searchInput, outputSchema: searchOutput,
    annotations: { readOnlyHint: true },
  }, async (args) => executeTool(async () => {
    const found = await restaurants.search(userId, args);
    return { ...found, items: found.items.map(({ restaurant, matchingDishes }) => { const { description: _untrustedDescription, ...safeRestaurant } = restaurant; return { restaurant: safeRestaurant, matchingDishes }; }) };
  }));

  server.registerTool('get_menu', {
    description: 'Get compatible dishes for an authoritative restaurantId, or look up an authoritative dishId to validate its current price, availability and ETA. Reuse a known ID instead of searching by restaurant name again. Supply exactly one identifier. Closed menus can be viewed but cannot be ordered.',
    inputSchema: menuInput, outputSchema: menuOutput,
    annotations: { readOnlyHint: true },
  }, async ({ restaurantId, dishId, ...filters }) => executeTool(async () => {
    if (Boolean(restaurantId) === Boolean(dishId)) throw AppError.badRequest('Supply exactly one of restaurantId or dishId.', undefined, 'INVALID_MENU_LOOKUP');
    const result = dishId ? await menu.findDish(userId, dishId, filters) : await menu.list(userId, restaurantId!, filters);
    const { description: _untrustedDescription, ...safeRestaurant } = result.restaurant;
    return { ...result, restaurant: safeRestaurant };
  }));
}
