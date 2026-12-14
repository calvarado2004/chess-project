import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Board from './Board';
import { useTheory } from '../context/TheoryContext';
import { getLegalMoves, EMPTY } from '../engine';
import type { ChessMove, Coord, GameContext, GameStatus } from '../engine';
import type { TheoryExercise } from '../data/theory/types';
import {
  applyLessonMove,
  arrowsForMove,
  expectedMoveSan,
  moveToUci,
  movesEqual,
  parseFEN,
  resolveExpectedMove,
  resolveExpectedMoves,
} from '../lib/theoryBoard';
import type { BoardArrow, BoardHighlight, BoardOrientation } from '../lib/theoryBoard';

interface ExerciseBoardProps {
  exercise: TheoryExercise;
  lessonId: string;
  exerciseNumber?: number;
  exerciseTotal?: number;
  onBack: () => void;
  onNextExercise: () => void;
  onComplete: () => void;
}

type StepResult = 'correct' | 'wrong';

export default function ExerciseBoard({
  exercise,
  lessonId,
  exerciseNumber = 1,
  exerciseTotal = 1,
  onBack,
  onNextExercise,
  onComplete,
}: ExerciseBoardProps) {
  const { progress, updateProgress, completeLesson } = useTheory();
  const [gameState, setGameState] = useState<GameContext | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<Coord | null>(null);
  const [legalMovesForSelected, setLegalMovesForSelected] = useState<ChessMove[]>([]);
  const [step, setStep] = useState(0);
  const [results, setResults] = useState<StepResult[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'correct' | 'incorrect' | 'info'; text: string }>({
    type: 'info',
    text: 'Find the best move for the side to play.',
  });
  const [hintsShown, setHintsShown] = useState(0);
  const [showSolution, setShowSolution] = useState(false);
  const [showAids, setShowAids] = useState(true);
  const [orientation, setOrientation] = useState<BoardOrientation>(exercise.orientation || 'white');
  const [busy, setBusy] = useState(false);
  const [stepMistake, setStepMistake] = useState(false);
  const replyTimer = useRef<number | null>(null);

  const totalSteps = useMemo(() => {
    if (exercise.maxMoves === 1 && exercise.expectedMoves.length > 1) return 1;
    return exercise.maxMoves || exercise.expectedMoves.length;
  }, [exercise.maxMoves, exercise.expectedMoves.length]);

  const isComplete = step >= totalSteps;
  const alternatives = totalSteps === 1 && exercise.expectedMoves.length > 1;
  const currentCandidates = alternatives
    ? exercise.expectedMoves
    : exercise.expectedMoves.slice(step, step + 1);

  useEffect(() => {
    try {
      // A new exercise arrives with its own FEN, so its board starts fresh.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setGameState(parseFEN(exercise.fen));
      setParseError(null);
    } catch (err) {
      setGameState(null);
      setParseError(err instanceof Error ? err.message : 'Invalid exercise position');
    }
    setSelectedSquare(null);
    setLegalMovesForSelected([]);
    setStep(0);
    setResults([]);
    setFeedback({ type: 'info', text: 'Find the best move for the side to play.' });
    setHintsShown(0);
    setShowSolution(false);
    setBusy(false);
    setStepMistake(false);
    setOrientation(exercise.orientation || 'white');
    return () => {
      if (replyTimer.current !== null) window.clearTimeout(replyTimer.current);
    };
  }, [exercise]);

  const currentExpectedMove = useMemo(() => {
    if (!gameState || isComplete) return null;
    return resolveExpectedMove(gameState, currentCandidates[0], exercise.targetColor);
  }, [gameState, isComplete, currentCandidates, exercise.targetColor]);

  const currentExpectedSan = useMemo(() => {
    if (!gameState || isComplete) return null;
    return expectedMoveSan(gameState, currentCandidates[0], exercise.targetColor);
  }, [gameState, isComplete, currentCandidates, exercise.targetColor]);

  const finishStep = useCallback(
    (afterUser: GameContext, solvedStep: number, nextResults: StepResult[]) => {
      const nextStep = solvedStep + 1;
      setResults(nextResults);
      setStep(nextStep);
      setStepMistake(false);

      if (nextStep >= totalSteps) {
        setBusy(false);
        const firstTry = nextResults.filter((r) => r === 'correct').length;
        const score = Math.round((firstTry / totalSteps) * 100);
        const existing = progress[lessonId]?.exerciseScore || 0;
        updateProgress(lessonId, { exerciseScore: Math.max(existing, score) });
        setFeedback({
          type: 'correct',
          text: score === 100 ? 'Perfect — solved first try!' : `Solved. Score: ${score}%.`,
        });
        return;
      }

      const replySan = exercise.replyMoves?.[solvedStep];
      const replyMove = replySan
        ? resolveExpectedMove(afterUser, replySan, afterUser.turn)
        : null;
      if (replyMove) {
        setBusy(true);
        replyTimer.current = window.setTimeout(() => {
          setGameState(applyLessonMove(afterUser, replyMove));
          setBusy(false);
          setFeedback({ type: 'info', text: 'Opponent replied. Your move again.' });
          replyTimer.current = null;
        }, 450);
      } else {
        setBusy(false);
      }
    },
    [exercise.replyMoves, lessonId, progress, totalSteps, updateProgress],
  );

  const commitMove = useCallback(
    (move: ChessMove) => {
      if (!gameState || isComplete || busy) return;
      const candidates = resolveExpectedMoves(gameState, currentCandidates, exercise.targetColor);
      const correct = candidates.some((candidate) => movesEqual(candidate, move));

      if (!correct) {
        setStepMistake(true);
        setSelectedSquare(null);
        setLegalMovesForSelected([]);
        setShowSolution(true);
        const san = candidates.length > 0 ? moveToUci(candidates[0]) : currentExpectedSan;
        setFeedback({
          type: 'incorrect',
          text: san
            ? `Not this one. The key move starts on ${san.slice(0, 2)}.`
            : 'Not this one. Use the solution arrow.',
        });
        return;
      }

      const nextResults = [...results, stepMistake ? 'wrong' : 'correct'] as StepResult[];
      const after = applyLessonMove(gameState, move);
      setGameState(after);
      setSelectedSquare(null);
      setLegalMovesForSelected([]);
      setShowSolution(false);
      setFeedback({
        type: 'correct',
        text: currentExpectedSan ? `${currentExpectedSan} — correct.` : 'Correct!',
      });
      finishStep(after, step, nextResults);
    },
    [
      gameState, isComplete, busy, currentCandidates, exercise.targetColor,
      results, stepMistake, currentExpectedSan, finishStep, step,
    ],
  );

  const handleSelectSquare = (row: number, col: number) => {
    if (!gameState || isComplete || busy) return;

    if (!selectedSquare) {
      const piece = gameState.board[row][col];
      if (piece === EMPTY) return;
      const color = piece >= 1 && piece <= 6 ? 'w' : 'b';
      if (color !== exercise.targetColor) {
        setFeedback({
          type: 'incorrect',
          text: `Find the move for ${exercise.targetColor === 'w' ? 'White' : 'Black'}.`,
        });
        return;
      }
      setSelectedSquare({ row, col });
      setLegalMovesForSelected(getLegalMoves(gameState, row, col));
      return;
    }

    if (selectedSquare.row === row && selectedSquare.col === col) {
      setSelectedSquare(null);
      setLegalMovesForSelected([]);
      return;
    }

    const move = legalMovesForSelected.find((m) => m.to.row === row && m.to.col === col);
    if (move) {
      commitMove(move);
      return;
    }

    const piece = gameState.board[row][col];
    if (piece === EMPTY) {
      setSelectedSquare(null);
      setLegalMovesForSelected([]);
      return;
    }
    const color = piece >= 1 && piece <= 6 ? 'w' : 'b';
    if (color !== exercise.targetColor) {
      setFeedback({
        type: 'incorrect',
        text: `Find the move for ${exercise.targetColor === 'w' ? 'White' : 'Black'}.`,
      });
      return;
    }
    setSelectedSquare({ row, col });
    setLegalMovesForSelected(getLegalMoves(gameState, row, col));
  };

  const handleShowHint = () => {
    if (exercise.hints && hintsShown < exercise.hints.length) {
      setHintsShown((h) => h + 1);
    }
  };

  const handlePlaySolution = () => {
    if (!gameState || !currentExpectedMove || isComplete || busy) return;
    setShowSolution(true);
    setStepMistake(true);
    const nextResults = [...results, 'wrong'] as StepResult[];
    const after = applyLessonMove(gameState, currentExpectedMove);
    setGameState(after);
    setSelectedSquare(null);
    setLegalMovesForSelected([]);
    setShowSolution(false);
    setFeedback({ type: 'info', text: 'Solution played.' });
    finishStep(after, step, nextResults);
  };

  const handleRetry = () => {
    if (replyTimer.current !== null) window.clearTimeout(replyTimer.current);
    try {
      setGameState(parseFEN(exercise.fen));
      setParseError(null);
    } catch (err) {
      setGameState(null);
      setParseError(err instanceof Error ? err.message : 'Invalid exercise position');
    }
    setSelectedSquare(null);
    setLegalMovesForSelected([]);
    setStep(0);
    setResults([]);
    setHintsShown(0);
    setShowSolution(false);
    setBusy(false);
    setStepMistake(false);
    setFeedback({ type: 'info', text: 'Find the best move for the side to play.' });
  };

  const score = totalSteps > 0
    ? Math.round((results.filter((r) => r === 'correct').length / totalSteps) * 100)
    : 0;

  const solutionArrows: BoardArrow[] = [];
  if (currentExpectedMove && (showSolution || hintsShown > 0) && !isComplete) {
    solutionArrows.push(
      arrowsForMove(currentExpectedMove, showSolution ? 'green' : 'yellow', showSolution ? 'solution' : 'hint'),
    );
  }
  const arrows: BoardArrow[] = [
    ...((showAids && exercise.arrows) || []),
    ...solutionArrows,
  ];
  const highlights: BoardHighlight[] = (showAids && exercise.highlights) || [];

  const boardState = {
    board: gameState?.board || [],
    turn: gameState?.turn || exercise.targetColor,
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

  return (
    <div className="exercise-board">
      <div className="exercise-header">
        <button type="button" className="back-link as-button" onClick={onBack}>
          ← Back to lesson
        </button>
        <div className="exercise-heading-row">
          <div>
            <span className="exercise-kicker">
              Exercise {exerciseNumber} of {exerciseTotal}
            </span>
            <h2>{exercise.title}</h2>
            <p>{exercise.description}</p>
          </div>
          <div className="exercise-score">
            <span>Score</span>
            <strong className={isComplete ? (score >= 70 ? 'good' : 'warn') : ''}>
              {isComplete ? `${score}%` : `${step} / ${totalSteps}`}
            </strong>
          </div>
        </div>
      </div>

      <div className="exercise-steps">
        {Array.from({ length: totalSteps }, (_, i) => (
          <div
            key={i}
            className={`exercise-step ${results[i] === 'correct' ? 'done' : ''} ${results[i] === 'wrong' ? 'wrong' : ''} ${i === step && !isComplete ? 'current' : ''}`}
          >
            <span className="exercise-step-number">{i + 1}</span>
            <span className="exercise-step-move">
              {exercise.expectedMoves[i] || ''}
            </span>
          </div>
        ))}
      </div>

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
        <button
          type="button"
          className={`board-tool-btn ${showSolution ? 'active' : ''}`}
          onClick={() => setShowSolution((v) => !v)}
          disabled={isComplete}
        >
          ➜ Solution
        </button>
        <button
          type="button"
          className="board-tool-btn"
          onClick={handlePlaySolution}
          disabled={isComplete || busy || !currentExpectedMove}
        >
          ⤵ Play it
        </button>
        <button type="button" className="board-tool-btn" onClick={handleRetry}>
          ↺ Retry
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

      <div className="exercise-status-row">
        <span className={`exercise-turn ${gameState?.turn === 'w' ? 'white' : 'black'}`}>
          <i /> {gameState?.turn === 'w' ? 'White' : 'Black'} to move
        </span>
        {gameState?.gameStatus === 'check' && <span className="exercise-check">Check!</span>}
        <button
          type="button"
          className="hint-btn"
          onClick={handleShowHint}
          disabled={!exercise.hints || hintsShown >= exercise.hints.length || isComplete}
        >
          Hint ({hintsShown}/{exercise.hints?.length || 0})
        </button>
      </div>

      <div className={`exercise-feedback ${feedback.type}`}>{feedback.text}</div>

      {hintsShown > 0 && exercise.hints && (
        <div className="hint-list">
          {exercise.hints.slice(0, hintsShown).map((hint, i) => (
            <div key={i} className="hint-item">
              <strong>Hint {i + 1}:</strong> {hint}
            </div>
          ))}
        </div>
      )}

      {showSolution && currentExpectedSan && !isComplete && (
        <div className="solution-banner revealed">
          <strong>Solution:</strong> {currentExpectedSan}
        </div>
      )}

      {isComplete && (
        <div className="exercise-complete">
          <h3 className={score >= 70 ? 'good' : 'warn'}>
            {score === 100 ? 'Perfect!' : score >= 70 ? 'Well done!' : score >= 40 ? 'Good effort!' : 'Keep practicing!'}
          </h3>
          <p>
            You solved {results.filter((r) => r === 'correct').length} of {totalSteps} moves
            first try ({score}%).
          </p>
          <div className="exercise-complete-actions">
            <button type="button" className="primary-btn" onClick={handleRetry}>
              Retry
            </button>
            <button type="button" className="secondary-btn" onClick={onNextExercise}>
              {exerciseNumber < exerciseTotal ? 'Next exercise →' : 'Back to lesson →'}
            </button>
            <button
              type="button"
              className="complete-lesson-btn"
              onClick={() => {
                completeLesson(lessonId);
                onComplete();
              }}
            >
              ✓ Complete lesson
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
