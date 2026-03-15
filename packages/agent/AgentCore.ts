import Anthropic from "@anthropic-ai/sdk";
import sharp from "sharp";
import { AgentStepResult } from "./types";

const SCREENSHOT_WIDTH = 540;
const MAX_TOKENS = 300;
const MODEL = "claude-haiku-4-5";

const SYSTEM_PROMPT = `You are a mobile UI test automation agent for iOS simulators.

RULES:
- Respond ONLY with valid JSON matching the schema below. No prose, no markdown.
- CRITICAL: All string values must have quotes and newlines properly escaped. Use \\n for newlines, \\" for quotes.
- Keep reasoning concise (under 200 characters) to avoid JSON formatting issues.
- confidence must reflect genuine certainty. Use 0.85+ only when the target element is clearly visible and unambiguous. Use below 0.60 if the screen is loading, transitioning, or you cannot clearly identify where to act.
- Never guess coordinates. If uncertain, set confidence to 0.40.
- uiAnomaly is true if: layout broken, elements overlap, unexpected error state, missing required elements, blank screen.
- Coordinates are in iOS logical points (not pixels). The simulator is iPhone 15 Pro: 393pt wide × 852pt tall.
- If previousStepData is provided, use it as a guardrail to verify data consistency across screens.
- extractedData: Extract key information from the current screen (e.g., names, IDs, values) that might be needed for validation in subsequent steps. Use clear keys like "courtName", "price", "address".

RESPONSE SCHEMA (respond with ONLY this JSON, nothing else):
{
  "action": "tap" | "swipe" | "input" | "scroll" | "assert" | "back",
  "coordinates": { "x": number, "y": number } | null,
  "swipeVector": { "startX": number, "startY": number, "endX": number, "endY": number } | null,
  "inputText": string | null,
  "confidence": number,
  "reasoning": string,
  "uiAnomaly": boolean,
  "anomalyDescription": string | null,
  "extractedData": { [key: string]: string } | null
}`;

const INCONCLUSIVE_FALLBACK: AgentStepResult = {
  action: "assert",
  confidence: 0,
  reasoning: "Failed to parse AI response",
  uiAnomaly: false,
};

export interface AnalyzeStepResponse {
  result: AgentStepResult;
  inputTokens: number;
  outputTokens: number;
}

/**
 * Core AI agent that analyzes screenshots and decides actions.
 * Uses Claude Opus 4.5 vision model with prompt caching for token efficiency.
 *
 * Key optimizations:
 * - Resizes screenshots to 540px wide WebP before encoding
 * - Caches system prompt via cache_control: { type: "ephemeral" }
 * - No conversation history (stateless per-step analysis)
 */
export class AgentCore {
  private readonly client: Anthropic;

  constructor(apiKey?: string) {
    this.client = new Anthropic({
      apiKey: apiKey ?? process.env.ANTHROPIC_API_KEY,
    });
  }

  /**
   * Attempts to fix common JSON formatting issues.
   * Handles unterminated strings, trailing commas, and unescaped quotes.
   */
  private cleanupMalformedJson(jsonText: string): string {
    let cleaned = jsonText;

    // Fix unterminated strings by finding the last quote and ensuring proper closure
    // This is a heuristic approach - looks for common patterns

    // Remove any trailing incomplete JSON (after last complete })
    const lastBrace = cleaned.lastIndexOf("}");
    if (lastBrace !== -1 && lastBrace < cleaned.length - 1) {
      cleaned = cleaned.substring(0, lastBrace + 1);
    }

    // Fix common issues with unescaped quotes in strings
    // This is a simplified fix - replace unescaped quotes within string values
    cleaned = cleaned.replace(
      /: "([^"]*)"([^,}\]])/g,
      (match, content, after) => {
        // If there's a character after the quote that's not a comma/brace, the quote might be unescaped
        if (after && after !== "," && after !== "}" && after !== "]") {
          return `: "${content}\\"${after}`;
        }
        return match;
      },
    );

    // Remove trailing commas before closing braces/brackets
    cleaned = cleaned.replace(/,(\s*[}\]])/g, "$1");

    return cleaned;
  }

  /**
   * Builds the prompt text with optional previous step data for cross-step validation.
   */
  private buildPromptText(
    stepIndex: number,
    totalSteps: number,
    instruction: string,
    flowGoal: string,
    previousStepData?: Record<string, string>,
  ): string {
    let prompt = `Step ${stepIndex + 1} of ${totalSteps}: "${instruction}"\n\nFlow goal: ${flowGoal}`;

    if (previousStepData && Object.keys(previousStepData).length > 0) {
      prompt += `\n\nPrevious step data (use as guardrail for validation):\n${JSON.stringify(previousStepData, null, 2)}`;
    }

    return prompt;
  }

  /**
   * Analyzes a screenshot and determines the next action to take.
   *
   * Process:
   * 1. Resize screenshot to 540px wide WebP
   * 2. Base64 encode
   * 3. Send to Claude with cached system prompt
   * 4. Parse JSON response
   * 5. Return action + token usage
   *
   * @param screenshot - Raw PNG screenshot buffer from simulator
   * @param instruction - Human-readable step instruction
   * @param stepIndex - 0-indexed step number
   * @param totalSteps - Total number of steps in flow
   * @param flowGoal - Overall goal of the test flow
   * @returns Action to execute, confidence score, and token usage
   */
  async analyzeStep(
    screenshot: Buffer,
    instruction: string,
    stepIndex: number,
    totalSteps: number,
    flowGoal: string,
    previousStepData?: Record<string, string>,
  ): Promise<AnalyzeStepResponse> {
    const resizedBuffer = await sharp(screenshot)
      .resize(SCREENSHOT_WIDTH)
      .webp()
      .toBuffer();

    const screenshotBase64 = resizedBuffer.toString("base64");

    try {
      const response = await this.client.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: [
          {
            type: "text" as const,
            text: SYSTEM_PROMPT,
            cache_control: { type: "ephemeral" as const },
          },
        ],
        messages: [
          {
            role: "user" as const,
            content: [
              {
                type: "image" as const,
                source: {
                  type: "base64" as const,
                  media_type: "image/webp" as const,
                  data: screenshotBase64,
                },
              },
              {
                type: "text" as const,
                text: this.buildPromptText(
                  stepIndex,
                  totalSteps,
                  instruction,
                  flowGoal,
                  previousStepData,
                ),
              },
            ],
          },
        ],
      });

      const inputTokens = response.usage.input_tokens;
      const outputTokens = response.usage.output_tokens;

      const textBlock = response.content[0];
      if (textBlock.type !== "text") {
        return {
          result: {
            ...INCONCLUSIVE_FALLBACK,
            reasoning: "No text block in response",
          },
          inputTokens,
          outputTokens,
        };
      }

      // Strip markdown code fences if present (```json ... ``` or ``` ... ```)
      let jsonText = textBlock.text.trim();
      if (jsonText.startsWith("```")) {
        jsonText = jsonText
          .replace(/^```(?:json)?\n?/, "")
          .replace(/\n?```$/, "");
      }

      // Try to parse JSON, with fallback for common issues
      let parsed: AgentStepResult;
      try {
        parsed = JSON.parse(jsonText) as AgentStepResult;
      } catch (parseError) {
        // Attempt to fix common JSON issues
        const cleaned = this.cleanupMalformedJson(jsonText);
        try {
          parsed = JSON.parse(cleaned) as AgentStepResult;
          console.warn(`[AgentCore] JSON repaired successfully`);
        } catch (secondError) {
          // If still failing, log the raw response for debugging
          console.error(`[AgentCore] Raw response: ${jsonText.slice(0, 500)}`);
          throw parseError; // Throw original error
        }
      }

      return { result: parsed, inputTokens, outputTokens };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[AgentCore] API/parse error: ${message}`);

      return {
        result: {
          ...INCONCLUSIVE_FALLBACK,
          reasoning: `API error: ${message.slice(0, 80)}`,
        },
        inputTokens: 0,
        outputTokens: 0,
      };
    }
  }
}
