import { Router, type Request, type Response, type IRouter } from "express";
import { openai as defaultOpenai } from "@workspace/integrations-openai-ai-server";
import { anthropic as defaultAnthropic } from "@workspace/integrations-anthropic-ai";
import type OpenAI from "openai";
import type Anthropic from "@anthropic-ai/sdk";

const router: IRouter = Router();

const OPENAI_MODELS = [
  "gpt-5.2",
  "gpt-5-mini",
  "gpt-5-nano",
  "o4-mini",
  "o3",
];

const ANTHROPIC_MODELS = [
  "claude-opus-4-6",
  "claude-sonnet-4-6",
  "claude-haiku-4-5",
];

function getOpenAIClient(): OpenAI {
  return defaultOpenai;
}

function getAnthropicClient(): Anthropic {
  return defaultAnthropic;
}

function verifyBearer(req: Request, res: Response): boolean {
  const auth = req.headers.authorization ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!process.env.PROXY_API_KEY || token !== process.env.PROXY_API_KEY) {
    res.status(401).json({ error: { message: "Unauthorized", type: "authentication_error" } });
    return false;
  }
  return true;
}

function isOpenAIModel(model: string): boolean {
  return model.startsWith("gpt-") || model.startsWith("o");
}

function isAnthropicModel(model: string): boolean {
  return model.startsWith("claude-");
}

type AnthropicTool = {
  name: string;
  description?: string;
  input_schema: Record<string, unknown>;
};

type OpenAITool = {
  type: "function";
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
};

type AnthropicToolChoice =
  | { type: "auto" }
  | { type: "any" }
  | { type: "tool"; name: string };

type OpenAIToolChoice = "auto" | "none" | "required" | { type: "function"; function: { name: string } };

function openaiToolsToAnthropic(tools: OpenAITool[]): AnthropicTool[] {
  return tools.map((t) => ({
    name: t.function.name,
    description: t.function.description,
    input_schema: (t.function.parameters ?? {}) as Record<string, unknown>,
  }));
}

function openaiToolChoiceToAnthropic(
  tc: OpenAIToolChoice,
): AnthropicToolChoice {
  if (tc === "auto" || tc === "none") return { type: "auto" };
  if (tc === "required") return { type: "any" };
  if (typeof tc === "object" && tc.type === "function") {
    return { type: "tool", name: tc.function.name };
  }
  return { type: "auto" };
}

type OpenAIMessage = {
  role: string;
  content: unknown;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
  name?: string;
};

type AnthropicContent =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool_use_id: string; content: string };

type AnthropicMessage = {
  role: "user" | "assistant";
  content: string | AnthropicContent[];
};

function openaiMessagesToAnthropic(
  messages: OpenAIMessage[],
): { system: string | undefined; messages: AnthropicMessage[] } {
  let system: string | undefined;
  const result: AnthropicMessage[] = [];

  for (const msg of messages) {
    if (msg.role === "system") {
      system = typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content);
      continue;
    }

    if (msg.role === "tool") {
      const content: AnthropicContent[] = [
        {
          type: "tool_result",
          tool_use_id: msg.tool_call_id ?? "",
          content: typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content),
        },
      ];
      if (result.length > 0 && result[result.length - 1].role === "user") {
        const last = result[result.length - 1];
        if (Array.isArray(last.content)) {
          last.content.push(...content);
        } else {
          last.content = [{ type: "text", text: last.content as string }, ...content];
        }
      } else {
        result.push({ role: "user", content });
      }
      continue;
    }

    if (msg.role === "assistant") {
      const parts: AnthropicContent[] = [];
      if (msg.content) {
        parts.push({ type: "text", text: typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content) });
      }
      if (msg.tool_calls) {
        for (const tc of msg.tool_calls) {
          let input: Record<string, unknown> = {};
          try {
            input = JSON.parse(tc.function.arguments) as Record<string, unknown>;
          } catch {
            input = { raw: tc.function.arguments };
          }
          parts.push({
            type: "tool_use",
            id: tc.id,
            name: tc.function.name,
            input,
          });
        }
      }
      result.push({ role: "assistant", content: parts.length === 1 && parts[0].type === "text" ? parts[0].text : parts });
      continue;
    }

    if (msg.role === "user") {
      result.push({
        role: "user",
        content: typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content),
      });
    }
  }

  return { system, messages: result };
}

type AnthropicResponseContent =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> };

function anthropicContentToOpenAIToolCalls(
  content: AnthropicResponseContent[],
): Array<{ id: string; type: "function"; function: { name: string; arguments: string } }> {
  return content
    .filter((c): c is Extract<AnthropicResponseContent, { type: "tool_use" }> => c.type === "tool_use")
    .map((c) => ({
      id: c.id,
      type: "function" as const,
      function: {
        name: c.name,
        arguments: JSON.stringify(c.input),
      },
    }));
}

function anthropicStopReasonToOpenAI(reason: string | null): string {
  if (reason === "tool_use") return "tool_calls";
  if (reason === "end_turn") return "stop";
  if (reason === "max_tokens") return "length";
  return "stop";
}

router.get("/v1/models", (req: Request, res: Response) => {
  if (!verifyBearer(req, res)) return;

  const allModels = [...OPENAI_MODELS, ...ANTHROPIC_MODELS];
  const now = Math.floor(Date.now() / 1000);

  res.json({
    object: "list",
    data: allModels.map((id) => ({
      id,
      object: "model",
      created: now,
      owned_by: id.startsWith("claude-") ? "anthropic" : "openai",
    })),
  });
});

router.post("/v1/chat/completions", async (req: Request, res: Response) => {
  if (!verifyBearer(req, res)) return;

  const body = req.body as {
    model: string;
    messages: OpenAIMessage[];
    stream?: boolean;
    tools?: OpenAITool[];
    tool_choice?: OpenAIToolChoice;
    max_tokens?: number;
    max_completion_tokens?: number;
    temperature?: number;
    [key: string]: unknown;
  };

  const model = body.model;
  const stream = body.stream === true;

  try {
    if (isOpenAIModel(model)) {
      await handleOpenAIChatCompletions(req, res, body, stream);
    } else if (isAnthropicModel(model)) {
      await handleAnthropicViaChatCompletions(req, res, body, stream);
    } else {
      res.status(400).json({ error: { message: `Unknown model: ${model}`, type: "invalid_request_error" } });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!res.headersSent) {
      res.status(500).json({ error: { message, type: "api_error" } });
    }
  }
});

async function handleOpenAIChatCompletions(
  req: Request,
  res: Response,
  body: Record<string, unknown>,
  stream: boolean,
): Promise<void> {
  const openai = getOpenAIClient();

  if (stream) {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    const keepalive = setInterval(() => {
      res.write(": keepalive\n\n");
      if (typeof (res as unknown as { flush?: () => void }).flush === "function") {
        (res as unknown as { flush: () => void }).flush();
      }
    }, 5000);

    req.on("close", () => clearInterval(keepalive));

    try {
      const openaiStream = await openai.chat.completions.create({
        ...(body as Parameters<typeof openai.chat.completions.create>[0]),
        stream: true,
      });

      for await (const chunk of openaiStream) {
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
        if (typeof (res as unknown as { flush?: () => void }).flush === "function") {
          (res as unknown as { flush: () => void }).flush();
        }
      }
      res.write("data: [DONE]\n\n");
    } finally {
      clearInterval(keepalive);
      res.end();
    }
  } else {
    const result = await openai.chat.completions.create({
      ...(body as Parameters<typeof openai.chat.completions.create>[0]),
      stream: false,
    });
    res.json(result);
  }
}

async function handleAnthropicViaChatCompletions(
  req: Request,
  res: Response,
  body: {
    model: string;
    messages: OpenAIMessage[];
    stream?: boolean;
    tools?: OpenAITool[];
    tool_choice?: OpenAIToolChoice;
    max_tokens?: number;
    max_completion_tokens?: number;
    temperature?: number;
  },
  stream: boolean,
): Promise<void> {
  const anthropic = getAnthropicClient();
  const { system, messages: anthropicMessages } = openaiMessagesToAnthropic(body.messages);

  const maxTokens = body.max_completion_tokens ?? body.max_tokens ?? 8192;

  const anthropicParams: Parameters<typeof anthropic.messages.stream>[0] = {
    model: body.model,
    max_tokens: maxTokens,
    messages: anthropicMessages as Parameters<typeof anthropic.messages.stream>[0]["messages"],
    ...(system ? { system } : {}),
    ...(body.tools ? { tools: openaiToolsToAnthropic(body.tools) as Parameters<typeof anthropic.messages.stream>[0]["tools"] } : {}),
    ...(body.tool_choice ? { tool_choice: openaiToolChoiceToAnthropic(body.tool_choice) as Parameters<typeof anthropic.messages.stream>[0]["tool_choice"] } : {}),
  };

  if (stream) {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    const requestId = `chatcmpl-${Date.now()}`;
    const created = Math.floor(Date.now() / 1000);

    const keepalive = setInterval(() => {
      res.write(": keepalive\n\n");
      if (typeof (res as unknown as { flush?: () => void }).flush === "function") {
        (res as unknown as { flush: () => void }).flush();
      }
    }, 5000);

    req.on("close", () => clearInterval(keepalive));

    try {
      const anthropicStream = anthropic.messages.stream(anthropicParams);

      let currentToolCallIndex = 0;
      let inToolUse = false;
      let currentToolCallId = "";
      let currentToolName = "";
      let contentIndex = 0;

      const flushChunk = (chunk: unknown) => {
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
        if (typeof (res as unknown as { flush?: () => void }).flush === "function") {
          (res as unknown as { flush: () => void }).flush();
        }
      };

      for await (const event of anthropicStream) {
        if (event.type === "message_start") {
          flushChunk({
            id: requestId,
            object: "chat.completion.chunk",
            created,
            model: body.model,
            choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }],
          });
        } else if (event.type === "content_block_start") {
          contentIndex = event.index;
          if (event.content_block.type === "tool_use") {
            inToolUse = true;
            currentToolCallId = event.content_block.id;
            currentToolName = event.content_block.name;
            flushChunk({
              id: requestId,
              object: "chat.completion.chunk",
              created,
              model: body.model,
              choices: [{
                index: 0,
                delta: {
                  tool_calls: [{
                    index: currentToolCallIndex,
                    id: currentToolCallId,
                    type: "function",
                    function: { name: currentToolName, arguments: "" },
                  }],
                },
                finish_reason: null,
              }],
            });
          } else {
            inToolUse = false;
          }
        } else if (event.type === "content_block_delta") {
          if (event.delta.type === "text_delta") {
            flushChunk({
              id: requestId,
              object: "chat.completion.chunk",
              created,
              model: body.model,
              choices: [{ index: 0, delta: { content: event.delta.text }, finish_reason: null }],
            });
          } else if (event.delta.type === "input_json_delta") {
            flushChunk({
              id: requestId,
              object: "chat.completion.chunk",
              created,
              model: body.model,
              choices: [{
                index: 0,
                delta: {
                  tool_calls: [{
                    index: currentToolCallIndex,
                    function: { arguments: event.delta.partial_json },
                  }],
                },
                finish_reason: null,
              }],
            });
          }
        } else if (event.type === "content_block_stop") {
          if (inToolUse) {
            currentToolCallIndex++;
            inToolUse = false;
          }
          void contentIndex;
        } else if (event.type === "message_delta") {
          const finishReason = anthropicStopReasonToOpenAI(event.delta.stop_reason ?? null);
          flushChunk({
            id: requestId,
            object: "chat.completion.chunk",
            created,
            model: body.model,
            choices: [{ index: 0, delta: {}, finish_reason: finishReason }],
          });
        }
      }

      res.write("data: [DONE]\n\n");
    } finally {
      clearInterval(keepalive);
      res.end();
    }
  } else {
    const anthropicStream = anthropic.messages.stream(anthropicParams);
    const finalMessage = await anthropicStream.finalMessage();

    const textContent = finalMessage.content
      .filter((c): c is Anthropic.TextBlock => c.type === "text")
      .map((c) => c.text)
      .join("");

    const toolUseBlocks = finalMessage.content.filter(
      (c): c is Anthropic.ToolUseBlock => c.type === "tool_use",
    );

    const finishReason = anthropicStopReasonToOpenAI(finalMessage.stop_reason ?? null);

    const messageContent = textContent || null;
    const toolCalls = toolUseBlocks.length > 0
      ? anthropicContentToOpenAIToolCalls(toolUseBlocks as AnthropicResponseContent[])
      : undefined;

    res.json({
      id: `chatcmpl-${Date.now()}`,
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model: body.model,
      choices: [{
        index: 0,
        message: {
          role: "assistant",
          content: messageContent,
          ...(toolCalls ? { tool_calls: toolCalls } : {}),
        },
        finish_reason: finishReason,
      }],
      usage: {
        prompt_tokens: finalMessage.usage.input_tokens,
        completion_tokens: finalMessage.usage.output_tokens,
        total_tokens: finalMessage.usage.input_tokens + finalMessage.usage.output_tokens,
      },
    });
  }
}

router.post("/v1/messages", async (req: Request, res: Response) => {
  if (!verifyBearer(req, res)) return;

  const body = req.body as {
    model: string;
    messages: AnthropicMessage[];
    system?: string;
    tools?: AnthropicTool[];
    tool_choice?: AnthropicToolChoice;
    max_tokens?: number;
    stream?: boolean;
    [key: string]: unknown;
  };

  const model = body.model;
  const stream = body.stream === true;

  try {
    if (isAnthropicModel(model)) {
      await handleNativeAnthropicMessages(req, res, body, stream);
    } else if (isOpenAIModel(model)) {
      await handleOpenAIViaAnthropicMessages(req, res, body, stream);
    } else {
      res.status(400).json({ error: { message: `Unknown model: ${model}`, type: "invalid_request_error" } });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!res.headersSent) {
      res.status(500).json({ error: { message, type: "api_error" } });
    }
  }
});

async function handleNativeAnthropicMessages(
  req: Request,
  res: Response,
  body: Record<string, unknown>,
  stream: boolean,
): Promise<void> {
  const anthropic = getAnthropicClient();

  if (stream) {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    const keepalive = setInterval(() => {
      res.write(": keepalive\n\n");
      if (typeof (res as unknown as { flush?: () => void }).flush === "function") {
        (res as unknown as { flush: () => void }).flush();
      }
    }, 5000);

    req.on("close", () => clearInterval(keepalive));

    try {
      const anthropicStream = anthropic.messages.stream(
        body as Parameters<typeof anthropic.messages.stream>[0],
      );

      const nativeEvents = [
        "message_start",
        "content_block_start",
        "content_block_delta",
        "content_block_stop",
        "message_delta",
        "message_stop",
        "ping",
      ] as const;

      for await (const event of anthropicStream) {
        if (nativeEvents.includes(event.type as typeof nativeEvents[number])) {
          res.write(`event: ${event.type}\n`);
          res.write(`data: ${JSON.stringify(event)}\n\n`);
          if (typeof (res as unknown as { flush?: () => void }).flush === "function") {
            (res as unknown as { flush: () => void }).flush();
          }
        }
      }
    } finally {
      clearInterval(keepalive);
      res.end();
    }
  } else {
    const anthropicStream = anthropic.messages.stream(
      body as Parameters<typeof anthropic.messages.stream>[0],
    );
    const finalMessage = await anthropicStream.finalMessage();
    res.json(finalMessage);
  }
}

type AnthropicMessagesBody = {
  model: string;
  messages: AnthropicMessage[];
  system?: string;
  tools?: AnthropicTool[];
  tool_choice?: AnthropicToolChoice;
  max_tokens?: number;
  stream?: boolean;
};

function anthropicMessagesToOpenAI(
  messages: AnthropicMessage[],
  system?: string,
): OpenAIMessage[] {
  const result: OpenAIMessage[] = [];

  if (system) {
    result.push({ role: "system", content: system });
  }

  for (const msg of messages) {
    if (typeof msg.content === "string") {
      result.push({ role: msg.role, content: msg.content });
      continue;
    }

    const parts = msg.content as AnthropicContent[];

    if (msg.role === "user") {
      const toolResults = parts.filter((p): p is Extract<AnthropicContent, { type: "tool_result" }> => p.type === "tool_result");
      const texts = parts.filter((p): p is Extract<AnthropicContent, { type: "text" }> => p.type === "text");

      for (const tr of toolResults) {
        result.push({
          role: "tool",
          content: typeof tr.content === "string" ? tr.content : JSON.stringify(tr.content),
          tool_call_id: tr.tool_use_id,
        });
      }

      if (texts.length > 0) {
        result.push({ role: "user", content: texts.map((t) => t.text).join("\n") });
      }
    } else if (msg.role === "assistant") {
      const textParts = parts.filter((p): p is Extract<AnthropicContent, { type: "text" }> => p.type === "text");
      const toolUses = parts.filter((p): p is Extract<AnthropicContent, { type: "tool_use" }> => p.type === "tool_use");

      const assistantMsg: OpenAIMessage = {
        role: "assistant",
        content: textParts.map((t) => t.text).join("\n") || null,
      };

      if (toolUses.length > 0) {
        assistantMsg.tool_calls = toolUses.map((tu, i) => ({
          id: tu.id ?? `call_${i}`,
          type: "function" as const,
          function: {
            name: tu.name,
            arguments: JSON.stringify(tu.input),
          },
        }));
      }

      result.push(assistantMsg);
    }
  }

  return result;
}

function anthropicToolsToOpenAI(tools: AnthropicTool[]): OpenAITool[] {
  return tools.map((t) => ({
    type: "function" as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.input_schema,
    },
  }));
}

function anthropicToolChoiceToOpenAI(tc: AnthropicToolChoice): OpenAIToolChoice {
  if (tc.type === "auto") return "auto";
  if (tc.type === "any") return "required";
  if (tc.type === "tool") return { type: "function", function: { name: tc.name } };
  return "auto";
}

function openAIFinishReasonToAnthropic(reason: string | null): string {
  if (reason === "tool_calls") return "tool_use";
  if (reason === "length") return "max_tokens";
  return "end_turn";
}

async function handleOpenAIViaAnthropicMessages(
  req: Request,
  res: Response,
  body: AnthropicMessagesBody,
  stream: boolean,
): Promise<void> {
  const openai = getOpenAIClient();

  const openaiMessages = anthropicMessagesToOpenAI(body.messages, body.system);
  const maxTokens = body.max_tokens ?? 8192;

  const openaiParams: Parameters<typeof openai.chat.completions.create>[0] = {
    model: body.model,
    messages: openaiMessages as Parameters<typeof openai.chat.completions.create>[0]["messages"],
    max_completion_tokens: maxTokens,
    ...(body.tools ? { tools: anthropicToolsToOpenAI(body.tools) } : {}),
    ...(body.tool_choice ? { tool_choice: anthropicToolChoiceToOpenAI(body.tool_choice) } : {}),
  };

  if (stream) {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    const messageId = `msg_${Date.now()}`;
    const keepalive = setInterval(() => {
      res.write(": keepalive\n\n");
      if (typeof (res as unknown as { flush?: () => void }).flush === "function") {
        (res as unknown as { flush: () => void }).flush();
      }
    }, 5000);

    req.on("close", () => clearInterval(keepalive));

    const sendEvent = (eventType: string, data: unknown) => {
      res.write(`event: ${eventType}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
      if (typeof (res as unknown as { flush?: () => void }).flush === "function") {
        (res as unknown as { flush: () => void }).flush();
      }
    };

    try {
      const openaiStream = await openai.chat.completions.create({ ...openaiParams, stream: true });

      sendEvent("message_start", {
        type: "message_start",
        message: {
          id: messageId,
          type: "message",
          role: "assistant",
          content: [],
          model: body.model,
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 0, output_tokens: 0 },
        },
      });

      let blockIndex = 0;
      let inToolCall = false;
      const toolCallBlocks: Record<number, { id: string; name: string }> = {};

      for await (const chunk of openaiStream) {
        const delta = chunk.choices[0]?.delta;
        if (!delta) continue;

        if (delta.content) {
          if (!inToolCall) {
            if (blockIndex === 0 || inToolCall) {
              sendEvent("content_block_start", {
                type: "content_block_start",
                index: blockIndex,
                content_block: { type: "text", text: "" },
              });
            }
            sendEvent("content_block_delta", {
              type: "content_block_delta",
              index: blockIndex,
              delta: { type: "text_delta", text: delta.content },
            });
          }
        }

        if (delta.tool_calls) {
          for (const tc of delta.tool_calls) {
            const tcIndex = tc.index;
            if (!toolCallBlocks[tcIndex] && tc.id && tc.function?.name) {
              if (!inToolCall && blockIndex === 0) {
                sendEvent("content_block_stop", { type: "content_block_stop", index: blockIndex });
                blockIndex++;
              }
              inToolCall = true;
              toolCallBlocks[tcIndex] = { id: tc.id, name: tc.function.name };
              sendEvent("content_block_start", {
                type: "content_block_start",
                index: blockIndex + tcIndex,
                content_block: {
                  type: "tool_use",
                  id: tc.id,
                  name: tc.function.name,
                  input: {},
                },
              });
            }
            if (tc.function?.arguments) {
              sendEvent("content_block_delta", {
                type: "content_block_delta",
                index: blockIndex + tcIndex,
                delta: { type: "input_json_delta", partial_json: tc.function.arguments },
              });
            }
          }
        }

        if (chunk.choices[0]?.finish_reason) {
          sendEvent("content_block_stop", {
            type: "content_block_stop",
            index: inToolCall ? blockIndex + Object.keys(toolCallBlocks).length - 1 : blockIndex,
          });

          const stopReason = openAIFinishReasonToAnthropic(chunk.choices[0].finish_reason);
          sendEvent("message_delta", {
            type: "message_delta",
            delta: { stop_reason: stopReason, stop_sequence: null },
            usage: { output_tokens: 0 },
          });

          sendEvent("message_stop", { type: "message_stop" });
        }
      }
    } finally {
      clearInterval(keepalive);
      res.end();
    }
  } else {
    const result = await openai.chat.completions.create({ ...openaiParams, stream: false });
    const choice = result.choices[0];
    const msg = choice.message;

    const content: AnthropicResponseContent[] = [];

    if (msg.content) {
      content.push({ type: "text", text: msg.content });
    }

    if (msg.tool_calls) {
      for (const tc of msg.tool_calls) {
        let input: Record<string, unknown> = {};
        try { input = JSON.parse(tc.function.arguments) as Record<string, unknown>; } catch { input = {}; }
        content.push({ type: "tool_use", id: tc.id, name: tc.function.name, input });
      }
    }

    const stopReason = openAIFinishReasonToAnthropic(choice.finish_reason ?? null);

    res.json({
      id: `msg_${Date.now()}`,
      type: "message",
      role: "assistant",
      content,
      model: body.model,
      stop_reason: stopReason,
      stop_sequence: null,
      usage: {
        input_tokens: result.usage?.prompt_tokens ?? 0,
        output_tokens: result.usage?.completion_tokens ?? 0,
      },
    });
  }
}

export default router;
