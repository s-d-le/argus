import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import { resolve } from "path";

const SCREENSHOTS_DIR = resolve(
  process.cwd(),
  process.env.SCREENSHOTS_DIR || "../../screenshots",
);

export async function GET(
  _request: NextRequest,
  { params }: { params: { filename: string } },
) {
  try {
    const { filename } = params;

    if (filename.includes("..") || filename.includes("/")) {
      return NextResponse.json({ error: "Invalid filename" }, { status: 400 });
    }

    const filePath = resolve(SCREENSHOTS_DIR, filename);
    const buffer = await readFile(filePath);

    const contentType = filename.endsWith(".webp") ? "image/webp" : "image/png";

    return new NextResponse(buffer, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error as NodeJS.ErrnoException).code === "ENOENT"
    ) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[API] /screenshots error: ${message}`);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
