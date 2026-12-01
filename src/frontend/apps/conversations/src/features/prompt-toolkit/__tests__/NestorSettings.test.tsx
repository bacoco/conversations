import { fireEvent, render, screen, within } from '@testing-library/react';

import {
  NestorHeaderTools,
  NestorSettings as SettingsView,
} from '../chat/NestorSettings';
import { useNestorThreadKey } from '../chat/useNestorThreadKey';
import { useRecorderStore } from '../speech/useRecorderStore';
import { useCoachPrefsStore } from '../stores/useCoachPrefsStore';
import { DEMO_KEY, useDemoStore } from '../stores/useDemoStore';
import { messagesOf, useNestorChatStore } from '../stores/useNestorChatStore';
import { useProfileStore } from '../stores/useProfileStore';
import { usePromptToolkitStore } from '../stores/usePromptToolkitStore';

vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  useConversationRouteId: () => 'c1',
}));

const NestorSettings = ({ onClose }: { onClose: () => void }) => {
  const key = useNestorThreadKey();
  return (
    <SettingsView
      onClose={onClose}
      onErase={() => useNestorChatStore.getState().clear(key)}
    />
  );
};

describe('Nestor’s settings', () => {
  beforeEach(() => {
    useDemoStore.getState().stop();
    useCoachPrefsStore.getState().reset();
    useNestorChatStore.setState({ chats: {} });
  });

  it('the header switch is the same "Auto" as the settings', () => {
    render(<NestorHeaderTools />);
    fireEvent.click(screen.getByRole('switch', { name: 'Auto' }));
    expect(useCoachPrefsStore.getState().auto).toBe(false);
  });

  it('Auto off greys its four lines, which come back as they were', () => {
    useCoachPrefsStore.getState().setAuto(false);
    render(<NestorSettings onClose={vi.fn()} />);
    expect(
      screen.getByRole('switch', { name: 'Ideas while I type' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('switch', { name: 'Ideas while I type' }),
    ).toBeChecked();
  });

  it('erases the thread only after a confirmation', () => {
    useNestorChatStore.getState().post('c1', { kind: 'reply', text: 'x' });
    render(<NestorSettings onClose={vi.fn()} />);
    const thread = () => messagesOf(useNestorChatStore.getState().chats, 'c1');
    fireEvent.click(
      screen.getByRole('button', { name: 'Erase only Nestor’s thread' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'No, keep it' }));
    expect(thread()).toHaveLength(1);
    fireEvent.click(
      screen.getByRole('button', { name: 'Erase only Nestor’s thread' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Yes, erase it' }));
    expect(thread()).toHaveLength(0);
  });

  it('erases the shown demo thread without touching the real conversation', () => {
    useDemoStore.getState().start('');
    const store = useNestorChatStore.getState();
    store.post('c1', { kind: 'reply', text: 'Real conversation' });
    store.post(DEMO_KEY, { kind: 'reply', text: 'Demo example' });
    render(<NestorSettings onClose={vi.fn()} />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Erase only Nestor’s thread' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Yes, erase it' }));

    const { chats } = useNestorChatStore.getState();
    expect(messagesOf(chats, 'c1')).toHaveLength(1);
    expect(messagesOf(chats, DEMO_KEY)).toEqual([]);
  });

  it('never offers to analyse at a pause, and never promises to be right', () => {
    render(<NestorSettings onClose={vi.fn()} />);
    expect(
      screen.queryByRole('switch', { name: 'Analyse when I pause' }),
    ).toBeNull();
    expect(screen.queryByText(/never makes anything up/)).toBeNull();
    expect(screen.getByText(/Nestor can be wrong/)).toBeInTheDocument();
    expect(
      screen.getByText(/You remain responsible for what you send/),
    ).toBeInTheDocument();
  });

  it('brings back Nestor’s round button on the other screens', () => {
    render(<NestorSettings onClose={vi.fn()} />);
    const toggle = screen.getByRole('switch', {
      name: 'Nestor’s round button on the other screens',
    });
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    expect(useCoachPrefsStore.getState().showDock).toBe(true);
  });

  it('« Start again from zero »: everything of Nestor erased, after a yes', () => {
    useProfileStore.setState({ job: { id: 'rh', label: 'Gestionnaire RH' } });
    useCoachPrefsStore.getState().addKnownPart('form');
    usePromptToolkitStore.setState({ hasSeenWelcome: true });
    const recorder = useRecorderStore.getState();
    recorder.claim('fixture-user');
    recorder.setText('Transcription synthétique à effacer');
    const revision = useRecorderStore.getState().revision;
    render(<NestorSettings onClose={vi.fn()} />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Start again from zero' }),
    );
    // Nothing yet: a yes first.
    expect(useProfileStore.getState().job?.id).toBe('rh');
    expect(useRecorderStore.getState().text).toBe(
      'Transcription synthétique à effacer',
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Yes, erase everything' }),
    );
    expect(useProfileStore.getState().job).toBeNull();
    expect(useRecorderStore.getState().text).toBe('');
    recorder.append('Résultat en vol', revision);
    expect(useRecorderStore.getState().text).toBe('');
    expect(sessionStorage.getItem('nestor-recorder')).not.toContain(
      'Transcription synthétique',
    );
    recorder.append(
      'Nouvelle transcription',
      useRecorderStore.getState().revision,
    );
    expect(useRecorderStore.getState().text).toBe('Nouvelle transcription');
    expect(useCoachPrefsStore.getState().knownParts).toEqual([]);
    expect(usePromptToolkitStore.getState().hasSeenWelcome).toBe(false);
  });

  it('has no bottom bar', () => {
    render(<NestorSettings onClose={vi.fn()} />);
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('leaving the coach closes the settings: back in, the chat shows', () => {
    const store = usePromptToolkitStore.getState;
    for (const leave of [
      () => store().goHome(),
      () => store().goWelcome(),
      () => store().openSection('tools'),
      () => store().startCoach(),
    ]) {
      store().setShowNestorSettings(true);
      leave();
      expect(store().showNestorSettings).toBe(false);
    }
  });

  it('offers the ten jobs of the ministry, and the beginner mode', () => {
    render(<NestorSettings onClose={vi.fn()} />);
    const jobs = screen.getByRole('combobox', { name: 'My field' });
    // "Not specified", then the ten jobs.
    expect(within(jobs).getAllByRole('option')).toHaveLength(11);
    fireEvent.change(jobs, { target: { value: 'controle' } });
    expect(useProfileStore.getState().job?.id).toBe('controle');
    fireEvent.click(screen.getByRole('switch', { name: 'I am a beginner' }));
    expect(useProfileStore.getState().isBeginner).toBe(true);
  });
});
