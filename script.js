 
"use strict";

// =====================================
// SMARTSTUDY 2.0 - FULL STACK JAVASCRIPT
// =====================================

const API_URL = "https://smartstudy-backend-nidhi.onrender.com/api";

const STORAGE_KEYS = {
    tasks: "smartStudyTasks",
    subjects: "smartStudySubjects",
    timetable: "smartStudyTimetable",
    sessions: "smartStudyCompletedSessions",
    minutes: "smartStudyMinutes",
    dailyGoal: "smartStudyDailyGoal",
    dailyRecords: "smartStudyDailyRecords"
};

async function apiRequest(endpoint, method = "GET", data = null) {
    const options = {
        method,
        headers: { "Content-Type": "application/json" }
    };

    if (data !== null) {
        options.body = JSON.stringify(data);
    }

    const response = await fetch(API_URL + endpoint, options);
    const result = await response.json();

    if (!response.ok) {
        throw new Error(result.error || "Something went wrong.");
    }

    return result;
}

function readStorage(key, fallback) {
    try {
        const value = localStorage.getItem(key);
        return value === null ? fallback : JSON.parse(value);
    } catch {
        return fallback;
    }
}

function writeStorage(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
        console.error(error);
        showToast("Could not save browser data.", "error");
    }
}

function showToast(message, type = "success") {
    const container = document.getElementById("toastContainer");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = "toast " + type;
    toast.textContent = message;
    container.appendChild(toast);

    window.setTimeout(() => toast.remove(), 3000);
}

function getTodayDate() {
    const today = new Date();
    return today.getFullYear() + "-" +
        String(today.getMonth() + 1).padStart(2, "0") + "-" +
        String(today.getDate()).padStart(2, "0");
}

function getYesterdayDate() {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);

    return yesterday.getFullYear() + "-" +
        String(yesterday.getMonth() + 1).padStart(2, "0") + "-" +
        String(yesterday.getDate()).padStart(2, "0");
}

function isValidDateString(value) {
    if (!value) return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(year, month - 1, day);

    return date.getFullYear() === year &&
        date.getMonth() === month - 1 &&
        date.getDate() === day;
}

function formatDate(value) {
    if (!isValidDateString(value) || !value) return "";

    return new Date(value + "T00:00:00").toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

// =====================================
// 1. TASK MANAGEMENT
// =====================================

let tasks = [];
let currentTaskFilter = "all";
let editingTaskIndex = null;

function saveTasks() {
    writeStorage(STORAGE_KEYS.tasks, tasks);
}

function updateTaskCount() {
    const completed = tasks.filter(task => task.completed).length;
    document.getElementById("completedTaskCount").textContent = completed;
}

function updateFilterButtons() {
    document.querySelectorAll(".filter-btn").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.filter === currentTaskFilter
        );
    });
}

function displayTasks() {
    const taskList = document.getElementById("taskList");
    const search = document.getElementById("taskSearch").value.trim().toLowerCase();
    const sort = document.getElementById("taskSort").value;

    taskList.innerHTML = "";

    let filteredTasks = tasks
        .map((task, index) => ({ task, index }))
        .filter(({ task }) => {
            const matchesSearch = task.name.toLowerCase().includes(search);

            const matchesFilter =
                currentTaskFilter === "all" ||
                (currentTaskFilter === "pending" && !task.completed) ||
                (currentTaskFilter === "completed" && task.completed);

            return matchesSearch && matchesFilter;
        });

    const priorityOrder = { High: 1, Medium: 2, Low: 3 };

    if (sort === "priority") {
        filteredTasks.sort((a, b) =>
            priorityOrder[a.task.priority] - priorityOrder[b.task.priority]
        );
    } else if (sort === "date") {
        filteredTasks.sort((a, b) => {
            if (!a.task.dueDate) return 1;
            if (!b.task.dueDate) return -1;
            return a.task.dueDate.localeCompare(b.task.dueDate);
        });
    } else if (sort === "alphabetical") {
        filteredTasks.sort((a, b) =>
            a.task.name.localeCompare(b.task.name)
        );
    }

    if (filteredTasks.length === 0) {
        const message = document.createElement("p");
        message.className = "empty-message";
        message.textContent = search
            ? "No tasks match your search."
            : "No tasks to display. Add one above to get started.";

        taskList.appendChild(message);
    }

    filteredTasks.forEach(({ task, index }) => {
        const card = document.createElement("div");

        card.className = "task-card advanced-task-card" +
            (task.completed ? " completed-task" : "");

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = task.completed;
        checkbox.setAttribute("aria-label", "Mark " + task.name + " as completed");

        checkbox.addEventListener("change", async () => {
            const previousValue = task.completed;
            task.completed = checkbox.checked;

            saveTasks();
            displayTasks();

            try {
                await apiRequest("/tasks/" + task.id, "PATCH", {
                    completed: task.completed ? 1 : 0
                });

                showToast(task.completed
                    ? "Task completed!"
                    : "Task marked as pending."
                );
            } catch (error) {
                task.completed = previousValue;
                saveTasks();
                displayTasks();
                showToast(error.message, "error");
            }
        });

        const details = document.createElement("div");
        details.className = "task-details";

        const name = document.createElement("span");
        name.className = "task-name";
        name.textContent = task.name;

        const metadata = document.createElement("div");
        metadata.className = "task-metadata";

        const priority = document.createElement("span");
        priority.className = "task-priority priority-" + task.priority.toLowerCase();
        priority.textContent = task.priority + " Priority";

        metadata.appendChild(priority);

        if (task.dueDate) {
            const dueDate = document.createElement("span");
            dueDate.className = "task-due-date";

            const today = getTodayDate();

            if (!task.completed && task.dueDate < today) {
                dueDate.textContent = "Overdue · " + formatDate(task.dueDate);
                dueDate.classList.add("overdue");
            } else if (!task.completed && task.dueDate === today) {
                dueDate.textContent = "Due today · " + formatDate(task.dueDate);
                dueDate.classList.add("due-today");
            } else {
                dueDate.textContent = "Due: " + formatDate(task.dueDate);
            }

            metadata.appendChild(dueDate);
        }

        details.append(name, metadata);

        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.textContent = "Edit";
        editButton.className = "edit-btn";
        editButton.addEventListener("click", () => openTaskModal(index));

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.textContent = "✕";
        deleteButton.className = "delete-btn";
        deleteButton.setAttribute("aria-label", "Delete " + task.name);

        deleteButton.addEventListener("click", async () => {
            if (!window.confirm('Delete "' + task.name + '"?')) return;

            try {
                await apiRequest("/tasks/" + task.id, "DELETE");

                tasks.splice(index, 1);
                saveTasks();
                displayTasks();
                showToast("Task deleted.");
            } catch (error) {
                showToast(error.message, "error");
            }
        });

        card.append(checkbox, details, editButton, deleteButton);
        taskList.appendChild(card);
    });

    updateTaskCount();
    updateAnalytics();
}

async function addTask() {
    const input = document.getElementById("taskInput");
    const priorityInput = document.getElementById("taskPriority");
    const dueDateInput = document.getElementById("taskDueDate");

    const taskName = input.value.trim();
    const dueDate = dueDateInput.value;

    if (!taskName) {
        showToast("Please enter a task name first.", "error");
        input.focus();
        return;
    }

    if (tasks.some(task => task.name.toLowerCase() === taskName.toLowerCase())) {
        showToast("That task already exists.", "error");
        return;
    }

    if (!isValidDateString(dueDate)) {
        showToast("Please choose a valid due date.", "error");
        return;
    }

    try {
        const result = await apiRequest("/tasks", "POST", {
            title: taskName,
            priority: priorityInput.value,
            due_date: dueDate
        });

        tasks.push({
            id: result.id,
            name: taskName,
            completed: false,
            priority: priorityInput.value,
            dueDate
        });

        saveTasks();

        input.value = "";
        dueDateInput.value = "";
        priorityInput.value = "Medium";

        currentTaskFilter = "all";
        updateFilterButtons();
        displayTasks();

        showToast("Task saved to database!");
        input.focus();
    } catch (error) {
        showToast(error.message, "error");
    }
}

function openTaskModal(index) {
    if (!tasks[index]) return;

    editingTaskIndex = index;

    document.getElementById("editTaskName").value = tasks[index].name;
    document.getElementById("editTaskPriority").value = tasks[index].priority;
    document.getElementById("editTaskDueDate").value = tasks[index].dueDate || "";

    const modal = document.getElementById("taskModal");
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");

    document.getElementById("editTaskName").focus();
}

function closeTaskModal() {
    const modal = document.getElementById("taskModal");

    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");

    editingTaskIndex = null;
}

async function saveTaskEdit(event) {
    event.preventDefault();

    if (editingTaskIndex === null || !tasks[editingTaskIndex]) return;

    const task = tasks[editingTaskIndex];

    const nameInput = document.getElementById("editTaskName");
    const priorityInput = document.getElementById("editTaskPriority");
    const dateInput = document.getElementById("editTaskDueDate");

    const name = nameInput.value.trim();
    const dueDate = dateInput.value;

    if (!name) {
        showToast("Task name cannot be empty.", "error");
        nameInput.focus();
        return;
    }

    if (tasks.some((item, index) =>
        index !== editingTaskIndex &&
        item.name.toLowerCase() === name.toLowerCase()
    )) {
        showToast("Another task already has that name.", "error");
        return;
    }

    if (!isValidDateString(dueDate)) {
        showToast("Please choose a valid due date.", "error");
        return;
    }

    try {
        await apiRequest("/tasks/" + task.id, "PATCH", {
            title: name,
            priority: priorityInput.value,
            due_date: dueDate
        });

        task.name = name;
        task.priority = priorityInput.value;
        task.dueDate = dueDate;

        saveTasks();
        closeTaskModal();
        displayTasks();

        showToast("Task updated in database!");
    } catch (error) {
        showToast(error.message, "error");
    }
}

function filterTasks(filter) {
    currentTaskFilter = filter;
    updateFilterButtons();
    displayTasks();
}

// =====================================
// 2. SUBJECT MANAGEMENT
// =====================================

let subjects = [];

function saveSubjects() {
    writeStorage(STORAGE_KEYS.subjects, subjects);
}

function displaySubjects() {
    const subjectList = document.getElementById("subjectList");
    subjectList.innerHTML = "";

    if (subjects.length === 0) {
        const empty = document.createElement("p");
        empty.className = "empty-message";
        empty.textContent = "No subjects added yet. Add your first subject above!";
        subjectList.appendChild(empty);
    }

    subjects.forEach((subject, index) => {
        const card = document.createElement("div");
        card.className = "subject-card";

        const title = document.createElement("h3");
        title.textContent = subject.name;

        const progressText = document.createElement("span");
        progressText.textContent = subject.progress + "% completed";

        const bar = document.createElement("div");
        bar.className = "subject-progress-bar";

        const fill = document.createElement("div");
        fill.className = "subject-progress-fill";
        fill.style.width = subject.progress + "%";

        bar.appendChild(fill);

        const progressButton = document.createElement("button");
        progressButton.type = "button";
        progressButton.textContent = "Update Progress";

        progressButton.addEventListener("click", () => {
            const value = window.prompt(
                "Enter progress for " + subject.name + " (0–100):",
                subject.progress
            );

            if (value === null) return;

            if (
                value.trim() === "" ||
                !Number.isFinite(Number(value)) ||
                Number(value) < 0 ||
                Number(value) > 100
            ) {
                showToast("Enter a number between 0 and 100.", "error");
                return;
            }

            subjects[index].progress = Math.round(Number(value));

            saveSubjects();
            displaySubjects();
            updateAnalytics();

            showToast("Subject progress updated!");
        });

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "delete-btn";
        deleteButton.textContent = "Remove";

        deleteButton.addEventListener("click", async () => {
            if (!window.confirm('Remove "' + subject.name + '"?')) return;

            try {
                await apiRequest("/subjects/" + subject.id, "DELETE");

                subjects.splice(index, 1);
                saveSubjects();
                displaySubjects();
                updateAnalytics();

                showToast("Subject removed from database.");
            } catch (error) {
                showToast(error.message, "error");
            }
        });

        card.append(title, progressText, bar, progressButton, deleteButton);
        subjectList.appendChild(card);
    });

    document.getElementById("totalSubjects").textContent = subjects.length;
}

async function addSubject() {
    const input = document.getElementById("subjectInput");
    const name = input.value.trim();

    if (!name) {
        showToast("Please enter a subject name.", "error");
        input.focus();
        return;
    }

    if (subjects.some(subject =>
        subject.name.toLowerCase() === name.toLowerCase()
    )) {
        showToast("That subject is already on your list.", "error");
        return;
    }

    try {
        const result = await apiRequest("/subjects", "POST", { name });

        subjects.push({
            id: result.id,
            name,
            progress: 0
        });

        saveSubjects();
        input.value = "";

        displaySubjects();
        updateAnalytics();

        showToast("Subject saved to database!");
        input.focus();
    } catch (error) {
        showToast(error.message, "error");
    }
}

// =====================================
// 3. TIMETABLE MANAGEMENT
// =====================================

let sessions = readStorage(STORAGE_KEYS.timetable, []);

if (!Array.isArray(sessions)) sessions = [];

sessions = sessions.filter(session =>
    session &&
    typeof session.subject === "string" &&
    typeof session.day === "string" &&
    typeof session.time === "string"
);

const daysOfWeek = [
    "Monday", "Tuesday", "Wednesday", "Thursday",
    "Friday", "Saturday", "Sunday"
];

function saveSessions() {
    writeStorage(STORAGE_KEYS.timetable, sessions);
}

function displaySessions() {
    const list = document.getElementById("timetableList");
    list.innerHTML = "";

    if (sessions.length === 0) {
        const empty = document.createElement("p");
        empty.className = "empty-message";
        empty.textContent = "Your timetable is empty. Add a study session to plan your week.";
        list.appendChild(empty);
        return;
    }

    const sortedSessions = [...sessions].sort((a, b) => {
        const difference = daysOfWeek.indexOf(a.day) - daysOfWeek.indexOf(b.day);
        return difference !== 0 ? difference : a.time.localeCompare(b.time);
    });

    daysOfWeek.forEach(day => {
        const daySessions = sortedSessions.filter(session => session.day === day);

        if (daySessions.length === 0) return;

        const dayContainer = document.createElement("div");
        dayContainer.className = "timetable-day";

        const heading = document.createElement("h3");
        heading.textContent = day;

        dayContainer.appendChild(heading);

        daySessions.forEach(session => {
            const originalIndex = sessions.indexOf(session);

            const card = document.createElement("div");
            card.className = "session-card";

            const details = document.createElement("div");
            details.className = "session-details";

            const subject = document.createElement("strong");
            subject.textContent = session.subject;

            const time = document.createElement("span");

            const [hour, minute] = session.time.split(":").map(Number);

            time.textContent = new Date(2000, 0, 1, hour, minute)
                .toLocaleTimeString("en-IN", {
                    hour: "numeric",
                    minute: "2-digit"
                });

            details.append(subject, time);

            const removeButton = document.createElement("button");
            removeButton.type = "button";
            removeButton.className = "delete-btn";
            removeButton.textContent = "Remove";

            removeButton.addEventListener("click", () => {
                if (!window.confirm("Remove this timetable session?")) return;

                sessions.splice(originalIndex, 1);
                saveSessions();
                displaySessions();

                showToast("Session removed.");
            });

            card.append(details, removeButton);
            dayContainer.appendChild(card);
        });

        list.appendChild(dayContainer);
    });
}

function addSession() {
    const subjectInput = document.getElementById("sessionSubject");
    const dayInput = document.getElementById("sessionDay");
    const timeInput = document.getElementById("sessionTime");

    const subject = subjectInput.value.trim();
    const day = dayInput.value;
    const time = timeInput.value;

    if (!subject || !day || !time) {
        showToast("Enter the subject, day and time.", "error");
        return;
    }

    if (!daysOfWeek.includes(day)) {
        showToast("Please choose a valid day.", "error");
        return;
    }

    if (sessions.some(session =>
        session.day === day &&
        session.time === time &&
        session.subject.toLowerCase() === subject.toLowerCase()
    )) {
        showToast("That exact session is already on your timetable.", "error");
        return;
    }

    sessions.push({ subject, day, time });

    saveSessions();
    subjectInput.value = "";
    dayInput.value = "";
    timeInput.value = "";

    displaySessions();
    showToast("Study session added!");
}

// =====================================
// 4. ANALYTICS
// =====================================

function updateAnalytics() {
    const totalTasks = tasks.length;
    const completedTasks = tasks.filter(task => task.completed).length;

    const percentage = totalTasks > 0
        ? Math.round((completedTasks / totalTasks) * 100)
        : 0;

    document.getElementById("overallProgress").textContent = percentage + "%";
    document.getElementById("overallProgressFill").style.width = percentage + "%";

    document.getElementById("taskProgressText").textContent =
        completedTasks + " of " + totalTasks + " tasks completed";

    document.getElementById("analyticsSubjectCount").textContent = subjects.length;

    const analyticsList = document.getElementById("subjectAnalyticsList");
    analyticsList.innerHTML = "";

    if (subjects.length === 0) {
        const message = document.createElement("p");
        message.className = "empty-message";
        message.textContent = "Add subjects to see your progress.";
        analyticsList.appendChild(message);
    } else {
        subjects.forEach(subject => {
            const item = document.createElement("div");
            item.className = "analytics-subject-item";

            const details = document.createElement("div");
            details.className = "analytics-subject-details";

            const name = document.createElement("strong");
            name.textContent = subject.name;

            const percent = document.createElement("span");
            percent.textContent = subject.progress + "%";

            details.append(name, percent);

            const bar = document.createElement("div");
            bar.className = "analytics-subject-bar";

            const fill = document.createElement("div");
            fill.className = "analytics-subject-fill";
            fill.style.width = subject.progress + "%";

            bar.appendChild(fill);
            item.append(details, bar);

            analyticsList.appendChild(item);
        });
    }

    document.querySelector(".progress-fill").style.width = percentage + "%";
    document.querySelector(".progress > span").textContent =
        percentage + "% completed";
}

// =====================================
// 5. POMODORO TIMER
// =====================================

const focusDuration = 25 * 60;
const breakDuration = 5 * 60;

let remainingTime = focusDuration;
let timerInterval = null;
let isBreak = false;

let completedSessions =
    Number(localStorage.getItem(STORAGE_KEYS.sessions)) || 0;

let totalStudyMinutes =
    Number(localStorage.getItem(STORAGE_KEYS.minutes)) || 0;

let dailyGoalHours =
    Number(localStorage.getItem(STORAGE_KEYS.dailyGoal)) || 2;

let dailyRecords = readStorage(STORAGE_KEYS.dailyRecords, {});

if (!dailyRecords || typeof dailyRecords !== "object" || Array.isArray(dailyRecords)) {
    dailyRecords = {};
}

function updateTimerDisplay() {
    const minutes = Math.floor(remainingTime / 60);
    const seconds = remainingTime % 60;

    document.getElementById("timerDisplay").textContent =
        String(minutes).padStart(2, "0") + ":" +
        String(seconds).padStart(2, "0");
}

async function recordStudySession() {
    try {
        await apiRequest("/sessions", "POST", {
            subject: "General Study",
            duration: 25
        });
    } catch (error) {
        showToast("Session could not be saved to database: " + error.message, "error");
    }
}

function startTimer() {
    if (timerInterval !== null) return;

    document.getElementById("timerMode").textContent =
        isBreak ? "BREAK TIME" : "FOCUS SESSION";

    timerInterval = window.setInterval(() => {
        if (remainingTime > 0) {
            remainingTime--;
            updateTimerDisplay();
        } else {
            window.clearInterval(timerInterval);
            timerInterval = null;

            if (!isBreak) {
                completedSessions++;
                totalStudyMinutes += 25;

                const today = getTodayDate();

                dailyRecords[today] = (dailyRecords[today] || 0) + 25;

                localStorage.setItem(STORAGE_KEYS.sessions, String(completedSessions));
                localStorage.setItem(STORAGE_KEYS.minutes, String(totalStudyMinutes));

                writeStorage(STORAGE_KEYS.dailyRecords, dailyRecords);

                document.getElementById("sessionCount").textContent =
                    completedSessions;

                updateStudyHours();
                updateDailyGoal();

                recordStudySession();

                showToast("Focus session complete! Time for a break.");
            } else {
                showToast("Break complete! Ready for another focus session?");
            }

            isBreak = false;
            remainingTime = focusDuration;

            document.getElementById("timerMode").textContent = "FOCUS SESSION";
            updateTimerDisplay();
        }
    }, 1000);
}

function pauseTimer() {
    if (timerInterval !== null) {
        window.clearInterval(timerInterval);
        timerInterval = null;
        showToast("Timer paused.");
    }
}

function resetTimer() {
    window.clearInterval(timerInterval);
    timerInterval = null;

    isBreak = false;
    remainingTime = focusDuration;

    document.getElementById("timerMode").textContent = "FOCUS SESSION";

    updateTimerDisplay();
    showToast("Focus timer reset.");
}

function startBreak() {
    window.clearInterval(timerInterval);
    timerInterval = null;

    isBreak = true;
    remainingTime = breakDuration;

    document.getElementById("timerMode").textContent = "BREAK TIME";

    updateTimerDisplay();
    startTimer();
}

// =====================================
// 6. DAILY GOALS AND STREAK
// =====================================

async function saveDailyGoal() {
    const value = Number(document.getElementById("dailyGoalInput").value);

    if (!Number.isInteger(value) || value < 1 || value > 12) {
        showToast("Please enter a whole number between 1 and 12 hours.", "error");
        document.getElementById("dailyGoalInput").focus();
        return;
    }

    try {
        await apiRequest("/goals", "POST", {
            target_hours: value
        });

        dailyGoalHours = value;

        localStorage.setItem(STORAGE_KEYS.dailyGoal, String(dailyGoalHours));

        updateDailyGoal();
        showToast("Daily goal saved to database!");
    } catch (error) {
        showToast(error.message, "error");
    }
}

function updateDailyGoal() {
    const todayMinutes = Number(dailyRecords[getTodayDate()]) || 0;
    const targetMinutes = dailyGoalHours * 60;

    const percentage = Math.min(
        100,
        Math.round((todayMinutes / targetMinutes) * 100)
    );

    document.getElementById("dailyGoalInput").value = dailyGoalHours;
    document.getElementById("dailyGoalProgress").textContent = percentage + "%";

    document.getElementById("dailyGoalFill").style.width = percentage + "%";

    document.getElementById("dailyGoalTime").textContent =
        todayMinutes + " / " + targetMinutes + " min";

    const message = document.getElementById("goalMessage");

    if (percentage >= 100) {
        message.textContent = "🎉 Daily goal completed! Amazing work!";
    } else if (percentage >= 50) {
        message.textContent = "You're halfway there. Keep going!";
    } else {
        message.textContent = "Every minute counts. Keep building your focus!";
    }

    updateStudyStreak();
}

function updateStudyStreak() {
    const today = getTodayDate();
    const yesterday = getYesterdayDate();
    const target = dailyGoalHours * 60;

    const completedToday = (Number(dailyRecords[today]) || 0) >= target;

    let streak = 0;
    let dateToCheck = completedToday ? today : yesterday;

    while ((Number(dailyRecords[dateToCheck]) || 0) >= target) {
        streak++;

        const previousDate = new Date(dateToCheck + "T12:00:00");
        previousDate.setDate(previousDate.getDate() - 1);

        dateToCheck = previousDate.getFullYear() + "-" +
            String(previousDate.getMonth() + 1).padStart(2, "0") + "-" +
            String(previousDate.getDate()).padStart(2, "0");
    }

    document.getElementById("studyStreak").textContent =
        streak + (streak === 1 ? " Day" : " Days");
}

// =====================================
// 7. STUDY HOURS
// =====================================

function updateStudyHours() {
    const hours = Math.floor(totalStudyMinutes / 60);
    const minutes = totalStudyMinutes % 60;

    document.getElementById("studyHours").textContent =
        hours > 0
            ? hours + " hr " + minutes + " min"
            : minutes + " min";
}

// =====================================
// 8. LOAD DATA FROM BACKEND
// =====================================

async function loadBackendData() {
    try {
        const [taskData, subjectData, goalData] = await Promise.all([
            apiRequest("/tasks"),
            apiRequest("/subjects"),
            apiRequest("/goals")
        ]);

        tasks = taskData.map(task => ({
            id: task.id,
            name: task.title,
            completed: Boolean(task.completed),
            priority: task.priority || "Medium",
            dueDate: task.due_date || ""
        }));

        subjects = subjectData.map(subject => {
            const oldSubject = readStorage(STORAGE_KEYS.subjects, [])
                .find(item => item.name === subject.name);

            return {
                id: subject.id,
                name: subject.name,
                progress: oldSubject ? oldSubject.progress || 0 : 0
            };
        });

        dailyGoalHours = Number(goalData.target_hours) || 2;

        saveTasks();
        saveSubjects();

        localStorage.setItem(STORAGE_KEYS.dailyGoal, String(dailyGoalHours));

        displayTasks();
        displaySubjects();
        updateAnalytics();
        updateDailyGoal();

        showToast("Connected to SmartStudy database! 💜");
    } catch (error) {
        console.error("Backend connection failed:", error);

        showToast(
            "Cannot connect to backend. Start Flask and refresh this page.",
            "error"
        );
    }
}

// =====================================
// 9. EVENT LISTENERS
// =====================================

document.getElementById("taskSearch").addEventListener("input", displayTasks);
document.getElementById("taskSort").addEventListener("change", displayTasks);

document.getElementById("editTaskForm").addEventListener("submit", saveTaskEdit);

document.getElementById("closeTaskModal").addEventListener("click", closeTaskModal);
document.getElementById("cancelTaskEdit").addEventListener("click", closeTaskModal);

document.getElementById("taskModal").addEventListener("click", event => {
    if (event.target.id === "taskModal") closeTaskModal();
});

document.addEventListener("keydown", event => {
    if (
        event.key === "Escape" &&
        document.getElementById("taskModal").classList.contains("open")
    ) {
        closeTaskModal();
    }
});

document.getElementById("taskInput").addEventListener("keydown", event => {
    if (event.key === "Enter") addTask();
});

document.getElementById("subjectInput").addEventListener("keydown", event => {
    if (event.key === "Enter") addSubject();
});

document.getElementById("sessionTime").addEventListener("keydown", event => {
    if (event.key === "Enter") addSession();
});

// =====================================
// 10. INITIALIZE SMARTSTUDY
// =====================================

sessions = readStorage(STORAGE_KEYS.timetable, []);

if (!Array.isArray(sessions)) sessions = [];

displaySessions();

document.getElementById("sessionCount").textContent = completedSessions;

updateStudyHours();
updateTimerDisplay();
updateDailyGoal();

loadBackendData();
