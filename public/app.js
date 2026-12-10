const state = {
  view: "list",            // "list" | "day"
  range: "all",            // "all" | "today" | "week"
  dateFrom: "",
  dateTo: "",        // YYYY-MM-DD (фильтр)
  dayViewDate: toLocalDateStr(new Date()),
  search: "",
  events: [],
  firedReminders: new Set()
};

// Элементы DOM
const el = {
  eventsList: document.getElementById("events-list"),
  dayTimeline: document.getElementById("day-timeline"),
  dayViewTitle: document.getElementById("day-view-title"),
  listView: document.getElementById("list-view"),
  dayView: document.getElementById("day-view"),
  tabList: document.getElementById("tab-list"),
  tabDay: document.getElementById("tab-day"),
  rangePills: document.getElementById("range-pills"),
  dateFrom: document.getElementById("date-from"),
  dateTo: document.getElementById("date-to"),  clearDateBtn: document.getElementById("clear-date-btn"),
  searchInput: document.getElementById("search-input"),
  prevDayBtn: document.getElementById("prev-day-btn"),
  nextDayBtn: document.getElementById("next-day-btn"),
  statTotal: document.getElementById("stat-total"),
  statToday: document.getElementById("stat-today"),
  statSoon: document.getElementById("stat-soon"),
  modal: document.getElementById("event-modal"),
  modalTitle: document.getElementById("modal-title"),
  form: document.getElementById("event-form"),
  formError: document.getElementById("form-error"),
  inputId: document.getElementById("event-id"),
  inputTitle: document.getElementById("event-title"),
  inputDatetime: document.getElementById("event-datetime"),
  inputLocation: document.getElementById("event-location"),
  inputReminder: document.getElementById("event-reminder"),
  openCreateBtn: document.getElementById("open-create-btn"),
  closeModalBtn: document.getElementById("close-modal-btn"),
  cancelModalBtn: document.getElementById("cancel-modal-btn"),
  emulateReminderBtn: document.getElementById("emulate-reminder-btn"),
  themeToggleBtn: document.getElementById("theme-toggle-btn"),
  toastContainer: document.getElementById("toast-container")
};

// --- Утилиты дат и безопасности ---
function toLocalDateStr(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function toLocalDateTimeStr(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${toLocalDateStr(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function getMinutesUntil(dateTimeStr) {
  return Math.round((new Date(dateTimeStr).getTime() - Date.now()) / 60000);
}

// Событие считается «скоро», если до него <= 120 мин (или наступило окно напоминания) и оно ещё не прошло
function isEventSoon(ev) {
  const mins = getMinutesUntil(ev.date_time);
  const threshold = Math.max(120, Number(ev.reminder_minutes) || 0);
  return mins > 0 && mins <= threshold;
}

function formatReadableDateTime(dateTimeStr) {
  const d = new Date(dateTimeStr);
  return d.toLocaleString("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatCountdown(mins) {
  if (mins <= 0) return "Уже началось";
  if (mins < 60) return `Через ${mins} мин`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `Через ${h} ч ${m} мин` : `Через ${h} ч`;
}

// --- API-запросы ---
async function fetchEvents() {
  const params = new URLSearchParams();
    if (state.view === "day") {
        params.set("date", state.dayViewDate);
    } else if (state.dateFrom || state.dateTo) {
    if (state.dateFrom) params.set("from", state.dateFrom);
    if (state.dateTo) params.set("to", state.dateTo);
    } else if (state.range !== "all") {
    params.set("range", state.range);
    }

if (state.search.trim()) {
  params.set("search", state.search.trim());
}

  const res = await fetch(`/api/events?${params.toString()}`);
  const data = await res.json();
  state.events = data.events || [];
  render();
  checkReminders();
}

// --- Рендер интерфейса ---
function renderStats() {
  const todayStr = toLocalDateStr(new Date());
  el.statTotal.textContent = state.events.length;
  el.statToday.textContent = state.events.filter((ev) => ev.date_time.startsWith(todayStr)).length;
  el.statSoon.textContent = state.events.filter(isEventSoon).length;
}

function renderListView() {
  if (state.events.length === 0) {
    el.eventsList.innerHTML = `
      <div class="empty-state">
        <h3>Событий не найдено</h3>
        <p>Попробуйте изменить фильтр или нажмите «+ Новое событие».</p>
      </div>
    `;
    return;
  }

  el.eventsList.innerHTML = state.events
    .map((ev) => {
      const soon = isEventSoon(ev);
      const mins = getMinutesUntil(ev.date_time);
      const badgeHtml = soon
        ? `<span class="badge-soon"><span class="pulse-dot"></span>Скоро · ${formatCountdown(mins)}</span>`
        : "";

      return `
        <article class="event-card ${soon ? "is-soon" : ""}">
          <div>
            <div class="event-card-top">
              <h3 class="event-title">${escapeHtml(ev.title)}</h3>
              ${badgeHtml}
            </div>
            <ul class="event-meta">
              <li><span aria-hidden="true">📅</span> ${formatReadableDateTime(ev.date_time)}</li>
              <li><span aria-hidden="true">📍</span> ${escapeHtml(ev.location)}</li>
              <li><span aria-hidden="true">⏰</span> Напомнить за ${ev.reminder_minutes} мин</li>
            </ul>
          </div>
          <div class="event-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-action="remind" data-id="${ev.id}" title="Эмулировать напоминание">🔔</button>
            <button type="button" class="btn btn-ghost btn-sm" data-action="edit" data-id="${ev.id}">Изменить</button>
            <button type="button" class="btn btn-danger btn-sm" data-action="delete" data-id="${ev.id}">Удалить</button>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderDayView() {
  const d = new Date(`${state.dayViewDate}T12:00:00`);
  el.dayViewTitle.textContent = d.toLocaleDateString("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long"
  });

  // Группируем события по часу (00..23)
  const byHour = new Map();
  for (const ev of state.events) {
    const hour = Number(ev.date_time.slice(11, 13));
    if (!byHour.has(hour)) byHour.set(hour, []);
    byHour.get(hour).push(ev);
  }

  // Показываем рабочее окно 08:00–23:00 + любые ночные часы, если там есть события
  const hours = [];
  for (let h = 0; h < 24; h++) {
    if ((h >= 8 && h <= 23) || byHour.has(h)) {
      hours.push(h);
    }
  }

  el.dayTimeline.innerHTML = hours
    .map((h) => {
      const label = `${String(h).padStart(2, "0")}:00`;
      const items = (byHour.get(h) || [])
        .map((ev) => {
          const soon = isEventSoon(ev);
          const time = ev.date_time.slice(11, 16);
          return `
            <div class="timeline-item ${soon ? "is-soon" : ""}" data-action="edit" data-id="${ev.id}" role="button" tabindex="0">
              <div>
                <strong>${time} — ${escapeHtml(ev.title)}</strong>
                <div style="font-size:0.84rem;color:var(--text-muted)">📍 ${escapeHtml(ev.location)} · ⏰ за ${ev.reminder_minutes} мин</div>
              </div>
              ${soon ? `<span class="badge-soon"><span class="pulse-dot"></span>Скоро</span>` : ""}
            </div>
          `;
        })
        .join("");

      return `
        <div class="hour-row">
          <div class="hour-label">${label}</div>
          <div class="hour-slot">${items}</div>
        </div>
      `;
    })
    .join("");
}

function render() {
  renderStats();

  const isDay = state.view === "day";
  el.listView.hidden = isDay;
  el.dayView.hidden = !isDay;
  el.rangePills.style.display = isDay ? "none" : "flex";

  el.tabList.classList.toggle("active", !isDay);
  el.tabList.setAttribute("aria-selected", String(!isDay));
  el.tabDay.classList.toggle("active", isDay);
  el.tabDay.setAttribute("aria-selected", String(isDay));

  if (isDay) {
    renderDayView();
  } else {
    renderListView();
  }
}

// --- Эмуляция напоминаний ---
function showToast(title, message) {
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.innerHTML = `
    <div>
      <p class="toast-title">${escapeHtml(title)}</p>
      <p class="toast-body">${escapeHtml(message)}</p>
    </div>
    <button type="button" class="btn btn-icon btn-sm" aria-label="Скрыть">✕</button>
  `;

  toast.querySelector("button").addEventListener("click", () => toast.remove());
  el.toastContainer.appendChild(toast);

  setTimeout(() => toast.remove(), 7000);
}

function triggerReminderToast(ev, isManual = false) {
  const mins = getMinutesUntil(ev.date_time);
  const prefix = isManual ? "🔔 Напоминание (эмуляция)" : "🔔 Скоро событие!";
  const timeInfo = mins > 0 ? formatCountdown(mins) : "Уже началось";
  showToast(
    prefix,
    `${ev.title} (${timeInfo}) · 📍 ${ev.location}`
  );
}

function checkReminders() {
  for (const ev of state.events) {
    const mins = getMinutesUntil(ev.date_time);
    const key = `${ev.id}:${ev.date_time}`;
    if (mins > 0 && mins <= ev.reminder_minutes && !state.firedReminders.has(key)) {
      state.firedReminders.add(key);
      triggerReminderToast(ev, false);
    }
  }
}

// --- Модальное окно (CRUD) ---
function openModal(eventToEdit = null) {
  el.formError.hidden = true;
  el.form.reset();

  // Минимальная допустимая дата: сейчас + 1 минута
  const minDate = new Date(Date.now() + 60 * 1000);
  el.inputDatetime.min = toLocalDateTimeStr(minDate);

  if (eventToEdit) {
    el.modalTitle.textContent = "Редактировать событие";
    el.inputId.value = eventToEdit.id;
    el.inputTitle.value = eventToEdit.title;
    el.inputDatetime.value = eventToEdit.date_time;
    el.inputLocation.value = eventToEdit.location;
    el.inputReminder.value = eventToEdit.reminder_minutes;
  } else {
    el.modalTitle.textContent = "Новое событие";
    el.inputId.value = "";
    const defaultDate = new Date(Date.now() + 60 * 60 * 1000); // +1 час по умолчанию
    el.inputDatetime.value = toLocalDateTimeStr(defaultDate);
    el.inputReminder.value = 15;
  }

  el.modal.hidden = false;
  el.inputTitle.focus();
}

function closeModal() {
  el.modal.hidden = true;
}

function showFormError(msg) {
  el.formError.textContent = msg;
  el.formError.hidden = false;
}

async function handleFormSubmit(e) {
  e.preventDefault();
  el.formError.hidden = true;

  const id = el.inputId.value;
  const payload = {
    title: el.inputTitle.value.trim(),
    date_time: el.inputDatetime.value,
    location: el.inputLocation.value.trim(),
    reminder_minutes: Number(el.inputReminder.value)
  };

  // Клиентская проверка перед отправкой
  if (!payload.title || !payload.location || !payload.date_time) {
    return showFormError("Заполните все обязательные поля.");
  }
  if (new Date(payload.date_time).getTime() <= Date.now()) {
    return showFormError("Дата и время события не могут быть в прошлом.");
  }
  if (!Number.isInteger(payload.reminder_minutes) || payload.reminder_minutes <= 0) {
    return showFormError("Напоминание должно быть целым числом больше 0.");
  }

  const url = id ? `/api/events/${id}` : "/api/events";
  const method = id ? "PUT" : "POST";

  try {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await res.json();

    if (!res.ok) {
      return showFormError(data.error || "Не удалось сохранить событие");
    }

    closeModal();
    await fetchEvents();
    showToast("Готово", id ? "Событие обновлено" : "Событие добавлено в календарь");
  } catch {
    showFormError("Ошибка соединения с сервером");
  }
}

async function handleDelete(id) {
  if (!confirm("Удалить это событие?")) return;
  const res = await fetch(`/api/events/${id}`, { method: "DELETE" });
  if (res.ok) {
    await fetchEvents();
    showToast("Удалено", "Событие удалено из календаря");
  }
}

// --- Обработчики событий UI ---
el.tabList.addEventListener("click", () => {
  state.view = "list";
  fetchEvents();
});

el.tabDay.addEventListener("click", () => {
  state.view = "day";
  if (state.dateFrom) state.dayViewDate = state.dateFrom;
  fetchEvents();
});

function resetCustomRangeInputs() {
  state.dateFrom = "";
  state.dateTo = "";
  el.dateFrom.value = "";
  el.dateTo.value = "";
  el.dateFrom.max = "";
  el.dateTo.min = "";
  el.clearDateBtn.hidden = true;
}

function syncActiveRangePill() {
  const hasCustomRange = Boolean(state.dateFrom || state.dateTo);
  el.rangePills.querySelectorAll(".pill").forEach((p) => {
    p.classList.toggle("active", !hasCustomRange && p.dataset.range === state.range);
  });
}

el.rangePills.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-range]");
  if (!btn) return;
  state.range = btn.dataset.range;
  resetCustomRangeInputs();
  syncActiveRangePill();
  fetchEvents();
});

function handleDateRangeChange() {
  state.dateFrom = el.dateFrom.value;
  state.dateTo = el.dateTo.value;

  // Не даём выбрать дату "по" раньше даты "с"
  el.dateTo.min = state.dateFrom || "";
  el.dateFrom.max = state.dateTo || "";

  el.clearDateBtn.hidden = !(state.dateFrom || state.dateTo);
  if (state.dateFrom) {
    state.dayViewDate = state.dateFrom;
  }
  syncActiveRangePill();
  fetchEvents();
}

el.dateFrom.addEventListener("change", handleDateRangeChange);
el.dateTo.addEventListener("change", handleDateRangeChange);

el.clearDateBtn.addEventListener("click", () => {
  resetCustomRangeInputs();
  syncActiveRangePill();
  fetchEvents();
});

let searchTimer;
el.searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.search = el.searchInput.value;
    fetchEvents();
  }, 200);
});

function shiftDay(delta) {
  const d = new Date(`${state.dayViewDate}T12:00:00`);
  d.setDate(d.getDate() + delta);
  state.dayViewDate = toLocalDateStr(d);
  fetchEvents();
}

el.prevDayBtn.addEventListener("click", () => shiftDay(-1));
el.nextDayBtn.addEventListener("click", () => shiftDay(1));

// Делегирование кликов по карточкам и таймлайну
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const id = Number(btn.dataset.id);
  const ev = state.events.find((item) => item.id === id);
  if (!ev) return;

  if (btn.dataset.action === "edit") openModal(ev);
  if (btn.dataset.action === "delete") handleDelete(id);
  if (btn.dataset.action === "remind") triggerReminderToast(ev, true);
});

el.openCreateBtn.addEventListener("click", () => openModal(null));
el.closeModalBtn.addEventListener("click", closeModal);
el.cancelModalBtn.addEventListener("click", closeModal);
el.form.addEventListener("submit", handleFormSubmit);

el.modal.addEventListener("click", (e) => {
  if (e.target === el.modal) closeModal();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !el.modal.hidden) closeModal();
});

// Ручная эмуляция напоминания для ближайшего события
el.emulateReminderBtn.addEventListener("click", () => {
  const upcoming = state.events.find((ev) => getMinutesUntil(ev.date_time) > 0) || state.events[0];
  if (!upcoming) {
    return showToast("Нет событий", "Добавьте хотя бы одно событие для проверки напоминания.");
  }
  triggerReminderToast(upcoming, true);
});

// Тема (сохраняется в localStorage)
function applyTheme(theme) {
  const isLight = theme === "light";
  document.body.classList.toggle("light-theme", isLight);
  el.themeToggleBtn.textContent = isLight ? "☀️" : "🌙";
}

applyTheme(localStorage.getItem("eventpulse_theme") || "dark");

el.themeToggleBtn.addEventListener("click", () => {
  const next = document.body.classList.contains("light-theme") ? "dark" : "light";
  applyTheme(next);
  localStorage.setItem("eventpulse_theme", next);
});

// Запуск + периодическая проверка напоминаний каждые 15 секунд
fetchEvents();
setInterval(() => {
  checkReminders();
  if (state.events.length) render();
}, 15000);