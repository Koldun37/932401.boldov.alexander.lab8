const sqlite3 = require("sqlite3").verbose();
const path = require("path");

const DB_PATH = path.join(__dirname, "events.db");
const db = new sqlite3.Database(DB_PATH);

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ id: this.lastID, changes: this.changes });
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

function toLocalDateTimeStr(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toLocalDateStr(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

async function initDb() {
  await run(`
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      date_time TEXT NOT NULL,
      location TEXT NOT NULL,
      reminder_minutes INTEGER NOT NULL CHECK(reminder_minutes > 0)
    )
  `);

  // Если база пустая — добавим 3 тестовых будущих события для красивого первого запуска
  const countRow = await get(`SELECT COUNT(*) AS cnt FROM events`);
  if (countRow.cnt === 0) {
    const now = Date.now();
    const samples = [
      {
        title: "Защита лабораторной №8",
        date_time: toLocalDateTimeStr(new Date(now + 45 * 60 * 1000)), // через 45 мин (индикатор "Скоро")
        location: "Аудитория 304 / Zoom",
        reminder_minutes: 30
      },
      {
        title: "Созвон по командному проекту",
        date_time: toLocalDateTimeStr(new Date(now + 3 * 60 * 60 * 1000)), // через 3 часа
        location: "Discord — Voice #2",
        reminder_minutes: 15
      },
      {
        title: "Сессия D&D с группой",
        date_time: toLocalDateTimeStr(new Date(now + 3 * 24 * 60 * 60 * 1000)), // через 3 дня (попадёт в "Неделю")
        location: "Онлайн / Foundry VTT",
        reminder_minutes: 60
      }
    ];

    for (const item of samples) {
      await createEvent(item);
    }
  }
}

async function getEvents({ range, from, to, date, search } = {}) {
  const conditions = [];
  const params = [];

  if (from || to) {
    if (from) {
      conditions.push("substr(date_time, 1, 10) >= ?");
      params.push(from);
    }
    if (to) {
      conditions.push("substr(date_time, 1, 10) <= ?");
      params.push(to);
    }
  } else if (date) {
    conditions.push("substr(date_time, 1, 10) = ?");
    params.push(date);
  } else if (range === "today") {
    conditions.push("substr(date_time, 1, 10) = ?");
    params.push(toLocalDateStr(new Date()));
  } else if (range === "week") {
    const start = new Date();
    const end = new Date();
    end.setDate(end.getDate() + 7);
    conditions.push("substr(date_time, 1, 10) >= ? AND substr(date_time, 1, 10) <= ?");
    params.push(toLocalDateStr(start), toLocalDateStr(end));
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  let rows = await all(`SELECT * FROM events ${whereClause} ORDER BY date_time ASC`, params);

  // Фильтруем текст в JS, т.к. SQLite LOWER()/LIKE не работают с регистром кириллицы
  if (search && search.trim()) {
    const query = search.trim().toLowerCase();
    rows = rows.filter(
      (ev) =>
        ev.title.toLowerCase().includes(query) ||
        ev.location.toLowerCase().includes(query)
    );
  }

  return rows;
}

async function getEventById(id) {
  return get(`SELECT * FROM events WHERE id = ?`, [id]);
}

async function createEvent({ title, date_time, location, reminder_minutes }) {
  const result = await run(
    `INSERT INTO events (title, date_time, location, reminder_minutes) VALUES (?, ?, ?, ?)`,
    [title, date_time, location, reminder_minutes]
  );
  return getEventById(result.id);
}

async function updateEvent(id, { title, date_time, location, reminder_minutes }) {
  const result = await run(
    `UPDATE events SET title = ?, date_time = ?, location = ?, reminder_minutes = ? WHERE id = ?`,
    [title, date_time, location, reminder_minutes, id]
  );
  if (result.changes === 0) return null;
  return getEventById(id);
}

async function deleteEvent(id) {
  const result = await run(`DELETE FROM events WHERE id = ?`, [id]);
  return result.changes > 0;
}

module.exports = {
  initDb,
  getEvents,
  getEventById,
  createEvent,
  updateEvent,
  deleteEvent
};