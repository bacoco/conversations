import { useResponsiveStore } from '../useResponsiveStore';

it('debounces a burst of resizes and cancels work on cleanup', () => {
  vi.useFakeTimers();
  const close = useResponsiveStore.getState().initializeResizeListener();
  try {
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('resize'));
    expect(vi.getTimerCount()).toBe(1);
    close();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    close();
    vi.useRealTimers();
  }
});
