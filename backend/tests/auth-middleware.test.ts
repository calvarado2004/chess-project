import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { authenticate, optionalAuth } from '../src/middleware/auth.js';

// The middleware reads process.env.JWT_SECRET directly
const TEST_SECRET = 'test-dev-secret-do-not-use';
process.env.JWT_SECRET = TEST_SECRET;

function createToken(userId = 'test-user-id', username = 'testuser') {
  return jwt.sign({ userId, username }, TEST_SECRET, { expiresIn: '15m' });
}

function createExpiredToken() {
  return jwt.sign({ userId: 'test', username: 'test' }, TEST_SECRET, { expiresIn: '-1s' });
}

function createMockReq(token?: string) {
  const req = {
    headers: {},
    userId: undefined as string | undefined,
    username: undefined as string | undefined,
  };
  if (token) {
    req.headers.authorization = `Bearer ${token}`;
  }
  return req as any;
}

interface MockRes {
  statusCode: number;
  jsonBody: any;
  status: (code: number) => MockRes;
  json: (body: any) => MockRes;
}

function createMockRes(): MockRes {
  const res: MockRes = {
    statusCode: 200,
    jsonBody: null,
    status: function(code: number) { this.statusCode = code; return this; },
    json: function(body: any) { this.jsonBody = body; return this; },
  };
  return res;
}

function nextFn() {
  let called = false;
  return {
    fn: () => { called = true; },
    isCalled: () => called,
  };
}

// ---------- authenticate ----------

test('authenticate rejects request without Authorization header', () => {
  const req = createMockReq();
  const res = createMockRes();
  const next = nextFn();

  authenticate(req, res as any, next.fn);

  assert.equal(res.statusCode, 401);
  assert.equal(res.jsonBody.error, 'Authentication required');
  assert.equal(next.isCalled(), false);
});

test('authenticate rejects request without Bearer prefix', () => {
  const req = createMockReq();
  req.headers.authorization = 'Basic fake-token';
  const res = createMockRes();
  const next = nextFn();

  authenticate(req, res as any, next.fn);

  assert.equal(res.statusCode, 401);
  assert.equal(res.jsonBody.error, 'Authentication required');
  assert.equal(next.isCalled(), false);
});

test('authenticate accepts valid token and populates userId/username', () => {
  const token = createToken('user-123', 'alice');
  const req = createMockReq(token);
  const res = createMockRes();
  const next = nextFn();

  authenticate(req, res as any, next.fn);

  assert.equal(next.isCalled(), true);
  assert.equal(req.userId, 'user-123');
  assert.equal(req.username, 'alice');
});

test('authenticate rejects expired token', () => {
  const token = createExpiredToken();
  const req = createMockReq(token);
  const res = createMockRes();
  const next = nextFn();

  authenticate(req, res as any, next.fn);

  assert.equal(res.statusCode, 401);
  assert.equal(res.jsonBody.error, 'Invalid or expired token');
  assert.equal(next.isCalled(), false);
});

test('authenticate rejects malformed token', () => {
  const req = createMockReq('not-a-valid-jwt-token');
  const res = createMockRes();
  const next = nextFn();

  authenticate(req, res as any, next.fn);

  assert.equal(res.statusCode, 401);
  assert.equal(res.jsonBody.error, 'Invalid or expired token');
  assert.equal(next.isCalled(), false);
});

test('authenticate rejects token signed with wrong secret', () => {
  const wrongToken = jwt.sign({ userId: '1', username: 'test' }, 'wrong-secret');
  const req = createMockReq(wrongToken);
  const res = createMockRes();
  const next = nextFn();

  authenticate(req, res as any, next.fn);

  assert.equal(res.statusCode, 401);
  assert.equal(res.jsonBody.error, 'Invalid or expired token');
  assert.equal(next.isCalled(), false);
});

// ---------- optionalAuth ----------

test('optionalAuth populates userId/username when valid token is present', () => {
  const token = createToken('user-456', 'bob');
  const req = createMockReq(token);
  const res = createMockRes();
  const next = nextFn();

  optionalAuth(req, res as any, next.fn);

  assert.equal(next.isCalled(), true);
  assert.equal(req.userId, 'user-456');
  assert.equal(req.username, 'bob');
});

test('optionalAuth continues without auth when no token is present', () => {
  const req = createMockReq();
  const res = createMockRes();
  const next = nextFn();

  optionalAuth(req, res as any, next.fn);

  assert.equal(next.isCalled(), true);
  assert.equal(req.userId, undefined);
  assert.equal(req.username, undefined);
});

test('optionalAuth continues without auth when token is invalid', () => {
  const req = createMockReq('invalid-token');
  const res = createMockRes();
  const next = nextFn();

  optionalAuth(req, res as any, next.fn);

  assert.equal(next.isCalled(), true);
  assert.equal(req.userId, undefined);
  assert.equal(req.username, undefined);
});

test('optionalAuth continues without auth when token is expired', () => {
  const token = createExpiredToken();
  const req = createMockReq(token);
  const res = createMockRes();
  const next = nextFn();

  optionalAuth(req, res as any, next.fn);

  assert.equal(next.isCalled(), true);
  assert.equal(req.userId, undefined);
  assert.equal(req.username, undefined);
});

test('optionalAuth ignores non-Bearer authorization header', () => {
  const req = createMockReq();
  req.headers.authorization = 'Basic fake-token';
  const res = createMockRes();
  const next = nextFn();

  optionalAuth(req, res as any, next.fn);

  assert.equal(next.isCalled(), true);
  assert.equal(req.userId, undefined);
});
