import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

const BASE_URL = process.env.BACKEND_URL || 'http://localhost:3002';

const suffix = randomUUID().slice(0, 8);

function uniqueUsername(prefix = 'testuser') {
  return `${prefix}_${suffix}`;
}

async function registerUser(username?: string, email?: string, password = 'TestPass123!') {
  const uname = username || `testuser_${randomUUID().slice(0, 8)}`;
  const uemail = email || `${uname}@test.com`;
  const res = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: uname, email: uemail, password }),
  });
  const data = await res.json();
  assert.equal(res.status, 201, `register should return 201, got ${res.status}: ${JSON.stringify(data)}`);
  return { username: uname, email: uemail, ...data };
}

async function loginUser(username: string, password = 'TestPass123!') {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json();
  assert.equal(res.status, 200, `login should return 200, got ${res.status}: ${JSON.stringify(data)}`);
  return data;
}

async function authenticatedRequest(path: string, token: string, options: RequestInit = {}) {
  return fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
}

// ---------- Auth: Register ----------

test('auth integration: POST /register creates a new user', async () => {
  const { username, accessToken, refreshToken } = await registerUser();
  assert.ok(accessToken, 'should receive access token');
  assert.ok(refreshToken, 'should receive refresh token');
  assert.ok(username.startsWith('testuser_'), 'should have generated username');
});

test('auth integration: POST /register rejects duplicate username', async () => {
  const { username } = await registerUser();
  const res = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, email: 'different@test.com', password: 'TestPass456!' }),
  });
  assert.equal(res.status, 400, 'should reject duplicate username');
});

test('auth integration: POST /register rejects invalid email', async () => {
  const res = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: uniqueUsername(), email: 'not-an-email', password: 'TestPass123!' }),
  });
  assert.equal(res.status, 400, 'should reject invalid email');
});

test('auth integration: POST /register rejects short username', async () => {
  const res = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'ab', email: 'short@test.com', password: 'TestPass123!' }),
  });
  assert.equal(res.status, 400, 'should reject username shorter than 3 chars');
});

test('auth integration: POST /register rejects short password', async () => {
  const res = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: uniqueUsername(), email: 'short-pass@test.com', password: 'short' }),
  });
  assert.equal(res.status, 400, 'should reject password shorter than 8 chars');
});

// ---------- Auth: Login ----------

test('auth integration: POST /login returns tokens for valid credentials', async () => {
  const { username } = await registerUser();
  const { accessToken, refreshToken } = await loginUser(username);
  assert.ok(accessToken, 'should receive access token');
  assert.ok(refreshToken, 'should receive refresh token');
});

test('auth integration: POST /login rejects wrong password', async () => {
  const { username } = await registerUser();
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: 'WrongPassword123!' }),
  });
  assert.equal(res.status, 401, 'should reject wrong password');
});

test('auth integration: POST /login rejects nonexistent user', async () => {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: `nonexistent-${suffix}`, password: 'TestPass123!' }),
  });
  assert.equal(res.status, 401, 'should reject nonexistent user');
});

// ---------- Auth: Refresh ----------

test('auth integration: POST /refresh returns new access token', async () => {
  const { username } = await registerUser();
  const { refreshToken } = await loginUser(username);
  const res = await fetch(`${BASE_URL}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  const data = await res.json();
  assert.equal(res.status, 200, 'refresh should return 200');
  assert.ok(data.accessToken, 'should receive new access token');
});

test('auth integration: POST /refresh rejects invalid refresh token', async () => {
  const res = await fetch(`${BASE_URL}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: 'invalid-token' }),
  });
  assert.equal(res.status, 401, 'should reject invalid refresh token');
});

// ---------- Auth: Logout ----------

test('auth integration: POST /logout invalidates refresh token', async () => {
  const { username, accessToken, refreshToken } = await registerUser();
  const res = await authenticatedRequest('/api/auth/logout', accessToken, {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  });
  assert.equal(res.status, 200, 'logout should return 200');

  // Try to refresh with the invalidated token
  const refreshRes = await fetch(`${BASE_URL}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  assert.equal(refreshRes.status, 401, 'refresh with logged-out token should fail');
});

// ---------- Users: Me ----------

test('users integration: GET /me returns current user profile', async () => {
  const { username } = await registerUser();
  const { accessToken } = await loginUser(username);
  const res = await authenticatedRequest('/api/users/me', accessToken);
  const data = await res.json();
  assert.equal(res.status, 200, 'get me should return 200');
  assert.equal(data.username, username);
  assert.ok(data.id, 'should have user id');
});

test('users integration: GET /me requires authentication', async () => {
  const res = await fetch(`${BASE_URL}/api/users/me`);
  assert.equal(res.status, 401, 'get me without auth should return 401');
});

// ---------- Users: Update ----------

test('users integration: PATCH /me updates display name', async () => {
  const { username } = await registerUser();
  const { accessToken } = await loginUser(username);
  const newDisplayName = `Display ${randomUUID().slice(0, 8)}`;
  const res = await authenticatedRequest('/api/users/me', accessToken, {
    method: 'PATCH',
    body: JSON.stringify({ displayName: newDisplayName }),
  });
  const data = await res.json();
  assert.equal(res.status, 200, 'patch me should return 200');
  assert.equal(data.display_name, newDisplayName);
});

test('users integration: PATCH /me updates avatar', async () => {
  const { username } = await registerUser();
  const { accessToken } = await loginUser(username);
  const avatar = 'queen.svg';
  const res = await authenticatedRequest('/api/users/me', accessToken, {
    method: 'PATCH',
    body: JSON.stringify({ avatar }),
  });
  const data = await res.json();
  assert.equal(res.status, 200, 'patch me should return 200');
  assert.equal(data.avatar, avatar);
});

// ---------- Users: Public Profile ----------

test('users integration: GET /:id returns public profile', async () => {
  const { username } = await registerUser();
  const { accessToken } = await loginUser(username);
  const meRes = await authenticatedRequest('/api/users/me', accessToken);
  const meData = await meRes.json();
  const userId = meData.id;

  const res = await fetch(`${BASE_URL}/api/users/${userId}`);
  const data = await res.json();
  assert.equal(res.status, 200, 'get public profile should return 200');
  assert.equal(data.username, username);
  assert.ok(!data.email, 'public profile should not include email');
});

test('users integration: GET /:id returns 404 for unknown user', async () => {
  const res = await fetch(`${BASE_URL}/api/users/00000000-0000-0000-0000-000000000000`);
  assert.equal(res.status, 404, 'get unknown user should return 404');
});

// ---------- Users: ELO Stats ----------

test('users integration: GET /me/elo returns ELO stats', async () => {
  const { username } = await registerUser();
  const { accessToken } = await loginUser(username);
  const res = await authenticatedRequest('/api/users/me/elo', accessToken);
  const data = await res.json();
  assert.equal(res.status, 200, 'get elo should return 200');
  assert.equal(data.rating, 1200, 'new user should have 1200 rating');
  assert.equal(data.games, 0, 'new user should have 0 games');
});

// ---------- Users: Game History ----------

test('users integration: GET /me/history returns empty for new user', async () => {
  const { username } = await registerUser();
  const { accessToken } = await loginUser(username);
  const res = await authenticatedRequest('/api/users/me/history', accessToken);
  const data = await res.json();
  assert.equal(res.status, 200, 'get history should return 200');
  assert.ok(Array.isArray(data), 'history should be an array');
  assert.equal(data.length, 0, 'new user should have empty history');
});

test('users integration: POST /me/history/stockfish records a game', async () => {
  const { username } = await registerUser();
  const { accessToken } = await loginUser(username);
  const res = await authenticatedRequest('/api/users/me/history/stockfish', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      stockfishElo: 1500,
      playerColor: 'w',
      result: 'win',
      moveCount: 30,
      gameDuration: 600,
    }),
  });
  const data = await res.json();
  assert.equal(res.status, 201, 'record stockfish game should return 201');
  assert.ok(data.rating, 'should return updated rating');
});

test('users integration: POST /me/history/stockfish updates ELO after game', async () => {
  const { username } = await registerUser();
  const { accessToken } = await loginUser(username);

  // Record a win
  await authenticatedRequest('/api/users/me/history/stockfish', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      stockfishElo: 1500,
      playerColor: 'w',
      result: 'win',
      moveCount: 30,
      gameDuration: 600,
    }),
  });

  // Check ELO stats
  const eloRes = await authenticatedRequest('/api/users/me/elo', accessToken);
  const eloData = await eloRes.json();
  assert.equal(eloData.games, 1, 'should have 1 game recorded');
  assert.ok(eloData.rating > 1200, 'rating should increase after a win');
});

test('users integration: POST /me/history/stockfish rejects invalid stockfishElo', async () => {
  const { username } = await registerUser();
  const { accessToken } = await loginUser(username);
  const res = await authenticatedRequest('/api/users/me/history/stockfish', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      stockfishElo: 9999,
      playerColor: 'w',
      result: 'win',
      moveCount: 30,
      gameDuration: 600,
    }),
  });
  assert.equal(res.status, 400, 'should reject stockfishElo > 2400');
});

// ---------- Theory: Categories ----------

test('theory integration: GET /categories returns all categories', async () => {
  const res = await fetch(`${BASE_URL}/api/theory/categories`);
  const data = await res.json();
  assert.equal(res.status, 200, 'get categories should return 200');
  assert.ok(Array.isArray(data), 'categories should be an array');
  assert.ok(data.length >= 3, 'should have at least 3 categories');
  const ids = data.map((c: any) => c.id);
  assert.ok(ids.includes('openings'), 'should include openings');
  assert.ok(ids.includes('middlegame'), 'should include middlegame');
  assert.ok(ids.includes('endings'), 'should include endings');
});

// ---------- Theory: Lessons ----------

test('theory integration: GET /lessons returns lesson summaries', async () => {
  const res = await fetch(`${BASE_URL}/api/theory/lessons`);
  const data = await res.json();
  assert.equal(res.status, 200, 'get lessons should return 200');
  assert.ok(Array.isArray(data), 'lessons should be an array');
  assert.ok(data.length > 0, 'should have at least one lesson');
  const first = data[0];
  assert.ok(first.id, 'lesson should have id');
  assert.ok(first.title, 'lesson should have title');
  assert.ok(first.category, 'lesson should have category');
});

test('theory integration: GET /lessons/:id returns full lesson detail', async () => {
  const lessonsRes = await fetch(`${BASE_URL}/api/theory/lessons`);
  const lessons = await lessonsRes.json();
  const lessonId = lessons[0].id;

  const res = await fetch(`${BASE_URL}/api/theory/lessons/${lessonId}`);
  const data = await res.json();
  assert.equal(res.status, 200, 'get lesson should return 200');
  assert.equal(data.id, lessonId);
  assert.ok(data.description, 'should have description');
  assert.ok(data.content, 'should have content');
});

test('theory integration: GET /lessons/:id returns 404 for unknown lesson', async () => {
  const res = await fetch(`${BASE_URL}/api/theory/lessons/nonexistent-lesson-${suffix}`);
  assert.equal(res.status, 404, 'get unknown lesson should return 404');
});

// ---------- Theory: Progress ----------

test('theory integration: POST /progress saves user progress', async () => {
  const { username } = await registerUser();
  const { accessToken } = await loginUser(username);
  const lessonsRes = await fetch(`${BASE_URL}/api/theory/lessons`);
  const lessons = await lessonsRes.json();
  const lessonId = lessons[0].id;

  const res = await authenticatedRequest('/api/theory/progress', accessToken, {
    method: 'POST',
    body: JSON.stringify({ lessonId, completed: false, lastPositionIndex: 3 }),
  });
  const data = await res.json();
  assert.equal(res.status, 201, 'save progress should return 201');
  assert.equal(data.lesson_id, lessonId);
  assert.equal(data.completed, false);
  assert.equal(data.last_position_index, 3);
});

test('theory integration: GET /progress returns user progress', async () => {
  const { username } = await registerUser();
  const { accessToken } = await loginUser(username);
  const lessonsRes = await fetch(`${BASE_URL}/api/theory/lessons`);
  const lessons = await lessonsRes.json();
  const lessonId = lessons[0].id;

  // Save progress first
  const saveRes = await authenticatedRequest('/api/theory/progress', accessToken, {
    method: 'POST',
    body: JSON.stringify({ lessonId, completed: true }),
  });
  assert.equal(saveRes.status, 201, 'save progress should return 201');

  // Fetch progress
  const res = await authenticatedRequest('/api/theory/progress', accessToken);
  const data = await res.json();
  assert.equal(res.status, 200, 'get progress should return 200');
  assert.ok(Array.isArray(data), 'progress should be an array');
  assert.ok(data.length > 0, 'should have progress entries');
  // Check that we have at least one entry with completed=true
  const completedEntry = data.find((p: any) => p.completed === true);
  assert.ok(completedEntry, `should find completed progress entry, got: ${JSON.stringify(data)}`);
});

test('theory integration: PUT /progress/:lessonId updates specific progress', async () => {
  const { username } = await registerUser();
  const { accessToken } = await loginUser(username);
  const lessonsRes = await fetch(`${BASE_URL}/api/theory/lessons`);
  const lessons = await lessonsRes.json();
  const lessonId = lessons[0].id;

  // Save initial progress
  await authenticatedRequest('/api/theory/progress', accessToken, {
    method: 'POST',
    body: JSON.stringify({ lessonId, completed: false, lastPositionIndex: 1 }),
  });

  // Update progress
  const res = await authenticatedRequest(`/api/theory/progress/${lessonId}`, accessToken, {
    method: 'PUT',
    body: JSON.stringify({ completed: true, exerciseScore: 5 }),
  });
  const data = await res.json();
  assert.equal(res.status, 200, 'update progress should return 200');
  assert.equal(data.completed, true);
  assert.equal(data.exercise_score, 5);
});

test('theory integration: POST /progress requires authentication', async () => {
  const res = await fetch(`${BASE_URL}/api/theory/progress`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lessonId: 'test', completed: true }),
  });
  assert.equal(res.status, 401, 'save progress without auth should return 401');
});

test('theory integration: GET /progress requires authentication', async () => {
  const res = await fetch(`${BASE_URL}/api/theory/progress`);
  assert.equal(res.status, 401, 'get progress without auth should return 401');
});
