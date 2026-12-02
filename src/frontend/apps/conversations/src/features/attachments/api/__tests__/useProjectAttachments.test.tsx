import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { PropsWithChildren } from 'react';

import { fetchAPI } from '@/api';

import {
  KEY_PROJECT_ATTACHMENTS,
  useProjectAttachments,
} from '../useProjectAttachments';

vi.mock('@/api', () => ({ fetchAPI: vi.fn() }));

it.each([
  { uploadState: 'pending', indexState: 'not_indexed', calls: 0 },
  { uploadState: 'analyzing', indexState: 'not_indexed', calls: 1 },
  { uploadState: 'ready', indexState: 'indexing', calls: 1 },
])(
  'polls $calls times when upload is $uploadState and index is $indexState',
  async ({ uploadState, indexState, calls }) => {
    vi.useFakeTimers();
    vi.mocked(fetchAPI).mockClear();
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    const records = [
      {
        id: 'replacement',
        replaces: 'original',
        upload_state: uploadState,
        index_state: indexState,
      },
    ];
    queryClient.setQueryData([KEY_PROJECT_ATTACHMENTS, 'project'], records);
    vi.mocked(fetchAPI).mockImplementation(() =>
      Promise.resolve(Response.json(records)),
    );
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { unmount } = renderHook(() => useProjectAttachments('project'), {
      wrapper,
    });

    try {
      await act(() => vi.advanceTimersByTimeAsync(3001));
      expect(fetchAPI).toHaveBeenCalledTimes(calls);
    } finally {
      unmount();
      queryClient.clear();
      vi.useRealTimers();
    }
  },
);
