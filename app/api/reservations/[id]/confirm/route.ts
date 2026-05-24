import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // --- Idempotency ---
  const idempotencyKey = req.headers.get("Idempotency-Key");
  if (idempotencyKey) {
    const existing = await prisma.idempotencyRecord.findUnique({
      where: { key: `confirm:${idempotencyKey}` },
    });
    if (existing) {
      return NextResponse.json(JSON.parse(existing.responseBody), {
        status: existing.statusCode,
        headers: { "Idempotency-Replayed": "true" },
      });
    }
  }

  let responseBody: unknown;
  let statusCode: number;

  const result = await prisma.$transaction(async (tx) => {
    const reservation = await tx.reservation.findUnique({ where: { id } });

    if (!reservation) {
      return { error: "Reservation not found", status: 404 };
    }

    if (reservation.status === "CONFIRMED") {
      return { reservation, status: 200 }; // already confirmed, idempotent
    }

    if (reservation.status === "RELEASED") {
      return { error: "Reservation has already been released", status: 410 };
    }

    if (new Date() > reservation.expiresAt) {
      // Lazy expiry: release the hold
      await tx.stock.update({
        where: {
          productId_warehouseId: {
            productId: reservation.productId,
            warehouseId: reservation.warehouseId,
          },
        },
        data: { reserved: { decrement: reservation.quantity } },
      });
      await tx.reservation.update({
        where: { id },
        data: { status: "RELEASED" },
      });
      return { error: "Reservation has expired", status: 410 };
    }

    // Confirm: stock is permanently decremented (reserved → sold)
    await tx.stock.update({
      where: {
        productId_warehouseId: {
          productId: reservation.productId,
          warehouseId: reservation.warehouseId,
        },
      },
      data: {
        total: { decrement: reservation.quantity },
        reserved: { decrement: reservation.quantity },
      },
    });

    const updated = await tx.reservation.update({
      where: { id },
      data: { status: "CONFIRMED" },
    });

    return { reservation: updated, status: 200 };
  });

  if ("error" in result) {
    responseBody = { error: result.error };
    statusCode = result.status;
  } else {
    responseBody = result.reservation;
    statusCode = result.status;
  }

  if (idempotencyKey) {
    await prisma.idempotencyRecord.upsert({
      where: { key: `confirm:${idempotencyKey}` },
      create: {
        key: `confirm:${idempotencyKey}`,
        statusCode,
        responseBody: JSON.stringify(responseBody),
      },
      update: {},
    });
  }

  return NextResponse.json(responseBody, { status: statusCode });
}
