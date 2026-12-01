import { fireEvent, render, screen } from '@testing-library/react';

import { EraseThreadBar as EraseBar } from '../chat/EraseThreadBar';
import { useNestorThreadKey } from '../chat/useNestorThreadKey';
import { DEMO_KEY, useDemoStore } from '../stores/useDemoStore';
import { NEW_CHAT_KEY, useNestorChatStore } from '../stores/useNestorChatStore';
import { usePromptToolkitStore } from '../stores/usePromptToolkitStore';

vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  useConversationRouteId: () => undefined,
}));

const EraseThreadBar = () => {
  const key = useNestorThreadKey();
  return (
    <EraseBar
      threadKey={key}
      onErase={() => useNestorChatStore.getState().clear(key)}
    />
  );
};

describe('<EraseThreadBar />: the bin of the coach’s header', () => {
  beforeEach(() => {
    useDemoStore.getState().stop();
    useNestorChatStore.setState({ chats: {} });
    useNestorChatStore.getState().post(NEW_CHAT_KEY, {
      kind: 'request',
      n: 1,
      at: 1,
    } as never);
  });

  it('nothing until the bin is clicked', () => {
    usePromptToolkitStore.setState({ eraseThreadKey: null });
    render(<EraseThreadBar />);
    expect(screen.queryByRole('button', { name: 'Yes, erase it' })).toBeNull();
  });

  it('asks once, then erases Nestor’s thread for this conversation', () => {
    usePromptToolkitStore.setState({ eraseThreadKey: NEW_CHAT_KEY });
    render(<EraseThreadBar />);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, erase it' }));
    expect(
      useNestorChatStore.getState().chats[NEW_CHAT_KEY]?.messages ?? [],
    ).toEqual([]);
    expect(usePromptToolkitStore.getState().eraseThreadKey).toBeNull();
  });

  it('erases only the demo thread when the demo is active', () => {
    useDemoStore.getState().start('');
    useNestorChatStore
      .getState()
      .post(DEMO_KEY, { kind: 'reply', text: 'Demo example' });
    usePromptToolkitStore.setState({ eraseThreadKey: DEMO_KEY });
    render(<EraseThreadBar />);

    fireEvent.click(screen.getByRole('button', { name: 'Yes, erase it' }));

    const { chats } = useNestorChatStore.getState();
    expect(chats[NEW_CHAT_KEY]?.messages).toHaveLength(1);
    expect(chats[DEMO_KEY]?.messages ?? []).toEqual([]);
  });

  it('« No, keep it » keeps everything', () => {
    usePromptToolkitStore.setState({ eraseThreadKey: NEW_CHAT_KEY });
    render(<EraseThreadBar />);
    fireEvent.click(screen.getByRole('button', { name: 'No, keep it' }));
    expect(
      useNestorChatStore.getState().chats[NEW_CHAT_KEY]?.messages,
    ).toHaveLength(1);
    expect(usePromptToolkitStore.getState().eraseThreadKey).toBeNull();
  });
});
