import { exec } from "child_process";
import { promisify } from "util";
import { readFile } from "fs/promises";
import { SwipeVector } from "./types";

const execAsync = promisify(exec);

const SCREENSHOT_TMP_PATH = "/tmp/argus-frame.png";
const POST_ACTION_SLEEP_MS = 1200;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Bridge to iOS Simulator via xcrun simctl commands.
 * Handles screenshot capture and UI interactions (tap, swipe, input, etc.).
 * All commands target the currently booted simulator.
 *
 * Critical: Sleeps 1200ms after every action to allow React Native UI to settle.
 */
export class SimulatorBridge {
  private readonly sleepMs: number;

  constructor(sleepMs: number = POST_ACTION_SLEEP_MS) {
    this.sleepMs = sleepMs;
  }

  /**
   * Captures a PNG screenshot from the booted simulator.
   * @returns PNG image buffer
   * @throws Error if simulator is not booted or screenshot command fails
   */
  async screenshot(): Promise<Buffer> {
    try {
      await execAsync(
        `xcrun simctl io booted screenshot ${SCREENSHOT_TMP_PATH}`,
      );
      const buffer = await readFile(SCREENSHOT_TMP_PATH);
      return buffer;
    } catch (error) {
      throw new Error(
        `Simulator screenshot failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Taps at the specified coordinates on the simulator screen.
   * Coordinates are in iOS logical points (not pixels).
   * Automatically sleeps after tap to allow UI to settle.
   * @param coords - { x, y } in logical points (iPhone 15 Pro: 393×852pt)
   */
  async tap(coords: { x: number; y: number }): Promise<void> {
    try {
      await execAsync(`xcrun simctl io booted tap ${coords.x} ${coords.y}`);
      await sleep(this.sleepMs);
    } catch (error) {
      throw new Error(
        `Simulator tap failed at (${coords.x}, ${coords.y}): ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Performs a swipe gesture from start to end coordinates.
   * @param vec - Swipe vector with startX, startY, endX, endY
   */
  async swipe(vec: SwipeVector): Promise<void> {
    try {
      await execAsync(
        `xcrun simctl io booted swipe ${vec.startX} ${vec.startY} ${vec.endX} ${vec.endY}`,
      );
      await sleep(this.sleepMs);
    } catch (error) {
      throw new Error(
        `Simulator swipe failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Types text into the currently focused input field.
   * Requires keyboard to be visible and focused.
   * @param text - Text to input (single quotes are escaped automatically)
   */
  async input(text: string): Promise<void> {
    const escaped = text.replace(/'/g, "'\\''");
    try {
      await execAsync(`xcrun simctl io booted input text '${escaped}'`);
      await sleep(this.sleepMs);
    } catch (error) {
      throw new Error(
        `Simulator input failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Presses the iOS home button.
   * Used for navigation back or returning to home screen.
   */
  async back(): Promise<void> {
    try {
      await execAsync("xcrun simctl io booted button home");
      await sleep(this.sleepMs);
    } catch (error) {
      throw new Error(
        `Simulator back/home failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Scrolls by performing a swipe gesture.
   * Alias for swipe() method.
   * @param vec - Swipe vector defining scroll direction and distance
   */
  async scroll(vec: SwipeVector): Promise<void> {
    return this.swipe(vec);
  }
}
