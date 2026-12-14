import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useTheory } from '../context/TheoryContext';
import {
  getLessonById,
  totalPositionCount,
  sequentialPositionIndex,
} from '../data';
import Board from './Board';
import ExerciseBoard from './ExerciseBoard';
import {
  getLegalMoves,
  EMPTY,
} from '../engine';
import type { Coord, ChessMove, GameStatus } from '../engine';
import {
  parseFEN,
  applyLessonMove,
  resolveExpectedMove,
  expectedMoveSan,
  arrowsForMove,
  resumePosition,
  lessonProgressPercent,
} from '../lib/theoryBoard';
import type { BoardArrow, BoardHighlight, BoardOrientation } from '../lib/theoryBoard';

type Feedback = { type: 'correct' | 'incorrect' | 'free'; text: string } | null;

export default function TheoryLesson() {
  const { id: lessonId } = useParams<{ id: string }>();
  const { progress, updateProgress, completeLesson, isLoading } = useTheory();
  const lesson = getLessonById(lessonId || '');

  const [currentSection, setCurrentSection] = useState(0);
  const [currentPosition, setCurrentPosition] = useState(0);
  const [gameState, setGameState] = useState<ReturnType<typeof parseFEN> | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<Coord | null>(null);
  const [legalMovesForSelected, setLegalMovesForSelected] = useState<ChessMove[]>([]);
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [showAids, setShowAids] = useState(true);
  const [orientation, setOrientation] = useState<BoardOrientation>('white');
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [mode, setMode] = useState<'lesson' | 'practice'>('lesson');
  const [exerciseIndex, setExerciseIndex] = useState(0);
  const resumedFor = useRef<string | null>(null);

  const lessonProgress = lesson ? progress[lesson.id] : undefined;

  // Restore the learner's last position once per lesson. Content edits can
  // leave an old packed index pointing past the end; resumePosition clamps it.
  useEffect(() => {
    if (!lesson || isLoading) return;
    if (resumedFor.current === lesson.id) return;
    const saved = progress[lesson.id];
    const resumed = resumePosition(lesson, saved?.lastPositionIndex);
    resumedFor.current = lesson.id;
    setActiveLessonId(lesson.id);
    setCurrentSection(resumed.section);
    setCurrentPosition(resumed.position);
  }, [lesson, isLoading, progress]);

  useEffect(() => {
    if (!lesson || activeLessonId !== lesson.id) return;
    const position = lesson.sections[currentSection]?.positions[currentPosition];
    if (!position) return;
    try {
      const parsed = parseFEN(position.fen);
      // Moving to another lesson position must reset the interactive board.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setGameState(parsed);
      setParseError(null);
      setOrientation(position.orientation || 'white');
    } catch (err) {
      setGameState(null);
      setParseError(err instanceof Error ? err.message : 'Invalid lesson position');
    }
    setFeedback(null);
    setShowHint(false);
    setShowSolution(false);
    setSelectedSquare(null);
    setLegalMovesForSelected([]);
    updateProgress(lesson.id, {
      lastPositionIndex: sequentialPositionIndex(lesson.sections, currentSection, currentPosition),
      lastViewedAt: new Date().toISOString(),
    });
  }, [lesson, activeLessonId, currentSection, currentPosition, updateProgress]);

  const section = lesson?.sections[currentSection];
  const position = section?.positions[currentPosition];
  const totalPositions = lesson ? totalPositionCount(lesson.sections) : 0;
  const currentPositionIndex = lesson
    ? sequentialPositionIndex(lesson.sections, currentSection, currentPosition)
    : 0;

  const expectedMove = useMemo(() => {
    if (!gameState || !position?.expectedMove) return null;
    return resolveExpectedMove(gameState, position.expectedMove, gameState.turn);
  }, [gameState, position]);

  const expectedSan = useMemo(() => {
    if (!gameState || !position?.expectedMove) return null;
    return expectedMoveSan(gameState, position.expectedMove, gameState.turn);
  }, [gameState, position]);

  const nextPosition = () => {
    if (!lesson) return;
    if (section && currentPosition < section.positions.length - 1) {
      setCurrentPosition((p) => p + 1);
    } else if (currentSection < lesson.sections.length - 1) {
      setCurrentSection((s) => s + 1);
      setCurrentPosition(0);
    }
  };

  const prevPosition = () => {
    if (!lesson) return;
    if (currentPosition > 0) {
      setCurrentPosition((p) => p - 1);
    } else if (currentSection > 0) {
      const prevSec = currentSection - 1;
      setCurrentSection(prevSec);
      setCurrentPosition((lesson.sections[prevSec]?.positions.length || 1) - 1);
    }
  };

  useEffect(() => {
    if (mode !== 'lesson') return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        nextPosition();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        prevPosition();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleSelectSquare = (row: number, col: number) => {
    if (!gameState) return;
    if (gameState.gameOver && !position?.expectedMove) return;

    if (!selectedSquare) {
      const piece = gameState.board[row][col];
      if (piece === EMPTY) return;
      const color = piece >= 1 && piece <= 6 ? 'w' : 'b';
      if (color !== gameState.turn) return;
      setSelectedSquare({ row, col });
      setLegalMovesForSelected(getLegalMoves(gameState, row, col));
      return;
    }

    const move = legalMovesForSelected.find(
      (m) => m.to.row === row && m.to.col === col,
    );

    if (!move) {
      const piece = gameState.board[row][col];
      if (piece !== EMPTY) {
        const color = piece >= 1 && piece <= 6 ? 'w' : 'b';
        if (color !== gameState.turn) {
          setSelectedSquare(null);
          setLegalMovesForSelected([]);
          return;
        }
        setSelectedSquare({ row, col });
        setLegalMovesForSelected(getLegalMoves(gameState, row, col));
      } else {
        setSelectedSquare(null);
        setLegalMovesForSelected([]);
      }
      return;
    }

    if (position?.expectedMove) {
      const matches = resolveExpectedMove(gameState, position.expectedMove, gameState.turn);
      const correct = matches ? matches.from.row === move.from.row &&
        matches.from.col === move.from.col &&
        matches.to.row === move.to.row &&
        matches.to.col === move.to.col &&
        (matches.promotion || '') === (move.promotion || matches.promotion || '') : false;

      if (!correct) {
        setSelectedSquare(null);
        setLegalMovesForSelected([]);
        setFeedback({
          type: 'incorrect',
          text: `Not the lesson move. ${expectedSan ? `Look for ${expectedSan}.` : 'Try again.'}`,
        });
        return;
      }

      const next = applyLessonMove(gameState, matches || move);
      setGameState(next);
      setSelectedSquare(null);
      setLegalMovesForSelected([]);
      setFeedback({
        type: 'correct',
        text: expectedSan ? `${expectedSan} — correct.` : 'Correct.',
      });
      return;
    }

    const next = applyLessonMove(gameState, move);
    setGameState(next);
    setSelectedSquare(null);
    setLegalMovesForSelected([]);
    setFeedback({ type: 'free', text: 'Move played. Reset the board to try another idea.' });
  };

  const handleReset = () => {
    if (!position) return;
    try {
      setGameState(parseFEN(position.fen));
      setParseError(null);
    } catch (err) {
      setGameState(null);
      setParseError(err instanceof Error ? err.message : 'Invalid lesson position');
    }
    setSelectedSquare(null);
    setLegalMovesForSelected([]);
    setFeedback(null);
    setShowHint(false);
    setShowSolution(false);
  };

  const startPractice = (index: number) => {
    setExerciseIndex(index);
    setMode('practice');
  };

  if (!lesson) {
    return (
      <div className="theory-lesson">
        <h1>Lesson not found</h1>
        <Link to="/learn">← Back to Theory School</Link>
      </div>
    );
  }

  if (mode === 'practice' && lesson.exercises && lesson.exercises.length > 0) {
    const exercise = lesson.exercises[Math.min(exerciseIndex, lesson.exercises.length - 1)];
    return (
      <div className="theory-lesson">
        <div className="lesson-header compact">
          <button className="back-link as-button" onClick={() => setMode('lesson')}>
            ← Back to {lesson.title}
          </button>
        </div>
        <ExerciseBoard
          key={`${lesson.id}-${exerciseIndex}`}
          exercise={exercise}
          lessonId={lesson.id}
          exerciseNumber={exerciseIndex + 1}
          exerciseTotal={lesson.exercises.length}
          onBack={() => setMode('lesson')}
          onNextExercise={() => {
            if (exerciseIndex < lesson.exercises!.length - 1) {
              setExerciseIndex((i) => i + 1);
            } else {
              setMode('lesson');
            }
          }}
          onComplete={() => setMode('lesson')}
        />
      </div>
    );
  }

  const boardState = {
    board: gameState?.board || [],
    turn: gameState?.turn || 'w',
    selectedSquare,
    legalMovesForSelected,
    lastMove: gameState?.lastMove || null,
    moveHistory: gameState?.moveHistory || [],
    capturedByWhite: gameState?.capturedByWhite || [],
    capturedByBlack: gameState?.capturedByBlack || [],
    gameOver: gameState?.gameOver || false,
    gameStatus: (gameState?.gameStatus || 'normal') as GameStatus,
    enPassantTarget: gameState?.enPassantTarget || null,
    castlingRights: gameState?.castlingRights || { wK: false, wQ: false, bK: false, bQ: false },
  };

  const solutionArrow: BoardArrow[] = [];
  if (expectedMove && (showSolution || showHint)) {
    solutionArrow.push(
      arrowsForMove(expectedMove, showSolution ? 'green' : 'yellow', showSolution ? 'solution' : 'hint'),
    );
  }

  const lastMoveArrows: BoardArrow[] = [];
  if (gameState?.lastMove && feedback && feedback.type !== 'incorrect') {
    lastMoveArrows.push(arrowsForMove(gameState.lastMove, feedback.type === 'correct' ? 'green' : 'blue'));
  }

  const arrows: BoardArrow[] = [
    ...((showAids && position?.arrows) || []),
    ...solutionArrow,
    ...lastMoveArrows,
  ];
  const highlights: BoardHighlight[] = [
    ...((showAids && position?.highlights) || []),
  ];

  const hasCuratedAids = Boolean(
    (position?.arrows && position.arrows.length > 0) ||
    (position?.highlights && position.highlights.length > 0),
  );

  const isLastPosition =
    currentSection === lesson.sections.length - 1 &&
    currentPosition === (section?.positions.length || 1) - 1;
  const percent = lessonProgressPercent(lesson, lessonProgress);

  return (
    <div className="theory-lesson">
      <div className="lesson-header">
        <Link to={`/learn/${lesson.category}`} className="back-link">
          ← Back to {lesson.category}
        </Link>
        <div className="lesson-title-row">
          <h1>{lesson.title}</h1>
          <span className={`lesson-difficulty ${lesson.difficulty}`}>{lesson.difficulty}</span>
        </div>
        <p className="lesson-description-text">{lesson.description}</p>
        <div className="lesson-meta">
          <span className="lesson-time">⏱ ~{lesson.estimatedMinutes} min</span>
          <span>{totalPositions} positions</span>
          <span>{lesson.exercises?.length || 0} exercises</span>
          <span>{lessonProgress?.completed ? '✓ Completed' : `${percent}% complete`}</span>
        </div>
        <div className="lesson-concepts">
          {lesson.keyConcepts.map((concept) => (
            <span className="concept-chip" key={concept}>{concept}</span>
          ))}
        </div>
        <div className="lesson-progress-bar" aria-label={`Lesson progress ${percent}%`}>
          <div className="lesson-progress-fill" style={{ width: `${percent}%` }} />
        </div>
      </div>

      <div className="lesson-content">
        <div className="lesson-board">
          <div className="board-toolbar">
            <button
              type="button"
              className="board-tool-btn"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
            >
              ⇄ Flip
            </button>
            <button
              type="button"
              className={`board-tool-btn ${showAids ? 'active' : ''}`}
              onClick={() => setShowAids((v) => !v)}
            >
              {showAids ? '◉' : '○'} Aids
            </button>
            {position?.expectedMove && (
              <button
                type="button"
                className={`board-tool-btn ${showHint ? 'active' : ''}`}
                onClick={() => setShowHint((v) => !v)}
              >
                💡 Hint
              </button>
            )}
            {position?.expectedMove && (
              <button
                type="button"
                className={`board-tool-btn ${showSolution ? 'active' : ''}`}
                onClick={() => setShowSolution((v) => !v)}
              >
                ➜ Solution
              </button>
            )}
            <button type="button" className="board-tool-btn" onClick={handleReset}>
              ↺ Reset
            </button>
          </div>

          <div className="lesson-board-frame">
            {gameState ? (
              <Board
                state={boardState}
                onSelectSquare={handleSelectSquare}
                orientation={orientation}
                arrows={arrows}
                highlights={highlights}
              />
            ) : (
              <div className="board-error">{parseError || 'Position unavailable'}</div>
            )}
          </div>

          <div className="position-nav">
            <button
              type="button"
              onClick={prevPosition}
              disabled={currentSection === 0 && currentPosition === 0}
            >
              ← Previous
            </button>
            <span className="position-counter">
              {currentPositionIndex + 1} / {totalPositions}
            </span>
            <button
              type="button"
              onClick={nextPosition}
              disabled={isLastPosition}
            >
              Next →
            </button>
          </div>

          {feedback && (
            <div className={`move-feedback ${feedback.type}`}>
              <span>{feedback.text}</span>
              {feedback.type === 'correct' && !isLastPosition && (
                <button type="button" className="feedback-next" onClick={nextPosition}>
                  Next position →
                </button>
              )}
            </div>
          )}

          {showAids && hasCuratedAids && (
            <div className="board-legend">
              {position?.arrows?.some((a) => (a.color || 'blue') === 'blue') && (
                <span><i className="legend-swatch blue" /> Plan</span>
              )}
              {position?.arrows?.some((a) => a.color === 'red') && (
                <span><i className="legend-swatch red" /> Danger</span>
              )}
              {position?.arrows?.some((a) => a.color === 'green') && (
                <span><i className="legend-swatch green" /> Good piece</span>
              )}
              {position?.highlights && position.highlights.length > 0 && (
                <span><i className="legend-swatch yellow ring" /> Key square</span>
              )}
            </div>
          )}

          {expectedMove && (showHint || showSolution) && (
            <div className={`solution-banner ${showSolution ? 'revealed' : 'hinted'}`}>
              <strong>{showSolution ? 'Solution' : 'Hint'}:</strong>{' '}
              {showSolution ? (expectedSan || position?.expectedMove) : 'Follow the arrow to the target square.'}
            </div>
          )}
        </div>

        <div className="lesson-text">
          <div className="section-heading">
            <span className="section-index">Section {currentSection + 1} / {lesson.sections.length}</span>
            <h2>{section?.title}</h2>
          </div>
          <p>{section?.content}</p>

          {position && (
            <div className="position-commentary">
              <h3>This position</h3>
              <p>{position.commentary}</p>

              {position.expectedMove && (
                <div className="expected-move">
                  <strong>Find the move.</strong>{' '}
                  {showSolution ? (
                    <span className="expected-san">{expectedSan || position.expectedMove}</span>
                  ) : (
                    <span className="expected-hidden">Use the board, then check with Hint.</span>
                  )}
                </div>
              )}

              {position.hints && position.hints.length > 0 && (
                <div className="hints">
                  <button type="button" className="hint-btn" onClick={() => setShowHint((v) => !v)}>
                    {showHint ? 'Hide hints' : 'Show hints'}
                  </button>
                  {showHint && (
                    <ul>
                      {position.hints.map((hint, i) => (
                        <li key={i}>{hint}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="turn-indicator">
                {gameState?.turn === 'w' ? 'White' : 'Black'} to move
                {gameState?.gameStatus === 'check' && ' — check!'}
                {gameState?.gameStatus === 'checkmate' && ' — checkmate'}
              </div>
            </div>
          )}

          {lesson.exercises && lesson.exercises.length > 0 && (
            <div className="lesson-practice">
              <h3>Practice what you learned</h3>
              <p>Solve the position on the board. Hints and a solution arrow are available if you get stuck.</p>
              <div className="exercise-list">
                {lesson.exercises.map((exercise, index) => (
                  <button
                    type="button"
                    key={`${exercise.fen}-${index}`}
                    className="exercise-card"
                    onClick={() => startPractice(index)}
                  >
                    <span className="exercise-number">{index + 1}</span>
                    <span className="exercise-text">
                      <strong>{exercise.title}</strong>
                      <small>{exercise.description}</small>
                    </span>
                    <span className="exercise-go">Practice →</span>
                  </button>
                ))}
              </div>
              {lessonProgress?.exerciseScore ? (
                <div className="exercise-best">Best exercise score: {lessonProgress.exerciseScore}%</div>
              ) : null}
            </div>
          )}

          <div className="lesson-actions">
            {isLastPosition && (
              <button
                type="button"
                className="complete-lesson-btn"
                onClick={() => completeLesson(lesson.id)}
                disabled={lessonProgress?.completed}
              >
                {lessonProgress?.completed ? '✓ Lesson completed' : '✓ Complete lesson'}
              </button>
            )}
            {isLastPosition && lesson.exercises && lesson.exercises.length > 0 && (
              <button type="button" className="secondary-btn" onClick={() => startPractice(0)}>
                Go to exercises →
              </button>
            )}
            <span className="keyboard-help">Keyboard: ← → to move through positions</span>
          </div>
        </div>
      </div>

      <div className="section-nav">
        <h3>Sections</h3>
        <ul>
          {lesson.sections.map((sec, i) => (
            <li
              key={`${sec.title}-${i}`}
              className={i === currentSection ? 'active' : ''}
              onClick={() => {
                setCurrentSection(i);
                setCurrentPosition(0);
              }}
            >
              <span className="section-nav-number">{i + 1}</span>
              <span>{sec.title}</span>
              <span className="section-nav-count">{sec.positions.length}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
