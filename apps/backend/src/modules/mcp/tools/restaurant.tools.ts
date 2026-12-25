import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MenuService, RestaurantService } from '../../restaurants/restaurants.service.js';
import { executeTool } from '../mcp.errors.js';
import { menuInput, menuOutput, searchInput, searchOutput } from '../mcp.schemas.js';

export function registerRestaurantTools(server: McpServer, userId: string, restaurants: RestaurantService, menu: MenuService): void {
  server.registerTool('search_restaurants', {
    description: 'Find orderable restaurants and compatible dish summaries. Stored diet and allergens always apply; use includeClosed only to inspect unavailable restaurants.',
    inputSchema: searchInput, outputSchema: searchOutput,
    annotations: { readOnlyHint: true },
  }, async (args) => executeTool(async () => {
    const found = await restaurants.search(userId, args);
    return { ...found, items: found.items.map(({ restaurant, matchingDishes }) => { const { description: _untrustedDescription, ...safeRestaurant } = restaurant; return { restaurant: safeRestaurant, matchingDishes }; }) };
  }));

  server.registerTool('get_menu', {
    description: 'Get compatible dishes for a restaurant, with prices and straight-line ETA. Closed menus can be viewed but cannot be ordered.',
    inputSchema: menuInput, outputSchema: menuOutput,
    annotations: { readOnlyHint: true },
  }, async ({ restaurantId, ...filters }) => executeTool(async () => {
    const result = await menu.list(userId, restaurantId, filters);
    const { description: _untrustedDescription, ...safeRestaurant } = result.restaurant;
    return { ...result, restaurant: safeRestaurant };
  }));
}
