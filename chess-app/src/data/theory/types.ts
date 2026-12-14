export type TheoryCategory = 'openings' | 'middlegame' | 'endings' | 'fundamentals';

export type AidColor = 'blue' | 'green' | 'red' | 'yellow';

export interface BoardArrow {
  from: string;
  to: string;
  color?: AidColor;
  label?: string;
}

export interface BoardHighlight {
  square: string;
  color?: AidColor;
  label?: string;
}

export interface TheoryPosition {
  fen: string;
  commentary: string;
  expectedMove?: string;
  hints?: string[];
  /** Conceptual arrows shown when board aids are enabled. */
  arrows?: BoardArrow[];
  /** Key squares highlighted when board aids are enabled. */
  highlights?: BoardHighlight[];
  /** Start the lesson board from this side's perspective. */
  orientation?: 'white' | 'black';
}

export interface TheoryExercise {
  fen: string;
  title: string;
  description: string;
  targetColor: 'w' | 'b';
  /** Primary line. With maxMoves === 1 these may be alternative solutions. */
  expectedMoves: string[];
  /** Opponent replies between expectedMoves for multi-move exercises. */
  replyMoves?: string[];
  hints?: string[];
  maxMoves?: number;
  arrows?: BoardArrow[];
  highlights?: BoardHighlight[];
  orientation?: 'white' | 'black';
}

export interface TheoryLesson {
  id: string;
  title: string;
  category: TheoryCategory;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  description: string;
  estimatedMinutes: number;
  keyConcepts: string[];
  sections: TheorySection[];
  exercises?: TheoryExercise[];
}

export interface TheorySection {
  title: string;
  content: string;
  positions: TheoryPosition[];
}

export interface TheoryProgress {
  lessonId: string;
  completed: boolean;
  lastPositionIndex: number;
  exerciseScore: number;
  completedAt?: string;
  /** Set whenever the learner opens a new position, used for "continue". */
  lastViewedAt?: string;
}
