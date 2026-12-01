import { act, renderHook, waitFor } from '@testing-library/react';

import '@/i18n/initI18n';

import { useClipboard } from '../useClipboard';

const { showToast } = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock('@/components', () => ({ useToast: () => ({ showToast }) }));

it('reports when clipboard access is unavailable and still copies when it returns', async () => {
  const clipboardDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'clipboard',
  );
  const { result } = renderHook(() => useClipboard());
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: undefined,
  });
  try {
    act(() => result.current('fixture', 'Success', 'Unavailable'));
    expect(showToast).toHaveBeenCalledWith(
      'error',
      'Unavailable',
      'content_copy',
      3000,
    );

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    act(() => result.current('fixture', 'Success', 'Unavailable'));
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        'success',
        'Success',
        'content_copy',
        3000,
      ),
    );
    expect(writeText).toHaveBeenCalledWith('fixture');
  } finally {
    if (clipboardDescriptor)
      Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});
