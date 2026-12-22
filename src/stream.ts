const url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse"
const prompt = "What is the airspeed velocity of an unladen swallow?"
const body = JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not defined.");
}
const response = await fetch(url, {
    method: "POST",
    headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
    },
    body: body
});

if (response.status !== 200) {
    throw new Error(`Bad response code: ${response.status}`);
}
if (!response.body) {
    throw new Error(`No response body.`);
}

const decoder = new TextDecoder("utf-8");

for await (const chunk of response.body) {
    const segment = decoder.decode(chunk, { stream: true });
    console.log(segment);
}
