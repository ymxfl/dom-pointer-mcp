export const STORE_EXTENSION_ID = 'jfhgaembhafbffidedhpkmnaajdfeiok';
export const UNPACKED_EXTENSION_ID = 'gkafbfllhjnheodjmlalkcdlgdghdkoa';

export const ALLOWED_EXTENSION_ORIGINS = new Set([
  `chrome-extension://${STORE_EXTENSION_ID}`,
  `chrome-extension://${UNPACKED_EXTENSION_ID}`,
]);

export function isAllowedExtensionOrigin(origin: string | undefined): origin is string {
  return origin !== undefined && ALLOWED_EXTENSION_ORIGINS.has(origin);
}
