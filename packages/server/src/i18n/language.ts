import type { RuntimePaths } from '../runtime/paths';
import { RUNTIME_PATHS } from '../runtime/paths';
import {
  readRuntimeConfig,
  saveLanguage,
  type Language,
} from '../runtime/config-store';

export type { Language };

export async function readLanguage(
  paths: RuntimePaths = RUNTIME_PATHS,
): Promise<Language> {
  return (await readRuntimeConfig(paths)).lang;
}

export async function writeLanguage(
  language: Language,
  paths: RuntimePaths = RUNTIME_PATHS,
): Promise<void> {
  await saveLanguage(language, paths);
}
