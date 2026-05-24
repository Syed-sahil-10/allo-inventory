import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const result = await prisma.$transaction(async (tx) => {
    const reservation = await tx.reservation.findUnique({ where: { id } });

    if (!reservation) {
      return { error: "Reservation not found", status: 404 };
    }

    if (reservation.status !== "PENDING") {
      // Already released or confirmed — return current state
      return { reservation, status: 200 };
    }

    await tx.stock.update({
      where: {
        productId_warehouseId: {
          productId: reservation.productId,
          warehouseId: reservation.warehouseId,
        },
      },
      data: { reserved: { decrement: reservation.quantity } },
    });

    const updated = await tx.reservation.update({
      where: { id },
      data: { status: "RELEASED" },
    });

    return { reservation: updated, status: 200 };
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result.reservation, { status: 200 });
}
