import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { hasPlaceholders, parseFillStep } from '../coach/coachApi';
import { PromptFillView } from '../fill/PromptFillView';
import { usePromptToolkitStore } from '../stores/usePromptToolkitStore';

const { showToast } = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock('@/components/ToastProvider', () => ({
  useToast: () => ({ showToast }),
}));

const completion = (content: object) =>
  new Response(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(content) } }],
    }),
    { status: 200 },
  );

const TEMPLATE = 'Write an email to [recipient] about [topic].';

describe('guided prompt filling', () => {
  const setChatInput = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    usePromptToolkitStore.setState({
      setChatInput,
      fill: { template: TEMPLATE, title: 'Email' },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('spots what is left to fill in', () => {
    expect(hasPlaceholders(TEMPLATE)).toBe(true);
    expect(hasPlaceholders('Write an email to my team.')).toBe(false);
    expect(parseFillStep({ final_prompt: ' Done. ' })).toEqual({
      kind: 'final',
      prompt: 'Done.',
    });
    expect(() => parseFillStep({})).toThrow();
  });

  it('asks the questions, then puts the complete prompt in the chat', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        completion({ message: 'Who is it for?', suggestions: ['My team'] }),
      )
      .mockResolvedValueOnce(
        completion({
          final_prompt: 'Write an email to my team about the move.',
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(<PromptFillView template={TEMPLATE} title="Email" />);

    expect(await screen.findByText('Who is it for?')).toBeInTheDocument();
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.body as string).toContain('[recipient]');
    expect(init.body as string).toContain('openweight-medium');

    fireEvent.click(screen.getByRole('button', { name: 'My team' }));

    expect(
      await screen.findByText('Write an email to my team about the move.'),
    ).toBeInTheDocument();
    const [, second] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(second.body as string).toContain('My team');

    fireEvent.click(screen.getByRole('button', { name: 'Use this prompt' }));
    expect(setChatInput).toHaveBeenCalledWith(
      'Write an email to my team about the move.',
    );
    expect(usePromptToolkitStore.getState().fill).toBeNull();
  });

  it('keeps the answered question once and retries the same request after a 503', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(completion({ message: 'What is the name?' }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(completion({ message: 'What did they achieve?' }));
    vi.stubGlobal('fetch', fetchMock);
    render(<PromptFillView template={TEMPLATE} title="Annual review" />);

    await screen.findByText('What is the name?');
    fireEvent.change(screen.getByRole('textbox', { name: 'Your answer' }), {
      target: { value: 'Toto' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await screen.findByRole('alert');
    expect(screen.getAllByText('What is the name?')).toHaveLength(1);
    expect(screen.getByText('Toto')).toBeInTheDocument();
    expect(
      screen.queryByRole('textbox', { name: 'Your answer' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(
      await screen.findByText('What did they achieve?'),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls[2][1].body).toBe(
      fetchMock.mock.calls[1][1].body,
    );
  });

  it('reports a denied copy and lets the user copy the same prompt again', async () => {
    const finalPrompt = 'Write a summary of the meeting.';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(completion({ final_prompt: finalPrompt })),
    );
    const writeText = vi
      .fn()
      .mockRejectedValueOnce(new Error('Clipboard denied'))
      .mockResolvedValueOnce(undefined);
    const previousClipboard = Object.getOwnPropertyDescriptor(
      navigator,
      'clipboard',
    );
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    try {
      render(<PromptFillView template={TEMPLATE} title="Email" />);
      const button = await screen.findByRole('button', { name: 'Copy' });
      fireEvent.click(button);
      await waitFor(() =>
        expect(showToast).toHaveBeenCalledWith(
          'error',
          'Failed to copy',
          'content_copy',
          3000,
        ),
      );
      fireEvent.click(button);
      await waitFor(() =>
        expect(showToast).toHaveBeenCalledWith(
          'success',
          'Copied to clipboard.',
          'content_copy',
          3000,
        ),
      );
      expect(writeText).toHaveBeenCalledWith(finalPrompt);
    } finally {
      if (previousClipboard)
        Object.defineProperty(navigator, 'clipboard', previousClipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('strengthens a draft, then changes the final prompt on request', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        completion({
          final_prompt: 'Long prompt.',
          message: 'Bravo, the deadline makes it clear!',
        }),
      )
      .mockResolvedValueOnce(
        completion({ improved_prompt: 'Short prompt.', changes: ['Shorter'] }),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <PromptFillView
        template="Summarise the report"
        title="Draft"
        mode="draft"
      />,
    );
    expect(await screen.findByText('Long prompt.')).toBeInTheDocument();
    expect(
      screen.getByText('Bravo, the deadline makes it clear!'),
    ).toBeInTheDocument();
    const [, first] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(first.body as string).toContain('<draft>');

    fireEvent.click(screen.getByRole('button', { name: 'Shorter' }));
    expect(await screen.findByText('Short prompt.')).toBeInTheDocument();
    // The congratulation stays after a change.
    expect(
      screen.getByText('Bravo, the deadline makes it clear!'),
    ).toBeInTheDocument();
    const [, second] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(second.body as string).toContain('Long prompt.');
    expect(second.body as string).toContain('openweight-medium');
  });
});
