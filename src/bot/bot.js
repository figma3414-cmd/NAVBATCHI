import { Bot } from 'grammy';
import dotenv from 'dotenv';
import { getGroup } from '../database/db.js';

dotenv.config();

const BOT_TOKEN = process.env.BOT_TOKEN;
export const SUPER_ADMIN_ID = process.env.SUPER_ADMIN_ID ? parseInt(process.env.SUPER_ADMIN_ID, 10) : null;

if (!BOT_TOKEN) {
  throw new Error('[Telegram Bot] CRITICAL: BOT_TOKEN is missing from .env');
}

export const bot = new Bot(BOT_TOKEN);

// Global Error Handler
bot.catch((err) => {
  const ctx = err.ctx;
  console.error(`[Telegram Bot] Error while handling update ${ctx.update.update_id}:`);
  console.error(err.error);
});

// Middleware to ensure group settings exist in database when messages are processed in group chats
bot.use(async (ctx, next) => {
  if (ctx.chat && (ctx.chat.type === 'group' || ctx.chat.type === 'supergroup')) {
    try {
      // Fetch or create group settings
      await getGroup(ctx.chat.id);
    } catch (err) {
      console.error(`[Database Middleware] Failed to initialize group ${ctx.chat.id}:`, err.message);
    }
  }
  await next();
});

// Helper function to check if user is the Super Admin
export function checkSuperAdmin(ctx) {
  if (!SUPER_ADMIN_ID) return false;
  return ctx.from && ctx.from.id === SUPER_ADMIN_ID;
}

// Middleware to strictly enforce Super Admin permissions
export async function superAdminOnlyMiddleware(ctx, next) {
  if (checkSuperAdmin(ctx)) {
    return await next();
  }
  
  // Send a warning to users attempting to use admin commands
  try {
    await ctx.reply(
      '❌ *Ruxsat berilmadi!*\n\n' +
      'Ushbu amalni bajarish huquqi faqat botning *Super Admini*ga tegishli.',
      { parse_mode: 'Markdown' }
    );
  } catch (err) {
    console.error('[Permissions Middleware] Failed to send alert:', err.message);
  }
}

console.log('[Telegram Bot] Module initialized successfully');
