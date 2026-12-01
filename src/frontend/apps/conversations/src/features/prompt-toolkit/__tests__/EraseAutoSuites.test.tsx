import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';

import { suggestNextQuestions, type NextGroup } from '../coach/coachApi';
import { CoachPanel } from '../components/CoachPanel';
import { useCoachPrefsStore } from '../stores/useCoachPrefsStore';
import { useMainConversationStore } from '../stores/useMainConversationStore';
import { messagesOf, useNestorChatStore } from '../stores/useNestorChatStore';
import { usePromptToolkitStore } from '../stores/usePromptToolkitStore';

vi.mock('@/components/ToastProvider', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  useConversationRouteId: () => 'real-conversation',
}));
vi.mock('../coach/coachApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../coach/coachApi')>()),
  suggestNextQuestions: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(suggestNextQuestions).mockClear();
  Element.prototype.scrollIntoView = vi.fn();
  useNestorChatStore.setState({ chats: {}, erasedAnswers: {} });
  useNestorChatStore.getState().post('real-conversation', {
    kind: 'reply',
    text: 'Ancien conseil',
  });
  const prefs = useCoachPrefsStore.getState();
  prefs.setAuto(true);
  prefs.setAutoPart('autoPistes', false);
  prefs.setAutoPart('autoAdvice', false);
  prefs.setAutoPart('autoSuites', true);
  useMainConversationStore.getState().publish({
    turns: [{ role: 'assistant', text: 'Réponse de la réunion interne' }],
    latestCompletedAssistantMessageId: 'old-answer',
    isAssistantResponding: false,
  });
  usePromptToolkitStore.setState({ eraseThreadKey: 'real-conversation' });
});

it.each(['ready', 'pending'])(
  'erasure stays empty after old Auto suggestions are %s',
  async (mode) => {
    const request = Promise.withResolvers<NextGroup[]>();
    vi.mocked(suggestNextQuestions).mockReturnValueOnce(request.promise);
    const groups: NextGroup[] = [
      {
        kind: 'standard',
        axis: 'deepen',
        questions: ['Précise le déroulé de la réunion.'],
      },
    ];
    const messages = () =>
      messagesOf(useNestorChatStore.getState().chats, 'real-conversation');
    render(<CoachPanel />);
    await waitFor(() => expect(suggestNextQuestions).toHaveBeenCalledOnce());
    if (mode === 'ready') {
      await act(async () => request.resolve(groups));
      expect(messages().some((m) => m.kind === 'suites')).toBe(true);
    }

    fireEvent.click(screen.getByRole('button', { name: 'Yes, erase it' }));
    if (mode === 'pending') {
      expect(messages()).toEqual([]);
      await act(async () => request.resolve(groups));
    }
    expect(messages()).toEqual([]);
  },
);

it('waits for the coach to be visible before starting Auto suggestions', async () => {
  vi.mocked(suggestNextQuestions).mockResolvedValueOnce([]);
  const { rerender } = render(<CoachPanel isActive={false} />);
  expect(suggestNextQuestions).not.toHaveBeenCalled();

  rerender(<CoachPanel isActive />);
  await waitFor(() => expect(suggestNextQuestions).toHaveBeenCalledOnce());
});
