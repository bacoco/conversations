import { baseApiUrl } from './config';
import { getCSRFToken } from './utils';

interface FetchAPIInit extends RequestInit {
  withoutContentType?: boolean;
}

export const fetchAPI = async (
  input: string,
  init?: FetchAPIInit,
  apiVersion = '1.0',
) => {
  const apiUrl = `${baseApiUrl(apiVersion)}${input}`;
  const csrfToken = getCSRFToken();

  const headers = new Headers(init?.headers);
  if (init?.withoutContentType) {
    headers.delete('Content-Type');
  } else if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (csrfToken) {
    headers.set('X-CSRFToken', csrfToken);
  }

  return await fetch(apiUrl, {
    ...init,
    credentials: 'include',
    headers,
  });
};
