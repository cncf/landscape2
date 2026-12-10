/** Strips an optional configured `base_path` prefix from a dev request pathname. */
export const resolveKioskDevPath = (pathname, basePath) => {
  const normalizedBase = basePath ? `/${basePath.replace(/^\/+|\/+$/g, '')}` : '';
  if (normalizedBase !== '/' && normalizedBase !== '') {
    if (pathname === normalizedBase) return '/';
    if (pathname.startsWith(`${normalizedBase}/`)) return pathname.slice(normalizedBase.length);
  }
  return pathname;
};
