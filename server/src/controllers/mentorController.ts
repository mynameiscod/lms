import { Request, Response } from 'express';
import MentorChat from '../models/MentorChat';
import { buildStudentContext, mentorReply, MENTOR_SUGGESTIONS } from '../services/aiMentorService';

const tId = (req: Request) => (req as any).tenantId as string;
const uId = (req: Request) => (req as any).user?.id as string;

/** The student's one chat, made on first use. An upsert, because two requests at once both found none and the second failed on the unique index. */
const ownChat = async (req: Request) => {
  const key = { tenantId: tId(req), studentId: uId(req) };
  const upsert = () => MentorChat.findOneAndUpdate(key, { $setOnInsert: { messages: [] } }, { new: true, upsert: true });
  try { return (await upsert())!; } catch (e: any) { if (e?.code === 11000) return (await upsert())!; throw e; }
};

// GET /ai-mentor — the student's running conversation (creates an empty one if none).
export const getChat = async (req: Request, res: Response) => {
  try {
    const chat = await ownChat(req);
    res.json({ messages: chat.messages || [], suggestions: MENTOR_SUGGESTIONS });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load mentor chat', error: String(err) });
  }
};

// POST /ai-mentor/message { message } — append, generate a grounded reply, persist.
export const sendMessage = async (req: Request, res: Response) => {
  try {
    const message = String(req.body?.message || '').trim();
    if (!message) return res.status(400).json({ message: 'message is required' });
    if (message.length > 4000) return res.status(400).json({ message: 'message too long' });

    const chat = await ownChat(req);

    // An LMS demo student: each reply comes out of the day's AI allowance.
    { const { takeDemoAi } = await import('../services/lmsDemoService'); const use = await takeDemoAi(String(uId(req))); if (use.demo && !use.ok) return res.status(429).json({ code: 'DEMO_AI_LIMIT', message: `You have used today's ${use.limit} AI questions. More tomorrow.` }); }
    const context = await buildStudentContext(uId(req), tId(req));
    const reply = await mentorReply(context, chat.messages as any, message);

    chat.messages.push({ role: 'user', content: message, at: new Date() } as any);
    chat.messages.push({ role: 'assistant', content: reply, at: new Date() } as any);
    // Keep the stored history bounded.
    if (chat.messages.length > 100) chat.messages = chat.messages.slice(-100) as any;
    await chat.save();

    res.json({ reply, messages: chat.messages });
  } catch (err: any) {
    res.status(500).json({ message: err?.message || 'Mentor reply failed', error: String(err) });
  }
};

// DELETE /ai-mentor — clear the conversation.
export const clearChat = async (req: Request, res: Response) => {
  try {
    await MentorChat.findOneAndUpdate(
      { tenantId: tId(req), studentId: uId(req) },
      { $set: { messages: [] } },
      { upsert: true }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: 'Failed to clear chat', error: String(err) });
  }
};
