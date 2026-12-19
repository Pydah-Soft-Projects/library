export const BASE_PATH = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

export function withBasePath(path = '/') {
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (!BASE_PATH) return clean;
  return clean === '/' ? `${BASE_PATH}/` : `${BASE_PATH}${clean}`;
}

export function stripBasePath(pathname = '/') {
  if (BASE_PATH && pathname.startsWith(BASE_PATH)) {
    const rest = pathname.slice(BASE_PATH.length);
    return rest ? (rest.startsWith('/') ? rest : `/${rest}`) : '/';
  }
  return pathname || '/';
}

export function apiUrl(path = '') {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${BASE_PATH}${clean}`;
}
