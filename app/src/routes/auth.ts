import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import type {} from '@fastify/jwt';
import { hashSync, compareSync } from 'bcrypt';

const SELF_REGISTER_ROLE = 'learner';

const isAdmin = async (request: FastifyRequest): Promise<boolean> => {
  try {
    await request.jwtVerify();
  } catch {
    return false;
  }
  return (request.user as { role?: string }).role === 'admin';
};

export const authRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post('/register', {
    schema: {
      body: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string' },
          password: { type: 'string', minLength: 8 },
          role: { type: 'string', enum: ['learner', 'manager', 'admin'] },
        },
      },
    },
    handler: async (request, reply) => {
      const { email, password, role = SELF_REGISTER_ROLE } = request.body as {
        email: string; password: string; role?: string;
      };
      const privileged = role !== SELF_REGISTER_ROLE;
      if (privileged && !(await isAdmin(request))) {
        return reply.code(403).send({ error: 'Only an administrator can create manager or admin accounts' });
      }
      const existing = await fastify.repo.findUserByEmail(email);
      if (existing) {
        return reply.code(409).send({ error: 'Email already registered' });
      }
      const passwordHash = hashSync(password, 12);
      const user = await fastify.repo.createUser({ email, passwordHash, role });
      const account = { id: user.id, email: user.email, role: user.role };
      // The administrator gets the new account back, not a session that belongs to someone else.
      return privileged ? { user: account } : { user: account, token: fastify.jwt.sign(account) };
    },
  });

  fastify.post('/login', {
    schema: {
      body: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string' },
          password: { type: 'string' },
        },
      },
    },
    handler: async (request, reply) => {
      const { email, password } = request.body as { email: string; password: string };
      const user = await fastify.repo.findUserByEmail(email);
      if (!user || !compareSync(password, user.passwordHash)) {
        return reply.code(401).send({ error: 'Invalid credentials' });
      }
      const token = fastify.jwt.sign({ id: user.id, email: user.email, role: user.role });
      return { user: { id: user.id, email: user.email, role: user.role }, token };
    },
  });
};
