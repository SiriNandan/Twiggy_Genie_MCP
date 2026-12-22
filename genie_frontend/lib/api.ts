export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") ||
  "http://localhost:8000";

export interface UserProfile {
  id: string;
  email: string | null;
  name: string;
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  delivery_address: string;
  budget: number | null;
  preferences: Record<string, unknown>;
  is_eval_user: boolean;
}

export interface CartItem {
  dish_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
}

export interface CartState {
  cart_id?: string;
  version?: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
  } | null;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  estimated_total: number;
  eta_minutes: number | null;
}

export interface OrderState {
  id: string;
  status: string;
  lifecycle: string[];
  can_cancel: boolean;
  restaurant: { id: string; name?: string; city?: string; cuisine?: string };
  items: {
    dish_id: string;
    name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
  }[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total_amount: number;
  eta_minutes: number;
  remaining_eta_minutes: number;
  delivery_address: string;
  created_at: string;
}

export interface ToolCallTrace {
  name: string;
  args: Record<string, unknown>;
  result?: Record<string, unknown>;
  running?: boolean;
}

async function apiFetch<T>(
  path: string,
  token: string | null,
  init: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((init.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg =
      typeof errBody?.detail === "string"
        ? errBody.detail
        : errBody?.detail?.message || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export async function createDemoToken(params: {
  diet: string;
  allergens: string[];
  city: string;
  budget?: number | null;
}): Promise<string> {
  const data = await apiFetch<{ token: string }>("/api/eval/token", null, {
    method: "POST",
    body: JSON.stringify(params),
  });
  return data.token;
}

export async function loginUser(
  email: string,
  password: string
): Promise<{ token: string; user: UserProfile }> {
  return apiFetch("/api/auth/login", null, {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function registerUser(payload: {
  email: string;
  password: string;
  name: string;
  diet: string;
  allergens: string[];
  city: string;
  budget?: number | null;
}): Promise<{ token: string; user: UserProfile }> {
  return apiFetch("/api/auth/register", null, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchMe(token: string): Promise<UserProfile> {
  return apiFetch("/api/auth/me", token);
}

export async function updateProfile(
  token: string,
  patch: Partial<{
    diet: string;
    allergens: string[];
    city: string;
    delivery_address: string;
    budget: number | null;
  }>
): Promise<UserProfile> {
  return apiFetch("/api/auth/me", token, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function fetchCart(token: string): Promise<CartState> {
  return apiFetch("/api/cart", token);
}

export async function mutateCartItem(
  token: string,
  payload: {
    dish_id: string;
    quantity: number;
    set_quantity?: boolean;
    replace_cart?: boolean;
  }
): Promise<CartState> {
  return apiFetch("/api/cart/items", token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function clearCart(token: string): Promise<CartState> {
  return apiFetch("/api/cart", token, { method: "DELETE" });
}

export async function fetchOrders(
  token: string
): Promise<{ orders: OrderState[] }> {
  return apiFetch("/api/orders", token);
}

export async function cancelOrderApi(
  token: string,
  orderId: string
): Promise<OrderState> {
  return apiFetch(`/api/orders/${orderId}/cancel`, token, { method: "POST" });
}

export async function streamChatTurn(params: {
  token: string;
  message: string;
  sessionId: string | null;
  onSession: (sid: string) => void;
  onToolStart: (t: { name: string; args: Record<string, unknown> }) => void;
  onToolEnd: (t: ToolCallTrace) => void;
  onCartUpdate: (cart: CartState) => void;
  onOrderUpdate: (order: OrderState) => void;
  onToken: (delta: string) => void;
  onDone: (payload: Record<string, unknown>) => void;
  onError: (err: string) => void;
}): Promise<void> {
  const res = await fetch(`${API_BASE}/api/chat/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({
      message: params.message,
      session_id: params.sessionId,
    }),
  });

  if (!res.ok || !res.body) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.detail || `Chat stream failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() || "";

    for (const block of blocks) {
      let eventName = "message";
      const dataLines: string[] = [];
      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (!dataLines.length) continue;
      try {
        const parsed = JSON.parse(dataLines.join("\n"));
        if (eventName === "session" && parsed.session_id) {
          params.onSession(parsed.session_id);
        } else if (eventName === "tool_start") {
          params.onToolStart(parsed);
        } else if (eventName === "tool_end") {
          params.onToolEnd(parsed);
        } else if (eventName === "cart_update") {
          params.onCartUpdate(parsed);
        } else if (eventName === "order_update") {
          params.onOrderUpdate(parsed);
        } else if (eventName === "token" && typeof parsed.delta === "string") {
          params.onToken(parsed.delta);
        } else if (eventName === "done") {
          params.onDone(parsed);
        } else if (eventName === "error") {
          params.onError(parsed.message || "Stream error");
        }
      } catch {
        // Ignore non-JSON keepalive comments
      }
    }
  }
}
