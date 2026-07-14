import { bot, superAdminOnlyMiddleware } from './bot.js';
import { addShift, removeShift, updateGroupTime, updateGroupIndex, rotateGroupShift, clearRoster, updateGroupTemplate, getGroup, getShifts } from '../database/db.js';

// Helper to format Tashkent Date for rotation log (e.g. "YYYY-MM-DD")
function getTashkentDateStr() {
  const now = new Date();
  const options = { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit' };
  const formatter = new Intl.DateTimeFormat('en-CA', options); // returns YYYY-MM-DD
  return formatter.format(now);
}

/**
 * /add Name1, Name2
 * Adds a new shift pair to the roster
 */
async function handleAdd(ctx) {
  const chatId = ctx.chat.id.toString();
  const args = ctx.message.text.substring(ctx.message.text.indexOf(' ') + 1).trim();

  // If no arguments provided
  if (ctx.message.text === args || !args) {
    return await ctx.reply(
      '✍️ *Foydalanish:* `/add Ism1, Ism2`\n' +
      'Masalan: `/add FARRUX SHARIPOV, QODIRJON XUDASHKUROV`\n' +
      '(Agar 1 kishi bo\'lsa: `/add ASADBEK MASHARIPOV`)',
      { parse_mode: 'Markdown' }
    );
  }

  const parts = args.split(',');
  const member1 = parts[0] ? parts[0].trim() : '';
  const member2 = parts[1] ? parts[1].trim() : null;

  if (!member1) {
    return await ctx.reply('❌ Kamida bitta ism kiritilishi shart.');
  }

  try {
    const list = await addShift(chatId, member1, member2);
    const m2Text = member2 ? ` va ${member2}` : '';
    await ctx.reply(`✅ *Yangi navbatchilar qo'shildi:*\n\n👤 ${member1}${m2Text}\n(Jami navbatlar soni: ${list.length})`, { parse_mode: 'Markdown' });
  } catch (error) {
    console.error('Error adding shift:', error);
    await ctx.reply('Xatolik yuz berdi.');
  }
}

/**
 * /remove Number
 * Removes a shift by its order position number
 */
async function handleRemove(ctx) {
  const chatId = ctx.chat.id.toString();
  const match = ctx.message.text.split(' ')[1];

  if (!match) {
    return await ctx.reply('✍️ *Foydalanish:* `/remove Tartib_Raqami`\nMasalan: `/remove 3` (3-navbatni o\'chiradi)', { parse_mode: 'Markdown' });
  }

  const orderNum = parseInt(match, 10);
  if (isNaN(orderNum) || orderNum <= 0) {
    return await ctx.reply('❌ Noto\'g\'ri tartib raqami.');
  }

  try {
    const success = await removeShift(chatId, orderNum);
    if (success) {
      const list = await getShifts(chatId);
      await ctx.reply(`✅ *${orderNum}-navbat o'chirildi.*\n(Qolgan jami navbatlar soni: ${list.length})`, { parse_mode: 'Markdown' });
    } else {
      await ctx.reply('❌ Bunday tartib raqamli navbat topilmadi. `/list` buyrug\'i orqali tekshiring.');
    }
  } catch (error) {
    console.error('Error removing shift:', error);
    await ctx.reply('Xatolik yuz berdi.');
  }
}

/**
 * /set_morning HH:MM
 * Customizes morning reminder time
 */
async function handleSetMorning(ctx) {
  const chatId = ctx.chat.id.toString();
  const time = ctx.message.text.split(' ')[1];
  const timeRegex = /^[0-2][0-9]:[0-5][0-9]$/;

  if (!time || !timeRegex.test(time)) {
    return await ctx.reply('✍️ *Foydalanish:* `/set_morning HH:MM` (24 soatlik format)\nMasalan: `/set_morning 09:30`', { parse_mode: 'Markdown' });
  }

  try {
    await updateGroupTime(chatId, 'morning', time);
    await ctx.reply(`☀️ *Ertalabki eslatma vaqti soat ${time} ga o'zgartirildi!*`, { parse_mode: 'Markdown' });
  } catch (error) {
    console.error('Error updating morning time:', error);
    await ctx.reply('Xatolik yuz berdi.');
  }
}

/**
 * /set_evening HH:MM
 * Customizes evening reminder time
 */
async function handleSetEvening(ctx) {
  const chatId = ctx.chat.id.toString();
  const time = ctx.message.text.split(' ')[1];
  const timeRegex = /^[0-2][0-9]:[0-5][0-9]$/;

  if (!time || !timeRegex.test(time)) {
    return await ctx.reply('✍️ *Foydalanish:* `/set_evening HH:MM` (24 soatlik format)\nMasalan: `/set_evening 19:00`', { parse_mode: 'Markdown' });
  }

  try {
    await updateGroupTime(chatId, 'evening', time);
    await ctx.reply(`🌙 *Kechki qayta eslatma vaqti soat ${time} ga o'zgartirildi!*`, { parse_mode: 'Markdown' });
  } catch (error) {
    console.error('Error updating evening time:', error);
    await ctx.reply('Xatolik yuz berdi.');
  }
}

/**
 * /set_index Number
 * Set active shift index manually
 */
async function handleSetIndex(ctx) {
  const chatId = ctx.chat.id.toString();
  const match = ctx.message.text.split(' ')[1];

  if (!match) {
    return await ctx.reply('✍️ *Foydalanish:* `/set_index Tartib_Raqami`\nMasalan: `/set_index 1` (1-navbatni faollashtiradi)', { parse_mode: 'Markdown' });
  }

  const indexNum = parseInt(match, 10);
  if (isNaN(indexNum) || indexNum <= 0) {
    return await ctx.reply('❌ Noto\'g\'ri tartib raqami.');
  }

  try {
    const shifts = await getShifts(chatId);
    if (shifts.length === 0) {
      return await ctx.reply('❌ Navbatchilar ro\'yxati bo\'sh. Avval `/add` orqali a\'zolarni qo\'shing.');
    }

    if (indexNum > shifts.length) {
      return await ctx.reply(`❌ Xato: Ro'yxatda jami ${shifts.length} ta navbat bor. Raqam shundan oshmasligi kerak.`);
    }

    // Set 0-based index
    const targetIndex = indexNum - 1;
    await updateGroupIndex(chatId, targetIndex);

    const active = shifts[targetIndex];
    const m2 = active.member2 ? ` va ${active.member2}` : '';
    await ctx.reply(`✅ *Faol navbatchilik o'zgartirildi!*\n\nBugungi faol navbat: *${indexNum}. ${active.member1}${m2}*`, { parse_mode: 'Markdown' });
  } catch (error) {
    console.error('Error setting index:', error);
    await ctx.reply('Xatolik yuz berdi.');
  }
}

/**
 * /next & /skip
 * Manually switch to the next shift
 */
async function handleNext(ctx) {
  const chatId = ctx.chat.id.toString();
  const todayStr = getTashkentDateStr();

  try {
    const shifts = await getShifts(chatId);
    if (shifts.length === 0) {
      return await ctx.reply('❌ Navbatchilar ro\'yxati bo\'sh.');
    }

    const group = await rotateGroupShift(chatId, todayStr);
    const active = shifts[group.current_index % shifts.length];
    const m2 = active.member2 ? ` va ${active.member2}` : '';

    await ctx.reply(`➡️ *Keyingi navbatga o'tkazildi!*\n\nBugungi faol navbatchilar: *${active.member1}${m2}*`, { parse_mode: 'Markdown' });
  } catch (error) {
    console.error('Error executing /next command:', error);
    await ctx.reply('Xatolik yuz berdi.');
  }
}

/**
 * /clear_roster
 * Deletes all shifts from group
 */
async function handleClearRoster(ctx) {
  const chatId = ctx.chat.id.toString();
  try {
    await clearRoster(chatId);
    await ctx.reply('🗑️ *Jadval muvaffaqiyatli tozalandi (barcha navbatlar o\'chirildi).*', { parse_mode: 'Markdown' });
  } catch (error) {
    console.error('Error clearing roster:', error);
    await ctx.reply('Xatolik yuz berdi.');
  }
}

/**
 * /set_morning_template [text]
 * Customizes morning template
 */
async function handleSetMorningTemplate(ctx) {
  const chatId = ctx.chat.id.toString();
  const template = ctx.message.text.substring(ctx.message.text.indexOf(' ') + 1).trim();

  if (ctx.message.text === template || !template) {
    return await ctx.reply(
      '✍️ *Foydalanish:* `/set_morning_template [shablon]`\n' +
      'Masalan: `/set_morning_template 🚨 BUGUNGI NAVBATCHILAR!\n\n👤 {member1}\n👤 {member2}`',
      { parse_mode: 'Markdown' }
    );
  }

  try {
    await updateGroupTemplate(chatId, 'morning', template);
    await ctx.reply('✅ *Ertalabki eslatma shabloni muvaffaqiyatli saqlandi!*', { parse_mode: 'Markdown' });
  } catch (error) {
    console.error('Error saving morning template:', error);
  }
}

/**
 * /set_evening_template [text]
 * Customizes evening template
 */
async function handleSetEveningTemplate(ctx) {
  const chatId = ctx.chat.id.toString();
  const template = ctx.message.text.substring(ctx.message.text.indexOf(' ') + 1).trim();

  if (ctx.message.text === template || !template) {
    return await ctx.reply(
      '✍️ *Foydalanish:* `/set_evening_template [shablon]`\n' +
      'Masalan: `/set_evening_template 🚨 BUGUNGI NAVBATCHILAR! (QAYTA ESLATMA)\n\n👤 {member1}\n👤 {member2}`',
      { parse_mode: 'Markdown' }
    );
  }

  try {
    await updateGroupTemplate(chatId, 'evening', template);
    await ctx.reply('✅ *Kechki qayta eslatma shabloni muvaffaqiyatli saqlandi!*', { parse_mode: 'Markdown' });
  } catch (error) {
    console.error('Error saving evening template:', error);
  }
}

// Bind commands to bot instance with super admin only check middleware
export function registerAdminCommands() {
  bot.command('add', superAdminOnlyMiddleware, handleAdd);
  bot.command('remove', superAdminOnlyMiddleware, handleRemove);
  bot.command('set_morning', superAdminOnlyMiddleware, handleSetMorning);
  bot.command('set_evening', superAdminOnlyMiddleware, handleSetEvening);
  bot.command('set_index', superAdminOnlyMiddleware, handleSetIndex);
  bot.command(['next', 'skip'], superAdminOnlyMiddleware, handleNext);
  bot.command('clear_roster', superAdminOnlyMiddleware, handleClearRoster);
  bot.command('set_morning_template', superAdminOnlyMiddleware, handleSetMorningTemplate);
  bot.command('set_evening_template', superAdminOnlyMiddleware, handleSetEveningTemplate);
  console.log('[Telegram Bot] Admin commands registered (Super Admin restricted)');
}
