import { IELTS_PLACEHOLDER_QUESTIONS, IELTS_TOPICS_BY_PART } from '../data/samples';
import { Mascot } from '../mascot/Mascot';
import { useApp } from '../state/AppContext';
import type { IeltsPart } from '../state/types';
import './IeltsSetupScreen.css';

const PARTS: IeltsPart[] = [1, 2, 3];

export function IeltsSetupScreen() {
  const app = useApp();
  const mascotState = app.mascotOverride ?? app.mascotState;

  const topics = app.ieltsPart ? IELTS_TOPICS_BY_PART[app.ieltsPart] : [];
  const questions = IELTS_PLACEHOLDER_QUESTIONS.filter((q) => {
    if (app.ieltsPart && q.part !== app.ieltsPart) return false;
    if (app.ieltsTopic && q.topic !== app.ieltsTopic) return false;
    return true;
  });

  const pickRandom = () => {
    const pool =
      app.ieltsPart != null
        ? IELTS_PLACEHOLDER_QUESTIONS.filter((q) => q.part === app.ieltsPart)
        : IELTS_PLACEHOLDER_QUESTIONS;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) app.setIeltsQuestion(pick);
  };

  return (
    <section className="ielts-setup">
      <header className="ielts-setup__header">
        <p className="session__brand">
          TEACH <span>HUB</span>
        </p>
        <h1 className="session__title">IELTS Speaking</h1>
        <p className="ielts-setup__note">
          Sample / AI-generated IELTS-style placeholder questions only — not real exam items.
        </p>
      </header>

      <Mascot state={mascotState} size="medium" framing="torso" />

      <div className="ielts-setup__block">
        <h2 className="session__section-label">Part</h2>
        <div className="ielts-setup__chips">
          {PARTS.map((part) => (
            <button
              key={part}
              type="button"
              className={
                app.ieltsPart === part
                  ? 'ielts-setup__chip ielts-setup__chip--active'
                  : 'ielts-setup__chip'
              }
              onClick={() => app.setIeltsPart(part)}
            >
              Part {part}
            </button>
          ))}
        </div>
      </div>

      {app.ieltsPart != null && (
        <div className="ielts-setup__block">
          <h2 className="session__section-label">Topic</h2>
          <div className="ielts-setup__chips">
            {topics.map((topic) => (
              <button
                key={topic}
                type="button"
                className={
                  app.ieltsTopic === topic
                    ? 'ielts-setup__chip ielts-setup__chip--active'
                    : 'ielts-setup__chip'
                }
                onClick={() => app.setIeltsTopic(topic)}
              >
                {topic}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="ielts-setup__block">
        <div className="ielts-setup__block-head">
          <h2 className="session__section-label">Question</h2>
          <button type="button" className="session__link-btn" onClick={pickRandom}>
            Random question
          </button>
        </div>
        <div className="ielts-setup__questions">
          {questions.map((q) => (
            <button
              key={q.id}
              type="button"
              className={
                app.ieltsQuestion?.id === q.id
                  ? 'ielts-setup__qcard ielts-setup__qcard--active'
                  : 'ielts-setup__qcard'
              }
              onClick={() => app.setIeltsQuestion(q)}
            >
              <span className="session__tag">Part {q.part}</span>
              <span className="session__tag session__tag--muted">{q.topic}</span>
              <span className="session__tag">Sample placeholder</span>
              <p>{q.text}</p>
            </button>
          ))}
        </div>
      </div>

      <footer className="session__actions">
        <button type="button" className="session__btn session__btn--secondary" onClick={app.goWelcome}>
          Back
        </button>
        <button
          type="button"
          className="session__btn session__btn--primary"
          disabled={!app.ieltsQuestion}
          onClick={app.startIeltsPrep}
        >
          Begin (1 min prep)
        </button>
      </footer>
    </section>
  );
}
