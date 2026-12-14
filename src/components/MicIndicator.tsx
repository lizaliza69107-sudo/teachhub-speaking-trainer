import type { MicStatus } from '../state/types';
import './MicIndicator.css';

const LABELS: Record<MicStatus, string> = {
  idle: 'Mic idle',
  listening: 'Listening',
  speaking: 'Speaking',
  paused: 'Paused',
  error: 'Mic error',
};

interface MicIndicatorProps {
  status: MicStatus;
}

export function MicIndicator({ status }: MicIndicatorProps) {
  return (
    <div className={`mic-indicator mic-indicator--${status}`} role="status" aria-live="polite">
      <span className="mic-indicator__dot" aria-hidden="true" />
      <span className="mic-indicator__label">{LABELS[status]}</span>
      {status === 'error' && (
        <span className="mic-indicator__hint">Check microphone permission or voice connection</span>
      )}
    </div>
  );
}
