import fetchMock from 'fetch-mock';

import { fetchAPI } from '@/api';

describe('fetchAPI', () => {
  beforeEach(() => {
    fetchMock.restore();
  });

  it('adds correctly the basename', () => {
    fetchMock.mock('http://test.jest/api/v1.0/some/url', 200);

    void fetchAPI('some/url');

    expect(fetchMock.lastUrl()).toEqual('http://test.jest/api/v1.0/some/url');
  });

  it('adds the credentials automatically', () => {
    fetchMock.mock('http://test.jest/api/v1.0/some/url', 200);

    void fetchAPI('some/url', { body: 'some body' });

    const options = fetchMock.lastOptions();
    expect(options).toMatchObject({
      body: 'some body',
      credentials: 'include',
    });
    expect(
      new Headers(options?.headers as HeadersInit | undefined).get(
        'content-type',
      ),
    ).toBe('application/json');
  });

  it('forwards a Headers object and keeps the default content type', async () => {
    fetchMock.mock('http://test.jest/api/v1.0/some/url', 200);

    await fetchAPI('some/url', {
      headers: new Headers({ Accept: 'text/plain' }),
    });

    const headers = new Headers(
      fetchMock.lastOptions()?.headers as HeadersInit | undefined,
    );
    expect(headers.get('accept')).toBe('text/plain');
    expect(headers.get('content-type')).toBe('application/json');
  });

  it('check the versioning', () => {
    fetchMock.mock('http://test.jest/api/v2.0/some/url', 200);

    void fetchAPI('some/url', {}, '2.0');

    expect(fetchMock.lastUrl()).toEqual('http://test.jest/api/v2.0/some/url');
  });

  it('removes Content-Type header when withoutContentType is true', async () => {
    fetchMock.mock('http://test.jest/api/v1.0/some/url', 200);

    await fetchAPI('some/url', { withoutContentType: true });

    const options = fetchMock.lastOptions();
    expect(
      new Headers(options?.headers as HeadersInit | undefined).has(
        'content-type',
      ),
    ).toBe(false);
  });
});
