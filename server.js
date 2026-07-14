import dotenv from 'dotenv';
import { getDatabase, getAllGroups, getShifts, updateReminderDate, rotateGroupShift } from './src/database/db.js';
import { bot } from './src/bot/bot.js';
import { registerUserCommands } from './src/bot/userCommands.js';
import { registerAdminCommands } from './src/bot/adminCommands.js';

dotenv.config();

// Helper to compile templates
function compileTemplate(template, shift) {
  if (!shift) return 'Bugungi navbatchilar belgilanmagan.';
  const m1 = shift.member1;
  const m2 = shift.member2 || '';
  return template
    .replace(/{member1}/g, m1)
    .replace(/{member2}/g, m2)
    .replace(/👤\s*{member2}/g, m2 ? `👤 ${m2}` : '')
    .trim();
}

// Get current date and time formatted in Asia/Tashkent timezone (UTC+5)
function getTashkentTimeData() {
  const now = new Date();
  
  const formatterTime = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tashkent',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit'
  });

  const formatterDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });

  return {
    time: formatterTime.format(now), // "HH:MM"
    date: formatterDate.format(now)  // "YYYY-MM-DD"
  };
}

// Background scheduler tick running every 10 seconds
async function schedulerTick() {
  const { time, date } = getTashkentTimeData();
  
  try {
    const groups = await getAllGroups();

    for (const group of groups) {
      const chatId = group.chat_id;
      const shifts = await getShifts(chatId);

      // If no shifts are configured, skip this group
      if (shifts.length === 0) continue;

      // 1. Check Automatic Daily Rotation (2-day cycle based on June 29, 2026)
      if (group.last_rotation_date !== date) {
        // Calculate date difference since base date June 29, 2026
        const baseDate = new Date('2026-06-29T00:00:00+05:00');
        const currentDate = new Date(`${date}T00:00:00+05:00`);
        const diffTime = currentDate.getTime() - baseDate.getTime();
        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
        
        // Rotation happens when diffDays is even (every 2 days)
        const isRotationDay = diffDays % 2 === 0;

        if (isRotationDay) {
          const updatedGroup = await rotateGroupShift(chatId, date);
          console.log(`[Scheduler] Group ${chatId} automatically rotated to next shift index: ${updatedGroup.current_index} for date ${date}`);
          group.current_index = updatedGroup.current_index;
        } else {
          // Just update last_rotation_date to date without index increment
          const database = await import('./src/database/db.js').then(m => m.getDatabase());
          await database.run('UPDATE groups SET last_rotation_date = ? WHERE chat_id = ?', [date, chatId]);
          console.log(`[Scheduler] Group ${chatId} continues current shift (day 2) for date ${date}`);
        }
      }

      const activeIndex = group.current_index % shifts.length;
      const currentShift = shifts[activeIndex];

      // 2. Check Morning Reminder
      if (time === group.morning_time && group.last_morning_date !== date) {
        // Send morning reminder
        const text = compileTemplate(group.morning_template, currentShift);
        try {
          await bot.api.sendMessage(chatId, text, { parse_mode: 'Markdown' });
          await updateReminderDate(chatId, 'morning', date);
          console.log(`[Scheduler] Sent morning reminder to group ${chatId} at ${time} Tashkent time`);
        } catch (msgErr) {
          console.error(`[Scheduler] Failed to send morning reminder to ${chatId}:`, msgErr.message);
        }
      }

      // 3. Check Evening Re-Reminder
      if (time === group.evening_time && group.last_evening_date !== date) {
        // Send evening re-reminder
        const text = compileTemplate(group.evening_template, currentShift);
        try {
          await bot.api.sendMessage(chatId, text, { parse_mode: 'Markdown' });
          await updateReminderDate(chatId, 'evening', date);
          console.log(`[Scheduler] Sent evening re-reminder to group ${chatId} at ${time} Tashkent time`);
        } catch (msgErr) {
          console.error(`[Scheduler] Failed to send evening re-reminder to ${chatId}:`, msgErr.message);
        }
      }
    }
  } catch (err) {
    console.error('[Scheduler] Error during tick:', err);
  }
}

// Bootstrap all components
async function main() {
  console.log('----------------------------------------------------');
  console.log('🚀 Starting Duty Reminder Bot Bootstrap (Tashkent Time)...');
  console.log('----------------------------------------------------');

  try {
    // 1. Initialize SQLite Database
    await getDatabase();
    console.log('[Bootstrap] Database connected and schema verified');

    // 2. Register Bot Commands
    registerUserCommands();
    registerAdminCommands();

    // 3. Start Bot polling
    bot.start({
      onStart: (info) => {
        console.log(`[Bootstrap] Bot online! Username: @${info.username}`);
      }
    });

    // 4. Start Background Scheduler (every 10 seconds)
    setInterval(schedulerTick, 10 * 1000);
    console.log('[Bootstrap] Sourcing scheduler started (resolution: 10 seconds)');

    console.log('----------------------------------------------------');
    console.log('✅ Duty Reminder Bot is up and running successfully!');
    console.log('----------------------------------------------------');
  } catch (error) {
    console.error('[Bootstrap] CRITICAL: Failed to start server:', error);
    process.exit(1);
  }
}

// Graceful Shutdown Handler
const handleShutdown = async (signal) => {
  console.log(`\n[Shutdown] Received ${signal}. Closing database...`);
  try {
    const db = await getDatabase();
    if (db) {
      await db.close();
      console.log('[Shutdown] Database connection closed.');
    }
  } catch (e) {
    console.error('[Shutdown] Error during database close:', e.message);
  }
  process.exit(0);
};

process.on('SIGINT', () => handleShutdown('SIGINT'));
process.on('SIGTERM', () => handleShutdown('SIGTERM'));

main();
