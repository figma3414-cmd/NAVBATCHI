import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = process.env.DB_PATH || path.join(__dirname, '../../database.db');

let db = null;

export async function getDatabase() {
  if (db) return db;

  // Automatically create parent directory if it doesn't exist (e.g. for /data on Railway)
  try {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      console.log(`[Database] Created directory: ${dir}`);
    }
  } catch (err) {
    console.error('[Database] Failed to create database directory:', err.message);
  }

  db = await open({
    filename: dbPath,
    driver: sqlite3.Database
  });

  // Enable foreign keys
  await db.run('PRAGMA foreign_keys = ON');

  // Create tables
  await db.exec(`
    CREATE TABLE IF NOT EXISTS groups (
      chat_id TEXT PRIMARY KEY,
      morning_time TEXT DEFAULT '09:30',
      evening_time TEXT DEFAULT '19:00',
      current_index INTEGER DEFAULT 0,
      last_rotation_date TEXT DEFAULT '',
      last_morning_date TEXT DEFAULT '',
      last_evening_date TEXT DEFAULT '',
      morning_template TEXT DEFAULT '🚨 *BUGUNGI NAVBATCHILAR!*\n\n👤 {member1}\n👤 {member2}',
      evening_template TEXT DEFAULT '🚨 *BUGUNGI NAVBATCHILAR! (QAYTA ESLATMA)*\n\n👤 {member1}\n👤 {member2}'
    );

    CREATE TABLE IF NOT EXISTS shifts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id TEXT,
      member1 TEXT NOT NULL,
      member2 TEXT,
      order_position INTEGER NOT NULL,
      FOREIGN KEY (chat_id) REFERENCES groups(chat_id) ON DELETE CASCADE
    );
  `);

  return db;
}

// Group settings helpers
export async function getGroup(chatId) {
  const database = await getDatabase();
  const stringId = chatId.toString();
  
  let group = await database.get('SELECT * FROM groups WHERE chat_id = ?', [stringId]);
  if (!group) {
    // Calculate current shift index based on July 14 date difference from June 29, 2026
    const baseDate = new Date('2026-06-29T00:00:00+05:00');
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tashkent',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    const tashkentDateStr = formatter.format(now);
    const currentDate = new Date(`${tashkentDateStr}T00:00:00+05:00`);
    const diffTime = currentDate.getTime() - baseDate.getTime();
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    
    let calculatedIndex = Math.floor(diffDays / 2);
    if (calculatedIndex < 0) calculatedIndex = 0;
    const startIndex = calculatedIndex % 10;
    
    // If diffDays is odd, the shift started yesterday. If even, it started today.
    const isEven = diffDays % 2 === 0;
    const lastRotDate = isEven ? tashkentDateStr : formatter.format(new Date(currentDate.getTime() - 24 * 60 * 60 * 1000));

    await database.run(
      'INSERT OR IGNORE INTO groups (chat_id, current_index, last_rotation_date) VALUES (?, ?, ?)',
      [stringId, startIndex, lastRotDate]
    );
    group = await database.get('SELECT * FROM groups WHERE chat_id = ?', [stringId]);

    // Auto-seed default roster shifts from the image
    const defaultShifts = [
      { m1: 'FARRUX SHARIPOV', m2: 'QODIRJON XUDASHKUROV' },
      { m1: 'OTABEK XODJAYEV', m2: 'JO\'RABEK SOLIYEV' },
      { m1: 'ABDULLA ABDURASULOV', m2: 'SARDOR RIZAYEV' },
      { m1: 'BOBUR QURONBOYEV', m2: 'ALLOYOR MASHARIPOV' },
      { m1: 'TEMUR GAFFAROV', m2: 'DIYORBEK FARHODOV' },
      { m1: 'FAZLIDDIN BOG\'IBEKOV', m2: 'FURQAT RAJABOV' },
      { m1: 'SHAXZOD LATIPOV', m2: 'ABDULLA RAHMATULLAYEV' },
      { m1: 'MAXMUDJON BUYOZOV', m2: 'MUSTAFO MOMEDOV' },
      { m1: 'RAXIMBOY RO\'ZMETOV', m2: 'YORQINBEK JUMYOZOV' },
      { m1: 'ASADBEK MASHARIPOV', m2: null }
    ];

    for (let i = 0; i < defaultShifts.length; i++) {
      const shift = defaultShifts[i];
      await database.run(
        'INSERT INTO shifts (chat_id, member1, member2, order_position) VALUES (?, ?, ?, ?)',
        [stringId, shift.m1, shift.m2, i + 1]
      );
    }
    console.log(`[Database] Auto-seeded default roster shifts for group ${stringId} starting at index ${startIndex}`);
  }
  return group;
}

export async function updateGroupTime(chatId, type, time) {
  const database = await getDatabase();
  const stringId = chatId.toString();
  await getGroup(stringId); // Ensure group exists

  if (type === 'morning') {
    await database.run('UPDATE groups SET morning_time = ? WHERE chat_id = ?', [time, stringId]);
  } else if (type === 'evening') {
    await database.run('UPDATE groups SET evening_time = ? WHERE chat_id = ?', [time, stringId]);
  }
  return await getGroup(stringId);
}

export async function updateGroupTemplate(chatId, type, template) {
  const database = await getDatabase();
  const stringId = chatId.toString();
  await getGroup(stringId); // Ensure group exists

  if (type === 'morning') {
    await database.run('UPDATE groups SET morning_template = ? WHERE chat_id = ?', [template, stringId]);
  } else if (type === 'evening') {
    await database.run('UPDATE groups SET evening_template = ? WHERE chat_id = ?', [template, stringId]);
  }
  return await getGroup(stringId);
}

export async function updateGroupIndex(chatId, index) {
  const database = await getDatabase();
  const stringId = chatId.toString();
  await database.run('UPDATE groups SET current_index = ? WHERE chat_id = ?', [index, stringId]);
  return await getGroup(stringId);
}

export async function updateReminderDate(chatId, type, dateStr) {
  const database = await getDatabase();
  const stringId = chatId.toString();
  
  if (type === 'morning') {
    await database.run('UPDATE groups SET last_morning_date = ? WHERE chat_id = ?', [dateStr, stringId]);
  } else if (type === 'evening') {
    await database.run('UPDATE groups SET last_evening_date = ? WHERE chat_id = ?', [dateStr, stringId]);
  }
  return await getGroup(stringId);
}

export async function getAllGroups() {
  const database = await getDatabase();
  return await database.all('SELECT * FROM groups');
}

// Shifts helpers
export async function getShifts(chatId) {
  const database = await getDatabase();
  const stringId = chatId.toString();
  return await database.all('SELECT * FROM shifts WHERE chat_id = ? ORDER BY order_position ASC', [stringId]);
}

export async function addShift(chatId, member1, member2) {
  const database = await getDatabase();
  const stringId = chatId.toString();
  await getGroup(stringId); // Ensure group exists

  // Find the next order position
  const lastShift = await database.get('SELECT MAX(order_position) as maxPos FROM shifts WHERE chat_id = ?', [stringId]);
  const nextPos = (lastShift && lastShift.maxPos !== null) ? lastShift.maxPos + 1 : 1;

  await database.run(
    'INSERT INTO shifts (chat_id, member1, member2, order_position) VALUES (?, ?, ?, ?)',
    [stringId, member1.trim(), member2 ? member2.trim() : null, nextPos]
  );
  
  return await getShifts(stringId);
}

export async function removeShift(chatId, orderNum) {
  const database = await getDatabase();
  const stringId = chatId.toString();
  
  // Find target shift
  const target = await database.get(
    'SELECT * FROM shifts WHERE chat_id = ? AND order_position = ?',
    [stringId, orderNum]
  );

  if (!target) return false;

  // Delete target shift
  await database.run('DELETE FROM shifts WHERE id = ?', [target.id]);

  // Adjust remaining order positions to close the gap
  await database.run(
    'UPDATE shifts SET order_position = order_position - 1 WHERE chat_id = ? AND order_position > ?',
    [stringId, orderNum]
  );

  return true;
}

export async function clearRoster(chatId) {
  const database = await getDatabase();
  const stringId = chatId.toString();
  await database.run('DELETE FROM shifts WHERE chat_id = ?', [stringId]);
  await database.run('UPDATE groups SET current_index = 0 WHERE chat_id = ?', [stringId]);
  return true;
}

export async function rotateGroupShift(chatId, dateStr) {
  const database = await getDatabase();
  const stringId = chatId.toString();
  const group = await getGroup(stringId);
  const shifts = await getShifts(stringId);

  if (shifts.length === 0) return group;

  // Calculate next index
  const nextIndex = (group.current_index + 1) % shifts.length;

  await database.run(
    'UPDATE groups SET current_index = ?, last_rotation_date = ? WHERE chat_id = ?',
    [nextIndex, dateStr, stringId]
  );

  return await getGroup(stringId);
}
