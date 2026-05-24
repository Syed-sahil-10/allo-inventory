import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Called by Vercel Cron every minute: { "path": "/api/cron/expire", "schedule": "* * * * *" }
// Protected by CRON_SECRET env var
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (
    process.env.CRON_SECRET &&
    authHeader !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();

  // Find all expired PENDING reservations
  const expired = await prisma.reservation.findMany({
    where: {
      status: "PENDING",
      expiresAt: { lt: now },
    },
  });

  if (expired.length === 0) {
    return NextResponse.json({ released: 0 });
  }

  // Release each one atomically
  let released = 0;
  for (const r of expired) {
    try {
      await prisma.$transaction(async (tx) => {
        const current = await tx.reservation.findUnique({
          where: { id: r.id },
        });
        if (!current || current.status !== "PENDING") return;

        await tx.stock.update({
          where: {
            productId_warehouseId: {
              productId: r.productId,
              warehouseId: r.warehouseId,
            },
          },
          data: { reserved: { decrement: r.quantity } },
        });

        await tx.reservation.update({
          where: { id: r.id },
          data: { status: "RELEASED" },
        });
      });
      released++;
    } catch {
      // Log and continue — don't fail the whole batch
      console.error(`Failed to expire reservation ${r.id}`);
    }
  }

  return NextResponse.json({ released });
}
