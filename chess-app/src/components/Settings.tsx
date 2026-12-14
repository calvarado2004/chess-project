import React from 'react';
import { ENGINE_NAMES, ENGINE_STRENGTH_MAPS } from '../engine';
import type { EngineId, GameMode } from '../engine';

interface SettingsProps {
  gameMode: GameMode;
  engineId: EngineId;
  engineIdentity?: string | null;
  strengthLevel: string;
  timeControl: number;
  onGameModeChange: (mode: GameMode) => void;
  onEngineChange: (engine: EngineId) => void;
  onStrengthChange: (level: string) => void;
  onTimeControlChange: (minutes: number) => void;
}

const Settings: React.FC<SettingsProps> = ({
  gameMode, engineId, engineIdentity = null, strengthLevel, timeControl,
  onGameModeChange, onEngineChange, onStrengthChange, onTimeControlChange,
}) => {
  return (
  <div className="panel">
    <h3>Settings</h3>
    <div className="setting-row">
      <label htmlFor="gameMode">Game Mode</label>
      <select id="gameMode" value={gameMode} onChange={e => onGameModeChange(e.target.value as GameMode)}>
        <option value="hwe">Human vs Engine (White)</option>
        <option value="hbe">Human vs Engine (Black)</option>
        <option value="hvh">Human vs Human (Local)</option>
        <option value="online">Online Multiplayer</option>
      </select>
    </div>
    {(gameMode === 'hwe' || gameMode === 'hbe') && (
      <>
        <div className="setting-row">
          <label htmlFor="engine">Engine</label>
          <select id="engine" value={engineId} onChange={e => onEngineChange(e.target.value as EngineId)}>
            {(Object.keys(ENGINE_NAMES) as EngineId[]).map((id) => (
              <option key={id} value={id}>{ENGINE_NAMES[id]}</option>
            ))}
          </select>
        </div>
        <div style={{ margin: '0 0 8px', color: '#6c7086', fontSize: '11px' }}>
          Engine reports: {engineIdentity || 'detecting…'}
        </div>
        <div className="setting-row">
          <label htmlFor="strength">Engine Strength</label>
          <select id="strength" value={strengthLevel} onChange={e => onStrengthChange(e.target.value)}>
            {Object.entries(ENGINE_STRENGTH_MAPS[engineId]).map(([level, config]) => (
              <option key={level} value={level}>
                {config.elo} ELO
              </option>
            ))}
          </select>
        </div>
        <div className="setting-row">
          <label htmlFor="timeControl">Time Control</label>
          <select id="timeControl" value={timeControl} onChange={e => onTimeControlChange(Number(e.target.value))}>
            <option value={5}>5 min</option>
            <option value={10}>10 min</option>
          </select>
        </div>
      </>
    )}
  </div>
  );
};

export default Settings;
