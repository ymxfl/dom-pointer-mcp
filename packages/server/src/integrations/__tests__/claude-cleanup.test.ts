import { createClaudeLegacyRemover } from '../claude-cleanup';

describe('Claude legacy MCP cleanup', () => {
  it('executes the non-interactive user-scope removal through the injected seam', async () => {
    // Given
    const execute = jest.fn(async () => undefined);

    // When
    const removed = await createClaudeLegacyRemover(execute)();

    // Then
    expect(removed).toBe(true);
    expect(execute).toHaveBeenCalledWith('claude', ['mcp', 'remove', 'dom-pointer', '-s', 'user']);
  });
});
