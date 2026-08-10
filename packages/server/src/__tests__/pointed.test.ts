import {
  createPointedCommands,
  renderPointedResult,
  renderRuntimePointedResult,
  type PointedSelectionStore,
} from '../pointed';
import type {
  ProcessedPointedSelection,
  SelectionSummary,
} from '../types';
import { createSharedState } from './factories/shared-state-factory';

class InMemoryPointedSelectionStore implements PointedSelectionStore {
  public constructor(
    private latest: ProcessedPointedSelection | null,
    private history: ProcessedPointedSelection[],
  ) {}

  public async getPointedSelection(): Promise<ProcessedPointedSelection | null> {
    return this.latest;
  }

  public async getPointedSelectionById(
    selectionId: string,
  ): Promise<ProcessedPointedSelection | null> {
    return this.history.find((selection) => selection.selectionId === selectionId) ?? null;
  }

  public async listPointedSelections(): Promise<SelectionSummary[]> {
    return this.history.map((selection) => ({
      selectionId: selection.selectionId ?? 'latest',
      url: selection.url,
      timestamp: selection.timestamp,
      userNotePreview: selection.userNote,
      elementCount: selection.elements.length,
      screenshotPath: selection.screenshot?.path,
      referenceImageCount: selection.referenceImages?.length,
    }));
  }

  public async clearPointedSelections(selectionId?: string): Promise<number> {
    const removedSelections = selectionId
      ? this.history.filter((selection) => selection.selectionId === selectionId)
      : this.history;
    this.history = selectionId
      ? this.history.filter((selection) => selection.selectionId !== selectionId)
      : [];
    this.latest = this.history[0] ?? null;
    return removedSelections.length;
  }
}

function createStore(): InMemoryPointedSelectionStore {
  const latest = createSharedState(
    {},
    { innerText: 'Visible text', textContent: 'Visible and hidden text' },
    { selectionId: 'sel_latest', userNote: 'latest note' },
  ).data.processedPointedSelection;
  latest.screenshot = {
    path: '/tmp/latest.png',
    mimeType: 'image/png',
    width: 1,
    height: 1,
    capturedAt: latest.timestamp,
  };
  latest.referenceImages = [{
    path: '/tmp/reference.png',
    mimeType: 'image/png',
    width: 1,
    height: 1,
    capturedAt: latest.timestamp,
  }];
  const historic = createSharedState(
    {},
    {},
    { selectionId: 'sel_history', userNote: 'historic note' },
  ).data.processedPointedSelection;
  return new InMemoryPointedSelectionStore(latest, [latest, historic]);
}

describe('pointed command module', () => {
  it('returns the latest selection with requested detail filtering', async () => {
    // Given
    const commands = createPointedCommands(createStore());

    // When
    const result = await commands.get('visible', '0');

    // Then
    expect(result).toMatchObject({
      ok: true,
      selection: {
        selectionId: 'sel_latest',
        elements: [{ innerText: 'Visible text' }],
      },
    });
    expect(result.selection?.elements[0]?.textContent).toBeUndefined();
    expect(result.selection?.elements[0]?.cssProperties).toBeUndefined();
    expect(result.selection?.screenshot?.path).toBe('/tmp/latest.png');
    expect(result.selection?.referenceImages?.[0]?.path).toBe('/tmp/reference.png');
  });

  it('returns the same payload for execute and get', async () => {
    // Given
    const commands = createPointedCommands(createStore());

    // When
    const executeResult = await commands.execute('visible', '1');
    const getResult = await commands.get('visible', '1');

    // Then
    expect(executeResult).toEqual(getResult);
  });

  it('returns a successful null result and localized message when no latest selection exists', async () => {
    // Given
    const commands = createPointedCommands(new InMemoryPointedSelectionStore(null, []));

    // When
    const result = await commands.get();

    // Then
    expect(result).toEqual({ ok: true, selection: null, message: 'selection-unavailable' });
    expect(renderPointedResult(result, 'zh')).toContain('没有可用的选区');
    expect(renderPointedResult(result, 'en')).toContain('No pointed selection is available');
  });

  it('returns a historical selection by id and a null result when it is absent', async () => {
    // Given
    const commands = createPointedCommands(createStore());

    // When
    const found = await commands.use('sel_history', 'none', '1');
    const missing = await commands.use('sel_missing');

    // Then
    expect(found).toMatchObject({
      ok: true,
      selection: { selectionId: 'sel_history' },
    });
    expect(found.selection?.elements[0]?.innerText).toBeUndefined();
    expect(missing).toEqual({ ok: true, selection: null, message: 'selection-unavailable' });
  });

  it('keeps history order and stable JSON keys when listing selections', async () => {
    // Given
    const commands = createPointedCommands(createStore());

    // When
    const result = await commands.list();

    // Then
    expect(result).toEqual({
      ok: true,
      count: 2,
      selections: [
        expect.objectContaining({
          selectionId: 'sel_latest',
          userNotePreview: 'latest note',
          screenshotPath: '/tmp/latest.png',
          referenceImageCount: 1,
        }),
        expect.objectContaining({ selectionId: 'sel_history', userNotePreview: 'historic note' }),
      ],
    });
    expect(renderPointedResult(result, 'en')).toBe('2 pointed selections');
  });

  it('delegates clear to the shared state service so it retains cleanup behavior', async () => {
    // Given
    const commands = createPointedCommands(createStore());

    // When
    const result = await commands.clear('sel_history');

    // Then
    expect(result).toEqual({ ok: true, removed: 1 });
    expect(renderPointedResult(result, 'zh')).toBe('已清理 1 个选区');
  });

  it('uses the runtime language reader for human output without CLI parsing', async () => {
    // Given
    const commands = createPointedCommands(createStore());
    const result = await commands.clear();

    // When
    const humanOutput = await renderRuntimePointedResult(result, async () => 'en');

    // Then
    expect(humanOutput).toBe('Cleared 2 pointed selections');
  });
});
