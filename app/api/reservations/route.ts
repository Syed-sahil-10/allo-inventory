import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { acquireLock, releaseLock } from "@/lib/redis";
import { CreateReservationSchema } from "@/lib/schemas";

const RESERVATION_TTL_MINUTES = 10;

export async function POST(req: NextRequest) {
  // --- Idempotency ---
  const idempotencyKey = req.headers.get("Idempotency-Key");
  if (idempotencyKey) {
    const existing = await prisma.idempotencyRecord.findUnique({
      where: { key: idempotencyKey },
    });
    if (existing) {
      return NextResponse.json(JSON.parse(existing.responseBody), {
        status: existing.statusCode,
        headers: { "Idempotency-Replayed": "true" },
      });
    }
  }

  // --- Validate body ---
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = CreateReservationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { productId, warehouseId, quantity } = parsed.data;
  const lockKey = `lock:stock:${productId}:${warehouseId}`;

  // --- Acquire distributed lock ---
  const lockToken = await acquireLock(lockKey, 10_000);
  if (!lockToken) {
    return NextResponse.json(
      { error: "Another reservation is in progress. Please retry." },
      { status: 503 }
    );
  }

  let responseBody: unknown;
  let statusCode: number;

  try {
    // --- Atomic check-and-reserve inside a transaction ---
    const result = await prisma.$transaction(async (tx) => {
      const stock = await tx.stock.findUnique({
        where: { productId_warehouseId: { productId, warehouseId } },
      });

      if (!stock) {
        return { error: "Stock record not found", status: 404 };
      }

      const available = stock.total - stock.reserved;
      if (available < quantity) {
        return {
          error: `Not enough stock. Available: ${available}, requested: ${quantity}`,
          status: 409,
        };
      }

      // Increment reserved
      await tx.stock.update({
        where: { productId_warehouseId: { productId, warehouseId } },
        data: { reserved: { increment: quantity } },
      });

      const expiresAt = new Date(
        Date.now() + RESERVATION_TTL_MINUTES * 60 * 1000
      );

      const reservation = await tx.reservation.create({
        data: { productId, warehouseId, quantity, expiresAt },
      });

      return { reservation, status: 201 };
    });

    if ("error" in result) {
      responseBody = { error: result.error };
      statusCode = result.status;
    } else {
      responseBody = result.reservation;
      statusCode = 201;
    }
  } finally {
    await releaseLock(lockKey, lockToken);
  }

  // --- Store idempotency record ---
  if (idempotencyKey) {
    await prisma.idempotencyRecord.create({
      data: {
        key: idempotencyKey,
        statusCode,
        responseBody: JSON.stringify(responseBody),
      },
    });
  }

  return NextResponse.json(responseBody, { status: statusCode });
}
