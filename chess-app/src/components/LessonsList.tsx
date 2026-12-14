import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTheory } from '../context/TheoryContext';
import { categories } from '../data';
import {
  lessonPositionCount,
  lessonProgressPercent,
  lessonExerciseCount,
} from '../lib/theoryBoard';

const DIFFICULTIES = ['all', 'beginner', 'intermediate', 'advanced'] as const;

export default function LessonsList() {
  const { categoryId } = useParams<{ categoryId: string }>();
  const { lessons, progress } = useTheory();
  const category = categories.find((c) => c.id === categoryId);
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState<(typeof DIFFICULTIES)[number]>('all');

  const categoryLessons = useMemo(
    () => lessons.filter((l) => l.category === categoryId),
    [lessons, categoryId],
  );

  const visibleLessons = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return categoryLessons.filter((lesson) => {
      if (difficulty !== 'all' && lesson.difficulty !== difficulty) return false;
      if (!needle) return true;
      const haystack = [
        lesson.title,
        lesson.description,
        ...lesson.keyConcepts,
      ].join(' ').toLowerCase();
      return haystack.includes(needle);
    });
  }, [categoryLessons, difficulty, search]);

  if (!category) {
    return (
      <div className="lessons-list">
        <h1>Category not found</h1>
        <Link to="/learn">← Back to Theory School</Link>
      </div>
    );
  }

  const completed = categoryLessons.filter((l) => progress[l.id]?.completed).length;
  const started = categoryLessons.filter(
    (l) => progress[l.id] && !progress[l.id].completed && progress[l.id].lastPositionIndex > 0,
  ).length;
  const categoryPercent = categoryLessons.length
    ? Math.round((completed / categoryLessons.length) * 100)
    : 0;

  return (
    <div className="lessons-list">
      <div className="lessons-header">
        <Link to="/learn" className="back-link">← Back to Theory School</Link>
        <h1>
          <span className="category-icon">{category.icon}</span>
          {category.title}
        </h1>
        <p>{category.description}</p>
        <div className="category-summary">
          <span><strong>{categoryLessons.length}</strong> lessons</span>
          <span><strong>{completed}</strong> completed</span>
          <span><strong>{started}</strong> in progress</span>
          <span className="category-percent">{categoryPercent}% of category</span>
        </div>
        <div className="lesson-progress-bar large" aria-label={`${category.title} progress ${categoryPercent}%`}>
          <div className="lesson-progress-fill" style={{ width: `${categoryPercent}%`, backgroundColor: category.color }} />
        </div>
      </div>

      <div className="lessons-toolbar">
        <label className="lesson-search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Search ${category.title.toLowerCase()} lessons and ideas…`}
            aria-label="Search lessons"
          />
        </label>
        <div className="difficulty-filter" role="group" aria-label="Filter by difficulty">
          {DIFFICULTIES.map((level) => {
            const count = level === 'all'
              ? categoryLessons.length
              : categoryLessons.filter((l) => l.difficulty === level).length;
            return (
              <button
                key={level}
                type="button"
                className={`difficulty-chip ${difficulty === level ? 'active' : ''}`}
                onClick={() => setDifficulty(level)}
              >
                {level === 'all' ? 'All' : level}
                <span>{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {visibleLessons.length === 0 ? (
        <div className="lessons-empty">
          <p>No lessons match “{search}”.</p>
          <button type="button" className="secondary-btn" onClick={() => { setSearch(''); setDifficulty('all'); }}>
            Clear filters
          </button>
        </div>
      ) : (
        <div className="lessons-grid">
          {visibleLessons.map((lesson, index) => {
            const lessonProgress = progress[lesson.id];
            const isCompleted = lessonProgress?.completed || false;
            const percent = lessonProgressPercent(lesson, lessonProgress);
            const isInProgress = !!lessonProgress && !isCompleted && percent > 0;

            return (
              <Link
                key={lesson.id}
                to={`/learn/lesson/${lesson.id}`}
                className={`lesson-card ${isCompleted ? 'completed' : ''} ${isInProgress ? 'in-progress' : ''}`}
              >
                <div className="lesson-card-header">
                  <span className="lesson-path-number">{index + 1}</span>
                  <span className={`lesson-difficulty ${lesson.difficulty}`}>{lesson.difficulty}</span>
                  <span className="lesson-card-header-spacer" />
                  {isCompleted && <span className="lesson-badge completed">✓ Completed</span>}
                  {isInProgress && <span className="lesson-badge in-progress">{percent}%</span>}
                </div>

                <h3>{lesson.title}</h3>
                <p className="lesson-description">{lesson.description}</p>

                <div className="lesson-card-concepts">
                  {lesson.keyConcepts.slice(0, 3).map((concept) => (
                    <span className="concept-chip small" key={concept}>{concept}</span>
                  ))}
                  {lesson.keyConcepts.length > 3 && (
                    <span className="concept-chip small muted">+{lesson.keyConcepts.length - 3}</span>
                  )}
                </div>

                <div className="lesson-meta">
                  <span className="lesson-time">⏱ ~{lesson.estimatedMinutes} min</span>
                  <span>{lessonPositionCount(lesson)} positions</span>
                  <span>{lessonExerciseCount(lesson)} exercises</span>
                </div>

                <div className="lesson-progress">
                  <div className="progress-bar">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${percent}%`,
                        backgroundColor: isCompleted ? '#a6e3a1' : '#89b4fa',
                      }}
                    />
                  </div>
                  <span className="progress-text">
                    {isCompleted
                      ? 'Complete'
                      : isInProgress
                        ? `${percent}%`
                        : 'Not started'}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
