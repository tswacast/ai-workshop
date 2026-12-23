// --- Declared Request Types ---
type ClaudeModel = 'claude-haiku-5-5' | (string & {});
type Role = 'user' | 'assistant';

interface MessageParam {
  role: Role;
  content: string;
}

interface MessagesRequest {
  model: ClaudeModel;
  max_tokens: number;
  messages: MessageParam[];
  system?: string;
  stream?: boolean;
  output_config?: {
    effort?: 'low' | 'medium' | 'high';
  };
}

type StopReason = 'end_turn' | 'max_tokens' | 'stop_sequence' | 'tool_use' | 'pause_turn' | 'refusal' | null;

interface AnthropicErrorResponse {
  type: 'error';
  error: {
    type: string;
    message: string;
  };
}

// --- Declared Stream Event Types (Discriminated Union) ---
// Each SSE `data:` line carries one of these JSON objects; its `type` field
// matches the preceding `event:` line, so we only need to parse `data:`.
type StreamEvent =
  | { type: 'message_start'; message: { id: string; model: string; usage: { input_tokens: number; output_tokens: number } } }
  | { type: 'content_block_start'; index: number; content_block: { type: string } }
  | {
      type: 'content_block_delta';
      index: number;
      delta:
        | { type: 'text_delta'; text: string }
        | { type: 'thinking_delta'; thinking: string }
        | { type: 'signature_delta'; signature: string }
        | { type: 'input_json_delta'; partial_json: string };
    }
  | { type: 'content_block_stop'; index: number }
  | { type: 'message_delta'; delta: { stop_reason: StopReason }; usage: { output_tokens: number } }
  | { type: 'message_stop' }
  | { type: 'ping' }
  | AnthropicErrorResponse;

// --- API Call ---
// Streams the reply to stdout as it arrives and resolves with the full text.
export async function askHaiku(prompt: string): Promise<string> {
  const apiKey: string | undefined = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error('Missing ANTHROPIC_API_KEY environment variable');
  }

  const payload: MessagesRequest = {
    model: 'claude-haiku-5-5',
    // Haiku 5.5 thinks by default and thinking tokens count against this cap,
    // so leave plenty of room; streaming avoids the HTTP-timeout concern.
    max_tokens: 64000,
    messages: [{ role: 'user', content: prompt }],
    stream: true,
  };

  const start = performance.now();
  const response: Response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(payload),
  });

  // Errors before the stream starts still come back as a normal JSON body.
  if (!response.ok) {
    const errorText = await response.text();
    let message = errorText;
    try {
      message = (JSON.parse(errorText) as AnthropicErrorResponse).error?.message ?? errorText;
    } catch {
      // Not JSON; keep the raw text.
    }
    throw new Error(`Anthropic API Error (${response.status}): ${message}`);
  }
  if (!response.body) {
    throw new Error('No response body.');
  }

  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';
  let stopReason: StopReason = null;
  let ttft = 0;

  const handleEvent = (event: StreamEvent): void => {
    switch (event.type) {
      case 'content_block_delta':
        // Only text is shown; thinking deltas are empty by default on Haiku 5.5.
        if (event.delta.type === 'text_delta') {
          if (!ttft) ttft = performance.now() - start;
          fullText += event.delta.text;
          process.stdout.write(event.delta.text);
        }
        break;
      case 'message_delta':
        stopReason = event.delta.stop_reason;
        break;
      case 'error':
        // Errors can also arrive mid-stream (e.g. overloaded_error) with HTTP 200.
        throw new Error(`Anthropic stream error (${event.error.type}): ${event.error.message}`);
    }
  };

  const handleLine = (rawLine: string): void => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return; // skip `event:` lines and blank separators
    const data = line.slice('data:'.length).trim();
    if (!data) return;
    handleEvent(JSON.parse(data) as StreamEvent);
  };

  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? ''; // keep any partial line for the next chunk
    for (const line of lines) handleLine(line);
  }
  buffer += decoder.decode();
  if (buffer.trim()) handleLine(buffer);

  const totalTime = performance.now() - start;
  process.stdout.write('\n\n');
  if (stopReason !== 'end_turn') {
    process.stdout.write(`(stopped early: ${stopReason})\n`);
  }
  process.stdout.write(`Time to first token: ${ttft.toFixed(0)} ms\n`);
  process.stdout.write(`Total time: ${totalTime.toFixed(0)} ms\n`);

  return fullText;
}
