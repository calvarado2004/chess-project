import { useEffect, useRef, useState, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { useChessGame } from '../hooks/useChessGame';
import { ENGINE_NAMES, engineConfig } from '../engine';
import type { EngineId, GameMode } from '../engine';
import { saveLocalStockfishGame, syncLocalStockfishGames } from '../lib/localHistory';
import { exportPgn } from '../lib/pgnExport';
import { useAuth, setInActiveGame } from '../context/AuthContext';
import Board from './Board';
import PromotionDialog from './PromotionDialog';
import EvalBar from './EvalBar';
import Clock from './Clock';
import MoveHistory from './MoveHistory';
import CapturedPieces from './CapturedPieces';
import Settings from './Settings';
import StatusBar from './StatusBar';
import Controls from './Controls';

export default function LocalGame() {
  const location = useLocation();
  const { accessToken, refreshUser } = useAuth();
  const {
    board, turn, gameMode, gameStatus, gameOver, strengthLevel, engineId,
    clock, engineStatus, engineEval, engineError, engineIdentity, whiteName, blackName,
    selectedSquare, legalMovesForSelected, lastMove,
    moveHistory, capturedByWhite, capturedByBlack,
    enPassantTarget, castlingRights,
    retractsRemaining, retractUsed, canRetract,
    promotionDialog, onPromotionSelect, dismissPromotionDialog,
    selectSquare, retractMove, resetGame, setGameMode, setEngine, setStrength,
    formatTime, generatePGN,
  } = useChessGame();

  const [timeControl, setTimeControl] = useState(10);
  const [pgnExportMessage, setPgnExportMessage] = useState('');
  const gameStartedAt = useRef(Date.now());
  const recordedGameKey = useRef<string | null>(null);
  const appliedRouteMode = useRef(false);
  const settingsRef = useRef<HTMLDivElement | null>(null);
  const boardOrientation = gameMode === 'hbe' ? 'black' : 'white';
  // Keep the top clock with the top side of the board. In a Black-perspective
  // game White is on top, so the clock order must flip with the board.
  const topColor: 'w' | 'b' = boardOrientation === 'black' ? 'w' : 'b';
  const bottomColor: 'w' | 'b' = topColor === 'w' ? 'b' : 'w';
  const clockName = (color: 'w' | 'b') => (color === 'w' ? whiteName : blackName);
  const clockTime = (color: 'w' | 'b') => (color === 'w' ? clock.whiteTime : clock.blackTime);
  const clockIcon = (color: 'w' | 'b') => (color === 'w' ? '♔' : '♚');
  const clockColor = (color: 'w' | 'b'): 'white' | 'black' => (color === 'w' ? 'white' : 'black');

  // While on the game screen, hold off any session logout so a token check
  // never interrupts play. Applies when the player leaves the game screen.
  useEffect(() => {
    setInActiveGame(true);
    return () => setInActiveGame(false);
  }, []);

  useEffect(() => {
    if (appliedRouteMode.current) return;
    appliedRouteMode.current = true;

    const routeState = location.state as { gameMode?: GameMode } | null;
    if (routeState?.gameMode && routeState.gameMode !== gameMode) {
      setGameMode(routeState.gameMode);
      gameStartedAt.current = Date.now();
      recordedGameKey.current = null;
      resetGame(timeControl);
    }
  }, [gameMode, location.state, resetGame, setGameMode, timeControl]);

  const handleNewGame = useCallback(() => {
    gameStartedAt.current = Date.now();
    recordedGameKey.current = null;
    resetGame(timeControl);
  }, [resetGame, timeControl]);

  const handleGameModeChange = useCallback((mode: GameMode) => {
    setGameMode(mode);
    gameStartedAt.current = Date.now();
    recordedGameKey.current = null;
    resetGame(timeControl);
  }, [setGameMode, resetGame, timeControl]);

  const handleStrengthChange = useCallback((level: string) => {
    setStrength(level);
  }, [setStrength]);

  const handleEngineChange = useCallback((engine: EngineId) => {
    setEngine(engine);
    gameStartedAt.current = Date.now();
    recordedGameKey.current = null;
  }, [setEngine]);

  const handleTimeControlChange = useCallback((minutes: number) => {
    setTimeControl(minutes);
    gameStartedAt.current = Date.now();
    recordedGameKey.current = null;
    resetGame(minutes);
  }, [resetGame]);

  useEffect(() => {
    if (!gameOver || (gameMode !== 'hwe' && gameMode !== 'hbe')) return;
    if (retractUsed) return;

    const gameKey = `${engineId}-${gameMode}-${strengthLevel}-${moveHistory.length}-${gameStatus}`;
    if (recordedGameKey.current === gameKey) return;
    recordedGameKey.current = gameKey;

    const humanColor: 'w' | 'b' = gameMode === 'hwe' ? 'w' : 'b';
    let result: 'win' | 'loss' | 'draw' = 'draw';
    if (gameStatus === 'checkmate') {
      const winner = turn === 'w' ? 'b' : 'w';
      result = winner === humanColor ? 'win' : 'loss';
    } else if (gameStatus === 'white_time_win') {
      result = humanColor === 'w' ? 'win' : 'loss';
    } else if (gameStatus === 'black_time_win') {
      result = humanColor === 'b' ? 'win' : 'loss';
    }

    const engineElo = engineConfig(engineId, strengthLevel).elo;
    const gameDuration = Math.max(0, Math.round((Date.now() - gameStartedAt.current) / 1000));

    const gameResult = {
      engine: engineId,
      stockfishElo: engineElo,
      playerColor: humanColor,
      result,
      moveCount: moveHistory.length,
      gameDuration,
    };

    saveLocalStockfishGame(gameResult);

    syncLocalStockfishGames()
      .then(() => {
        if (accessToken) return refreshUser();
        return undefined;
      })
      .catch((err: unknown) => {
        console.error('Failed to sync engine game; saved on device for later sync', err);
      });
  }, [accessToken, engineId, gameMode, gameOver, gameStatus, moveHistory.length, refreshUser, retractUsed, strengthLevel, turn]);

  const handleSavePGN = useCallback(async () => {
    const pgn = generatePGN();
    try {
      const result = await exportPgn({
        pgn,
        filename: `local-chess-${new Date().toISOString().slice(0, 10)}.pgn`,
        title: 'Local chess game PGN',
      });
      setPgnExportMessage(result === 'copied' ? 'PGN copied to clipboard.' : 'PGN ready to save.');
    } catch {
      setPgnExportMessage('Could not export PGN.');
    }
    window.setTimeout(() => setPgnExportMessage(''), 4000);
  }, [generatePGN]);

  const handleJumpToSettings = useCallback(() => {
    settingsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  return (
    <div className="game-layout">
      <div className="sidebar-left">
        <EvalBar eval={engineEval} engineStatus={engineStatus} engineName={ENGINE_NAMES[engineId]} engineIdentity={engineIdentity} errorMessage={engineError} />
        <CapturedPieces capturedByWhite={capturedByWhite} capturedByBlack={capturedByBlack} />
      </div>

      <div className="main-col">
        <Clock color={clockColor(topColor)} name={clockName(topColor)} timeFormatted={formatTime(clockTime(topColor))} isActive={clock.running && turn === topColor} icon={clockIcon(topColor)} />
        <StatusBar gameStatus={gameStatus} turn={turn} />
        <Board state={{ board, turn, selectedSquare, legalMovesForSelected, lastMove, moveHistory, capturedByWhite, capturedByBlack, gameOver, gameStatus, enPassantTarget, castlingRights }} onSelectSquare={selectSquare} orientation={boardOrientation} />
        {promotionDialog && (
          <PromotionDialog from={promotionDialog.from} to={promotionDialog.to} onSelect={onPromotionSelect} onDismiss={dismissPromotionDialog} />
        )}
        <Clock color={clockColor(bottomColor)} name={clockName(bottomColor)} timeFormatted={formatTime(clockTime(bottomColor))} isActive={clock.running && turn === bottomColor} icon={clockIcon(bottomColor)} />
        <Controls
          onNewGame={handleNewGame}
          onRetractMove={retractMove}
          canRetract={canRetract}
          retractsRemaining={retractsRemaining}
          showRetract={gameMode === 'hwe' || gameMode === 'hbe'}
        />
        <button className="btn mobile-settings-jump" onClick={handleJumpToSettings}>
          Settings
        </button>
      </div>

      <div className="sidebar-right" ref={settingsRef}>
        <Settings
          gameMode={gameMode}
          engineId={engineId}
          engineIdentity={engineIdentity}
          strengthLevel={strengthLevel}
          timeControl={timeControl}
          onGameModeChange={handleGameModeChange}
          onEngineChange={handleEngineChange}
          onStrengthChange={handleStrengthChange}
          onTimeControlChange={handleTimeControlChange}
        />
        <div className="panel">
          <h3>Move History</h3>
          {retractUsed && (
            <p style={{ margin: '0 0 8px', color: '#f9e2af', fontSize: '12px', lineHeight: 1.4 }}>
              Retract used: this {ENGINE_NAMES[engineId]} game will not count for ELO.
            </p>
          )}
          <MoveHistory moves={moveHistory} />
          {pgnExportMessage && (
            <p style={{ margin: '8px 0 0', color: '#a6e3a1', fontSize: '12px', lineHeight: 1.4 }}>
              {pgnExportMessage}
            </p>
          )}
          <button
            onClick={handleSavePGN}
            style={{
              width: '100%', marginTop: '12px', padding: '8px', fontSize: '13px',
              fontWeight: 600, background: '#89b4fa', color: '#1e1e2e',
              border: 'none', borderRadius: '6px', cursor: 'pointer',
            }}
          >
            💾 Save PGN
          </button>
        </div>
      </div>
    </div>
  );
}
