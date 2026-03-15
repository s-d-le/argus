# Cross-Step Context: Testing Guide

## Overview

Argus now supports **cross-step context validation** — the AI can extract data from one step and use it as a guardrail to verify data consistency in subsequent steps.

This solves the problem: "I clicked on court ABC in step 1, but the AI can't verify that step 2's detail screen shows court ABC (not XYZ)."

---

## How It Works

### Architecture

1. **Step N extracts data** → AI returns `extractedData: { "courtName": "ABC", "price": "$50" }`
2. **Step N+1 receives context** → AI gets `previousStepData` in the prompt
3. **Step N+1 validates** → AI verifies the detail screen shows "ABC" (not "XYZ")

### Flow

```
Step 1: Tap on court "ABC"
  ↓ extractedData: { courtName: "ABC" }
  
Step 2: Verify court details (receives previousStepData)
  ↓ AI checks: Does screen show "ABC"?
  ↓ If shows "XYZ" → confidence drops, reasoning explains mismatch
```

---

## Testing Your Scenario

### Example Flow YAML

```yaml
name: court-validation-test
app: com.ledevelopment.kourt
description: Test cross-step context validation
goal: Verify court details match the tapped court
steps:
  - instruction: "Tap on the first court listing and extract its name"
  - instruction: "Verify the court detail screen shows the same court name from the previous step"
    assert: true
```

### What the AI Will Do

**Step 1:**
- Sees the court list
- Taps on first court (e.g., "ABC Tennis Club")
- Returns: `extractedData: { "courtName": "ABC Tennis Club" }`

**Step 2:**
- Receives: `previousStepData: { "courtName": "ABC Tennis Club" }`
- Sees the detail screen
- **If screen shows "ABC Tennis Club"** → confidence 0.90+, PASS
- **If screen shows "XYZ Sports Center"** → confidence drops to 0.50-0.70, reasoning: "Court name mismatch: expected 'ABC Tennis Club' but screen shows 'XYZ Sports Center'"

---

## How to Test

### 1. Run a Flow with Context

```bash
npx tsx packages/agent/index.ts run --flow court-validation-test
```

### 2. Check the Dashboard

```bash
npm run dev --workspace=@argus/dashboard
# Open http://localhost:3000
```

**Look for:**
- Step 1's `extractedData` field (should show extracted court name)
- Step 2's `reasoning` field (should mention validation against previous step)
- Step 2's `confidence` score (should be LOW/INCONCLUSIVE if mismatch detected)

### 3. Review MongoDB Records

```bash
mongosh argus
db.steprecords.find({}, { stepIndex: 1, extractedData: 1, reasoning: 1 }).pretty()
```

---

## Expected Behavior

### ✅ Successful Validation

**Step 1 extracts:**
```json
{
  "extractedData": {
    "courtName": "ABC Tennis Club",
    "address": "123 Main St"
  }
}
```

**Step 2 validates:**
```json
{
  "confidence": 0.92,
  "reasoning": "Court detail screen loaded correctly. Court name 'ABC Tennis Club' matches previous step. Address '123 Main St' is visible.",
  "action": "assert"
}
```

### ❌ Validation Failure (Mismatch Detected)

**Step 1 extracts:**
```json
{
  "extractedData": {
    "courtName": "ABC Tennis Club"
  }
}
```

**Step 2 detects mismatch:**
```json
{
  "confidence": 0.55,
  "reasoning": "Court detail screen shows 'XYZ Sports Center' but previous step extracted 'ABC Tennis Club'. Data mismatch detected.",
  "action": "assert",
  "uiAnomaly": true,
  "anomalyDescription": "Court name does not match the tapped court from previous step"
}
```

**Outcome:** INCONCLUSIVE or FLAGGED (requires human review)

---

## Writing Effective Instructions

### ❌ Bad (No Context Extraction)

```yaml
steps:
  - instruction: "Tap on the first court"
  - instruction: "Verify court details are visible"
```

**Problem:** Step 2 can't validate which court should be shown.

### ✅ Good (Explicit Extraction)

```yaml
steps:
  - instruction: "Tap on the first court listing and extract its name"
  - instruction: "Verify the court detail screen shows the same court name from the previous step"
```

**Why:** Tells the AI to extract data and use it for validation.

### ✅ Better (Specific Data Points)

```yaml
steps:
  - instruction: "Tap on the first court and extract: court name, price, and address"
  - instruction: "Verify the detail screen displays the correct court name, price, and address from the previous step"
```

---

## Limitations

1. **Only previous step context** — Currently, only the immediately previous step's data is passed (not entire flow history)
2. **AI extraction accuracy** — The AI must correctly identify and extract data from screenshots
3. **Token cost** — Passing context adds ~50-100 tokens per step
4. **No explicit assertions** — The AI uses context as a "guardrail" but doesn't fail hard on mismatches (it lowers confidence instead)

---

## Debugging Tips

### Low Confidence on Validation Steps

**Check:**
1. Was `extractedData` populated in the previous step?
2. Is the instruction clear about what to validate?
3. Is the data actually visible in the screenshot?

**Fix:**
- Make extraction instructions more explicit
- Increase `POST_ACTION_SLEEP_MS` if screens load slowly
- Review screenshots in dashboard to verify visibility

### No extractedData in Previous Step

**Cause:** AI didn't extract data (instruction wasn't clear, or nothing to extract)

**Fix:**
- Add explicit extraction instruction: "...and extract the court name"
- Check AI's `reasoning` field to see why it didn't extract

### Context Not Being Used

**Cause:** Validation instruction doesn't mention "previous step"

**Fix:**
- Update instruction to reference previous step data
- Example: "Verify the name matches the previous step"

---

## Schema Changes

### AgentStepResult
```typescript
{
  // ... existing fields
  extractedData?: Record<string, string>;  // NEW: Data to pass to next step
}
```

### StepRecord (MongoDB)
```typescript
{
  // ... existing fields
  extractedData?: Record<string, string>;  // NEW: Stored in DB
}
```

### AgentCore.analyzeStep()
```typescript
async analyzeStep(
  screenshot: Buffer,
  instruction: string,
  stepIndex: number,
  totalSteps: number,
  flowGoal: string,
  previousStepData?: Record<string, string>,  // NEW: Context from previous step
): Promise<AnalyzeStepResponse>
```

---

## Next Steps

1. **Test with your court scenario** — Create a flow that extracts court name in step 1 and validates in step 2
2. **Review dashboard** — Check if `extractedData` and validation reasoning appear correctly
3. **Iterate on instructions** — Refine prompts based on AI's extraction accuracy
4. **Monitor confidence scores** — INCONCLUSIVE/FLAGGED steps indicate potential mismatches

---

## Example Test Flow

```yaml
name: kourt-court-validation
app: com.ledevelopment.kourt
description: Validate court details match the selected court
goal: Ensure court detail screen shows correct information
steps:
  - instruction: "Tap on the first court listing in the list and extract the court name"
  - instruction: "Wait for the court detail screen to load"
  - instruction: "Verify the court detail screen displays the same court name from step 1. If the name doesn't match, flag as anomaly."
    assert: true
```

**Expected Result:**
- Step 1: `extractedData: { "courtName": "ABC Tennis Club" }`
- Step 2: Confidence HIGH if name matches, LOW/INCONCLUSIVE if mismatch
- Step 3: Validates name consistency, flags if different

This architecture enables true end-to-end validation across screens! 🎯
