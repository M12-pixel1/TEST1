import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import fjwt from '@fastify/jwt';

import { authRoutes } from '../src/routes/auth.ts';

const build = async () => {
  const created: { email: string; role: string }[] = [];
  const app = Fastify();
  await app.register(fjwt, { secret: 'test-only-secret-test-only-secret-1234' });
  app.decorate('repo', {
    findUserByEmail: async () => null,
    createUser: async (data: { email: string; role: string }) => {
      created.push({ email: data.email, role: data.role });
      return { id: `id-${created.length}`, email: data.email, role: data.role };
    },
  } as never);
  await app.register(authRoutes, { prefix: '/api/auth' });
  const register = (payload: object, token?: string) =>
    app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload,
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
  return { app, created, register };
};

for (const role of ['admin', 'manager']) {
  test(`register: an anonymous visitor cannot create a ${role} account`, async () => {
    const { created, register } = await build();
    const res = await register({ email: 'visitor@example.com', password: 'password-1', role });
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().token, undefined);
    assert.deepEqual(created, []);
  });

  test(`register: a learner or manager session cannot create a ${role} account`, async () => {
    const { app, created, register } = await build();
    for (const own of ['learner', 'manager']) {
      const token = app.jwt.sign({ id: 'x', email: 'x@example.com', role: own });
      const res = await register({ email: 'y@example.com', password: 'password-1', role }, token);
      assert.equal(res.statusCode, 403);
    }
    assert.deepEqual(created, []);
  });

  test(`register: an administrator can create a ${role} account and gets no session for it`, async () => {
    const { app, created, register } = await build();
    const token = app.jwt.sign({ id: 'a', email: 'admin@example.com', role: 'admin' });
    const res = await register({ email: 'new@example.com', password: 'password-1', role }, token);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(created, [{ email: 'new@example.com', role }]);
    assert.equal(res.json().token, undefined);
  });
}

test('register: a visitor can still sign up as a learner, with or without naming the role', async () => {
  const { app, created, register } = await build();
  for (const extra of [{}, { role: 'learner' }]) {
    const res = await register({ email: 'learner@example.com', password: 'password-1', ...extra });
    assert.equal(res.statusCode, 200);
    assert.equal(app.jwt.verify<{ role: string }>(res.json().token).role, 'learner');
  }
  assert.deepEqual(created.map((u) => u.role), ['learner', 'learner']);
});
