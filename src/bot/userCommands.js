import { bot } from './bot.js';
import { getGroup, getShifts } from '../database/db.js';

// Helper to format shift name
function formatShiftMembers(shift) {
  if (!shift) return 'Hech kim';
  const m1 = shift.member1;
  const m2 = shift.member2 ? ` va ${shift.member2}` : '';
  return `${m1}${m2}`;
}

// Helper to format today's display
function compileTemplate(template, shift) {
  if (!shift) return 'Bugungi navbatchilar belgilanmagan.';
  const m1 = shift.member1;
  const m2 = shift.member2 || '';
  return template
    .replace(/{member1}/g, m1)
    .replace(/{member2}/g, m2)
    .replace(/👤\s*{member2}/g, m2 ? `👤 ${m2}` : '') // Clean up empty member2 line
    .trim();
}

/**
 * /today & /bugun
 * Returns today's active duty officers
 */
async function handleToday(ctx) {
  const chatId = ctx.chat.id.toString();
  try {
    const group = await getGroup(chatId);
    const shifts = await getShifts(chatId);

    if (shifts.length === 0) {
      return await ctx.reply('📋 *Navbatchilar ro\'yxati bo\'sh!*\n\nSuper Admin `/add` buyrug\'i orqali navbatchilarni qo\'shishi kerak.', { parse_mode: 'Markdown' });
    }

    // Safeguard index bounds
    const index = group.current_index % shifts.length;
    const currentShift = shifts[index];

    // Build response message
    const response = compileTemplate(group.morning_template, currentShift);
    await ctx.reply(response, { parse_mode: 'Markdown' });
  } catch (error) {
    console.error('Error in /today command:', error);
    await ctx.reply('Xatolik yuz berdi.');
  }
}

/**
 * /tomorrow & /ertaga
 * Returns tomorrow's duty officers
 */
async function handleTomorrow(ctx) {
  const chatId = ctx.chat.id.toString();
  try {
    const group = await getGroup(chatId);
    const shifts = await getShifts(chatId);

    if (shifts.length === 0) {
      return await ctx.reply('📋 *Navbatchilar ro\'yxati bo\'sh!*', { parse_mode: 'Markdown' });
    }

    // Calculate tomorrow's index
    const nextIndex = (group.current_index + 1) % shifts.length;
    const tomorrowShift = shifts[nextIndex];

    const m1 = tomorrowShift.member1;
    const m2 = tomorrowShift.member2 ? `\n👤 ${tomorrowShift.member2}` : '';

    const response = 
      `🚨 *ERTAGI NAVBATCHILAR!*\n\n` +
      `👤 ${m1}${m2}`;

    await ctx.reply(response, { parse_mode: 'Markdown' });
  } catch (error) {
    console.error('Error in /tomorrow command:', error);
    await ctx.reply('Xatolik yuz berdi.');
  }
}

/**
 * /list & /navbatchilar
 * Returns the entire duty roster queue
 */
async function handleList(ctx) {
  const chatId = ctx.chat.id.toString();
  try {
    const group = await getGroup(chatId);
    const shifts = await getShifts(chatId);

    if (shifts.length === 0) {
      return await ctx.reply('📋 *Navbatchilar ro\'yxati bo\'sh!*', { parse_mode: 'Markdown' });
    }

    let message = `📋 *NAVBATCHILIK RO'YXATI:*\n\n`;
    shifts.forEach((shift) => {
      const isCurrent = shift.order_position - 1 === group.current_index % shifts.length;
      const indicator = isCurrent ? ' 👉 ' : ' 🔹 ';
      const statusText = isCurrent ? ' *(Bugun)*' : '';
      
      const m1 = shift.member1;
      const m2 = shift.member2 ? ` va ${shift.member2}` : '';
      
      message += `${indicator}${shift.order_position}. *${m1}${m2}*${statusText}\n`;
    });

    await ctx.reply(message, { parse_mode: 'Markdown' });
  } catch (error) {
    console.error('Error in /list command:', error);
    await ctx.reply('Xatolik yuz berdi.');
  }
}

// Bind commands to bot instance
export function registerUserCommands() {
  bot.command(['today', 'bugun'], handleToday);
  bot.command(['tomorrow', 'ertaga'], handleTomorrow);
  bot.command(['list', 'navbatchilar'], handleList);
  console.log('[Telegram Bot] User commands registered');
}
