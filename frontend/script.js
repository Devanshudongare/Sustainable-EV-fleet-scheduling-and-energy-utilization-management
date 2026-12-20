
const backendUrl = "http://127.0.0.1:5000";

async function connectBackend() {
    const result = document.getElementById("result");
    if (!result) {
        return;
    }

    try {
        const response = await fetch(`${backendUrl}/api/todos`);
        if (!response.ok) {
            throw new Error(`API returned HTTP ${response.status}`);
        }

        const todos = await response.json();
        result.innerText =
            `Connected to Flask and Supabase (${todos.length} todos loaded).`;

    } catch (error) {
        result.innerText = "Could not connect to Flask and Supabase.";
    }
}

connectBackend();
