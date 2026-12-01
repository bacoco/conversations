import { useConversationRouteId } from '@/utils';

import { DEMO_KEY, useDemoStore } from '../stores/useDemoStore';
import { NEW_CHAT_KEY } from '../stores/useNestorChatStore';

export const useNestorThreadKey = () => {
  const conversationId = useConversationRouteId();
  const isDemo = useDemoStore((state) => state.active);
  return isDemo ? DEMO_KEY : (conversationId ?? NEW_CHAT_KEY);
};
