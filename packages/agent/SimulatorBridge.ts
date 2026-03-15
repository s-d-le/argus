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
 * Bridge to iOS Simulator via xcrun simctl commands and cliclick.
 * Handles screenshot capture and UI interactions (tap, swipe, input, etc.).
 * All commands target the currently booted simulator.
 *
 * Note: simctl doesn't support tap/swipe natively, so we use cliclick
 * to simulate mouse clicks on the Simulator window.
 * Requires: brew install cliclick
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
   * Gets the Simulator window position using AppleScript.
   * Returns the top-left corner of the simulator content area (excluding title bar and bezel).
   */
  private async getSimulatorOffset(): Promise<{ x: number; y: number }> {
    const script = `
      tell application "Simulator" to activate
      delay 0.1
      tell application "System Events"
        tell process "Simulator"
          tell window 1
            set winPos to position
            return (item 1 of winPos) & "," & (item 2 of winPos)
          end tell
        end tell
      end tell
    `;
    const { stdout } = await execAsync(
      `osascript -e '${script.replace(/'/g, "'\\''")}' 2>&1`,
    );
    const [winX, winY] = stdout.trim().split(",").map(Number);

    // iPhone 15 Pro simulator: content starts ~100px from left, ~120px from top of window
    // (accounts for title bar and device bezel)
    return { x: winX + 100, y: winY + 120 };
  }

  /**
   * Taps at the specified coordinates on the simulator screen.
   * Uses cliclick to simulate a mouse click on the Simulator window.
   * Coordinates are in iOS logical points (not pixels).
   * Automatically sleeps after tap to allow UI to settle.
   * @param coords - { x, y } in logical points (iPhone 15 Pro: 393×852pt)
   */
  async tap(coords: { x: number; y: number }): Promise<void> {
    try {
      const offset = await this.getSimulatorOffset();
      const screenX = offset.x + coords.x;
      const screenY = offset.y + coords.y;

      // Use cliclick to click at the calculated screen position
      await execAsync(`cliclick c:${screenX},${screenY}`);
      await sleep(this.sleepMs);
    } catch (error) {
      throw new Error(
        `Simulator tap failed at (${coords.x}, ${coords.y}): ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Performs a swipe gesture from start to end coordinates.
   * Uses cliclick to simulate a mouse drag on the Simulator window.
   * @param vec - Swipe vector with startX, startY, endX, endY
   */
  async swipe(vec: SwipeVector): Promise<void> {
    try {
      const offset = await this.getSimulatorOffset();
      const startX = offset.x + vec.startX;
      const startY = offset.y + vec.startY;
      const endX = offset.x + vec.endX;
      const endY = offset.y + vec.endY;

      // Use cliclick to drag from start to end position
      await execAsync(`cliclick dd:${startX},${startY} du:${endX},${endY}`);
      await sleep(this.sleepMs);
    } catch (error) {
      throw new Error(
        `Simulator swipe failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Types text into the currently focused input field.
   * Uses simctl pbcopy + cliclick to paste text reliably.
   * Requires keyboard to be visible and focused.
   * @param text - Text to input
   */
  async input(text: string): Promise<void> {
    try {
      // Copy text to simulator pasteboard
      await execAsync(
        `echo '${text.replace(/'/g, "'\\''")}' | xcrun simctl pbcopy booted`,
      );

      // Simulate Cmd+V to paste using cliclick
      await execAsync(`cliclick kd:cmd t:v ku:cmd`);
      await sleep(this.sleepMs);
    } catch (error) {
      throw new Error(
        `Simulator input failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Presses the iOS home button.
   * Uses Cmd+Shift+H keyboard shortcut in Simulator via cliclick.
   * Used for navigation back or returning to home screen.
   */
  async back(): Promise<void> {
    try {
      // Simulate Cmd+Shift+H using cliclick
      await execAsync(`cliclick kd:cmd,shift t:h ku:shift,cmd`);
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
