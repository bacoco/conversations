import { render, screen } from '@testing-library/react';

import { useResponsiveStore } from '@/stores';
import { AppWrapper } from '@/tests/utils';

import { Toast } from '../CustomToast';

it('keeps the file help link available on a mobile screen', () => {
  const previous = useResponsiveStore.getState().isMobile;
  useResponsiveStore.setState({ isMobile: true });
  try {
    render(
      <Toast
        id="fixture"
        type="error"
        message="Unsupported file"
        onClose={vi.fn()}
        actionLabel="Know more"
        actionHref="https://files.example.test/help"
      />,
      { wrapper: AppWrapper },
    );
    expect(screen.getByRole('link', { name: 'Know more' })).toHaveAttribute(
      'href',
      'https://files.example.test/help',
    );
  } finally {
    useResponsiveStore.setState({ isMobile: previous });
  }
});
