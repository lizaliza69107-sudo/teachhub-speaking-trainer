import { CorrectionCard } from '../components/CorrectionCard';
import { Mascot } from '../mascot/Mascot';
import { useApp } from '../state/AppContext';
import './ResultsScreen.css';

export function ResultsScreen() {
  const app = useApp();
  const mascotState = app.mascotOverride ?? app.mascotState;
  const results = app.results;

  if (!results) {
    return (
      <section className="results">
        <p>No results yet.</p>
        <button type="button" className="session__btn session__btn--primary" onClick={app.goWelcome}>
          Back to welcome
        </button>
      </section>
    );
  }

  return (
    <section className="results">
      <header className="results__header">
        <p className="session__brand">
          TEACH <span>HUB</span>
        </p>
        <h1 className="results__title">Session summary</h1>
        <p className="results__meta">
          Mode: {results.mode === 'ielts' ? 'IELTS Speaking' : 'Free Talk'}
          {results.mode === 'ielts' && results.durationSeconds > 0
            ? ` · Speaking time ~${results.durationSeconds}s`
            : ''}
        </p>
      </header>

      <Mascot state={mascotState} size="medium" framing="torso" />

      <div className="results__block">
        <h2 className="session__section-label">Corrections</h2>
        {results.corrections.length === 0 ? (
          <p className="results__hint">No corrections were recorded in this session.</p>
        ) : (
          <div className="session__correction-list">
            {results.corrections.map((c) => (
              <CorrectionCard
                key={c.id}
                correction={c}
                sample={c.id.startsWith('sample')}
              />
            ))}
          </div>
        )}
      </div>

      <div className="results__block">
        <h2 className="session__section-label">Vocabulary suggestions</h2>
        <ul className="results__vocab">
          {results.vocabulary.map((v) => (
            <li key={v.word}>
              <strong>{v.word}</strong>
              <span>{v.meaning}</span>
            </li>
          ))}
        </ul>
      </div>

      {results.ieltsEstimate && (
        <div className="results__block results__ielts">
          <h2 className="session__section-label">IELTS feedback</h2>
          <p className="results__disclaimer">{results.ieltsEstimate.disclaimer}</p>
          <dl className="results__bands">
            <div>
              <dt>Fluency</dt>
              <dd>{results.ieltsEstimate.fluency}</dd>
            </div>
            <div>
              <dt>Lexical</dt>
              <dd>{results.ieltsEstimate.lexical}</dd>
            </div>
            <div>
              <dt>Grammar</dt>
              <dd>{results.ieltsEstimate.grammar}</dd>
            </div>
            <div>
              <dt>Pronunciation</dt>
              <dd>{results.ieltsEstimate.pronunciation}</dd>
            </div>
            <div className="results__bands-overall">
              <dt>Overall (unofficial estimate)</dt>
              <dd>{results.ieltsEstimate.overall}</dd>
            </div>
          </dl>
        </div>
      )}

      <footer className="session__actions">
        <button type="button" className="session__btn session__btn--primary" onClick={app.goWelcome}>
          Practice again
        </button>
      </footer>
    </section>
  );
}
