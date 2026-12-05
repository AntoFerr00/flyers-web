// Minimal client for an OpenAI-compatible chat completions API. By default it
// talks to a local Ollama server; LM Studio, llama.cpp's server or a hosted API
// work too by changing the environment variables below.
//
//   LLM_BASE_URL          default http://localhost:11434/v1 (Ollama)
//   LLM_MODEL             default qwen3:8b
//   LLM_API_KEY           only needed by hosted APIs
//   LLM_REASONING_EFFORT  default "none", which turns off the slow "thinking"
//                         phase of reasoning models; set it empty for servers
//                         that reject the parameter
//   LLM_TIMEOUT_MS        default 120000 per request

export function llmConfig() {
    return {
        baseUrl: (process.env.LLM_BASE_URL || 'http://localhost:11434/v1').replace(/\/+$/, ''),
        model: process.env.LLM_MODEL || 'qwen3:8b',
        apiKey: process.env.LLM_API_KEY || '',
        reasoningEffort: process.env.LLM_REASONING_EFFORT ?? 'none',
        timeoutMs: Number(process.env.LLM_TIMEOUT_MS) || 120000
    };
}

// Sends the messages and returns the text of the reply, without any <think>
// block. Throws when the server cannot be reached or answers with an error,
// or when the optional signal aborts.
export async function chat(messages, signal) {
    const config = llmConfig();
    const body = { model: config.model, messages, temperature: 0 };
    if (config.reasoningEffort) body.reasoning_effort = config.reasoningEffort;

    const res = await fetch(`${config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {})
        },
        body: JSON.stringify(body),
        signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(config.timeoutMs)])
            : AbortSignal.timeout(config.timeoutMs)
    });
    if (!res.ok) {
        throw new Error(`LLM server answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
    }

    const data = await res.json();
    const content = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
    return content.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

// Like chat, but parses the reply as JSON. Models sometimes wrap it in prose
// or code fences, so the outermost {...} is taken.
export async function chatJson(messages, signal) {
    const text = await chat(messages, signal);
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start === -1 || end < start) throw new Error(`LLM reply contained no JSON object: ${text.slice(0, 120)}`);
    return JSON.parse(text.slice(start, end + 1));
}
