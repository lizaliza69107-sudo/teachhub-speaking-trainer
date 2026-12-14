import { useEffect, useRef, useState } from 'react';
import { CorrectionCard } from '../components/CorrectionCard';
import { MicIndicator } from '../components/MicIndicator';
import { Mascot } from '../mascot/Mascot';
import { useApp } from '../state/AppContext';
import { fetchVoiceHealth } from '../services/voiceHealth';
import {
  createVoiceRealtime,
  type VoiceSessionHandle,
  type VoiceStatus,
} from '../services/voiceRealtime';
import './SessionScreen.css';
import './ConversationLayout.css';

export function FreeTalkScreen() {
  const app = useApp();
  const mascotState = app.mascotOverride ?? app.mascotState;
  const voiceRef = useRef<VoiceSessionHandle | null>(null);
  const appRef = useRef(app);

  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>('idle');
  const [voiceDetail, setVoiceDetail] = useState('');
  const [userLine, setUserLine] = useState('');
  const [assistantLine, setAssistantLine] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [voiceReady, setVoiceReady] = useState<boolean | null>(null);

  useEffect(() => {
    appRef.current = app;
  }, [app]);

  useEffect(() => {
    let cancelled = false;
    void fetchVoiceHealth().then((h) => {
      if (!cancelled) setVoiceReady(h.voiceConfigured);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const voice = createVoiceRealtime({
      onStatus: (status, detail) => {
        setVoiceStatus(status);
        if (detail) setVoiceDetail(detail);
        const a = appRef.current;
        if (status === 'listening') a.setMicStatus('listening');
        else if (status === 'speaking') a.setMicStatus('speaking');
        else if (status === 'error') a.setMicStatus('idle');
        else a.setMicStatus('idle');
      },
      onUserTranscript: setUserLine,
      onAssistantTranscript: setAssistantLine,
      onCorrection: (c) => appRef.current.addCorrection(c),
      onMascotState: (s) => appRef.current.setMascotState(s),
      onError: (msg) => setVoiceDetail(msg),
    });
    voiceRef.current = voice;
    return () => {
      voice.disconnect();
      voiceRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (app.sessionPaused) {
      voiceRef.current?.disconnect();
      setVoiceStatus('idle');
    }
  }, [app.sessionPaused]);

  const connectVoice = async () => {
    setConnecting(true);
    setVoiceDetail('');
    try {
      await voiceRef.current?.connect('free-talk', { voice: 'eve' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not connect voice';
      const micFailed = /microphone|permission|getUserMedia|NotAllowedError|NotFoundError/i.test(message);
      app.setMicStatus(micFailed ? 'error' : 'idle');
      setVoiceDetail(
        micFailed
          ? 'Microphone permission was denied or no microphone is available.'
          : message,
      );
      if (!micFailed) setVoiceStatus('error');
    } finally {
      setConnecting(false);
    }
  };

  const disconnectVoice = () => {
    voiceRef.current?.disconnect();
    setVoiceStatus('idle');
  };

  const end = () => {
    voiceRef.current?.disconnect();
    app.endSession();
  };

  const live = voiceStatus === 'connected' || voiceStatus === 'listening' || voiceStatus === 'speaking';

  return (
    <section className="conversation">
      <header className="conversation__header">
        <div className="conversation__brand-block">
          <p className="conversation__brand">
            TEACH <span>HUB</span>
          </p>
          <h1 className="conversation__mode">Free Talk</h1>
        </div>
        <MicIndicator status={app.micStatus} />
      </header>

      <div className="conversation__body">
        <div className="conversation__stage">
          <div className="conversation__stage-space">
            <Mascot state={mascotState} size="conversation" framing="conversation" allowMouth />
          </div>
          <div className="conversation__status" aria-live="polite">
            {voiceStatus === 'connecting' && <span className="session__pill">Connecting voice…</span>}
            {voiceStatus === 'listening' && <span className="session__pill">Listening…</span>}
            {voiceStatus === 'speaking' && (
              <span className="session__pill session__pill--speak">Speaking…</span>
            )}
            {app.sessionPaused && <span className="session__pill session__pill--paused">Paused</span>}
            {voiceStatus === 'error' && (
              <span className="session__pill session__pill--paused">Voice error</span>
            )}
          </div>
          <div className="conversation__voice-actions">
            {!live ? (
              <button
                type="button"
                className="session__btn session__btn--primary"
                disabled={connecting || app.sessionPaused}
                onClick={() => void connectVoice()}
              >
                {connecting ? 'Connecting…' : 'Start voice conversation'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="session__btn session__btn--secondary"
                  onClick={() => voiceRef.current?.askCoachToStart()}
                >
                  You start
                </button>
                <button
                  type="button"
                  className="session__btn session__btn--secondary"
                  onClick={disconnectVoice}
                >
                  Disconnect voice
                </button>
              </>
            )}
          </div>
          {voiceDetail && <p className="conversation__voice-detail">{voiceDetail}</p>}
        </div>

        <aside className="conversation__panel">
          <div className="session__transcript">
            <h2 className="session__section-label">Live transcript</h2>
            <div className="session__transcript-box">
              {!live && !userLine && !assistantLine ? (
                <p className="session__transcript-placeholder">
                  {voiceReady === false ? (
                    <>
                      Live voice is not configured on this server yet. You can still explore the
                      Free Talk layout, mascot states, and corrections UI.
                    </>
                  ) : (
                    <>
                      Click <strong>Start voice conversation</strong>, allow the microphone, then
                      speak freely — or tap <strong>You start</strong>. No push-to-talk.
                    </>
                  )}
                </p>
              ) : (
                <>
                  {userLine && (
                    <p className="session__line">
                      <span className="session__line-role">You</span> {userLine}
                    </p>
                  )}
                  {assistantLine && (
                    <p className="session__line">
                      <span className="session__line-role session__line-role--ai">Coach</span>{' '}
                      {assistantLine}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="session__corrections">
            <div className="session__corrections-head">
              <h2 className="session__section-label">Corrections</h2>
            </div>
            {app.corrections.length === 0 ? (
              <p className="session__empty">
                Live corrections appear here when the coach calls out a useful language fix.
              </p>
            ) : (
              <div className="session__correction-list">
                {app.corrections.map((c) => (
                  <CorrectionCard key={c.id} correction={c} sample={c.id.startsWith('sample')} />
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      <footer className="conversation__footer">
        {app.sessionPaused ? (
          <button
            type="button"
            className="session__btn session__btn--secondary"
            onClick={app.resumeSession}
          >
            Resume
          </button>
        ) : (
          <button
            type="button"
            className="session__btn session__btn--secondary"
            onClick={() => {
              voiceRef.current?.disconnect();
              app.pauseSession();
            }}
          >
            Pause
          </button>
        )}
        <button type="button" className="session__btn session__btn--danger" onClick={end}>
          End
        </button>
      </footer>
    </section>
  );
}
