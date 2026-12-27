import { describe, expect, it, vi } from 'vitest';
import { ConversationsService } from '../../src/modules/genie/conversations.service.js';

describe('conversation titles', () => {
  it('derives a short title from the first meaningful request without a model call', async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const service = new ConversationsService({ conversation: { updateMany } } as never);
    await service.titleFromFirstRequest('user-1', 'conversation-1', 'Hi');
    expect(updateMany).not.toHaveBeenCalled();
    await service.titleFromFirstRequest('user-1', 'conversation-1', 'Find vegetarian biryani in Delhi');
    expect(updateMany).toHaveBeenCalledWith({ where: { id: 'conversation-1', userId: 'user-1', title: 'New conversation' }, data: { title: 'Find vegetarian biryani in Delhi' } });
  });
});
