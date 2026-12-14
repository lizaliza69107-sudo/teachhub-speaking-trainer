import './TimerDisplay.css';

interface TimerDisplayProps {
  label: string;
  secondsLeft: number;
  totalSeconds: number;
  variant?: 'prep' | 'speaking';
}

function formatTime(total: number): string {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function TimerDisplay({
  label,
  secondsLeft,
  totalSeconds,
  variant = 'prep',
}: TimerDisplayProps) {
  const progress = totalSeconds > 0 ? secondsLeft / totalSeconds : 0;

  return (
    <div className={`timer timer--${variant}`} role="timer" aria-live="polite">
      <div className="timer__meta">
        <span className="timer__label">{label}</span>
        <span className="timer__value">{formatTime(secondsLeft)}</span>
      </div>
      <div className="timer__track" aria-hidden="true">
        <div className="timer__fill" style={{ transform: `scaleX(${progress})` }} />
      </div>
    </div>
  );
}
