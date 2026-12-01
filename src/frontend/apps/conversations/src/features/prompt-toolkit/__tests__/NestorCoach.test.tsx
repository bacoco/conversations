import { act, fireEvent, render, screen } from '@testing-library/react';

import { checkRequest, parseRequestCheck } from '../chat/nestorChatApi';
import { CoachPanel } from '../components/CoachPanel';
import { DEMO_KEY, useDemoStore } from '../stores/useDemoStore';
import { useMainConversationStore } from '../stores/useMainConversationStore';
import { messagesOf, useNestorChatStore } from '../stores/useNestorChatStore';
import { usePromptToolkitStore } from '../stores/usePromptToolkitStore';
import { useTrainerStore } from '../stores/useTrainerStore';

vi.mock('@/components/ToastProvider', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock('../chat/nestorChatApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../chat/nestorChatApi')>()),
  checkRequest: vi.fn(),
  suggestPistes: () =>
    Promise.resolve(['Invite l’équipe à la réunion de lancement']),
}));
vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  useConversationRouteId: () => 'c1',
}));

describe('the coach is one chat with Nestor', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  beforeEach(() => {
    useDemoStore.getState().stop();
    useNestorChatStore.setState({ chats: {} });
    usePromptToolkitStore.setState({
      eraseThreadKey: null,
      showNestorSettings: false,
    });
    usePromptToolkitStore.setState({ chatInput: '', setChatInput: vi.fn() });
    useMainConversationStore.setState({
      turns: [],
      latestCompletedAssistantMessageId: null,
      isAssistantResponding: false,
    });
  });

  // A heavy render: some slack on a loaded machine.
  it(
    'a case in training: its card instead of the thread, the bar below',
    { timeout: 15_000 },
    () => {
      useTrainerStore.getState().start('rh-1', 'coach');
      render(<CoachPanel />);
      expect(
        screen.getByRole('list', { name: 'Steps of the case' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('toolbar', { name: 'Nestor’s buttons' }),
      ).toBeInTheDocument();
      // The coach used meanwhile: the thread, and « Reprendre » to go back.
      fireEvent.click(screen.getByRole('button', { name: 'Analyse my text' }));
      expect(
        screen.queryByRole('list', { name: 'Steps of the case' }),
      ).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /Resume the case/ }));
      expect(
        screen.getByRole('list', { name: 'Steps of the case' }),
      ).toBeInTheDocument();
      act(() => useTrainerStore.getState().stop());
    },
  );

  it.each(['header', 'settings'])(
    'erases only the visible demo thread from the %s',
    (surface) => {
      const store = useNestorChatStore.getState();
      store.post('c1', { kind: 'reply', text: 'Real conversation' });
      store.post(DEMO_KEY, { kind: 'reply', text: 'Demo example' });
      useDemoStore.getState().start('');
      usePromptToolkitStore.setState({
        eraseThreadKey: surface === 'header' ? DEMO_KEY : null,
        showNestorSettings: surface === 'settings',
      });
      render(<CoachPanel />);

      if (surface === 'settings') {
        fireEvent.click(
          screen.getByRole('button', { name: 'Erase only Nestor’s thread' }),
        );
      }
      fireEvent.click(screen.getByRole('button', { name: 'Yes, erase it' }));

      const { chats } = useNestorChatStore.getState();
      expect(messagesOf(chats, 'c1')).toHaveLength(1);
      expect(messagesOf(chats, DEMO_KEY)).toEqual([]);
    },
  );

  it('drops the pending demo confirmation when the demo closes', () => {
    const store = useNestorChatStore.getState();
    store.post('c1', { kind: 'reply', text: 'Real conversation' });
    store.post(DEMO_KEY, { kind: 'reply', text: 'Demo example' });
    useDemoStore.getState().start('');
    usePromptToolkitStore.setState({ eraseThreadKey: DEMO_KEY });
    render(<CoachPanel />);

    expect(screen.getByRole('button', { name: 'Yes, erase it' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Quit the demo' }));

    expect(screen.queryByRole('button', { name: 'Yes, erase it' })).toBeNull();
    expect(messagesOf(useNestorChatStore.getState().chats, 'c1')).toHaveLength(
      1,
    );
  });

  it('keeps an erased thread empty when its pending analysis resolves', async () => {
    const request =
      Promise.withResolvers<Awaited<ReturnType<typeof checkRequest>>>();
    vi.mocked(checkRequest).mockReturnValueOnce(request.promise);
    usePromptToolkitStore.setState({
      eraseThreadKey: 'c1',
      chatInput: 'Planifier une réunion interne',
    });
    render(<CoachPanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Analyse my text' }));
    expect(checkRequest).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, erase it' }));
    const messages = () =>
      messagesOf(useNestorChatStore.getState().chats, 'c1');
    expect(messages()).toEqual([]);

    await act(async () => {
      request.resolve(parseRequestCheck({ message: 'Analyse tardive' }));
    });
    expect(messages()).toEqual([]);
  });

  it('welcome, the fixed bar, and no mode tabs', () => {
    render(<CoachPanel />);
    expect(
      screen.getByRole('toolbar', { name: 'Nestor’s buttons' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByText('Live')).toBeNull();
  });

  it('"Analyser mon texte" with an empty field answers in the thread', () => {
    render(<CoachPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Analyse my text' }));
    expect(
      screen.getByText(
        'First write your request in the middle, in the Assistant’s field.',
      ),
    ).toBeInTheDocument();
  });

  it('"Demander à Nestor" opens the window over the thread', () => {
    render(<CoachPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask Nestor' }));
    expect(
      screen.getByRole('dialog', { name: 'Ask Nestor' }),
    ).toBeInTheDocument();
  });

  it('ideas go once Nestor answers, and come back when the text changes', async () => {
    const idea = 'Invite l’équipe à la réunion de lancement';
    usePromptToolkitStore.setState({ chatInput: 'Fais un courriel' });
    render(<CoachPanel />);
    expect(
      await screen.findByText(idea, undefined, { timeout: 3000 }),
    ).toBeInTheDocument();
    act(() => {
      useNestorChatStore
        .getState()
        .post('c1', { kind: 'hint', hint: 'write-first' });
    });
    expect(screen.queryByText(idea)).toBeNull();
    act(() => {
      usePromptToolkitStore.setState({ chatInput: 'Fais un courriel court' });
    });
    expect(
      await screen.findByText(idea, undefined, { timeout: 3000 }),
    ).toBeInTheDocument();
  });

  it('no ideas over a long request with a pasted text: a click would lose it', async () => {
    usePromptToolkitStore.setState({
      chatInput: `Résume cette note pour ma directrice : ${'Le décret modifie les seuils. '.repeat(10)}`,
    });
    render(<CoachPanel />);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(
      screen.queryByText('Invite l’équipe à la réunion de lancement'),
    ).toBeNull();
  });
});
