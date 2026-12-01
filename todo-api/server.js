
import 'dotenv/config';
import Fastify from 'fastify';
import db from './db.js';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';

const app = Fastify({ logger: true });

if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET is not set in .env');
}

await app.register(cors, {
  origin: process.env.CORS_ORIGIN || 'http://localhost:4200',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

await app.register(jwt, { secret: process.env.JWT_SECRET });

const authenticate = async (req) => {
  await req.jwtVerify();
};

// ----- Validation rules -----

const idParams = {
  type: 'object',
  required: ['id'],
  properties: {
    id: { type: 'integer', minimum: 1 },
  },
};

const fields = {
  title: { type: 'string', minLength: 1, maxLength: 200 },
  description: { type: ['string', 'null'] },
  status: { type: 'string', enum: ['pending', 'completed'] },
  priority: { type: 'string', enum: ['low', 'medium', 'high'] },
  due_date: { type: ['string', 'null'], format: 'date' },
};

const createSchema = {
  body: {
    type: 'object',
    required: ['title'],
    properties: { ...fields },
    additionalProperties: false,
  },
};

const listSchema = {
  querystring: {
    type: 'object',
    properties: {
      status: fields.status,
      priority: fields.priority,
    },
  },
};

const updateSchema = {
  params: idParams,
  body: {
    type: 'object',
    minProperties: 1,
    properties: fields,
    additionalProperties: false,
  },
};

// ----- Error handler -----

app.setErrorHandler((err, req, reply) => {
  if (err.code === '23503') {
    return reply.code(400).send({ error: 'user_id does not exist' });
  }

  if (err.validation) {
    return reply.code(400).send({ error: err.message });
  }

  if (err.statusCode && err.statusCode < 500) {
    return reply.code(err.statusCode).send({ error: err.message });
  }

  req.log.error(err);
  return reply.code(500).send({ error: 'Internal Server Error' });
});

// ----- CREATE TASK -----

app.post(
  '/api/tasks',
  { schema: createSchema, onRequest: [authenticate] },
  async (req, reply) => {
    const [task] = await db('tasks')
      .insert({ ...req.body, user_id: req.user.id })
      .returning('*');

    return reply.code(201).send(task);
  }
);

// ----- LIST TASKS -----

app.get(
  '/api/tasks',
  { schema: listSchema, onRequest: [authenticate] },
  async (req) => {
    return db('tasks')
      .where({ ...req.query, user_id: req.user.id })
      .orderBy('id');
  }
);

// ----- UPDATE TASK -----

app.put(
  '/api/tasks/:id',
  { schema: updateSchema, onRequest: [authenticate] },
  async (req, reply) => {
    const [task] = await db('tasks')
      .where({ id: req.params.id, user_id: req.user.id })
      .update({ ...req.body, updated_at: db.fn.now() })
      .returning('*');

    if (!task) {
      return reply.code(404).send({ error: 'Task not found' });
    }

    return task;
  }
);

// ----- DELETE TASK -----

app.delete(
  '/api/tasks/:id',
  { schema: { params: idParams }, onRequest: [authenticate] },
  async (req, reply) => {
    const deleted = await db('tasks')
      .where({ id: req.params.id, user_id: req.user.id })
      .del();

    if (!deleted) {
      return reply.code(404).send({ error: 'Task not found' });
    }

    return reply.code(204).send();
  }
);

// =====================================================
// AI DAILY PLANNER
// =====================================================

const plannerSchema = {
  body: {
    type: 'object',
    properties: {
      provider: {
        type: 'string',
        enum: ['gemini', 'groq'],
      },
      availableMinutes: {
        type: 'integer',
        minimum: 60,
        maximum: 960,
      },
      targetDate: {
        type: 'string',
        pattern: '^\\d{4}-\\d{2}-\\d{2}$',
      },
    },
    required: ['provider'],
    additionalProperties: false,
  },
};

function getTodayInIndia() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.PLANNER_TIME_ZONE || 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
}

function buildPlannerPrompt(tasks, targetDate, availableMinutes) {
  const taskData = tasks.map((task) => ({
    id: task.id,
    title: task.title,
    description: task.description || '',
    priority: task.priority || 'medium',
    dueDate: task.due_date || null,
  }));

  return `
You are an intelligent daily planner.

Create a realistic and practical schedule for the user's day.

DATE: ${targetDate}
AVAILABLE WORK TIME: ${availableMinutes} minutes

TASKS:
${JSON.stringify(taskData)}

RULES:
1. Use only the task IDs provided in the task list.
2. Do not invent tasks.
3. Schedule high-priority and overdue tasks earlier when reasonable.
4. Respect due dates.
5. Estimate task durations based on their titles and descriptions.
6. Do not schedule more total work time than the available minutes.
7. Include reasonable short breaks if appropriate.
8. If a task cannot fit, put it in the unscheduled array with a reason.
9. Every task must appear exactly once: either in schedule or unscheduled.
10. Use 24-hour time format for start and end.
11. Do not claim that estimated durations are exact.
12. Return valid JSON only. No markdown and no text outside JSON.

OUTPUT FORMAT:
{
  "summary": "Short summary of the proposed day",
  "schedule": [
    {
      "taskId": 1,
      "start": "09:00",
      "end": "09:45",
      "estimatedMinutes": 45,
      "reason": "Why this task is placed here"
    }
  ],
  "unscheduled": [
    {
      "taskId": 2,
      "reason": "Why the task could not be scheduled"
    }
  ],
  "tips": [
    "A useful planning suggestion"
  ]
}
`;
}

async function callGemini(prompt) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    const error = new Error('GEMINI_API_KEY is missing in todo-api/.env');
    error.statusCode = 503;
    throw error;
  }

  const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';

  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/` +
    `${encodeURIComponent(model)}:generateContent`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    signal: AbortSignal.timeout(60000),
    body: JSON.stringify({
      contents: [
        {
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = data?.error?.message || 'Gemini request failed';
    const error = new Error(message);
    error.statusCode = response.status === 429 ? 429 : 502;
    throw error;
  }

  const text = data?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || '')
    .join('');

  if (!text) {
    throw new Error('Gemini returned an empty response');
  }

  return { model, text };
}

async function callGroq(prompt) {
  const apiKey = process.env.GROQ_API_KEY;

  if (!apiKey) {
    const error = new Error('GROQ_API_KEY is missing in todo-api/.env');
    error.statusCode = 503;
    throw error;
  }

  const model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';

  const response = await fetch(
    'https://api.groq.com/openai/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'system',
            content:
              'You are a daily planner. Follow the user instructions exactly and return valid JSON only.',
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
        temperature: 0.2,
        max_completion_tokens: 4096,
        response_format: { type: 'json_object' },
      }),
    }
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = data?.error?.message || 'Groq request failed';
    const error = new Error(message);
    error.statusCode = response.status === 429 ? 429 : 502;
    throw error;
  }

  const text = data?.choices?.[0]?.message?.content;

  if (!text) {
    throw new Error('Groq returned an empty response');
  }

  return { model, text };
}

function parsePlannerJson(text) {
  let cleaned = text.trim();

  // Remove markdown code fences if a model unexpectedly adds them.
  cleaned = cleaned
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');

  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');

    if (firstBrace === -1 || lastBrace === -1) {
      throw new Error('AI response was not valid JSON');
    }

    return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
  }
}

function validatePlannerResult(plan, tasks) {
  if (
    !plan ||
    typeof plan !== 'object' ||
    !Array.isArray(plan.schedule) ||
    !Array.isArray(plan.unscheduled)
  ) {
    throw new Error('AI returned an invalid planner structure');
  }

  const taskMap = new Map(tasks.map((task) => [String(task.id), task]));
  const seen = new Set();

  const schedule = [];

  for (const item of plan.schedule) {
    const taskId = String(item.taskId);
    const task = taskMap.get(taskId);

    if (!task || seen.has(taskId)) {
      throw new Error('AI returned an unknown or duplicate task ID');
    }

    seen.add(taskId);

    const estimatedMinutes = Number(item.estimatedMinutes);

    schedule.push({
      taskId: task.id,
      taskTitle: task.title,
      start: String(item.start || ''),
      end: String(item.end || ''),
      estimatedMinutes:
        Number.isFinite(estimatedMinutes) && estimatedMinutes > 0
          ? Math.min(Math.round(estimatedMinutes), 960)
          : 30,
      reason: String(item.reason || ''),
    });
  }

  const unscheduled = [];

  for (const item of plan.unscheduled) {
    const taskId = String(item.taskId);
    const task = taskMap.get(taskId);

    if (!task || seen.has(taskId)) {
      throw new Error('AI returned an unknown or duplicate task ID');
    }

    seen.add(taskId);

    unscheduled.push({
      taskId: task.id,
      taskTitle: task.title,
      reason: String(item.reason || 'Not scheduled'),
    });
  }

  // If the model forgot any tasks, safely place them in unscheduled.
  for (const task of tasks) {
    if (!seen.has(String(task.id))) {
      unscheduled.push({
        taskId: task.id,
        taskTitle: task.title,
        reason: 'AI did not schedule this task. Please review it.',
      });
    }
  }

  return {
    summary: String(plan.summary || 'Your proposed daily plan'),
    schedule,
    unscheduled,
    tips: Array.isArray(plan.tips)
      ? plan.tips.map((tip) => String(tip)).slice(0, 8)
      : [],
  };
}

// ----- Generate planner preview -----

app.post(
  '/api/ai/planner',
  { schema: plannerSchema, onRequest: [authenticate] },
  async (req, reply) => {
    const provider = req.body.provider;
    const availableMinutes = req.body.availableMinutes || 480;
    const targetDate = req.body.targetDate || getTodayInIndia();

    // Fetch only this authenticated user's pending tasks.
    const tasks = await db('tasks')
      .where({
        user_id: req.user.id,
        status: 'pending',
      })
      .select(
        'id',
        'title',
        'description',
        'priority',
        'due_date'
      )
      .orderBy('id');

    if (tasks.length === 0) {
      return reply.code(400).send({
        error: 'You have no pending tasks to plan.',
      });
    }

    const prompt = buildPlannerPrompt(
      tasks,
      targetDate,
      availableMinutes
    );

    const startedAt = Date.now();

    try {
      const result =
        provider === 'gemini'
          ? await callGemini(prompt)
          : await callGroq(prompt);

      const durationMs = Date.now() - startedAt;
      const parsed = parsePlannerJson(result.text);
      const plan = validatePlannerResult(parsed, tasks);

      return {
        provider,
        model: result.model,
        durationMs,
        targetDate,
        availableMinutes,
        taskCount: tasks.length,
        plan,
      };
    } catch (err) {
      req.log.error(
        {
          provider,
          message: err.message,
        },
        'AI planner request failed'
      );

      const statusCode = err.statusCode || 502;

      return reply.code(statusCode).send({
        error:
          statusCode === 503
            ? err.message
            : statusCode === 429
              ? 'AI provider rate limit reached. Please try again later.'
              : 'AI planner failed. Check the provider model and API key, then try again.',
      });
    }
  }
);

// ----- Start server -----

try {
  await app.listen({
    port: Number(process.env.PORT) || 3000,
    host: '0.0.0.0',
  });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
