"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import {
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  ArrowLeft,
} from "lucide-react";

interface Reservation {
  id: string;
  productId: string;
  warehouseId: string;
  quantity: number;
  status: "PENDING" | "CONFIRMED" | "RELEASED";
  expiresAt: string;
  createdAt: string;
}

function useCountdown(expiresAt: string | null) {
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  useEffect(() => {
    if (!expiresAt) return;

    const tick = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [expiresAt]);

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  return { secondsLeft, minutes, seconds };
}

export default function ReservationPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { secondsLeft, minutes, seconds } = useCountdown(
    reservation?.status === "PENDING" ? reservation.expiresAt : null
  );

  const fetchReservation = useCallback(async () => {
    try {
      const res = await fetch(`/api/reservations/${id}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to load reservation");
        return;
      }
      setReservation(data);
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchReservation();
  }, [fetchReservation]);

  // Auto-refresh when timer hits 0 to pick up server-side expiry
  useEffect(() => {
    if (secondsLeft === 0 && reservation?.status === "PENDING") {
      const t = setTimeout(fetchReservation, 1500);
      return () => clearTimeout(t);
    }
  }, [secondsLeft, reservation?.status, fetchReservation]);

  async function handleConfirm() {
    setActionLoading(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/reservations/${id}/confirm`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error ?? "Confirmation failed");
        if (res.status === 410) {
          // Expired — refresh to show updated state
          await fetchReservation();
        }
        return;
      }
      setReservation(data);
    } catch {
      setActionError("Network error. Please try again.");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleCancel() {
    setActionLoading(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/reservations/${id}/release`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error ?? "Cancellation failed");
        return;
      }
      setReservation(data);
    } catch {
      setActionError("Network error. Please try again.");
    } finally {
      setActionLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="animate-spin text-gray-400" size={32} />
      </div>
    );
  }

  if (error || !reservation) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <AlertCircle className="mx-auto text-red-400 mb-3" size={40} />
          <p className="text-gray-700">{error ?? "Reservation not found"}</p>
          <button
            onClick={() => router.push("/")}
            className="mt-4 text-sm text-indigo-600 hover:underline"
          >
            Back to products
          </button>
        </div>
      </div>
    );
  }

  const isExpired =
    reservation.status === "PENDING" && secondsLeft === 0;
  const isPending = reservation.status === "PENDING" && !isExpired;
  const isConfirmed = reservation.status === "CONFIRMED";
  const isReleased =
    reservation.status === "RELEASED" || isExpired;

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-lg mx-auto flex items-center gap-3">
          <button
            onClick={() => router.push("/")}
            className="text-gray-400 hover:text-gray-600 transition"
          >
            <ArrowLeft size={20} />
          </button>
          <h1 className="text-xl font-semibold text-gray-900">Checkout</h1>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-6 py-10">
        {/* Status banner */}
        {isConfirmed && (
          <div className="mb-6 flex items-center gap-3 rounded-xl bg-green-50 border border-green-200 px-5 py-4">
            <CheckCircle2 className="text-green-500 shrink-0" size={24} />
            <div>
              <p className="font-semibold text-green-800">Order confirmed!</p>
              <p className="text-sm text-green-600">
                Your purchase was successful.
              </p>
            </div>
          </div>
        )}

        {isReleased && (
          <div className="mb-6 flex items-center gap-3 rounded-xl bg-gray-100 border border-gray-200 px-5 py-4">
            <XCircle className="text-gray-400 shrink-0" size={24} />
            <div>
              <p className="font-semibold text-gray-700">
                {reservation.status === "RELEASED" && secondsLeft > 0
                  ? "Reservation cancelled"
                  : "Reservation expired"}
              </p>
              <p className="text-sm text-gray-500">
                The units have been returned to stock.
              </p>
            </div>
          </div>
        )}

        {actionError && (
          <div className="mb-6 flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-red-700">
            <AlertCircle size={16} className="shrink-0" />
            <span className="text-sm">{actionError}</span>
            <button
              onClick={() => setActionError(null)}
              className="ml-auto text-red-400 hover:text-red-600"
            >
              ✕
            </button>
          </div>
        )}

        {/* Reservation card */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="px-6 py-5 border-b border-gray-100">
            <h2 className="text-lg font-semibold text-gray-900">
              Reservation Details
            </h2>
            <p className="text-xs text-gray-400 font-mono mt-0.5">
              #{reservation.id}
            </p>
          </div>

          <div className="px-6 py-5 space-y-4">
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Quantity</span>
              <span className="font-medium text-gray-900">
                {reservation.quantity} unit{reservation.quantity > 1 ? "s" : ""}
              </span>
            </div>

            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Status</span>
              <span
                className={`font-medium ${
                  isConfirmed
                    ? "text-green-600"
                    : isReleased
                    ? "text-gray-400"
                    : "text-amber-600"
                }`}
              >
                {isConfirmed
                  ? "Confirmed"
                  : isReleased
                  ? "Released"
                  : "Pending"}
              </span>
            </div>

            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Reserved at</span>
              <span className="font-medium text-gray-900">
                {new Date(reservation.createdAt).toLocaleTimeString()}
              </span>
            </div>

            {/* Countdown */}
            {isPending && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3">
                <div className="flex items-center gap-2 text-amber-700">
                  <Clock size={16} />
                  <span className="text-sm font-medium">
                    Expires in{" "}
                    <span className="font-bold tabular-nums">
                      {String(minutes).padStart(2, "0")}:
                      {String(seconds).padStart(2, "0")}
                    </span>
                  </span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-amber-200 overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all duration-1000"
                    style={{
                      width: `${(secondsLeft / 600) * 100}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {isExpired && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-600">
                This reservation has expired.
              </div>
            )}
          </div>

          {/* Actions */}
          {isPending && (
            <div className="px-6 py-5 border-t border-gray-100 flex gap-3">
              <button
                onClick={handleConfirm}
                disabled={actionLoading}
                className="flex-1 flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {actionLoading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <CheckCircle2 size={14} />
                )}
                Confirm Purchase
              </button>
              <button
                onClick={handleCancel}
                disabled={actionLoading}
                className="flex-1 flex items-center justify-center gap-2 rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <XCircle size={14} />
                Cancel
              </button>
            </div>
          )}

          {(isConfirmed || isReleased) && (
            <div className="px-6 py-5 border-t border-gray-100">
              <button
                onClick={() => router.push("/")}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
              >
                <ArrowLeft size={14} />
                Back to Products
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
