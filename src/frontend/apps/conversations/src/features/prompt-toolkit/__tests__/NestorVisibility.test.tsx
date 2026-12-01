import { render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';

import { coachThreadNote } from '../coach/coachApi';
import { CoachPanel } from '../components/CoachPanel';
import { useCoachPrefsStore } from '../stores/useCoachPrefsStore';
import { useMainConversationStore } from '../stores/useMainConversationStore';
import { useNestorChatStore } from '../stores/useNestorChatStore';
import { usePromptToolkitStore } from '../stores/usePromptToolkitStore';
import { ToolsPanel } from '../tools/ToolsPanel';

const { releaseRecorder } = vi.hoisted(() => ({ releaseRecorder: vi.fn() }));
vi.mock('../speech/RecorderView', () => ({
  RecorderView: () => {
    useEffect(() => releaseRecorder, []);
    return <p>Active recorder fixture</p>;
  },
}));
vi.mock('../coach/coachApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../coach/coachApi')>()),
  coachThreadNote: vi.fn(),
}));
vi.mock('@/components/ToastProvider', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  useConversationRouteId: () => 'synthetic-conversation',
}));

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  useNestorChatStore.setState({ chats: {}, erasedAnswers: {} });
  usePromptToolkitStore.setState({ chatInput: '', showNestorSettings: false });
  const prefs = useCoachPrefsStore.getState();
  prefs.setAuto(true);
  prefs.setAutoPart('autoPistes', false);
  prefs.setAutoPart('autoAdvice', true);
  prefs.setAutoPart('autoSuites', false);
  useMainConversationStore.getState().publish({
    turns: [{ role: 'assistant', text: 'Réponse de la réunion interne' }],
    latestCompletedAssistantMessageId: 'synthetic-answer',
    isAssistantResponding: false,
  });
});

it('cancels the advice when the coach is hidden and resumes on return', async () => {
  vi.mocked(coachThreadNote).mockImplementation(() => new Promise(() => {}));
  const { rerender } = render(<CoachPanel />);
  await waitFor(() => expect(coachThreadNote).toHaveBeenCalledOnce());
  const firstSignal = vi.mocked(coachThreadNote).mock.calls[0][3];
  expect(firstSignal?.aborted).toBe(false);

  rerender(<CoachPanel isActive={false} />);
  expect(firstSignal?.aborted).toBe(true);
  expect(coachThreadNote).toHaveBeenCalledOnce();

  rerender(<CoachPanel />);
  await waitFor(() => expect(coachThreadNote).toHaveBeenCalledTimes(2));
  expect(vi.mocked(coachThreadNote).mock.calls[1][3]?.aborted).toBe(false);
});

it('unmounts the recorder while tools are hidden and reopens it without losing the selection', async () => {
  usePromptToolkitStore.setState({ toolRequest: 'minutes' });
  const { rerender } = render(<ToolsPanel />);
  expect(
    await screen.findByText('Active recorder fixture'),
  ).toBeInTheDocument();
  expect(releaseRecorder).not.toHaveBeenCalled();

  rerender(<ToolsPanel isActive={false} />);
  expect(screen.queryByText('Active recorder fixture')).not.toBeInTheDocument();
  expect(releaseRecorder).toHaveBeenCalledOnce();

  rerender(<ToolsPanel />);
  expect(
    await screen.findByText('Active recorder fixture'),
  ).toBeInTheDocument();
});
