const express = require("express");
const path = require("path");
const {
  initDb,
  getEvents,
  getEventById,
  createEvent,
  updateEvent,
  deleteEvent
} = require("./db");

const app = express();
const PORT = process.env.PORT || 3002;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const DATE_TIME_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function validateEventBody(body) {
  const { title, date_time, location, reminder_minutes } = body || {};

  if (!title || typeof title !== "string" || !title.trim()) {
    return { error: "Укажите название события (title)" };
  }

  if (!location || typeof location !== "string" || !location.trim()) {
    return { error: "Укажите место проведения (location)" };
  }

  if (!date_time || typeof date_time !== "string" || !DATE_TIME_REGEX.test(date_time)) {
    return { error: "Некорректный формат даты и времени (ожидается YYYY-MM-DDTHH:MM)" };
  }

  const parsedDate = new Date(date_time);
  if (Number.isNaN(parsedDate.getTime())) {
    return { error: "Указана несуществующая дата" };
  }

  // Валидация варианта 18: дата не может быть в прошлом
  if (parsedDate.getTime() <= Date.now()) {
    return { error: "Дата и время события не могут быть в прошлом" };
  }

  // Валидация варианта 18: reminder_minutes > 0
  const reminder = Number(reminder_minutes);
  if (
    reminder_minutes === undefined ||
    reminder_minutes === null ||
    reminder_minutes === "" ||
    !Number.isInteger(reminder) ||
    reminder <= 0
  ) {
    return { error: "Время напоминания (reminder_minutes) должно быть целым числом больше 0" };
  }

  return {
    data: {
      title: title.trim(),
      date_time,
      location: location.trim(),
      reminder_minutes: reminder
    }
  };
}

// GET /api/events?range=today|week&from=YYYY-MM-DD&to=YYYY-MM-DD&date=YYYY-MM-DD&search=...
app.get("/api/events", async (req, res) => {
  try {
    const { range, from, to, date, search } = req.query;

    if (range && !["all", "today", "week"].includes(range)) {
      return res.status(400).json({ error: "Параметр range должен быть all, today или week" });
    }

    if (date && !DATE_REGEX.test(date)) {
      return res.status(400).json({ error: "Параметр date должен быть в формате YYYY-MM-DD" });
    }

    if ((from && !DATE_REGEX.test(from)) || (to && !DATE_REGEX.test(to))) {
      return res.status(400).json({ error: "Параметры from и to должны быть в формате YYYY-MM-DD" });
    }

    if (from && to && from > to) {
      return res.status(400).json({ error: "Начальная дата (from) не может быть позже конечной (to)" });
    }

    const events = await getEvents({
      range: range === "all" ? undefined : range,
      from,
      to,
      date,
      search
    });

    res.json({ count: events.length, events });
  } catch (err) {
    res.status(500).json({ error: "Ошибка получения событий", details: err.message });
  }
});

// GET /api/events/:id
app.get("/api/events/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Некорректный id" });
    }

    const event = await getEventById(id);
    if (!event) {
      return res.status(404).json({ error: `Событие с id=${id} не найдено` });
    }

    res.json(event);
  } catch (err) {
    res.status(500).json({ error: "Ошибка сервера", details: err.message });
  }
});

// POST /api/events
app.post("/api/events", async (req, res) => {
  try {
    const { data, error } = validateEventBody(req.body);
    if (error) return res.status(400).json({ error });

    const created = await createEvent(data);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: "Ошибка при создании события", details: err.message });
  }
});

// PUT /api/events/:id
app.put("/api/events/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Некорректный id" });
    }

    const { data, error } = validateEventBody(req.body);
    if (error) return res.status(400).json({ error });

    const updated = await updateEvent(id, data);
    if (!updated) {
      return res.status(404).json({ error: `Событие с id=${id} не найдено` });
    }

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: "Ошибка при обновлении события", details: err.message });
  }
});

// DELETE /api/events/:id
app.delete("/api/events/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Некорректный id" });
    }

    const deleted = await deleteEvent(id);
    if (!deleted) {
      return res.status(404).json({ error: `Событие с id=${id} не найдено` });
    }

    res.json({ message: "Событие удалено", id });
  } catch (err) {
    res.status(500).json({ error: "Ошибка при удалении события", details: err.message });
  }
});

initDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`EventPulse запущен: http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Ошибка запуска БД:", err);
    process.exit(1);
  });