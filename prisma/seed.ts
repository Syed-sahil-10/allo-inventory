import { PrismaClient } from "../app/generated/prisma";

const prisma = new PrismaClient();

async function main() {
  // Clean up
  await prisma.reservation.deleteMany();
  await prisma.stock.deleteMany();
  await prisma.product.deleteMany();
  await prisma.warehouse.deleteMany();

  // Warehouses
  const wh1 = await prisma.warehouse.create({
    data: { name: "Mumbai Central", location: "Mumbai, MH" },
  });
  const wh2 = await prisma.warehouse.create({
    data: { name: "Delhi North", location: "Delhi, DL" },
  });
  const wh3 = await prisma.warehouse.create({
    data: { name: "Bangalore South", location: "Bangalore, KA" },
  });

  // Products
  const products = await Promise.all([
    prisma.product.create({
      data: {
        name: "Wireless Headphones",
        description: "Premium noise-cancelling over-ear headphones",
        sku: "WH-001",
        price: 4999,
      },
    }),
    prisma.product.create({
      data: {
        name: "Mechanical Keyboard",
        description: "TKL mechanical keyboard with RGB backlight",
        sku: "KB-002",
        price: 3499,
      },
    }),
    prisma.product.create({
      data: {
        name: "USB-C Hub",
        description: "7-in-1 USB-C hub with HDMI and PD charging",
        sku: "HB-003",
        price: 1999,
      },
    }),
    prisma.product.create({
      data: {
        name: "Webcam HD",
        description: "1080p webcam with built-in microphone",
        sku: "WC-004",
        price: 2799,
      },
    }),
    prisma.product.create({
      data: {
        name: "Desk Lamp",
        description: "LED desk lamp with adjustable brightness",
        sku: "DL-005",
        price: 899,
      },
    }),
  ]);

  // Stock per product per warehouse
  const stockData = [
    // Headphones
    { productId: products[0].id, warehouseId: wh1.id, total: 10, reserved: 0 },
    { productId: products[0].id, warehouseId: wh2.id, total: 5, reserved: 0 },
    { productId: products[0].id, warehouseId: wh3.id, total: 1, reserved: 0 }, // scarce!
    // Keyboard
    { productId: products[1].id, warehouseId: wh1.id, total: 8, reserved: 0 },
    { productId: products[1].id, warehouseId: wh2.id, total: 12, reserved: 0 },
    // USB Hub
    { productId: products[2].id, warehouseId: wh1.id, total: 20, reserved: 0 },
    { productId: products[2].id, warehouseId: wh3.id, total: 15, reserved: 0 },
    // Webcam
    { productId: products[3].id, warehouseId: wh2.id, total: 3, reserved: 0 },
    { productId: products[3].id, warehouseId: wh3.id, total: 7, reserved: 0 },
    // Desk Lamp
    { productId: products[4].id, warehouseId: wh1.id, total: 25, reserved: 0 },
    { productId: products[4].id, warehouseId: wh2.id, total: 18, reserved: 0 },
    { productId: products[4].id, warehouseId: wh3.id, total: 0, reserved: 0 }, // out of stock
  ];

  await prisma.stock.createMany({ data: stockData });

  console.log("✅ Seed complete");
  console.log(`   ${products.length} products`);
  console.log(`   3 warehouses`);
  console.log(`   ${stockData.length} stock records`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
