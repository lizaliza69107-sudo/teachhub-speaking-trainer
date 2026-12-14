import type { Correction } from '../state/types';
import './CorrectionCard.css';

interface CorrectionCardProps {
  correction: Correction;
  sample?: boolean;
}

export function CorrectionCard({ correction, sample = false }: CorrectionCardProps) {
  return (
    <article className="correction-card" data-sample={sample || undefined}>
      {sample && <span className="correction-card__sample-tag">Sample preview</span>}
      <div className="correction-card__row">
        <span className="correction-card__label">Original</span>
        <p className="correction-card__original">{correction.original}</p>
      </div>
      <div className="correction-card__row">
        <span className="correction-card__label">Corrected</span>
        <p className="correction-card__corrected">{correction.corrected}</p>
      </div>
      <p className="correction-card__explanation">{correction.explanation}</p>
      <button
        type="button"
        className="correction-card__replay"
        disabled
        title="Coming in Phase 3"
      >
        Replay pronunciation — coming in Phase 3
      </button>
    </article>
  );
}
