import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const reservation = await prisma.reservation.findUnique({ where: { id } });

  if (!reservation) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Lazy expiry check
  if (
    reservation.status === "PENDING" &&
    new Date() > reservation.expiresAt
  ) {
    const updated = await prisma.$transaction(async (tx) => {
      await tx.stock.update({
        where: {
          productId_warehouseId: {
            productId: reservation.productId,
            warehouseId: reservation.warehouseId,
          },
        },
        data: { reserved: { decrement: reservation.quantity } },
      });
      return tx.reservation.update({
        where: { id },
        data: { status: "RELEASED" },
      });
    });
    return NextResponse.json(updated);
  }

  return NextResponse.json(reservation);
}
