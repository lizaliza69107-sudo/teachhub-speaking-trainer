import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { MascotState } from '../mascot/types';
import type {
  AppMode,
  Correction,
  IeltsPart,
  IeltsPhase,
  IeltsQuestion,
  MicStatus,
  Screen,
  SessionResults,
} from './types';
import { SAMPLE_CORRECTIONS, SAMPLE_VOCABULARY } from '../data/samples';

interface AppState {
  screen: Screen;
  mode: AppMode | null;
  micStatus: MicStatus;
  mascotState: MascotState;
  mascotOverride: MascotState | null;
  sessionPaused: boolean;
  corrections: Correction[];
  /** Live unofficial IELTS estimate collected during the voice session. */
  pendingIeltsEstimate: NonNullable<SessionResults['ieltsEstimate']> | null;
  results: SessionResults | null;
  ieltsPart: IeltsPart | null;
  ieltsTopic: string | null;
  ieltsQuestion: IeltsQuestion | null;
  ieltsPhase: IeltsPhase;
  prepSecondsLeft: number;
  speakingSecondsLeft: number;
}

interface AppActions {
  selectMode: (mode: AppMode) => void;
  startConversation: () => void;
  setMicStatus: (status: MicStatus) => void;
  setMascotState: (state: MascotState) => void;
  setMascotOverride: (state: MascotState | null) => void;
  pauseSession: () => void;
  resumeSession: () => void;
  endSession: () => void;
  goWelcome: () => void;
  goScreen: (screen: Screen) => void;
  setIeltsPart: (part: IeltsPart) => void;
  setIeltsTopic: (topic: string) => void;
  setIeltsQuestion: (question: IeltsQuestion) => void;
  startIeltsPrep: () => void;
  startIeltsSpeaking: () => void;
  tickPrep: () => void;
  tickSpeaking: () => void;
  finishIeltsSpeaking: () => void;
  showSampleCorrections: () => void;
  addCorrection: (correction: Correction) => void;
  setIeltsEstimate: (estimate: NonNullable<SessionResults['ieltsEstimate']>) => void;
}

type AppContextValue = AppState & AppActions;

const AppContext = createContext<AppContextValue | null>(null);

const PREP_SECONDS = 60;
const SPEAKING_SECONDS = 120;

const initialState: AppState = {
  screen: 'welcome',
  mode: null,
  micStatus: 'idle',
  mascotState: 'neutral',
  mascotOverride: null,
  sessionPaused: false,
  corrections: [],
  pendingIeltsEstimate: null,
  results: null,
  ieltsPart: null,
  ieltsTopic: null,
  ieltsQuestion: null,
  ieltsPhase: 'setup',
  prepSecondsLeft: PREP_SECONDS,
  speakingSecondsLeft: SPEAKING_SECONDS,
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(initialState);

  const selectMode = useCallback((mode: AppMode) => {
    setState((s) => ({
      ...s,
      mode,
      mascotState: mode === 'ielts' ? 'serious' : 'encouraging',
    }));
  }, []);

  const startConversation = useCallback(() => {
    setState((s) => {
      if (!s.mode) return s;
      if (s.mode === 'free-talk') {
        return {
          ...s,
          screen: 'free-talk',
          micStatus: 'idle',
          mascotState: 'listening',
          sessionPaused: false,
          corrections: [],
          pendingIeltsEstimate: null,
          results: null,
        };
      }
      return {
        ...s,
        screen: 'ielts-setup',
        ieltsPhase: 'setup',
        ieltsPart: null,
        ieltsTopic: null,
        ieltsQuestion: null,
        prepSecondsLeft: PREP_SECONDS,
        speakingSecondsLeft: SPEAKING_SECONDS,
        micStatus: 'idle',
        mascotState: 'serious',
        sessionPaused: false,
        corrections: [],
        pendingIeltsEstimate: null,
        results: null,
      };
    });
  }, []);

  const setMicStatus = useCallback((micStatus: MicStatus) => {
    setState((s) => ({ ...s, micStatus }));
  }, []);

  const setMascotState = useCallback((mascotState: MascotState) => {
    setState((s) => ({ ...s, mascotState }));
  }, []);

  const setMascotOverride = useCallback((mascotOverride: MascotState | null) => {
    setState((s) => ({ ...s, mascotOverride }));
  }, []);

  const pauseSession = useCallback(() => {
    setState((s) => ({
      ...s,
      sessionPaused: true,
      micStatus: 'paused',
      mascotState: 'neutral',
    }));
  }, []);

  const resumeSession = useCallback(() => {
    setState((s) => ({
      ...s,
      sessionPaused: false,
      micStatus: 'idle',
      mascotState: s.mode === 'ielts' ? 'serious' : 'listening',
    }));
  }, []);

  const endSession = useCallback(() => {
    setState((s) => {
      const results: SessionResults = {
        mode: s.mode ?? 'free-talk',
        durationSeconds: s.mode === 'ielts' ? SPEAKING_SECONDS - s.speakingSecondsLeft : 0,
        corrections: s.corrections,
        vocabulary: SAMPLE_VOCABULARY,
        ...(s.mode === 'ielts'
          ? {
              ieltsEstimate:
                s.pendingIeltsEstimate ??
                ({
                  fluency: '—',
                  lexical: '—',
                  grammar: '—',
                  pronunciation: '—',
                  overall: '—',
                  disclaimer:
                    'Unofficial estimate only — not a real IELTS band score. Ask the coach for feedback near the end of speaking, or continue practicing.',
                } satisfies NonNullable<SessionResults['ieltsEstimate']>),
            }
          : {}),
      };
      return {
        ...s,
        screen: 'results',
        micStatus: 'idle',
        mascotState: 'encouraging',
        sessionPaused: false,
        results,
      };
    });
  }, []);

  const goWelcome = useCallback(() => {
    setState({ ...initialState });
  }, []);

  const goScreen = useCallback((screen: Screen) => {
    setState((s) => ({ ...s, screen }));
  }, []);

  const setIeltsPart = useCallback((ieltsPart: IeltsPart) => {
    setState((s) => ({
      ...s,
      ieltsPart,
      ieltsTopic: null,
      ieltsQuestion: null,
    }));
  }, []);

  const setIeltsTopic = useCallback((ieltsTopic: string) => {
    setState((s) => ({ ...s, ieltsTopic, ieltsQuestion: null }));
  }, []);

  const setIeltsQuestion = useCallback((ieltsQuestion: IeltsQuestion) => {
    setState((s) => ({
      ...s,
      ieltsQuestion,
      ieltsTopic: ieltsQuestion.topic,
      ieltsPart: ieltsQuestion.part,
    }));
  }, []);

  const startIeltsPrep = useCallback(() => {
    setState((s) => ({
      ...s,
      screen: 'ielts-session',
      ieltsPhase: 'prep',
      prepSecondsLeft: PREP_SECONDS,
      speakingSecondsLeft: SPEAKING_SECONDS,
      mascotState: 'thinking',
      micStatus: 'idle',
    }));
  }, []);

  const startIeltsSpeaking = useCallback(() => {
    setState((s) => ({
      ...s,
      ieltsPhase: 'speaking',
      speakingSecondsLeft: SPEAKING_SECONDS,
      mascotState: 'listening',
      micStatus: 'listening',
    }));
  }, []);

  const tickPrep = useCallback(() => {
    setState((s) => {
      if (s.ieltsPhase !== 'prep' || s.sessionPaused) return s;
      const next = s.prepSecondsLeft - 1;
      if (next <= 0) {
        return {
          ...s,
          prepSecondsLeft: 0,
          ieltsPhase: 'speaking',
          speakingSecondsLeft: SPEAKING_SECONDS,
          mascotState: 'listening',
          micStatus: 'idle',
        };
      }
      return { ...s, prepSecondsLeft: next };
    });
  }, []);

  const tickSpeaking = useCallback(() => {
    setState((s) => {
      if (s.ieltsPhase !== 'speaking' || s.sessionPaused) return s;
      const next = s.speakingSecondsLeft - 1;
      if (next <= 0) {
        return { ...s, speakingSecondsLeft: 0, ieltsPhase: 'done', micStatus: 'idle' };
      }
      return { ...s, speakingSecondsLeft: next };
    });
  }, []);

  const finishIeltsSpeaking = useCallback(() => {
    setState((s) => ({ ...s, ieltsPhase: 'done', micStatus: 'idle', mascotState: 'encouraging' }));
  }, []);

  const showSampleCorrections = useCallback(() => {
    setState((s) => ({
      ...s,
      corrections: SAMPLE_CORRECTIONS,
      mascotState: 'correcting',
    }));
  }, []);

  const addCorrection = useCallback((correction: Correction) => {
    setState((s) => ({
      ...s,
      corrections: [correction, ...s.corrections].slice(0, 20),
      mascotState: 'correcting',
    }));
  }, []);

  const setIeltsEstimate = useCallback(
    (estimate: NonNullable<SessionResults['ieltsEstimate']>) => {
      setState((s) => ({
        ...s,
        pendingIeltsEstimate: {
          ...estimate,
          disclaimer:
            estimate.disclaimer ||
            'Unofficial coaching estimate only — not an official IELTS band score.',
        },
      }));
    },
    [],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      ...state,
      selectMode,
      startConversation,
      setMicStatus,
      setMascotState,
      setMascotOverride,
      pauseSession,
      resumeSession,
      endSession,
      goWelcome,
      goScreen,
      setIeltsPart,
      setIeltsTopic,
      setIeltsQuestion,
      startIeltsPrep,
      startIeltsSpeaking,
      tickPrep,
      tickSpeaking,
      finishIeltsSpeaking,
      showSampleCorrections,
      addCorrection,
      setIeltsEstimate,
    }),
    [
      state,
      selectMode,
      startConversation,
      setMicStatus,
      setMascotState,
      setMascotOverride,
      pauseSession,
      resumeSession,
      endSession,
      goWelcome,
      goScreen,
      setIeltsPart,
      setIeltsTopic,
      setIeltsQuestion,
      startIeltsPrep,
      startIeltsSpeaking,
      tickPrep,
      tickSpeaking,
      finishIeltsSpeaking,
      showSampleCorrections,
      addCorrection,
      setIeltsEstimate,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

export { PREP_SECONDS, SPEAKING_SECONDS };
