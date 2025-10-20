/**
 * AI Plan Manager - Main JavaScript Logic
 * Key Feature: Multi-stage, Robust JSON Extraction (safeJsonParse)
 */

const UI = {
    apiKeyInput: document.getElementById('api-key'),
    modelSelect: document.getElementById('model-select'),
    settingsModal: document.getElementById('settings-modal'),
    settingsToggleBtn: document.getElementById('settings-toggle-btn'),
    saveSettingsBtn: document.getElementById('save-settings-btn'),
    closeSettingsBtn: document.getElementById('close-settings-btn'),
    userInput: document.getElementById('user-input'),
    generatePlanBtn: document.getElementById('generate-plan-btn'),
    updatePlanBtn: document.getElementById('update-plan-btn'),
    chatMessages: document.getElementById('chat-messages'),
    planList: document.getElementById('plan-list'),
    planTitle: document.getElementById('plan-title'),
    planSummary: document.getElementById('plan-summary'),
    taskListContainer: document.getElementById('task-list-container'),
    planFeedbackBox: document.getElementById('plan-feedback-box'),
    feedbackPlanId: document.getElementById('feedback-plan-id')
};

// --- DATA MANAGEMENT & LOCAL STORAGE ---

let currentPlanId = null;
let appState = {
    apiKey: '',
    model: 'gpt-4o-mini',
    plans: [] 
};

/** Load state from Local Storage */
function loadState() {
    const storedState = localStorage.getItem('aiPlanManager');
    if (storedState) {
        try {
            const loadedState = JSON.parse(storedState);
            appState.apiKey = loadedState.apiKey || '';
            appState.model = loadedState.model || 'gpt-4o-mini';
            appState.plans = loadedState.plans || [];
            
            UI.apiKeyInput.value = appState.apiKey || '';
            UI.modelSelect.value = appState.model || 'gpt-4o-mini';
        } catch (e) {
            console.error("Error loading state from localStorage:", e);
        }
    }
    renderPlanList();
}

/** Save state to Local Storage */
function saveState() {
    localStorage.setItem('aiPlanManager', JSON.stringify(appState));
    renderPlanList();
}

/** Find a plan by ID */
function getPlanById(id) {
    return appState.plans.find(p => p.metadata.plan_id === id);
}

/** Save or Update a plan */
function saveOrUpdatePlan(newPlan) {
    if (!newPlan.metadata || !newPlan.metadata.plan_id) {
        newPlan.metadata = newPlan.metadata || {};
        newPlan.metadata.plan_id = Date.now().toString();
    }
    
    const existingIndex = appState.plans.findIndex(p => p.metadata.plan_id === newPlan.metadata.plan_id);
    if (existingIndex > -1) {
        appState.plans[existingIndex] = newPlan;
    } else {
        appState.plans.unshift(newPlan);
    }
    saveState();
    return newPlan.metadata.plan_id;
}

// --- CORE JSON SCHEMA FOR STRICT PROMPTING ---
const PLAN_SCHEMA_FIELDS = `
{
  "goal": "string (The overall objective)",
  "duration": "string",
  "start_date": "YYYY-MM-DD",
  "metadata": { "user_id": "string", "created_at": "ISO_DATETIME" },
  "tasks": [
    {
      "id": 1, "title": "string", "description": "string", 
      "category": "learning|practice|communication|personal|work",
      "symbol": "emoji or icon key", "color": "#hex",
      "is_recurrent": "boolean", "recur_type": "daily|weekly|custom|null",
      "progress": "integer (0-100)", "estimated_time": "string (e.g., 2 days, 30m)", 
      "status": "pending|in_progress|completed",
      "resources": [{"type": "video|article|link", "title": "string", "url": "string"}],
      "subtasks": ["string"],
      "progress_pattern": "linear|circular"
    }
  ]
}
`;

const SYSTEM_PROMPTS = {
    PLANNER: `You are an intelligent AI Task Planner. Your **SOLE** output **MUST** be a valid, raw JSON object representing the user's plan.
RULES:
1. Adhere strictly to the required schema structure below.
2. **DO NOT** include any surrounding text, markdown (\`\`\`json), or conversational filler.
3. Use the following schema definition:
${PLAN_SCHEMA_FIELDS}`,

    UPDATER: `You are an AI Task Plan Updater. Your **SOLE** output **MUST** be the complete, updated, raw JSON object for the plan.
RULES:
1. Preserve ALL non-modified fields and IDs.
2. Modify only tasks directly affected by the user feedback.
3. Return the FULL plan JSON object ONLY.
4. **DO NOT** output any explanatory text or non-JSON characters.`
};

const MOCK_PLAN = {
    "goal": "Complete AI Plan Manager MVP",
    "duration": "1 Week",
    "start_date": "2025-10-22",
    "metadata": {
        "user_id": "mock_user",
        "created_at": new Date().toISOString(),
        "plan_id": "mock-1700000000000"
    },
    "tasks": [
        {
            "id": 1,
            "title": "Implement Core UI & Local Storage",
            "description": "Finalize HTML/CSS layout and persistent state management.",
            "category": "work",
            "symbol": "⚙️",
            "color": "#1e40af", 
            "progress": 100,
            "estimated_time": "1 day",
            "status": "completed",
            "resources": [],
            "subtasks": ["Setup Tailwind CSS", "Finalize chat/plan view", "Integrate Local Storage"],
            "progress_pattern": "linear"
        },
        {
            "id": 2,
            "title": "Debug JSON Parsing Reliability",
            "description": "Implement multi-stage JSON cleanup and testing for robustness.",
            "category": "learning",
            "symbol": "🔬",
            "color": "#dc2626", 
            "progress": 50,
            "estimated_time": "2 days",
            "status": "in_progress",
            "resources": [{ "type": "article", "title": "LLM JSON Repair Techniques", "url": "#" }],
            "subtasks": ["Implement string cleanup regex", "Test mock update flow", "Test real API flow"],
            "progress_pattern": "linear"
        },
        {
            "id": 3,
            "title": "Daily Feature Review",
            "description": "Spend 15 minutes reviewing the day's code and planning the next steps.",
            "category": "personal",
            "symbol": "🔁",
            "color": "#9333ea", 
            "is_recurrent": true,
            "recur_type": "daily",
            "recur_interval_days": 1,
            "progress": 33, 
            "estimated_time": "15m",
            "status": "in_progress",
            "subtasks": [],
            "last_completed": "2025-10-20",
            "next_due": "2025-10-22",
            "progress_pattern": "circular"
        }
    ]
};

/** * Safely parses the AI's response, handling common LLM errors like markdown wrappers and trailing commas.
 * This is the crucial part to fix your recurring error.
 */
function safeJsonParse(jsonString) {
    if (!jsonString) throw new Error("Received empty response from AI.");

    // --- SANITIZATION STAGE 1: Extract JSON block ---
    let cleanedString = jsonString;

    // Remove markdown code block wrappers (e.g., ```json ... ```)
    const markdownRegex = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/;
    const match = cleanedString.match(markdownRegex);
    if (match) {
        cleanedString = match[1].trim();
    }

    // --- SANITIZATION STAGE 2: Find the main JSON object delimiters ---
    let startIndex = cleanedString.indexOf('{');
    let endIndex = cleanedString.lastIndexOf('}');

    if (startIndex !== -1 && endIndex !== -1 && endIndex > startIndex) {
        cleanedString = cleanedString.substring(startIndex, endIndex + 1).trim();
    } else {
        // If delimiters aren't clear, try to parse the whole thing anyway, but log the issue
        console.warn("JSON delimiters not clearly found. Attempting direct parse.");
    }

    // --- SANITIZATION STAGE 3: Handle common JSON format errors (very aggressive) ---
    // Remove trailing commas (which standard JSON.parse() hates)
    cleanedString = cleanedString.replace(/,\s*([\]}])/g, '$1');
    
    try {
        // Final attempt to parse
        return JSON.parse(cleanedString);
    } catch (e) {
        console.error("Failed to parse cleaned JSON string:", cleanedString, e);
        throw new Error("JSON structure is fundamentally broken or incomplete.");
    }
}


/** Sends the request to the LLM (or mock) */
async function callAI(type, input, currentPlan = null) {
    if (appState.model === 'mock') {
        const mockPlan = JSON.parse(JSON.stringify(MOCK_PLAN));
        if (type === 'PLAN') {
            mockPlan.metadata.plan_id = Date.now().toString(); 
        } else if (type === 'UPDATE' && currentPlan) {
            mockPlan.metadata.plan_id = currentPlan.metadata.plan_id;
            const task = mockPlan.tasks.find(t => t.id === 2);
            if (task) {
                task.progress = 0;
                task.status = 'pending';
                task.ai_comment = `Resetting task due to user feedback: "${input.feedback}".`;
            }
        }
        return new Promise(resolve => setTimeout(() => resolve(mockPlan), 1500));
    }

    if (!appState.apiKey) {
        throw new Error("API Key is not set. Please configure it in Settings.");
    }
    
    const systemPrompt = type === 'PLAN' ? SYSTEM_PROMPTS.PLANNER : SYSTEM_PROMPTS.UPDATER;
    let userContent;

    if (type === 'PLAN') {
        userContent = `User Goal: ${input.user_goal}`;
    } else if (type === 'UPDATE') {
        userContent = JSON.stringify({ feedback: input.feedback, current_plan: currentPlan }, null, 2); 
    }

    const payload = {
        model: appState.model,
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userContent }],
        // Enforce JSON output. The system prompt schema is the primary guidance.
        response_format: { type: "json_object" } 
    };

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${appState.apiKey}` },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        const errorData = await response.json();
        throw new Error(`AI API Error: ${errorData.error.message || 'Unknown API error'}`);
    }

    const data = await response.json();
    const planJsonString = data.choices[0].message.content;
    
    // Use the robust parser
    try {
        const plan = safeJsonParse(planJsonString);
        plan.metadata.plan_id = currentPlan ? currentPlan.metadata.plan_id : Date.now().toString();
        plan.metadata.created_at = plan.metadata.created_at || new Date().toISOString();
        return plan;
    } catch (error) {
        // Re-throw with more context to help the user
        throw new Error(`AI returned invalid JSON: ${error.message}. Please check model output and retry.`);
    }
}


// --- UI RENDERING & COMPONENT LOGIC ---

/** Adds a message to the chat UI */
function addMessage(text, isUser = false) {
    const chatBubble = document.createElement('div');
    chatBubble.classList.add('chat-message', 'shadow');
    chatBubble.innerHTML = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>'); 
    
    const messageWrapper = document.createElement('div');
    messageWrapper.classList.add('flex', 'mt-4'); 

    if (isUser) {
        chatBubble.classList.add('user-message');
        messageWrapper.classList.add('justify-end');
    } else {
        chatBubble.classList.add('ai-message');
        messageWrapper.classList.add('justify-start');
    }

    messageWrapper.appendChild(chatBubble);
    UI.chatMessages.appendChild(messageWrapper);
    UI.chatMessages.scrollTop = UI.chatMessages.scrollHeight; 
}

/** Renders the list of saved plans in the sidebar */
function renderPlanList() {
    UI.planList.innerHTML = '';
    if (appState.plans.length === 0) {
        UI.planList.innerHTML = '<li class="text-sm text-gray-500 italic">No saved plans.</li>';
        return;
    }

    appState.plans.forEach(plan => {
        const planId = plan.metadata.plan_id;
        const listItem = document.createElement('li');
        const completedTasks = plan.tasks.filter(t => t.status === 'completed').length;
        const totalTasks = plan.tasks.length;
        
        listItem.className = `p-2 text-sm rounded-lg cursor-pointer transition flex flex-col justify-between ${planId === currentPlanId ? 'bg-indigo-100 text-indigo-700 font-medium' : 'text-gray-700 hover:bg-gray-100'}`;
        listItem.setAttribute('data-plan-id', planId);
        listItem.innerHTML = `
            <span class="font-medium">${plan.goal.substring(0, 30)}...</span>
            <span class="text-xs text-gray-500">${completedTasks}/${totalTasks} tasks complete</span>
        `;
        listItem.addEventListener('click', () => loadPlan(planId));
        UI.planList.appendChild(listItem);
    });
}

/** Creates the SVG for a Circular Progress Ring (Recurrent Tasks UI) */
function createCircularProgressSVG(progress, color) {
    const radius = 25; 
    const circumference = 2 * Math.PI * radius;
    const offset = circumference - (progress / 100) * circumference; 

    return `
        <svg class="circular-progress-ring" viewBox="0 0 60 60">
            <circle class="ring-track" cx="30" cy="30" r="${radius}"></circle>
            <circle class="ring-progress" cx="30" cy="30" r="${radius}" 
                style="stroke: ${color}; stroke-dasharray: ${circumference}; stroke-dashoffset: ${offset};"></circle>
            <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#1f2937" font-size="12" font-weight="bold" transform="rotate(90 30 30)">${progress}%</text>
        </svg>
    `;
}

/** Renders the full plan visualization */
function renderPlan(plan) {
    UI.planTitle.textContent = plan.goal;
    
    const completedTasks = plan.tasks.filter(t => t.status === 'completed').length;
    const totalTasks = plan.tasks.length;
    const completionPercentage = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    UI.planSummary.innerHTML = `
        Duration: **${plan.duration}** | Start: **${plan.start_date}** | 
        Overall Progress: <span class="font-bold text-indigo-600">${completionPercentage}%</span>
    `;

    UI.taskListContainer.innerHTML = '';
    currentPlanId = plan.metadata.plan_id;

    plan.tasks.forEach(task => {
        const isRecurrent = task.progress_pattern === 'circular';
        const progress = task.progress || 0;
        const color = task.color || '#4b5563'; 
        const taskId = task.id;

        const taskElement = document.createElement('div');
        taskElement.className = 'bg-white p-4 rounded-xl shadow-md border-l-4' + (task.status === 'completed' ? ' border-green-500' : ` border-indigo-500`);
        
        // Linear Progress Bar HTML
        const progressBarHTML = `
            <div class="mt-2 h-2 w-full bg-gray-200 rounded-full">
                <div class="h-2 rounded-full" style="width: ${progress}%; background-color: ${color}; transition: width 0.5s;"></div>
            </div>
            <span class="text-xs text-gray-500 mt-1 block">${progress}% complete</span>
        `;

        // Circular Ring HTML
        const circularRingHTML = isRecurrent ? createCircularProgressSVG(progress, color) : '';
        const progressComponent = isRecurrent ? circularRingHTML : progressBarHTML;

        // Task Status Icon
        let statusIconHTML = '';
        if (task.status === 'completed') statusIconHTML = '<i data-lucide="check-circle" class="w-5 h-5 text-green-500 mr-2"></i>';
        else if (task.status === 'in_progress') statusIconHTML = '<i data-lucide="loader" class="w-5 h-5 text-yellow-500 mr-2 animate-spin-slow"></i>';
        else statusIconHTML = '<i data-lucide="clock" class="w-5 h-5 text-gray-400 mr-2"></i>';

        // Main Task Card Structure
        taskElement.innerHTML = `
            <div class="flex items-start justify-between">
                <div class="flex-grow">
                    <h3 class="text-xl font-bold flex items-center mb-1">
                        ${statusIconHTML}
                        <span>${task.symbol || '📌'} ${task.title}</span>
                    </h3>
                    <p class="text-sm text-gray-600 ml-7">${task.description}</p>
                    <div class="mt-2 ml-7 text-xs text-gray-500 space-x-3">
                        <span class="font-medium text-indigo-600">${task.category}</span>
                        <span>| Est. Time: ${task.estimated_time}</span>
                        ${task.is_recurrent ? `<span>| Next Due: ${task.next_due || 'N/A'}</span>` : ''}
                        ${task.ai_comment ? `<p class="mt-1 text-sm text-purple-600 italic">AI Comment: ${task.ai_comment}</p>` : ''}
                    </div>
                </div>
                ${isRecurrent ? `<div class="ml-4 flex-shrink-0">${progressComponent}</div>` : ''}
            </div>

            ${!isRecurrent ? progressBarHTML : ''}

            <div class="mt-4 pt-3 border-t border-gray-100 ml-7">
                ${task.subtasks.length > 0 ? `
                    <h4 class="text-sm font-semibold text-gray-700 mb-1">Subtasks:</h4>
                    <ul class="list-disc list-inside text-sm text-gray-600">
                        ${task.subtasks.map(s => `<li>${s}</li>`).join('')}
                    </ul>` : ''}
                
                ${task.resources.length > 0 ? `
                    <h4 class="text-sm font-semibold text-gray-700 mt-3 mb-1">Resources:</h4>
                    <ul class="space-y-1">
                        ${task.resources.map(r => `
                            <li class="text-sm text-indigo-500 hover:text-indigo-700">
                                <i data-lucide="link" class="w-4 h-4 inline-block mr-1"></i>
                                <a href="${r.url}" target="_blank">${r.title} (${r.type})</a>
                            </li>
                        `).join('')}
                    </ul>` : ''}

                <div class="mt-4 flex space-x-2">
                    <button class="px-3 py-1 text-xs font-medium rounded-full bg-green-500 text-white hover:bg-green-600 transition" 
                            onclick="updateTaskStatus('${plan.metadata.plan_id}', ${taskId}, 'completed')">
                        <i data-lucide="check" class="w-3 h-3 inline-block mr-1"></i> Complete
                    </button>
                    <button class="px-3 py-1 text-xs font-medium rounded-full bg-yellow-500 text-white hover:bg-yellow-600 transition"
                            onclick="preparePlanUpdate('${plan.metadata.plan_id}')">
                        <i data-lucide="refresh-cw" class="w-3 h-3 inline-block mr-1"></i> Need Rework
                    </button>
                </div>
            </div>
        `;

        UI.taskListContainer.appendChild(taskElement);
    });

    lucide.createIcons();
    renderPlanList(); 
}

/** Loads and displays a plan from the sidebar */
function loadPlan(planId) {
    const plan = getPlanById(planId);
    if (plan) {
        renderPlan(plan);
        if (currentPlanId !== planId) {
            UI.planFeedbackBox.classList.add('hidden');
            UI.generatePlanBtn.classList.remove('hidden');
            UI.updatePlanBtn.classList.add('hidden');
        }
    } else {
        addMessage(`Error: Plan with ID ${planId} not found.`, false);
    }
}


// --- EVENT HANDLERS ---

/** Sets the UI state to allow for plan update/feedback */
function preparePlanUpdate(planId) {
    currentPlanId = planId;
    UI.feedbackPlanId.textContent = planId;
    UI.planFeedbackBox.classList.remove('hidden');
    UI.generatePlanBtn.classList.add('hidden');
    UI.updatePlanBtn.classList.remove('hidden');
    UI.userInput.focus();
    addMessage(`Active Plan ID **${planId}**. Enter your feedback to modify the tasks.`, false);
}

/** Quick action to update a task status (simplistic local update) */
function updateTaskStatus(planId, taskId, newStatus) {
    const plan = getPlanById(planId);
    if (plan) {
        const task = plan.tasks.find(t => t.id === taskId);
        if (task) {
            task.status = newStatus;
            task.progress = newStatus === 'completed' ? 100 : (task.progress > 0 ? task.progress : 0);
            
            if (task.is_recurrent && newStatus === 'completed') {
                task.last_completed = new Date().toISOString().split('T')[0];
                const nextDate = new Date();
                nextDate.setDate(nextDate.getDate() + (task.recur_interval_days || 1));
                task.next_due = nextDate.toISOString().split('T')[0];
                task.progress = 0; 
            }
            
            saveOrUpdatePlan(plan);
            renderPlan(plan); 
            addMessage(`Task ${taskId} status changed to **${newStatus}** in plan.`, false);
        }
    }
}

// Settings Handlers
UI.settingsToggleBtn.addEventListener('click', () => {
    UI.settingsModal.classList.add('flex');
    UI.settingsModal.classList.remove('hidden');
});
UI.closeSettingsBtn.addEventListener('click', () => {
    UI.settingsModal.classList.remove('flex');
    UI.settingsModal.classList.add('hidden');
});
UI.saveSettingsBtn.addEventListener('click', () => {
    appState.apiKey = UI.apiKeyInput.value.trim();
    appState.model = UI.modelSelect.value;
    saveState();
    addMessage(`Settings saved! Model set to **${appState.model}**.`, false);
    UI.settingsModal.classList.remove('flex');
    UI.settingsModal.classList.add('hidden');
});

/** Handle Plan Generation */
UI.generatePlanBtn.addEventListener('click', async () => {
    const goal = UI.userInput.value.trim();
    if (!goal) return alert("Please enter a goal to generate a plan.");

    addMessage(goal, true);
    UI.userInput.value = '';

    const generatingMsg = "Generating a new plan based on your goal... This may take a moment.";
    addMessage(generatingMsg, false);
    const lastAIMessage = UI.chatMessages.lastElementChild.querySelector('.chat-message');
    
    try {
        const plan = await callAI('PLAN', { user_goal: goal });
        
        const newPlanId = saveOrUpdatePlan(plan);
        loadPlan(newPlanId);
        
        lastAIMessage.innerHTML = "✅ Your plan has been **generated and visualized**! Please review the tasks.";

    } catch (error) {
        lastAIMessage.innerHTML = `❌ Error generating plan: **${error.message}**. This indicates the AI failed to produce valid JSON. Try switching to a more powerful model (gpt-4o) or simplifying your goal.`;
        lastAIMessage.classList.remove('bg-gray-200');
        lastAIMessage.classList.add('bg-red-200', 'text-red-900');
    }
});

/** Handle Plan Update/Feedback */
UI.updatePlanBtn.addEventListener('click', async () => {
    const feedback = UI.userInput.value.trim();
    if (!feedback) return alert("Please enter your feedback to update the plan.");

    const planToUpdate = getPlanById(currentPlanId);
    if (!planToUpdate) return alert("No active plan selected for update.");

    addMessage(`Update Feedback: ${feedback}`, true);
    UI.userInput.value = '';

    const updatingMsg = `Updating plan (ID: ${currentPlanId}) with your feedback...`;
    addMessage(updatingMsg, false);
    const lastAIMessage = UI.chatMessages.lastElementChild.querySelector('.chat-message');

    try {
        const updatedPlan = await callAI('UPDATE', { feedback: feedback }, planToUpdate);
        
        saveOrUpdatePlan(updatedPlan);
        loadPlan(updatedPlan.metadata.plan_id);

        lastAIMessage.innerHTML = "🔄 The plan has been **successfully updated** based on your feedback. Check the changes!";

    } catch (error) {
        lastAIMessage.innerHTML = `❌ Error updating plan: **${error.message}**. This usually means the AI returned non-JSON.`;
        lastAIMessage.classList.remove('bg-gray-200');
        lastAIMessage.classList.add('bg-red-200', 'text-red-900');
    } finally {
        // Reset UI to 'Generate' mode
        UI.planFeedbackBox.classList.add('hidden');
        UI.generatePlanBtn.classList.remove('hidden');
        UI.updatePlanBtn.classList.add('hidden');
        currentPlanId = null;
    }
});

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', () => {
    loadState();
});