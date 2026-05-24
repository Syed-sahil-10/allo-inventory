"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Package, Warehouse, AlertCircle, Loader2 } from "lucide-react";

interface StockEntry {
  warehouseId: string;
  warehouseName: string;
  warehouseLocation: string;
  total: number;
  reserved: number;
  available: number;
}

interface Product {
  id: string;
  name: string;
  description: string | null;
  sku: string;
  price: number;
  stocks: StockEntry[];
}

export default function ProductsPage() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reserving, setReserving] = useState<string | null>(null); // "productId:warehouseId"
  const [reserveError, setReserveError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/products")
      .then((r) => r.json())
      .then(setProducts)
      .catch(() => setError("Failed to load products"))
      .finally(() => setLoading(false));
  }, []);

  async function handleReserve(productId: string, warehouseId: string) {
    const key = `${productId}:${warehouseId}`;
    setReserving(key);
    setReserveError(null);

    try {
      const res = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, warehouseId, quantity: 1 }),
      });

      const data = await res.json();

      if (!res.ok) {
        setReserveError(data.error ?? "Reservation failed");
        return;
      }

      router.push(`/reservation/${data.id}`);
    } catch {
      setReserveError("Network error. Please try again.");
    } finally {
      setReserving(null);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="animate-spin text-gray-400" size={32} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="flex items-center gap-2 text-red-600">
          <AlertCircle size={20} />
          <span>{error}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center gap-3">
          <Package className="text-indigo-600" size={24} />
          <h1 className="text-xl font-semibold text-gray-900">Allo Inventory</h1>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8">
        {reserveError && (
          <div className="mb-6 flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-red-700">
            <AlertCircle size={16} />
            <span className="text-sm">{reserveError}</span>
            <button
              onClick={() => setReserveError(null)}
              className="ml-auto text-red-400 hover:text-red-600"
            >
              ✕
            </button>
          </div>
        )}

        <h2 className="text-2xl font-bold text-gray-900 mb-6">Products</h2>

        <div className="grid gap-6">
          {products.map((product) => (
            <div
              key={product.id}
              className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-gray-100">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900">
                      {product.name}
                    </h3>
                    {product.description && (
                      <p className="text-sm text-gray-500 mt-0.5">
                        {product.description}
                      </p>
                    )}
                    <span className="inline-block mt-1 text-xs font-mono text-gray-400 bg-gray-100 px-2 py-0.5 rounded">
                      SKU: {product.sku}
                    </span>
                  </div>
                  <span className="text-lg font-bold text-indigo-600">
                    ₹{product.price.toLocaleString("en-IN")}
                  </span>
                </div>
              </div>

              <div className="px-6 py-4">
                <div className="flex items-center gap-1.5 mb-3 text-xs font-medium text-gray-500 uppercase tracking-wide">
                  <Warehouse size={12} />
                  <span>Stock by Warehouse</span>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {product.stocks.map((stock) => {
                    const key = `${product.id}:${stock.warehouseId}`;
                    const isReserving = reserving === key;
                    const outOfStock = stock.available === 0;

                    return (
                      <div
                        key={stock.warehouseId}
                        className="flex items-center justify-between rounded-lg border border-gray-100 bg-gray-50 px-4 py-3"
                      >
                        <div>
                          <p className="text-sm font-medium text-gray-800">
                            {stock.warehouseName}
                          </p>
                          <p className="text-xs text-gray-400">
                            {stock.warehouseLocation}
                          </p>
                          <div className="mt-1 flex items-center gap-2 text-xs">
                            <span
                              className={
                                outOfStock
                                  ? "text-red-500 font-medium"
                                  : stock.available <= 2
                                  ? "text-amber-600 font-medium"
                                  : "text-green-600 font-medium"
                              }
                            >
                              {outOfStock
                                ? "Out of stock"
                                : `${stock.available} available`}
                            </span>
                            {stock.reserved > 0 && (
                              <span className="text-gray-400">
                                ({stock.reserved} reserved)
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          onClick={() =>
                            handleReserve(product.id, stock.warehouseId)
                          }
                          disabled={outOfStock || isReserving}
                          className="ml-3 flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {isReserving ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : null}
                          Reserve
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
