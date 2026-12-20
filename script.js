
"use strict";

// =====================================
// SMARTSTUDY 3.0 - ACCOUNT-BASED VERSION
// =====================================

const API_URL = "https://smartstudy-backend-nidhi.onrender.com/api";

const AUTH_TOKEN_KEY = "smartStudyAuthToken";
const AUTH_USER_KEY = "smartStudyAuthUser";

let authToken = localStorage.getItem(AUTH_TOKEN_KEY);
let currentUser = null;

// =====================================
// 1. API AND AUTHENTICATION
// =====================================

async function apiRequest(endpoint, method = "GET", data = null) {
    const headers = {
        "Content-Type": "application/json"
    };

    if (authToken) {
        headers.Authorization = "Bearer " + authToken;
    }

    const options = { method, headers };

    if (data !== null) {
        options.body = JSON.stringify(data);
    }

    let response;

    try {
        response = await fetch(API_URL + endpoint, options);
    } catch {
        throw new Error("Cannot connect to SmartStudy. Please check your internet connection.");
    }

    let result;

    try {
        result = await response.json();
    } catch {
        throw new Error("The server returned an invalid response.");
    }

    if (!response.ok) {
        if (response.status === 401 && authToken) {
            handleExpiredSession();
        }

        throw new Error(result.error || "Something went wrong.");
    }

    return result;
}

function saveAuth(token, user) {
    authToken = token;
    currentUser = user;

    localStorage.setItem(AUTH_TOKEN_KEY, token);
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
}

function clearAuth() {
    authToken = null;
    currentUser = null;

    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
}

function showDashboard() {
    const authScreen = document.getElementById("authScreen");
    const dashboard = document.getElementById("dashboardApp") ||
        document.querySelector(".dashboard");

    if (authScreen) authScreen.hidden = true;
    if (dashboard) {
        dashboard.hidden = false;
        dashboard.style.display = "";
    }

    const welcomeName = document.getElementById("welcomeName");
    const profileInitial = document.getElementById("profileInitial");

    if (currentUser) {
        if (welcomeName) {
            welcomeName.textContent = currentUser.name;
        }

        if (profileInitial) {
            profileInitial.textContent =
                currentUser.name.charAt(0).toUpperCase();
        }
    }
}

function showAuthScreen() {
    const authScreen = document.getElementById("authScreen");
    const dashboard = document.getElementById("dashboardApp") ||
        document.querySelector(".dashboard");

    if (authScreen) authScreen.hidden = false;
    if (dashboard) {
        dashboard.hidden = true;
        dashboard.style.display = "";
    }
}

function handleExpiredSession() {
    clearAuth();

    if (timerInterval !== null) {
        clearInterval(timerInterval);
        timerInterval = null;
    }

    showAuthScreen();
}

function showAuthMessage(message) {
    const element = document.getElementById("authError");

    if (element) {
        element.textContent = message;
        element.hidden = false;
    } else {
        showToast(message, "error");
    }
}

function clearAuthMessage() {
    const element = document.getElementById("authError");

    if (element) {
        element.textContent = "";
        element.hidden = true;
    }
}

function setAuthLoading(form, loading) {
    const button = form.querySelector('button[type="submit"]');

    if (!button) return;

    if (loading) {
        button.dataset.originalText = button.textContent;
        button.textContent = "Please wait...";
        button.disabled = true;
    } else {
        button.textContent = button.dataset.originalText || "Submit";
        button.disabled = false;
    }
}

function showLogin() {
    const loginForm = document.getElementById("loginForm");
    const registerForm = document.getElementById("registerForm");

    if (loginForm) loginForm.hidden = false;
    if (registerForm) registerForm.hidden = true;

    const heading = document.getElementById("authHeading");
    const description = document.getElementById("authDescription");

    if (heading) heading.textContent = "Welcome back!";
    if (description) description.textContent = "Log in to continue your study journey.";

    clearAuthMessage();
}

function showRegister() {
    const loginForm = document.getElementById("loginForm");
    const registerForm = document.getElementById("registerForm");

    if (loginForm) loginForm.hidden = true;
    if (registerForm) registerForm.hidden = false;

    const heading = document.getElementById("authHeading");
    const description = document.getElementById("authDescription");

    if (heading) heading.textContent = "Create your account";
    if (description) description.textContent = "Start building your study routine today.";

    clearAuthMessage();
}

function getFormField(form, name, fallbackId) {
    if (!form) return null;

    // Match the exact IDs used in the current index.html.
    const formFieldIds = {
        loginForm: {
            email: "loginEmail",
            password: "loginPassword"
        },
        registerForm: {
            name: "authName",
            email: "authEmail",
            password: "authPassword"
        }
    };

    const exactId = formFieldIds[form.id]?.[name] || fallbackId;
    const exactField = exactId ? document.getElementById(exactId) : null;

    if (exactField && form.contains(exactField)) {
        return exactField;
    }

    return (
        form.querySelector(`input[name="${name}"]`) ||
        form.querySelector(`input[type="${name}"]`) ||
        form.querySelector(`select[name="${name}"]`)
    );
}

async function loginUser(event) {
    event.preventDefault();

    const form = event.currentTarget;
    clearAuthMessage();

    const emailField = getFormField(form, "email", "authEmail");
    const passwordField = getFormField(form, "password", "authPassword");

    const email = emailField ? emailField.value.trim() : "";
    const password = passwordField ? passwordField.value : "";

    if (!email || !password) {
        showAuthMessage("Please enter your email and password.");
        return;
    }

    setAuthLoading(form, true);

    try {
        const result = await apiRequest("/auth/login", "POST", {
            email,
            password
        });

        saveAuth(result.token, result.user);

        form.reset();

        showDashboard();
        await loadBackendData();

        showToast("Welcome back, " + result.user.name + "! 💜");
    } catch (error) {
        showAuthMessage(error.message);
    } finally {
        setAuthLoading(form, false);
    }
}

async function registerUser(event) {
    event.preventDefault();

    const form = event.currentTarget;
    clearAuthMessage();

    const nameField = getFormField(form, "name", "authName");
    const emailField = getFormField(form, "email", "authEmail");
    const passwordField = getFormField(form, "password", "authPassword");

    const name = nameField ? nameField.value.trim() : "";
    const email = emailField ? emailField.value.trim() : "";
    const password = passwordField ? passwordField.value : "";

    if (!name || !email || !password) {
        showAuthMessage("Please fill in all fields.");
        return;
    }

    if (password.length < 8) {
        showAuthMessage("Password must contain at least 8 characters.");
        return;
    }

    setAuthLoading(form, true);

    try {
        const result = await apiRequest("/auth/register", "POST", {
            name,
            email,
            password
        });

        saveAuth(result.token, result.user);

        form.reset();

        showDashboard();
        await loadBackendData();

        showToast("Your SmartStudy account is ready! 🎓");
    } catch (error) {
        showAuthMessage(error.message);
    } finally {
        setAuthLoading(form, false);
    }
}

function logoutUser() {
    if (!window.confirm("Are you sure you want to log out?")) return;

    if (timerInterval !== null) {
        clearInterval(timerInterval);
        timerInterval = null;
    }

    clearAuth();

    tasks = [];
    subjects = [];
    sessions = [];
    studySessions = [];
    dailyRecords = {};

    completedSessions = 0;
    totalStudyMinutes = 0;
    dailyGoalHours = 2;

    remainingTime = focusDuration;
    isBreak = false;

    closeTaskModal();

    showAuthScreen();
    showLogin();

    showToast("You have been logged out.");
}

// =====================================
// 2. GENERAL HELPERS
// =====================================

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
// 3. TASK MANAGEMENT
// =====================================

let tasks = [];
let currentTaskFilter = "all";
let editingTaskIndex = null;

function updateTaskCount() {
    const element = document.getElementById("completedTaskCount");
    if (!element) return;

    element.textContent = tasks.filter(task => task.completed).length;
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
    if (!taskList) return;

    const searchElement = document.getElementById("taskSearch");
    const sortElement = document.getElementById("taskSort");

    const search = searchElement ? searchElement.value.trim().toLowerCase() : "";
    const sort = sortElement ? sortElement.value : "";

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

            displayTasks();

            try {
                await apiRequest("/tasks/" + task.id, "PATCH", {
                    completed: task.completed
                });

                showToast(task.completed
                    ? "Task completed!"
                    : "Task marked as pending."
                );
            } catch (error) {
                task.completed = previousValue;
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

                tasks = tasks.filter(item => item.id !== task.id);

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

        input.value = "";
        dueDateInput.value = "";
        priorityInput.value = "Medium";

        currentTaskFilter = "all";
        updateFilterButtons();
        displayTasks();

        showToast("Task saved to your account!");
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
    if (!modal) return;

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

    if (tasks.some(item =>
        item.id !== task.id &&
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

        closeTaskModal();
        displayTasks();

        showToast("Task updated!");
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
// 4. SUBJECT MANAGEMENT
// =====================================

let subjects = [];

function displaySubjects() {
    const subjectList = document.getElementById("subjectList");
    if (!subjectList) return;

    subjectList.innerHTML = "";

    if (subjects.length === 0) {
        const empty = document.createElement("p");
        empty.className = "empty-message";
        empty.textContent = "No subjects added yet. Add your first subject above!";
        subjectList.appendChild(empty);
    }

    subjects.forEach(subject => {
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

        progressButton.addEventListener("click", async () => {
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

            const newProgress = Math.round(Number(value));

            try {
                await apiRequest("/subjects/" + subject.id, "PATCH", {
                    progress: newProgress
                });

                subject.progress = newProgress;

                displaySubjects();
                updateAnalytics();

                showToast("Subject progress saved!");
            } catch (error) {
                showToast(error.message, "error");
            }
        });

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "delete-btn";
        deleteButton.textContent = "Remove";

        deleteButton.addEventListener("click", async () => {
            if (!window.confirm('Remove "' + subject.name + '"?')) return;

            try {
                await apiRequest("/subjects/" + subject.id, "DELETE");

                subjects = subjects.filter(item => item.id !== subject.id);

                displaySubjects();
                updateAnalytics();

                showToast("Subject removed.");
            } catch (error) {
                showToast(error.message, "error");
            }
        });

        card.append(title, progressText, bar, progressButton, deleteButton);
        subjectList.appendChild(card);
    });

    const total = document.getElementById("totalSubjects");
    if (total) total.textContent = subjects.length;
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

        input.value = "";

        displaySubjects();
        updateAnalytics();

        showToast("Subject saved to your account!");
        input.focus();
    } catch (error) {
        showToast(error.message, "error");
    }
}

// =====================================
// 5. TIMETABLE MANAGEMENT
// =====================================

let sessions = [];

const daysOfWeek = [
    "Monday", "Tuesday", "Wednesday", "Thursday",
    "Friday", "Saturday", "Sunday"
];

function displaySessions() {
    const list = document.getElementById("timetableList");
    if (!list) return;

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

            removeButton.addEventListener("click", async () => {
                if (!window.confirm("Remove this timetable session?")) return;

                try {
                    await apiRequest("/timetable/" + session.id, "DELETE");

                    sessions = sessions.filter(item => item.id !== session.id);

                    displaySessions();
                    showToast("Timetable session removed.");
                } catch (error) {
                    showToast(error.message, "error");
                }
            });

            card.append(details, removeButton);
            dayContainer.appendChild(card);
        });

        list.appendChild(dayContainer);
    });
}

async function addSession() {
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

    try {
        const result = await apiRequest("/timetable", "POST", {
            subject,
            day,
            time
        });

        sessions.push({
            id: result.id,
            subject,
            day,
            time
        });

        subjectInput.value = "";
        dayInput.value = "";
        timeInput.value = "";

        displaySessions();
        showToast("Timetable session saved!");
    } catch (error) {
        showToast(error.message, "error");
    }
}

// =====================================
// 6. ANALYTICS
// =====================================

function updateAnalytics() {
    const totalTasks = tasks.length;
    const completedTasks = tasks.filter(task => task.completed).length;

    const percentage = totalTasks > 0
        ? Math.round((completedTasks / totalTasks) * 100)
        : 0;

    const overallProgress = document.getElementById("overallProgress");
    const overallProgressFill = document.getElementById("overallProgressFill");
    const taskProgressText = document.getElementById("taskProgressText");
    const analyticsSubjectCount = document.getElementById("analyticsSubjectCount");
    const analyticsList = document.getElementById("subjectAnalyticsList");

    if (overallProgress) overallProgress.textContent = percentage + "%";
    if (overallProgressFill) overallProgressFill.style.width = percentage + "%";

    if (taskProgressText) {
        taskProgressText.textContent =
            completedTasks + " of " + totalTasks + " tasks completed";
    }

    if (analyticsSubjectCount) {
        analyticsSubjectCount.textContent = subjects.length;
    }

    if (analyticsList) {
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
    }

    const progressFill = document.querySelector(".progress-fill");
    const progressText = document.querySelector(".progress > span");

    if (progressFill) progressFill.style.width = percentage + "%";

    if (progressText) {
        progressText.textContent = percentage + "% completed";
    }
}

// =====================================
// 7. POMODORO TIMER
// =====================================

const focusDuration = 25 * 60;
const breakDuration = 5 * 60;

let remainingTime = focusDuration;
let timerInterval = null;
let isBreak = false;

let studySessions = [];
let completedSessions = 0;
let totalStudyMinutes = 0;

function updateTimerDisplay() {
    const element = document.getElementById("timerDisplay");
    if (!element) return;

    const minutes = Math.floor(remainingTime / 60);
    const seconds = remainingTime % 60;

    element.textContent =
        String(minutes).padStart(2, "0") + ":" +
        String(seconds).padStart(2, "0");
}

function getSessionDateKey(session) {
    if (!session.session_date) return getTodayDate();

    const date = new Date(session.session_date);

    if (Number.isNaN(date.getTime())) {
        return getTodayDate();
    }

    return date.getFullYear() + "-" +
        String(date.getMonth() + 1).padStart(2, "0") + "-" +
        String(date.getDate()).padStart(2, "0");
}

let dailyRecords = {};

function rebuildStudyStatistics() {
    completedSessions = studySessions.length;

    totalStudyMinutes = studySessions.reduce(
        (total, session) => total + Number(session.duration || 0),
        0
    );

    dailyRecords = {};

    studySessions.forEach(session => {
        const date = getSessionDateKey(session);
        dailyRecords[date] =
            (dailyRecords[date] || 0) + Number(session.duration || 0);
    });

    const count = document.getElementById("sessionCount");
    if (count) count.textContent = completedSessions;

    updateStudyHours();
    updateDailyGoal();
}

async function loadStudyStatistics() {
    studySessions = await apiRequest("/sessions");
    rebuildStudyStatistics();
}

async function recordStudySession() {
    try {
        await apiRequest("/sessions", "POST", {
            subject: "General Study",
            duration: 25
        });

        await loadStudyStatistics();

        showToast("Focus session saved to your account!");
    } catch (error) {
        showToast("Session could not be saved: " + error.message, "error");
    }
}

function startTimer() {
    if (timerInterval !== null) return;

    const mode = document.getElementById("timerMode");

    if (mode) {
        mode.textContent = isBreak ? "BREAK TIME" : "FOCUS SESSION";
    }

    timerInterval = window.setInterval(async () => {
        if (remainingTime > 0) {
            remainingTime--;
            updateTimerDisplay();
            return;
        }

        window.clearInterval(timerInterval);
        timerInterval = null;

        if (!isBreak) {
            showToast("Focus session complete! 🎉");

            await recordStudySession();

            showToast("Time for a break! ☕");
        } else {
            showToast("Break complete! Ready for another focus session?");
        }

        isBreak = false;
        remainingTime = focusDuration;

        if (mode) mode.textContent = "FOCUS SESSION";

        updateTimerDisplay();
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
    if (timerInterval !== null) {
        window.clearInterval(timerInterval);
    }

    timerInterval = null;
    isBreak = false;
    remainingTime = focusDuration;

    const mode = document.getElementById("timerMode");
    if (mode) mode.textContent = "FOCUS SESSION";

    updateTimerDisplay();
    showToast("Focus timer reset.");
}

function startBreak() {
    if (timerInterval !== null) {
        window.clearInterval(timerInterval);
    }

    timerInterval = null;
    isBreak = true;
    remainingTime = breakDuration;

    const mode = document.getElementById("timerMode");
    if (mode) mode.textContent = "BREAK TIME";

    updateTimerDisplay();
    startTimer();
}

// =====================================
// 8. DAILY GOALS AND STREAK
// =====================================

let dailyGoalHours = 2;

async function saveDailyGoal() {
    const input = document.getElementById("dailyGoalInput");
    const value = Number(input.value);

    if (!Number.isInteger(value) || value < 1 || value > 12) {
        showToast("Please enter a whole number between 1 and 12 hours.", "error");
        input.focus();
        return;
    }

    try {
        await apiRequest("/goals", "POST", {
            target_hours: value
        });

        dailyGoalHours = value;

        updateDailyGoal();
        showToast("Daily goal saved to your account!");
    } catch (error) {
        showToast(error.message, "error");
    }
}

function updateDailyGoal() {
    const input = document.getElementById("dailyGoalInput");
    const progressText = document.getElementById("dailyGoalProgress");
    const fill = document.getElementById("dailyGoalFill");
    const timeText = document.getElementById("dailyGoalTime");
    const message = document.getElementById("goalMessage");

    const todayMinutes = Number(dailyRecords[getTodayDate()]) || 0;
    const targetMinutes = dailyGoalHours * 60;

    const percentage = Math.min(
        100,
        Math.round((todayMinutes / targetMinutes) * 100)
    );

    if (input) input.value = dailyGoalHours;
    if (progressText) progressText.textContent = percentage + "%";
    if (fill) fill.style.width = percentage + "%";

    if (timeText) {
        timeText.textContent = todayMinutes + " / " + targetMinutes + " min";
    }

    if (message) {
        if (percentage >= 100) {
            message.textContent = "🎉 Daily goal completed! Amazing work!";
        } else if (percentage >= 50) {
            message.textContent = "You're halfway there. Keep going!";
        } else {
            message.textContent = "Every minute counts. Keep building your focus!";
        }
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

    const element = document.getElementById("studyStreak");

    if (element) {
        element.textContent = streak + (streak === 1 ? " Day" : " Days");
    }
}

// =====================================
// 9. STUDY HOURS
// =====================================

function updateStudyHours() {
    const element = document.getElementById("studyHours");
    if (!element) return;

    const hours = Math.floor(totalStudyMinutes / 60);
    const minutes = totalStudyMinutes % 60;

    element.textContent = hours > 0
        ? hours + " hr " + minutes + " min"
        : minutes + " min";
}

// =====================================
// 10. LOAD ACCOUNT DATA
// =====================================

async function loadBackendData() {
    try {
        const [
            taskData,
            subjectData,
            goalData,
            timetableData,
            studyData
        ] = await Promise.all([
            apiRequest("/tasks"),
            apiRequest("/subjects"),
            apiRequest("/goals"),
            apiRequest("/timetable"),
            apiRequest("/sessions")
        ]);

        tasks = taskData.map(task => ({
            id: task.id,
            name: task.title,
            completed: Boolean(task.completed),
            priority: task.priority || "Medium",
            dueDate: task.due_date || ""
        }));

        subjects = subjectData.map(subject => ({
            id: subject.id,
            name: subject.name,
            progress: Number(subject.progress) || 0
        }));

        sessions = timetableData.map(session => ({
            id: session.id,
            subject: session.subject,
            day: session.day,
            time: session.time
        }));

        dailyGoalHours = Number(goalData.target_hours) || 2;

        studySessions = studyData;
        rebuildStudyStatistics();

        displayTasks();
        displaySubjects();
        displaySessions();
        updateAnalytics();

        showToast("Your personal SmartStudy data is loaded! 💜");

    } catch (error) {
        console.error("Backend connection failed:", error);

        showToast(
            "Could not load your data: " + error.message,
            "error"
        );
    }
}

// =====================================
// 11. EVENT LISTENERS
// =====================================

function initializeEventListeners() {
    const loginForm = document.getElementById("loginForm");
    const registerForm = document.getElementById("registerForm");

    if (loginForm) {
        loginForm.addEventListener("submit", loginUser);
    }

    if (registerForm) {
        registerForm.addEventListener("submit", registerUser);
    }

    const loginTab = document.getElementById("showLogin");
    const registerTab = document.getElementById("showRegister");

    if (loginTab) {
        loginTab.addEventListener("click", showLogin);
    }

    if (registerTab) {
        registerTab.addEventListener("click", showRegister);
    }

    const logoutButton = document.getElementById("logoutButton");

    if (logoutButton) {
        logoutButton.addEventListener("click", logoutUser);
    }

    const taskSearch = document.getElementById("taskSearch");
    if (taskSearch) taskSearch.addEventListener("input", displayTasks);

    const taskSort = document.getElementById("taskSort");
    if (taskSort) taskSort.addEventListener("change", displayTasks);

    const editForm = document.getElementById("editTaskForm");
    if (editForm) editForm.addEventListener("submit", saveTaskEdit);

    const closeButton = document.getElementById("closeTaskModal");
    if (closeButton) closeButton.addEventListener("click", closeTaskModal);

    const cancelButton = document.getElementById("cancelTaskEdit");
    if (cancelButton) cancelButton.addEventListener("click", closeTaskModal);

    const modal = document.getElementById("taskModal");

    if (modal) {
        modal.addEventListener("click", event => {
            if (event.target.id === "taskModal") closeTaskModal();
        });
    }

    document.addEventListener("keydown", event => {
        if (
            event.key === "Escape" &&
            modal &&
            modal.classList.contains("open")
        ) {
            closeTaskModal();
        }
    });

    const taskInput = document.getElementById("taskInput");

    if (taskInput) {
        taskInput.addEventListener("keydown", event => {
            if (event.key === "Enter") addTask();
        });
    }

    const subjectInput = document.getElementById("subjectInput");

    if (subjectInput) {
        subjectInput.addEventListener("keydown", event => {
            if (event.key === "Enter") addSubject();
        });
    }

    const sessionTime = document.getElementById("sessionTime");

    if (sessionTime) {
        sessionTime.addEventListener("keydown", event => {
            if (event.key === "Enter") addSession();
        });
    }
}

// =====================================
// 12. MAKE HTML BUTTON FUNCTIONS GLOBAL
// =====================================

window.addTask = addTask;
window.addSubject = addSubject;
window.addSession = addSession;
window.filterTasks = filterTasks;

window.startTimer = startTimer;
window.pauseTimer = pauseTimer;
window.resetTimer = resetTimer;
window.startBreak = startBreak;

window.saveDailyGoal = saveDailyGoal;

window.showLogin = showLogin;
window.showRegister = showRegister;
window.logoutUser = logoutUser;

// =====================================
// 13. START SMARTSTUDY
// =====================================

async function initializeSmartStudy() {
    initializeEventListeners();

    updateTimerDisplay();

    if (!authToken) {
        showAuthScreen();
        showLogin();
        return;
    }

    try {
        const user = await apiRequest("/auth/me");

        currentUser = user;

        localStorage.setItem(
            AUTH_USER_KEY,
            JSON.stringify(currentUser)
        );

        showDashboard();

        await loadBackendData();

    } catch (error) {
        console.error("Authentication check failed:", error);

        clearAuth();
        showAuthScreen();
        showLogin();
    }
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeSmartStudy);
} else {
    initializeSmartStudy();
}

