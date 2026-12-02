/* eslint-disable testing-library/no-unnecessary-act, @typescript-eslint/require-await, testing-library/no-node-access */
import { ReadableStream } from 'node:stream/web';
import { TextDecoder, TextEncoder } from 'node:util';
import { deserialize, serialize } from 'node:v8';

import { CunninghamProvider } from '@gouvfr-lasuite/cunningham-react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Suspense } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { Mock } from 'vitest';

import { APIError, fetchAPI } from '@/api';
import { ToastProvider } from '@/components/ToastProvider';
import { getConversation } from '@/features/chat/api/useConversation';
import { useChatPreferencesStore } from '@/features/chat/stores/useChatPreferencesStore';
import { usePendingChatStore } from '@/features/chat/stores/usePendingChatStore';

import { useMainConversationStore } from '@/features/prompt-toolkit/stores/useMainConversationStore';
import { useTrainerStore } from '@/features/prompt-toolkit/stores/useTrainerStore';

import { Chat, REMOTE_STREAM_POLL_MS } from '../Chat';

// jsdom implements no scrolling; the component scrolls to the latest message.
Element.prototype.scrollTo = () => {};

// jsdom ships none of the globals the SDK uses to read a streamed response.
Object.assign(globalThis, {
  ReadableStream,
  TextDecoder,
  TextEncoder,
  structuredClone: <T,>(value: T): T => deserialize(serialize(value)) as T,
});

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  fetchAPI: vi.fn(),
}));

vi.mock('@/features/chat/api/useConversation', () => ({
  getConversation: vi.fn(),
  KEY_CONVERSATION: 'conversation',
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// The markdown stack is ESM-only and irrelevant here: the assertions are about
// which messages are on screen, not how their text is rendered.
vi.mock('react-markdown', () => ({
  MarkdownHooks: ({ children }: { children: string }) => <div>{children}</div>,
}));
vi.mock('@shikijs/rehype/core', () => ({ default: () => {} }));
vi.mock('../../utils/shiki', () => ({
  getHighlighter: () => Promise.resolve({}),
}));
vi.mock('rehype-katex', () => ({ default: () => {} }));
vi.mock('remark-gfm', () => ({ default: () => {} }));
vi.mock('remark-math', () => ({ default: () => {} }));

vi.mock('@/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core')>()),
  useConfig: () => ({ data: { chat_upload_accept: '.txt' } }),
}));
vi.mock('@/core/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core/config')>()),
  useConfig: () => ({ data: { chat_upload_accept: '.txt' } }),
}));
vi.mock('@/features/chat/api/useAssistantHealth', () => ({
  useAssistantHealth: () => ({ data: undefined }),
}));
const { models } = vi.hoisted(() => ({
  models: [] as {
    hrid: string;
    human_readable_name: string;
    is_default: boolean;
    is_active: boolean;
  }[],
}));
vi.mock('@/features/chat/api/useLLMConfiguration', () => ({
  useLLMConfiguration: () => ({ data: { models } }),
}));
const { createConversationMock } = vi.hoisted(() => ({
  createConversationMock: vi.fn(),
}));
vi.mock('@/features/chat/api/useCreateConversation', () => ({
  useCreateChatConversation: () => ({
    mutate: createConversationMock,
    mutateAsync: createConversationMock,
  }),
}));
vi.mock('@/features/attachments/api/useProjectAttachments', () => ({
  useProjectAttachments: () => ({ data: undefined }),
}));
vi.mock('@/features/attachments/api/useReindexProjectAttachment', () => ({
  useReindexProjectAttachment: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('@/features/attachments/hooks/useUploadFile', () => ({
  useUploadFile: () => ({
    uploadFile: vi.fn(),
    isErrorAttachment: false,
    errorAttachment: undefined,
  }),
}));
vi.mock('@/features/chat/hooks/useFileUrls', () => ({
  useFileUrls: () => new Map(),
}));
vi.mock('@/features/sources-panel', () => ({
  useSourcePanelAnchor: () => null,
  SourcePanel: () => null,
}));

const ANSWER_STREAM = [
  'data: {"type":"start"}\n\n',
  'data: {"type":"text-start","id":"t1"}\n\n',
  'data: {"type":"text-delta","id":"t1","delta":"An answer."}\n\n',
  'data: {"type":"text-end","id":"t1"}\n\n',
  'data: {"type":"finish"}\n\n',
  'data: [DONE]\n\n',
].join('');

// Mirrors the wire shape emitted by `_report_forced_connector` in
// `pydantic_ai.py`: a `chat_notice`-kind `connector_unavailable` data part,
// kebab-cased to `data-connector-unavailable` on the wire, ahead of the
// answer text.
const CONNECTOR_UNAVAILABLE_STREAM = [
  'data: {"type":"start"}\n\n',
  'data: {"type":"data-connector-unavailable","data":{"type":"connector_unavailable","kind":"chat_notice","connector_id":"datagouv"},"transient":true}\n\n',
  'data: {"type":"text-start","id":"t1"}\n\n',
  'data: {"type":"text-delta","id":"t1","delta":"An answer without DataGouv."}\n\n',
  'data: {"type":"text-end","id":"t1"}\n\n',
  'data: {"type":"finish"}\n\n',
  'data: [DONE]\n\n',
].join('');

const streamOf = (payload: string) =>
  new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(payload));
      controller.close();
    },
  });

const HISTORY = [
  {
    id: 'server-u1',
    role: 'user' as const,
    parts: [{ type: 'text' as const, text: 'An older question' }],
  },
  {
    id: 'server-a1',
    role: 'assistant' as const,
    parts: [{ type: 'text' as const, text: 'An older answer' }],
  },
];

const chatTree = (conversationId: string, client: QueryClient) => (
  <MemoryRouter>
    <QueryClientProvider client={client}>
      <CunninghamProvider>
        <ToastProvider>
          <Suspense fallback={null}>
            <Chat initialConversationId={conversationId} />
          </Suspense>
        </ToastProvider>
      </CunninghamProvider>
    </QueryClientProvider>
  </MemoryRouter>
);

const renderChat = (conversationId = 'conv-1') => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(chatTree(conversationId, client));
};

const chatPostCount = (mock: Mock) =>
  mock.mock.calls.filter((call) => String(call[0]).includes('/conversation/'))
    .length;

const messageTexts = () =>
  [...document.querySelectorAll('[data-message-id]')].map((el) =>
    el.textContent?.replace(/\s+/g, ' ').trim(),
  );

const ask = async (text: string) => {
  const box = screen.getByRole('textbox');
  await userEvent.type(box, text);
  await userEvent.keyboard('{Enter}');
};

describe('a turn that runs without us', () => {
  const fetchAPIMock = vi.mocked(fetchAPI) as unknown as Mock;
  const getConversationMock = vi.mocked(getConversation) as unknown as Mock;

  const QUESTION = {
    id: 'server-u1',
    role: 'user' as const,
    parts: [{ type: 'text' as const, text: 'A question' }],
  };
  const CHECKPOINT = {
    id: 'server-a1',
    role: 'assistant' as const,
    parts: [{ type: 'text' as const, text: 'Half an' }],
    metadata: { interrupted: true },
  };
  const FINAL_ANSWER = {
    id: 'server-a1',
    role: 'assistant' as const,
    parts: [{ type: 'text' as const, text: 'Half an answer, then the rest.' }],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    usePendingChatStore.setState({ input: '', files: null });
    fetchAPIMock.mockImplementation((url: string) => {
      if (url.startsWith('chat-cooldown')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ cooldown_seconds: 0 }),
        });
      }
      return Promise.resolve({ ok: true, body: streamOf(ANSWER_STREAM) });
    });
  });

  it('waits on a checkpoint the backend still reports as streaming', async () => {
    getConversationMock.mockResolvedValue({
      messages: [QUESTION, CHECKPOINT],
      is_streaming: true,
    });

    renderChat();

    expect(await screen.findByText('Thinking...')).toBeInTheDocument();
    // The same checkpoint would otherwise be called interrupted: it is only
    // the final word once the turn behind it is over.
    expect(screen.queryByTestId('interrupted-answer')).not.toBeInTheDocument();
  });

  it('shows the finished answer once the turn ends', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      getConversationMock
        .mockResolvedValueOnce({
          messages: [QUESTION, CHECKPOINT],
          is_streaming: true,
        })
        .mockResolvedValue({
          messages: [QUESTION, FINAL_ANSWER],
          is_streaming: false,
        });

      renderChat();

      expect(await screen.findByText('Thinking...')).toBeInTheDocument();

      await vi.advanceTimersByTimeAsync(REMOTE_STREAM_POLL_MS);

      await waitFor(() =>
        expect(screen.queryByText('Thinking...')).not.toBeInTheDocument(),
      );
      expect(messageTexts()).toEqual([
        'You said: A question',
        'Assistant IA replied: Half an answer, then the rest.',
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('offers to stop a turn running without us, not to send into it', async () => {
    getConversationMock.mockResolvedValue({
      messages: [QUESTION, CHECKPOINT],
      is_streaming: true,
    });

    renderChat();

    // Stop works on a turn this client is not streaming: it asks the backend
    // to stop, so showing it is not an empty promise.
    expect(await screen.findByLabelText('Stop')).toBeInTheDocument();
    expect(screen.queryByLabelText('Send')).not.toBeInTheDocument();
  });

  it('calls a checkpoint interrupted once nothing is streaming', async () => {
    getConversationMock.mockResolvedValue({
      messages: [QUESTION, CHECKPOINT],
      is_streaming: false,
    });

    renderChat();

    expect(await screen.findByTestId('interrupted-answer')).toBeInTheDocument();
    expect(screen.queryByText('Thinking...')).not.toBeInTheDocument();
  });
});

describe('Chat message ownership', () => {
  const fetchAPIMock = vi.mocked(fetchAPI) as unknown as Mock;
  const getConversationMock = vi.mocked(getConversation) as unknown as Mock;

  afterEach(() => {
    models.length = 0;
    useChatPreferencesStore.getState().setSelectedModelHrid(null);
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    usePendingChatStore.getState().clearPendingChat();
    fetchAPIMock.mockImplementation((url: string) => {
      if (url.startsWith('chat-cooldown')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ cooldown_seconds: 0 }),
        });
      }
      return Promise.resolve({ ok: true, body: streamOf(ANSWER_STREAM) });
    });
  });

  it('displays the effective model supplied by the stream and on reopening', async () => {
    models.push(
      {
        hrid: 'fixture-primary',
        human_readable_name: 'Primary model',
        is_default: true,
        is_active: true,
      },
      {
        hrid: 'fixture-fallback',
        human_readable_name: 'Fallback model',
        is_default: false,
        is_active: true,
      },
    );
    getConversationMock.mockResolvedValue({ messages: [] });
    fetchAPIMock.mockImplementation((url: string) =>
      url.startsWith('chat-cooldown')
        ? Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ cooldown_seconds: 0 }),
          })
        : Promise.resolve({
            ok: true,
            headers: new Headers({ 'X-Chat-Model': 'fixture-fallback' }),
            body: streamOf(ANSWER_STREAM),
          }),
    );
    const first = renderChat();
    expect(
      await screen.findByRole('button', { name: 'Select model' }),
    ).toBeInTheDocument();
    await ask('First question');
    expect(await screen.findByText('Fallback model')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Select model' }),
    ).not.toBeInTheDocument();
    first.unmount();

    getConversationMock.mockResolvedValue({
      messages: [],
      model_hrid: 'fixture-fallback',
    });
    renderChat();
    expect(await screen.findByText('Fallback model')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Select model' }),
    ).not.toBeInTheDocument();
  });

  it('keeps the question on screen when a stale snapshot resolves mid-turn', async () => {
    // The real new-conversation handoff: the component auto-submits the carried
    // message, clears the pending input, and that re-runs the effect below.
    // Its snapshot was taken before the message was stored, and applying it
    // used to wipe the question until the next reload.
    usePendingChatStore.getState().setPendingChat('Carried question', null, {
      targetConversationId: 'conv-1',
    });
    getConversationMock.mockResolvedValue({ messages: [] });

    renderChat();

    await waitFor(() => expect(getConversationMock).toHaveBeenCalled());
    await waitFor(() =>
      expect(messageTexts()).toEqual([
        'You said: Carried question',
        'Assistant IA replied: An answer.',
      ]),
    );
  });

  it('keeps the question on screen when the history request fails', async () => {
    // Same rule as a resolved snapshot: a failed refetch must not clear a
    // conversation the client has already sent into.
    usePendingChatStore.getState().setPendingChat('Carried question', null, {
      targetConversationId: 'conv-1',
    });
    getConversationMock.mockRejectedValue(new Error('boom'));

    renderChat();

    await waitFor(() => expect(getConversationMock).toHaveBeenCalled());
    await waitFor(() =>
      expect(messageTexts()).toEqual([
        'You said: Carried question',
        'Assistant IA replied: An answer.',
      ]),
    );
  });

  it('sends once when submitted twice before the history resolves', async () => {
    // Submission waits for the in-flight history fetch, and until a send
    // actually starts the status stays `ready`, so the composer still accepts
    // Enter. Both submissions would otherwise resume on the same input.
    let resolveFetch: (value: { messages: [] }) => void = () => {};
    getConversationMock.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );

    renderChat();

    const box = screen.getByRole('textbox');
    await userEvent.type(box, 'Double send');
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{Enter}');

    await act(async () => {
      resolveFetch({ messages: [] });
    });

    await waitFor(() =>
      expect(messageTexts()).toEqual([
        'You said: Double send',
        'Assistant IA replied: An answer.',
      ]),
    );
    expect(chatPostCount(fetchAPIMock)).toBe(1);
  });

  it('binds a first exercise submission to the newly created conversation and its answer', async () => {
    const trainer = useTrainerStore.getState();
    trainer.start('rh-1', 'coach');
    trainer.update({
      step: 'compare',
      placed: 'good',
      submission: { conversationId: null, requestId: null },
    });
    createConversationMock.mockResolvedValueOnce({ id: 'exercise-chat' });
    getConversationMock.mockResolvedValue({ messages: [] });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <CunninghamProvider>
            <ToastProvider>
              <Suspense fallback={null}>
                <Routes>
                  <Route
                    path="/"
                    element={<Chat initialConversationId={undefined} />}
                  />
                  <Route
                    path="/chat/exercise-chat"
                    element={<Chat initialConversationId="exercise-chat" />}
                  />
                </Routes>
              </Suspense>
            </ToastProvider>
          </CunninghamProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    try {
      await ask('First exercise draft, with an edit');
      await waitFor(() => {
        const submission = useTrainerStore.getState().submission;
        expect(submission).toMatchObject({
          conversationId: 'exercise-chat',
          requestId: expect.any(String),
        });
        const main = useMainConversationStore.getState();
        expect(main.conversationId).toBe('exercise-chat');
        expect(main.latestCompletedAssistantRequestId).toBe(
          submission?.requestId,
        );
      });
      expect(chatPostCount(fetchAPIMock)).toBe(1);
    } finally {
      trainer.stop();
    }
  });

  it('never marks an exercise when retrying a failed question sent from the panel', async () => {
    const trainer = useTrainerStore.getState();
    trainer.start('rh-1', 'coach');
    trainer.update({
      step: 'compare',
      placed: 'good',
      submission: { conversationId: 'conv-1', requestId: null },
    });
    getConversationMock.mockResolvedValue({ messages: [] });
    const cooldown = {
      ok: true,
      json: () => Promise.resolve({ cooldown_seconds: 0 }),
    };
    fetchAPIMock.mockImplementation((url: string) =>
      url.startsWith('chat-cooldown')
        ? Promise.resolve(cooldown)
        : Promise.resolve(new Response('Fixture failure', { status: 500 })),
    );
    renderChat();
    try {
      await waitFor(() =>
        expect(useMainConversationStore.getState().sendQuestion).not.toBeNull(),
      );
      await act(async () => {
        useMainConversationStore
          .getState()
          .sendQuestion?.('Une question du panneau.');
      });
      const retry = await screen.findByRole('button', { name: 'Retry' });
      expect(useTrainerStore.getState().submission?.requestId).toBeNull();

      fetchAPIMock.mockImplementation((url: string) =>
        url.startsWith('chat-cooldown')
          ? Promise.resolve(cooldown)
          : Promise.resolve({ ok: true, body: streamOf(ANSWER_STREAM) }),
      );
      await userEvent.click(retry);
      await waitFor(() =>
        expect(
          useMainConversationStore.getState().latestCompletedAssistantRequestId,
        ).not.toBeNull(),
      );
      expect(useTrainerStore.getState().submission?.requestId).toBeNull();
    } finally {
      trainer.stop();
    }
  });

  it('never marks an exercise selected after an ordinary composer submission started', async () => {
    const trainer = useTrainerStore.getState();
    trainer.start('rh-1', 'coach');
    trainer.update({ step: 'compare' });
    const history = Promise.withResolvers<{ messages: [] }>();
    getConversationMock.mockReturnValue(history.promise);

    renderChat();
    try {
      await ask('Une demande envoyée avant le placement.');
      expect(chatPostCount(fetchAPIMock)).toBe(0);
      act(() =>
        trainer.update({
          placed: 'good',
          submission: { conversationId: 'conv-1', requestId: null },
        }),
      );
      await act(async () => history.resolve({ messages: [] }));
      await waitFor(() =>
        expect(
          useMainConversationStore.getState().latestCompletedAssistantRequestId,
        ).not.toBeNull(),
      );
      expect(useTrainerStore.getState().submission?.requestId).toBeNull();
    } finally {
      trainer.stop();
    }
  });

  it('releases an unsent exercise placement when its composer is left', async () => {
    const trainer = useTrainerStore.getState();
    trainer.start('rh-1', 'coach');
    trainer.update({ step: 'compare' });
    getConversationMock.mockResolvedValue({ messages: [] });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { rerender } = render(chatTree('conv-1', client));
    try {
      await screen.findByRole('textbox');
      act(() =>
        trainer.update({
          placed: 'good',
          submission: { conversationId: 'conv-1', requestId: null },
        }),
      );
      rerender(chatTree('conv-2', client));
      rerender(chatTree('conv-1', client));
      expect(useTrainerStore.getState().placed).toBeNull();
      expect(useTrainerStore.getState().submission).toBeNull();
    } finally {
      trainer.stop();
    }
  });

  it('creates only one conversation while the first creation is pending', async () => {
    const request = Promise.withResolvers<{ id: string }>();
    createConversationMock.mockReturnValue(request.promise);
    renderChat('');

    await ask('First question');
    await userEvent.keyboard('{Enter}');

    expect(createConversationMock).toHaveBeenCalledOnce();
    expect(createConversationMock.mock.calls[0]?.[0]).toEqual({
      title: 'First question',
    });
  });

  it('drops the draft and attached file when switching conversations', async () => {
    getConversationMock.mockResolvedValue({ messages: HISTORY });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { rerender } = render(chatTree('conv-1', client));
    const file = new File(['synthetic'], 'fixture-one.txt', {
      type: 'text/plain',
    });
    vi.stubGlobal(
      'DataTransfer',
      class {
        files: File[] = [];
        items = { add: (value: File) => this.files.push(value) };
      },
    );
    fireEvent.change(screen.getByTestId('chat-file-input'), {
      target: { files: [file] },
    });
    await userEvent.type(
      screen.getByRole('textbox'),
      'Draft for the first conversation',
    );
    expect(await screen.findByText('fixture-one.txt')).toBeInTheDocument();

    rerender(chatTree('conv-2', client));

    expect(screen.getByRole('textbox')).toHaveValue('');
    expect(screen.queryByText('fixture-one.txt')).not.toBeInTheDocument();
  });

  it('replaces only the failed turn when retrying', async () => {
    // Retry used to remove the last assistant message, which is the previous
    // successful answer whenever the attempt failed before producing one, and
    // it left the question on screen twice.
    getConversationMock.mockResolvedValue({ messages: HISTORY });

    renderChat();
    await waitFor(() =>
      expect(messageTexts()).toEqual([
        'You said: An older question',
        'Assistant IA replied: An older answer',
      ]),
    );

    const cooldown = {
      ok: true,
      json: () => Promise.resolve({ cooldown_seconds: 0 }),
    };
    fetchAPIMock.mockImplementation((url: string) =>
      url.startsWith('chat-cooldown')
        ? Promise.resolve(cooldown)
        : Promise.resolve({ ok: false, status: 500 }),
    );

    await act(async () => {
      await ask('Second question');
    });

    const retry = await screen.findByRole('button', { name: 'Retry' });

    fetchAPIMock.mockImplementation((url: string) =>
      url.startsWith('chat-cooldown')
        ? Promise.resolve(cooldown)
        : Promise.resolve({ ok: true, body: streamOf(ANSWER_STREAM) }),
    );

    await act(async () => {
      await userEvent.click(retry);
    });

    await waitFor(() =>
      expect(messageTexts()).toEqual([
        'You said: An older question',
        'Assistant IA replied: An older answer',
        'You said: Second question',
        'Assistant IA replied: An answer.',
      ]),
    );
  });

  it('applies the fetched history even when a message is sent while it loads', async () => {
    // Switching conversations clears the messages and fetches the new history.
    // Sending inside that window used to leave the history unapplied, so the
    // conversation looked empty apart from the new exchange until a reload.
    let resolveFetch: (value: { messages: typeof HISTORY }) => void = () => {};
    getConversationMock.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );

    renderChat();

    // The submission is fully initiated while the fetch is still in flight.
    await act(async () => {
      await ask('Sent while loading');
    });

    await act(async () => {
      resolveFetch({ messages: HISTORY });
    });

    await waitFor(() =>
      expect(messageTexts()).toEqual([
        'You said: An older question',
        'Assistant IA replied: An older answer',
        'You said: Sent while loading',
        'Assistant IA replied: An answer.',
      ]),
    );
  });
});

describe('Chat connector notices', () => {
  const fetchAPIMock = vi.mocked(fetchAPI) as unknown as Mock;
  const getConversationMock = vi.mocked(getConversation) as unknown as Mock;

  beforeEach(() => {
    vi.clearAllMocks();
    usePendingChatStore.getState().clearPendingChat();
    getConversationMock.mockResolvedValue({ messages: [] });
  });

  it('raises a toast, findable by its accessible name, when a forced connector was unreachable', async () => {
    // Drives the real stream-parsing path (DefaultChatTransport -> useChat's
    // onData -> Chat's onConnectorUnavailable -> showToast), the same one the
    // app uses, rather than calling the handler directly.
    fetchAPIMock.mockImplementation((url: string) => {
      if (url.startsWith('chat-cooldown')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ cooldown_seconds: 0 }),
        });
      }
      return Promise.resolve({
        ok: true,
        body: streamOf(CONNECTOR_UNAVAILABLE_STREAM),
      });
    });

    renderChat();

    await act(async () => {
      await ask('Force datagouv');
    });

    // `react-i18next` is mocked to `t: (key) => key`, so the translation key
    // is exactly the rendered, screen-reader-announced text: the toast lives
    // in a `aria-live="polite"` region, and this asserts on what a user (or
    // assistive tech) actually perceives, not on an internal `showToast` call.
    expect(
      await screen.findByText('DataGouv could not be reached'),
    ).toBeInTheDocument();
  });

  it('raises no toast when the connector was reachable', async () => {
    fetchAPIMock.mockImplementation((url: string) => {
      if (url.startsWith('chat-cooldown')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ cooldown_seconds: 0 }),
        });
      }
      return Promise.resolve({ ok: true, body: streamOf(ANSWER_STREAM) });
    });

    renderChat();

    await act(async () => {
      await ask('An ordinary question');
    });

    await waitFor(() =>
      expect(messageTexts()).toEqual([
        'You said: An ordinary question',
        'Assistant IA replied: An answer.',
      ]),
    );
    expect(
      screen.queryByText('DataGouv could not be reached'),
    ).not.toBeInTheDocument();
  });
});

describe('Chat on a conversation deleted elsewhere', () => {
  const fetchAPIMock = vi.mocked(fetchAPI) as unknown as Mock;
  const getConversationMock = vi.mocked(getConversation) as unknown as Mock;

  const renderAt = ({ resumeProject = false } = {}) =>
    render(
      <MemoryRouter initialEntries={['/chat/gone']}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <CunninghamProvider>
            <ToastProvider>
              <Suspense fallback={null}>
                <Routes>
                  <Route
                    path="/"
                    element={
                      resumeProject ? (
                        <Chat initialConversationId={undefined} />
                      ) : (
                        <p>New conversation</p>
                      )
                    }
                  />
                  <Route
                    path="/chat/gone"
                    element={<Chat initialConversationId="gone" />}
                  />
                  <Route
                    path="/chat/recovered"
                    element={<Chat initialConversationId="recovered" />}
                  />
                </Routes>
              </Suspense>
            </ToastProvider>
          </CunninghamProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

  beforeEach(() => {
    vi.clearAllMocks();
    usePendingChatStore.getState().clearPendingChat();
    fetchAPIMock.mockImplementation((url: string) => {
      if (url.startsWith('chat-cooldown')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ cooldown_seconds: 0 }),
        });
      }
      return Promise.resolve({ ok: false, status: 404 });
    });
  });

  it('goes back to a new conversation when opening it', async () => {
    getConversationMock.mockRejectedValue(
      new APIError('Not found', { status: 404 }),
    );

    renderAt();

    expect(await screen.findByText('New conversation')).toBeInTheDocument();
    expect(
      screen.getByText(
        'This conversation was deleted. You can start a new one.',
      ),
    ).toBeInTheDocument();
  });

  it('sends the message in a new conversation instead of failing', async () => {
    getConversationMock.mockResolvedValue({ messages: [] });
    renderAt();
    await waitFor(() => expect(getConversationMock).toHaveBeenCalled());

    await ask('Still there?');

    expect(await screen.findByText('New conversation')).toBeInTheDocument();
    expect(usePendingChatStore.getState().input).toBe('Still there?');
    expect(
      screen.getByText(
        'This conversation was deleted: your message is sent in a new conversation.',
      ),
    ).toBeInTheDocument();
  });

  it('restores a manual draft if the history disappears before the project can be read', async () => {
    const history = Promise.withResolvers();
    getConversationMock.mockReturnValue(history.promise);
    renderAt({ resumeProject: true });
    await ask('Draft while history was loading');

    await act(async () =>
      history.reject(new APIError('Not found', { status: 404 })),
    );

    expect(
      await screen.findByText(
        'This conversation was deleted. Your draft was recovered.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue(
      'Draft while history was loading',
    );
    expect(createConversationMock).not.toHaveBeenCalled();
    expect(chatPostCount(fetchAPIMock)).toBe(0);
  });

  it('restarts a deleted project conversation in that project', async () => {
    getConversationMock.mockResolvedValue({
      messages: [],
      project: { id: 'my-project' },
    });
    createConversationMock.mockResolvedValueOnce({ id: 'recovered' });
    fetchAPIMock.mockImplementation((url: string) => {
      if (url.startsWith('chat-cooldown')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ cooldown_seconds: 0 }),
        });
      }
      if (url === 'chats/recovered/conversation/') {
        return Promise.resolve({ ok: true, body: streamOf(ANSWER_STREAM) });
      }
      return Promise.resolve({ ok: false, status: 404 });
    });
    renderAt({ resumeProject: true });
    await ask('Continue in my project');

    await waitFor(() =>
      expect(messageTexts()).toEqual([
        'You said: Continue in my project',
        'Assistant IA replied: An answer.',
      ]),
    );
    expect(createConversationMock.mock.calls[0]?.[0]).toEqual({
      title: 'Continue in my project',
      project: 'my-project',
    });
    expect(chatPostCount(fetchAPIMock)).toBe(2);
  });

  it('keeps the draft when the deleted conversation’s project cannot be used', async () => {
    getConversationMock.mockResolvedValue({
      messages: [],
      project: { id: 'my-project' },
    });
    createConversationMock.mockRejectedValueOnce(
      new APIError('Unavailable project', { status: 400 }),
    );
    renderAt({ resumeProject: true });
    await ask('Keep this draft');

    expect(
      await screen.findByText(
        'Failed to start a new conversation. Please try again.',
      ),
    ).toBeInTheDocument();
    expect(createConversationMock.mock.calls[0]?.[0]).toEqual({
      title: 'Keep this draft',
      project: 'my-project',
    });
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.getByRole('textbox')).toHaveValue('Keep this draft'),
    );
    expect(chatPostCount(fetchAPIMock)).toBe(1);
  });
});
