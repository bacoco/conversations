import { create } from 'zustand';

interface PendingChatState {
  input: string;
  files: FileList | null;
  targetConversationId: string | null;
  autoSubmit: boolean;
  projectId: string | null;
  hasProjectInstructions: boolean;
  setPendingChat: (
    input: string,
    files: FileList | null,
    options?: { targetConversationId?: string; autoSubmit?: boolean },
  ) => void;
  setProjectId: (id: string | null) => void;
  setHasProjectInstructions: (value: boolean) => void;
  clearPendingInput: () => void;
  clearPendingChat: () => void;
}

export const usePendingChatStore = create<PendingChatState>((set) => ({
  input: '',
  files: null,
  targetConversationId: null,
  autoSubmit: true,
  projectId: null,
  hasProjectInstructions: false,
  setPendingChat: (
    input,
    files,
    { targetConversationId, autoSubmit = true } = {},
  ) =>
    set({
      input,
      files,
      targetConversationId: targetConversationId ?? null,
      autoSubmit,
    }),
  setProjectId: (id) => set({ projectId: id }),
  setHasProjectInstructions: (value) => set({ hasProjectInstructions: value }),
  clearPendingInput: () =>
    set({
      input: '',
      files: null,
      targetConversationId: null,
      autoSubmit: true,
      hasProjectInstructions: false,
    }),
  clearPendingChat: () =>
    set({
      input: '',
      files: null,
      targetConversationId: null,
      autoSubmit: true,
      projectId: null,
      hasProjectInstructions: false,
    }),
}));
