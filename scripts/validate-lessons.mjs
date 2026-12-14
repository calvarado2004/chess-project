// Validate theory-lesson JSON before it is bundled into the app.
//
//   node scripts/validate-lessons.mjs <file-or-dir> [--openings]
//
// Chess truth is checked with chess.js: FEN shape, exactly one king per side,
// kings not adjacent, no side left in check, expected moves legal in their
// position, exercise sequences legal, and annotation squares on the board.

import fs from 'fs';
import path from 'path';
import { Chess } from 'chess.js';

const COLORS = new Set(['blue', 'green', 'red', 'yellow']);

export function squareOk(square) {
  return typeof square === 'string' && /^[a-h][1-8]$/.test(square);
}

function kingSquares(fen) {
  const placement = fen.split(' ')[0];
  const out = { w: null, b: null, wCount: 0, bCount: 0 };
  const ranks = placement.split('/');
  for (let r = 0; r < ranks.length; r++) {
    let col = 0;
    for (const ch of ranks[r]) {
      if (/\d/.test(ch)) {
        col += Number(ch);
        continue;
      }
      if (ch === 'K') { out.w = `${'abcdefgh'[col]}${8 - r}`; out.wCount++; }
      if (ch === 'k') { out.b = `${'abcdefgh'[col]}${8 - r}`; out.bCount++; }
      col++;
    }
  }
  return out;
}

function adjacent(a, b) {
  if (!a || !b) return false;
  const fa = a.charCodeAt(0) - 97, ra = Number(a[1]);
  const fb = b.charCodeAt(0) - 97, rb = Number(b[1]);
  return Math.abs(fa - fb) <= 1 && Math.abs(ra - rb) <= 1;
}

export function checkFen(fen, ctx) {
  const errors = [];
  if (typeof fen !== 'string') return [`${ctx}: missing FEN`];
  const parts = fen.trim().split(/\s+/);
  if (parts.length !== 6) errors.push(`${ctx}: FEN must have 6 fields (got ${parts.length})`);
  const ranks = parts[0].split('/');
  if (ranks.length !== 8) errors.push(`${ctx}: FEN must have 8 ranks (got ${ranks.length})`);
  for (const rank of ranks) {
    let sum = 0;
    for (const ch of rank) {
      if (/\d/.test(ch)) sum += Number(ch);
      else if (/[pnbrqkPNBRQK]/.test(ch)) sum += 1;
      else errors.push(`${ctx}: bad FEN character '${ch}'`);
    }
    if (sum !== 8) errors.push(`${ctx}: rank '${rank}' spans ${sum} squares`);
  }
  const kings = kingSquares(fen);
  if (kings.wCount !== 1) errors.push(`${ctx}: ${kings.wCount} white kings`);
  if (kings.bCount !== 1) errors.push(`${ctx}: ${kings.bCount} black kings`);
  if (adjacent(kings.w, kings.b)) errors.push(`${ctx}: kings are adjacent`);

  let chess;
  try {
    chess = new Chess(fen);
  } catch (err) {
    errors.push(`${ctx}: chess.js rejects FEN (${err.message})`);
    return errors;
  }
  // Do not reach a position where the side that just moved left its king in check.
  const turn = chess.turn();
  if (turn === 'w' && kings.b && chess.isAttacked(kings.b, 'w')) {
    errors.push(`${ctx}: black king is in check while White is to move`);
  }
  if (turn === 'b' && kings.w && chess.isAttacked(kings.w, 'b')) {
    errors.push(`${ctx}: white king is in check while Black is to move`);
  }
  return errors;
}

export function checkAnnotations(position, ctx) {
  const errors = [];
  for (const [i, arrow] of (position.arrows || []).entries()) {
    if (!squareOk(arrow?.from) || !squareOk(arrow?.to)) {
      errors.push(`${ctx}: arrow ${i} has an invalid square`);
    }
    if (arrow?.color && !COLORS.has(arrow.color)) errors.push(`${ctx}: arrow ${i} color '${arrow.color}'`);
  }
  for (const [i, hl] of (position.highlights || []).entries()) {
    if (!squareOk(hl?.square)) errors.push(`${ctx}: highlight ${i} has an invalid square`);
    if (hl?.color && !COLORS.has(hl.color)) errors.push(`${ctx}: highlight ${i} color '${hl.color}'`);
  }
  if (position.orientation && !['white', 'black'].includes(position.orientation)) {
    errors.push(`${ctx}: orientation '${position.orientation}'`);
  }
  return errors;
}

export function checkLesson(lesson) {
  const errors = [];
  const id = lesson?.id || '(no id)';
  if (!id || typeof id !== 'string') errors.push(`lesson has no id`);
  if (!['openings', 'middlegame', 'endings', 'fundamentals'].includes(lesson?.category)) {
    errors.push(`${id}: bad category '${lesson?.category}'`);
  }
  if (!['beginner', 'intermediate', 'advanced'].includes(lesson?.difficulty)) {
    errors.push(`${id}: bad difficulty '${lesson?.difficulty}'`);
  }
  for (const key of ['title', 'description']) {
    if (typeof lesson?.[key] !== 'string' || !lesson[key].trim()) errors.push(`${id}: missing ${key}`);
  }
  if (!Number.isFinite(lesson?.estimatedMinutes) || lesson.estimatedMinutes <= 0) {
    errors.push(`${id}: bad estimatedMinutes`);
  }
  if (!Array.isArray(lesson?.keyConcepts) || lesson.keyConcepts.length < 3) {
    errors.push(`${id}: needs at least 3 keyConcepts`);
  }
  if (!Array.isArray(lesson?.sections) || lesson.sections.length < 2) {
    errors.push(`${id}: needs at least 2 sections`);
  }

  let positions = 0;
  for (const [si, section] of (lesson?.sections || []).entries()) {
    if (!section?.title || !section?.content) errors.push(`${id} s${si}: missing title/content`);
    if (!Array.isArray(section?.positions) || section.positions.length === 0) {
      errors.push(`${id} s${si}: no positions`);
      continue;
    }
    for (const [pi, position] of section.positions.entries()) {
      positions++;
      const ctx = `${id} s${si}p${pi}`;
      errors.push(...checkFen(position?.fen, ctx));
      errors.push(...checkAnnotations(position || {}, ctx));
      if (position?.expectedMove) {
        try {
          const chess = new Chess(position.fen);
          const move = chess.move(position.expectedMove);
          if (!move) errors.push(`${ctx}: expectedMove '${position.expectedMove}' is not legal`);
        } catch {
          errors.push(`${ctx}: expectedMove '${position.expectedMove}' is not legal`);
        }
      }
      if (position?.hints && !Array.isArray(position.hints)) errors.push(`${ctx}: hints must be an array`);
    }
  }

  for (const [ei, exercise] of (lesson?.exercises || []).entries()) {
    const ctx = `${id} ex${ei}`;
    errors.push(...checkFen(exercise?.fen, ctx));
    errors.push(...checkAnnotations(exercise || {}, ctx));
    if (!['w', 'b'].includes(exercise?.targetColor)) errors.push(`${ctx}: bad targetColor`);
    if (!Array.isArray(exercise?.expectedMoves) || exercise.expectedMoves.length === 0) {
      errors.push(`${ctx}: no expectedMoves`);
      continue;
    }
    let chess;
    try { chess = new Chess(exercise.fen); } catch { continue; }
    const max = exercise.maxMoves || exercise.expectedMoves.length;
    if (max !== exercise.expectedMoves.length && max !== 1) {
      errors.push(`${ctx}: maxMoves ${max} does not match ${exercise.expectedMoves.length} expected moves`);
    }
    if (chess.turn() !== exercise.targetColor) {
      errors.push(`${ctx}: FEN has ${chess.turn()} to move, targetColor is ${exercise.targetColor}`);
    }
    if (max === 1) {
      // Alternatives: every listed move should be playable from the same FEN.
      for (const candidate of exercise.expectedMoves) {
        const probe = new Chess(exercise.fen);
        try { probe.move(candidate); } catch { errors.push(`${ctx}: alternative '${candidate}' is illegal`); }
      }
    } else {
      const replies = exercise.replyMoves || [];
      if (replies.length < exercise.expectedMoves.length - 1) {
        errors.push(`${ctx}: multi-move exercise needs ${exercise.expectedMoves.length - 1} replyMoves`);
      }
      for (let i = 0; i < exercise.expectedMoves.length; i++) {
        if (chess.turn() !== exercise.targetColor) {
          errors.push(`${ctx}: move ${i} must be played by ${exercise.targetColor}, but ${chess.turn()} is to move`);
          break;
        }
        try { chess.move(exercise.expectedMoves[i]); }
        catch { errors.push(`${ctx}: expected move ${i} '${exercise.expectedMoves[i]}' is illegal`); break; }
        if (i < exercise.expectedMoves.length - 1) {
          const reply = replies[i];
          if (!reply) break;
          try { chess.move(reply); }
          catch { errors.push(`${ctx}: reply ${i} '${reply}' is illegal`); break; }
        }
      }
    }
  }

  if (positions === 0) errors.push(`${id}: lesson has no positions`);
  return errors;
}

export function checkOpeningDraft(opening) {
  const errors = [];
  const id = opening?.id || '(no id)';
  if (!opening?.title) errors.push(`${id}: missing title`);
  if (!Array.isArray(opening?.lines) || opening.lines.length < 2) errors.push(`${id}: needs at least 2 lines`);
  for (const [li, line] of (opening?.lines || []).entries()) {
    const ctx = `${id} line${li} (${line?.name || '?'})`;
    const sans = String(line?.moves || '').trim().split(/\s+/).filter(Boolean);
    if (sans.length < 8) errors.push(`${ctx}: line shorter than 8 plies`);
    const chess = new Chess();
    for (const [pi, san] of sans.entries()) {
      try { chess.move(san); }
      catch { errors.push(`${ctx}: illegal SAN '${san}' at ply ${pi}`); break; }
    }
    if (!line?.intro || !line?.summary) errors.push(`${ctx}: missing intro/summary`);
  }
  const ex = opening?.exercise;
  if (!ex) errors.push(`${id}: missing exercise`);
  else {
    const chess = new Chess();
    for (const san of String(ex.setup || '').trim().split(/\s+/).filter(Boolean)) {
      try { chess.move(san); }
      catch { errors.push(`${id} exercise: illegal setup move '${san}'`); break; }
    }
    if (ex.solution) {
      try { chess.move(ex.solution); }
      catch { errors.push(`${id} exercise: illegal solution '${ex.solution}'`); }
    }
  }
  return errors;
}

function loadTargets(target, openings) {
  const files = [];
  const stat = fs.statSync(target);
  if (stat.isDirectory()) {
    for (const f of fs.readdirSync(target).filter((f) => f.endsWith('.json')).sort()) {
      files.push(path.join(target, f));
    }
  } else {
    files.push(target);
  }
  const lessons = [];
  const drafts = [];
  for (const file of files) {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(data)) {
      for (const item of data) (openings ? drafts : lessons).push({ file, item });
    } else {
      lessons.push({ file, item: data });
    }
  }
  return { lessons, drafts };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const openings = args.includes('--openings');
  const target = args.find((a) => !a.startsWith('--'));
  if (!target) {
    console.error('usage: node scripts/validate-lessons.mjs <file-or-dir> [--openings]');
    process.exit(2);
  }
  const { lessons, drafts } = loadTargets(target, openings);
  const all = [];
  if (openings) {
    for (const { file, item } of drafts) {
      for (const err of checkOpeningDraft(item)) all.push(`${path.basename(file)}: ${err}`);
    }
  } else {
    for (const { file, item } of lessons) {
      for (const err of checkLesson(item)) all.push(`${path.basename(file)}: ${err}`);
    }
  }
  if (all.length) {
    console.error(all.join('\n'));
    console.error(`\n${all.length} error(s)`);
    process.exit(1);
  }
  console.log(`OK: ${openings ? drafts.length : lessons.length} file(s) validated`);
}
