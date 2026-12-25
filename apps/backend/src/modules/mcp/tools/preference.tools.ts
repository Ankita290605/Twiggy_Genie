import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ProfileService } from '../../profile/profile.service.js';
import { executeTool } from '../mcp.errors.js';
import { preferencesInput, preferencesOutput, viewInput } from '../mcp.schemas.js';

export function registerPreferenceTools(server: McpServer, userId: string, profiles: ProfileService): void {
  server.registerTool('get_preferences', {
    description: 'Read your saved diet, allergens, budget, spice, cuisines and disliked ingredients. Disliked ingredients are best-effort because ingredient lists are incomplete.',
    inputSchema: viewInput, outputSchema: preferencesOutput,
    annotations: { readOnlyHint: true },
  }, async () => executeTool(() => profiles.getPreferences(userId)));

  server.registerTool('update_preferences', {
    description: 'Save only explicitly requested long-term spice, cuisine, disliked-ingredient or default-budget preferences. Diet and allergen safety restrictions cannot be changed here.',
    inputSchema: preferencesInput, outputSchema: preferencesOutput,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  }, async (args) => executeTool(() => profiles.updatePreferences(userId, args)));
}
