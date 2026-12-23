import { askHaiku } from './streamClaude.ts';

const prompt = "Summarize the first Matrix movie";
const reply = await askHaiku(prompt);
console.log(reply);

async function AskGeminiAQuestion(prompt: string) {
    const start =  performance.now();
    const responseBody = await SubmitGeminiPrompt(prompt);
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    let ttft = 0;
    for await (const chunk of responseBody) {
        if (!ttft) {
            ttft = performance.now() - start;
        }
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split(/\n/);
        buffer = lines.pop() ?? "";

        for(const line of lines) {
            const text = handleSseLine(line);
            process.stdout.write(text);
        }
    }

    buffer += decoder.decode();
    if (buffer.trim().length > 0) {
        const text = handleSseLine(buffer);
        process.stdout.write(text);
    }

    process.stdout.write("\n\n");

    const totalTime = performance.now() -  start;
    process.stdout.write(`Time to first token: ${ttft} ms\n`);
    process.stdout.write(`Total time: ${totalTime} ms\n`);
}

async function SubmitGeminiPrompt(prompt: string): Promise<ReadableStream<Uint8Array<ArrayBuffer>>> {
    const url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse"
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not defined.");
    }
    const body = JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    const response = await fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
        },
        body: body
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Bad response code: ${response.status}\n${errorText}`);
    }
    if (!response.body) {
        throw new Error(`No response body.`);
    }

    return response.body;
}

async function SubmitClaudePrompt(prompt: string): Promise<ReadableStream<Uint8Array<ArrayBuffer>>> {
    const url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse"
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not defined.");
    }
    const body = JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    const response = await fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
        },
        body: body
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Bad response code: ${response.status}\n${errorText}`);
    }
    if (!response.body) {
        throw new Error(`No response body.`);
    }

    return response.body;
}

type GeminiPayloadType = {
    candidates?: Array<{
        content?: {
            parts?: Array<{ text?: string }>
        }
    }>
}

function handleSseLine(rawLine: string): string {
    const line = rawLine.trim();
    if (!line.startsWith("data:")) return '';

    const payload = line.slice("data:".length).trim();
    if (!payload) return '';

    try {
        const jsonObject = JSON.parse(payload) as GeminiPayloadType;
        const text = jsonObject.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        return text;
    } catch (error) {
        console.error(`Error parsing json (${payload}):`)
        console.error(error);
    }
    return '';
}