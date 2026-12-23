import { ImageResponse } from "next/og";
import { NextResponse } from "next/server";
import {
  gardenCardPayloadSchema,
  renderGardenCardElement,
} from "@/presentation/features/share/garden-card";

const MAX_REQUEST_BYTES = 16 * 1024;

export async function POST(request: Request) {
  let rawText: string;
  try {
    const buffer = await request.arrayBuffer();
    if (buffer.byteLength > MAX_REQUEST_BYTES) {
      return NextResponse.json(
        { error: "Garden card payload is too large." },
        { status: 413 },
      );
    }
    rawText = new TextDecoder().decode(buffer);
  } catch {
    return NextResponse.json({ error: "Could not read request body." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const parsed = gardenCardPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid garden card payload." }, { status: 400 });
  }

  try {
    const image = new ImageResponse(renderGardenCardElement(parsed.data), {
      width: 1200,
      height: 630,
    });
    const pngBytes = await image.arrayBuffer();
    return new Response(pngBytes, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Content-Disposition": 'attachment; filename="sproutine-garden.png"',
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to render garden card image." },
      { status: 500 },
    );
  }
}
