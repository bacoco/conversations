import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { appendText } from './transcribe';

interface RecorderState {
  /** The transcription, or the text pasted by the person. */
  text: string;
  /** When the text last changed, to say how recent it is; 0 when empty. */
  updatedAt: number;
  /** Whose text it is: the signed-in user it was kept for. */
  owner: string;
  /** True once checked against the signed-in user, in this page. */
  isClaimed: boolean;
  revision: number;
  setText: (text: string) => void;
  clear: () => void;
  append: (text: string, revision: number) => void;
  /** The text kept for someone else is dropped, never shown. */
  claim: (userId: string) => void;
}

/**
 * Outside the screen so that leaving it never loses the text: the pieces
 * still being transcribed land here. The text survives a reload of the page
 * but stays in this browser tab only, goes when the tab is closed, and only
 * comes back for the same signed-in user (on a shared computer, the next
 * person never sees it). The audio is never kept.
 */
export const useRecorderStore = create<RecorderState>()(
  persist(
    (set, get) => ({
      text: '',
      updatedAt: 0,
      owner: '',
      isClaimed: false,
      revision: 0,
      setText: (text) => set({ text, updatedAt: text ? Date.now() : 0 }),
      clear: () =>
        set((state) => ({
          text: '',
          updatedAt: 0,
          revision: state.revision + 1,
        })),
      append: (text, revision) => {
        if (get().revision !== revision) return;
        set((state) => ({
          text: appendText(state.text, text),
          updatedAt: Date.now(),
        }));
      },
      claim: (userId) =>
        set(
          get().owner === userId
            ? { isClaimed: true }
            : {
                text: '',
                updatedAt: 0,
                owner: userId,
                isClaimed: true,
                revision: get().revision + 1,
              },
        ),
    }),
    {
      name: 'nestor-recorder',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        text: state.text,
        updatedAt: state.updatedAt,
        owner: state.owner,
      }),
    },
  ),
);
