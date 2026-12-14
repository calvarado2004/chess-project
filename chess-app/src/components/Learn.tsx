import { Link } from 'react-router-dom';
import { useTheory } from '../context/TheoryContext';
import { categories } from '../data';
import {
  lessonPositionCount,
  lessonProgressPercent,
  lessonExerciseCount,
  resumePosition,
} from '../lib/theoryBoard';

export default function Learn() {
  const { lessons, progress } = useTheory();

  const totalPositions = lessons.reduce((sum, l) => sum + lessonPositionCount(l), 0);
  const totalExercises = lessons.reduce((sum, l) => sum + lessonExerciseCount(l), 0);
  const completed = lessons.filter((l) => progress[l.id]?.completed);
  const inProgress = lessons.filter(
    (l) => progress[l.id] && !progress[l.id].completed,
  );

  const overallPercent = lessons.length
    ? Math.round((completed.length / lessons.length) * 100)
    : 0;

  const continueLesson = [...inProgress]
    .sort((a, b) => {
      const at = progress[a.id]?.lastViewedAt || '';
      const bt = progress[b.id]?.lastViewedAt || '';
      return bt.localeCompare(at);
    })[0] || lessons.find((l) => !progress[l.id]?.completed);

  const continuePercent = continueLesson
    ? lessonProgressPercent(continueLesson, progress[continueLesson.id])
    : 0;
  const continueResume = continueLesson
    ? resumePosition(continueLesson, progress[continueLesson.id]?.lastPositionIndex)
    : null;
  const continueSection = continueLesson && continueResume
    ? continueLesson.sections[continueResume.section]?.title
    : null;

  return (
    <div className="theory-school">
      <div className="theory-hero">
        <h1>♟ Chess Theory School</h1>
        <p>Master chess from openings to endings with interactive lessons, board aids, and scored exercises.</p>

        <div className="theory-stats">
          <div className="stat-card">
            <span className="stat-value">{lessons.length}</span>
            <span className="stat-label">Lessons</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{completed.length}</span>
            <span className="stat-label">Completed</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{inProgress.length}</span>
            <span className="stat-label">In Progress</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{totalPositions}</span>
            <span className="stat-label">Positions</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{totalExercises}</span>
            <span className="stat-label">Exercises</span>
          </div>
        </div>

        <div className="overall-progress">
          <div className="overall-progress-label">
            <span>Overall progress</span>
            <strong>{overallPercent}%</strong>
          </div>
          <div className="lesson-progress-bar large">
            <div className="lesson-progress-fill" style={{ width: `${overallPercent}%` }} />
          </div>
        </div>
      </div>

      {continueLesson && (
        <Link to={`/learn/lesson/${continueLesson.id}`} className="continue-card">
          <div className="continue-icon">{progress[continueLesson.id] ? '▶' : '✦'}</div>
          <div className="continue-copy">
            <span className="continue-kicker">
              {progress[continueLesson.id] ? 'Continue where you left off' : 'Start here'}
            </span>
            <h2>{continueLesson.title}</h2>
            <p>
              {continueSection ? `${continueSection} · ` : ''}
              {continuePercent}% complete
            </p>
            <div className="progress-bar continue-bar">
              <div className="progress-fill" style={{ width: `${continuePercent}%` }} />
            </div>
          </div>
          <div className="continue-go">Resume →</div>
        </Link>
      )}

      <div className="theory-categories">
        {categories.map((cat) => {
          const catLessons = lessons.filter((l) => l.category === cat.id);
          const completedCount = catLessons.filter((l) => progress[l.id]?.completed).length;
          const startedCount = catLessons.filter(
            (l) => progress[l.id] && !progress[l.id].completed && progress[l.id].lastPositionIndex > 0,
          ).length;
          const catPercent = catLessons.length
            ? Math.round((completedCount / catLessons.length) * 100)
            : 0;
          const positions = catLessons.reduce((sum, l) => sum + lessonPositionCount(l), 0);

          return (
            <div key={cat.id} className="category-card">
              <div className="category-header">
                <span className="category-icon">{cat.icon}</span>
                <div>
                  <h2>{cat.title}</h2>
                  <p>{cat.description}</p>
                </div>
              </div>

              <div className="category-meta">
                <span>{catLessons.length} lessons</span>
                <span>{positions} positions</span>
                {startedCount > 0 && <span>{startedCount} in progress</span>}
              </div>

              <div className="category-progress">
                <div className="progress-bar">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${catPercent}%`,
                      backgroundColor: cat.color,
                    }}
                  />
                </div>
                <span className="progress-text">
                  {completedCount}/{catLessons.length} completed
                </span>
              </div>

              <Link to={`/learn/${cat.id}`} className="view-lessons-btn">
                View {catLessons.length} Lessons →
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}
