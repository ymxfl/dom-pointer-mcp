import { readLanguage, type Language } from './i18n/language';
import type {
  ProcessedPointedSelection,
  SelectionSummary,
  SerializedSelection,
} from './types';
import {
  normalizeDetailParameters,
  serializeElement,
} from './utils/element-detail';

export interface PointedSelectionStore {
  getPointedSelection(): Promise<ProcessedPointedSelection | null>;
  getPointedSelectionById(selectionId: string): Promise<ProcessedPointedSelection | null>;
  listPointedSelections(): Promise<SelectionSummary[]>;
  clearPointedSelections(selectionId?: string): Promise<number>;
}

export type PointedGetResult = {
  readonly ok: true;
  readonly selection: SerializedSelection | null;
  readonly message?: 'selection-unavailable';
};

export type PointedListResult = {
  readonly ok: true;
  readonly count: number;
  readonly selections: readonly SelectionSummary[];
};

export type PointedClearResult = {
  readonly ok: true;
  readonly removed: number;
};

export type PointedCommandResult = PointedGetResult | PointedListResult | PointedClearResult;

export type PointedInstallHook = (language: Language) => Promise<void>;

export type PointedCommands = {
  readonly execute: (textDetail?: unknown, cssLevel?: unknown) => Promise<PointedGetResult>;
  readonly get: (textDetail?: unknown, cssLevel?: unknown) => Promise<PointedGetResult>;
  readonly list: () => Promise<PointedListResult>;
  readonly use: (
    selectionId: string,
    textDetail?: unknown,
    cssLevel?: unknown,
  ) => Promise<PointedGetResult>;
  readonly clear: (selectionId?: string) => Promise<PointedClearResult>;
};

function serializeSelection(
  selection: ProcessedPointedSelection,
  textDetail: unknown,
  cssLevel: unknown,
): SerializedSelection {
  const detail = normalizeDetailParameters({ textDetail, cssLevel });
  return {
    selectionId: selection.selectionId,
    userNote: selection.userNote,
    url: selection.url,
    timestamp: selection.timestamp,
    screenshot: selection.screenshot,
    referenceImages: selection.referenceImages,
    elements: selection.elements.map((element) => serializeElement(
      element,
      detail.textDetail,
      detail.cssLevel,
    )),
  };
}

function selectionResult(
  selection: ProcessedPointedSelection | null,
  textDetail?: unknown,
  cssLevel?: unknown,
): PointedGetResult {
  if (selection === null) {
    return { ok: true, selection: null, message: 'selection-unavailable' };
  }

  return {
    ok: true,
    selection: serializeSelection(selection, textDetail, cssLevel),
  };
}

export function createPointedCommands(store: PointedSelectionStore): PointedCommands {
  const get = async (textDetail?: unknown, cssLevel?: unknown): Promise<PointedGetResult> => (
    selectionResult(await store.getPointedSelection(), textDetail, cssLevel)
  );
  return {
    execute: get,
    get,
    async list(): Promise<PointedListResult> {
      const selections = await store.listPointedSelections();
      return { ok: true, count: selections.length, selections };
    },
    async use(
      selectionId: string,
      textDetail?: unknown,
      cssLevel?: unknown,
    ): Promise<PointedGetResult> {
      return selectionResult(
        await store.getPointedSelectionById(selectionId),
        textDetail,
        cssLevel,
      );
    },
    async clear(selectionId?: string): Promise<PointedClearResult> {
      return { ok: true, removed: await store.clearPointedSelections(selectionId) };
    },
  };
}

function unavailableMessage(language: Language): string {
  return language === 'zh'
    ? '没有可用的选区。请先在浏览器中 Option+Click 元素、填写说明后发送。'
    : 'No pointed selection is available. Option+Click elements in the browser, add a note, then send it.';
}

function formatSelectionResult(result: PointedGetResult, language: Language): string {
  if (result.selection === null) return unavailableMessage(language);

  const selectionId = result.selection.selectionId ?? 'latest';
  const elementCount = result.selection.elements.length;
  return language === 'zh'
    ? `已获取选区 ${selectionId}，包含 ${elementCount} 个元素`
    : `Retrieved selection ${selectionId} with ${elementCount} elements`;
}

function formatListResult(result: PointedListResult, language: Language): string {
  if (language === 'en') return `${result.count} pointed selections`;
  return `共 ${result.count} 个选区`;
}

function formatClearResult(result: PointedClearResult, language: Language): string {
  if (language === 'en') return `Cleared ${result.removed} pointed selections`;
  return `已清理 ${result.removed} 个选区`;
}

export function renderPointedResult(
  result: PointedCommandResult,
  language: Language,
): string {
  if ('selection' in result) return formatSelectionResult(result, language);
  if ('selections' in result) return formatListResult(result, language);
  return formatClearResult(result, language);
}

export async function renderRuntimePointedResult(
  result: PointedCommandResult,
  languageReader: () => Promise<Language> = readLanguage,
): Promise<string> {
  return renderPointedResult(result, await languageReader());
}
