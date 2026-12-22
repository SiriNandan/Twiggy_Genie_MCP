"use client";

import { Clock, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { CartState, clearCart, mutateCartItem } from "@/lib/api";

export default function CartSidebar({
  cart,
  token,
  onCartChange,
  onAskPreview,
}: {
  cart: CartState;
  token: string;
  onCartChange: (c: CartState) => void;
  onAskPreview: () => void;
}) {
  async function adjustQty(dishId: string, newQty: number) {
    const updated = await mutateCartItem(token, {
      dish_id: dishId,
      quantity: Math.max(0, newQty),
      set_quantity: true,
    });
    onCartChange(updated);
  }

  async function handleClear() {
    const updated = await clearCart(token);
    onCartChange(updated);
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-orange-400" />
          <h2 className="text-sm font-semibold text-white">Live Cart</h2>
        </div>
        {cart.items.length > 0 && (
          <button
            onClick={handleClear}
            className="flex items-center gap-1 text-xs text-slate-400 hover:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

      {cart.items.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-500">
          Your cart is empty. Ask Genie for dishes matching your diet & budget!
        </p>
      ) : (
        <div className="space-y-3">
          {cart.restaurant && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
              <div className="font-semibold text-orange-300">
                {cart.restaurant.name}
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>
                  {cart.restaurant.cuisine} · {cart.restaurant.city}
                </span>
                {cart.eta_minutes && (
                  <span className="flex items-center gap-1 text-emerald-400">
                    <Clock className="h-3 w-3" /> {cart.eta_minutes} min
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="space-y-2">
            {cart.items.map((item) => (
              <div
                key={item.dish_id}
                className="flex items-center justify-between gap-2 rounded-xl bg-slate-800/50 px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-slate-100">
                    {item.name}
                  </div>
                  <div className="text-slate-400">
                    Rs. {item.unit_price} × {item.quantity} ={" "}
                    <span className="text-white">Rs. {item.line_total}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => adjustQty(item.dish_id, item.quantity - 1)}
                    className="rounded-md bg-slate-700 p-1 hover:bg-slate-600"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="w-5 text-center font-semibold">
                    {item.quantity}
                  </span>
                  <button
                    onClick={() => adjustQty(item.dish_id, item.quantity + 1)}
                    className="rounded-md bg-slate-700 p-1 hover:bg-slate-600"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-1 border-t border-slate-800 pt-3 text-xs text-slate-300">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>Rs. {cart.subtotal}</span>
            </div>
            <div className="flex justify-between">
              <span>Delivery Fee</span>
              <span>
                {cart.delivery_fee === 0 ? "FREE" : `Rs. ${cart.delivery_fee}`}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Taxes (5% GST)</span>
              <span>Rs. {cart.taxes}</span>
            </div>
            <div className="flex justify-between pt-1 text-sm font-bold text-white">
              <span>Estimated Total</span>
              <span className="text-orange-400">
                Rs. {cart.estimated_total}
              </span>
            </div>
          </div>

          <button
            onClick={onAskPreview}
            className="w-full rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 py-2 text-xs font-bold text-slate-950 shadow transition hover:opacity-95"
          >
            Preview & Confirm in Chat
          </button>
        </div>
      )}
    </div>
  );
}
