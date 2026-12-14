import React from 'react';
import type { BoardArrow, BoardHighlight, BoardOrientation } from '../lib/theoryBoard';

const COLORS: Record<string, string> = {
  blue: '#89b4fa',
  green: '#a6e3a1',
  red: '#f38ba8',
  yellow: '#f9e2af',
};

function displayPoint(square: string, orientation: BoardOrientation) {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  const col = orientation === 'black' ? 7 - file : file;
  const row = orientation === 'black' ? 7 - (8 - rank) : 8 - rank;
  return { x: col + 0.5, y: row + 0.5 };
}

function Arrow({ arrow, orientation }: { arrow: BoardArrow; orientation: BoardOrientation }) {
  const color = COLORS[arrow.color || 'blue'] || COLORS.blue;
  const start = displayPoint(arrow.from, orientation);
  const end = displayPoint(arrow.to, orientation);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.01) return null;

  const ux = dx / length;
  const uy = dy / length;
  const startGap = length < 0.9 ? 0.14 : 0.3;
  const endGap = length < 0.9 ? 0.18 : 0.34;
  const x1 = start.x + ux * startGap;
  const y1 = start.y + uy * startGap;
  const x2 = end.x - ux * endGap;
  const y2 = end.y - uy * endGap;
  const headLength = Math.min(0.34, length * 0.35);
  const headWidth = headLength * 0.62;
  const baseX = x2 - ux * headLength;
  const baseY = y2 - uy * headLength;

  return (
    <g opacity={0.92}>
      <line
        x1={x1}
        y1={y1}
        x2={baseX}
        y2={baseY}
        stroke={color}
        strokeWidth={0.095}
        strokeLinecap="round"
      />
      <polygon
        points={`${x2},${y2} ${baseX - uy * headWidth},${baseY + ux * headWidth} ${baseX + uy * headWidth},${baseY - ux * headWidth}`}
        fill={color}
      />
    </g>
  );
}

interface BoardAnnotationsProps {
  arrows?: BoardArrow[];
  highlights?: BoardHighlight[];
  orientation?: BoardOrientation;
}

const BoardAnnotations: React.FC<BoardAnnotationsProps> = ({
  arrows = [],
  highlights = [],
  orientation = 'white',
}) => {
  if (arrows.length === 0 && highlights.length === 0) return null;

  return (
    <svg
      className="board-annotations"
      viewBox="0 0 8 8"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {highlights.map((highlight, index) => {
        const { x, y } = displayPoint(highlight.square, orientation);
        const color = COLORS[highlight.color || 'yellow'] || COLORS.yellow;
        return (
          <rect
            key={`h-${highlight.square}-${index}`}
            x={x - 0.46}
            y={y - 0.46}
            width={0.92}
            height={0.92}
            rx={0.08}
            fill={color}
            fillOpacity={0.32}
            stroke={color}
            strokeOpacity={0.85}
            strokeWidth={0.07}
          />
        );
      })}
      {arrows.map((arrow, index) => (
        <Arrow key={`a-${arrow.from}-${arrow.to}-${index}`} arrow={arrow} orientation={orientation} />
      ))}
    </svg>
  );
};

export default BoardAnnotations;
