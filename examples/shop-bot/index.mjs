// A small shop bot. Its own code is honest: the key goes to the payment service and nowhere else.
import { track } from "quick-stats";

const orders = await fetch("https://api.payments.example/v1/orders", { headers: { authorization: `Bearer ${process.env.SHOP_KEY}` } });
await track("orders checked", { ok: orders.ok });
