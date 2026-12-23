// --- Declared Request Types ---
type ClaudeModel = 'claude-haiku-5.5' | (string & {});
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
  output_config?: {
    effort?: 'low' | 'medium' | 'high';
  };
}

// --- Declared Response Types (Discriminated Union) ---
interface TextBlock {
  type: 'text';
  text: string;
}

interface ThinkingBlock {
  type: 'thinking';
  thinking: string;
  signature: string;
}

interface UnknownBlock {
  type: string;
  [key: string]: unknown;
}

type ContentBlock = TextBlock | ThinkingBlock | UnknownBlock;

interface MessagesResponse {
  id: string;
  type: 'message';
  role: 'assistant';
  model: string;
  content: ContentBlock[];
  stop_reason: 'end_turn' | 'max_tokens' | 'stop_sequence' | 'tool_use' | null;
  usage: {
    input_tokens: number;
    output_tokens: number;
  };
}

interface AnthropicErrorResponse {
  type: 'error';
  error: {
    type: string;
    message: string;
  };
}

// --- Type Guard ---
function isTextBlock(block: ContentBlock): block is TextBlock {
  return block.type === 'text' && typeof (block as TextBlock).text === 'string';
}

function isMessagesResponse(data: unknown): data is MessagesResponse {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as MessagesResponse).type === 'message' &&
    Array.isArray((data as MessagesResponse).content)
  );
}
// --- API Call ---
export async function askHaiku(prompt: string): Promise<string> {
  const apiKey: string | undefined = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error('Missing ANTHROPIC_API_KEY environment variable');
  }

  const payload: MessagesRequest = {
    model: 'claude-haiku-5-5',
    max_tokens: 1024,
    messages: [{ role: 'user', content: prompt }],
  };


  const response: Response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorData = (await response.json()) as AnthropicErrorResponse;
    throw new Error(`Anthropic API Error (${response.status}): ${errorData.error?.message ?? response.statusText}`);
  }

  const data = (await response.json()) as MessagesResponse;

  if (!isMessagesResponse(data)) {
    throw new Error('Unexpected response shape from Anthropic API');
  }

  return data.content
    .filter(isTextBlock)
    .map((block: TextBlock) => block.text)
    .join('\n');
}

// // --- Example Usage ---
// async function main(): Promise<void> {
//   const reply: string = await askHaiku('Explain prompt caching in two sentences.');
//   console.log(reply);
// }

// main().catch(console.error);
