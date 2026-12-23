const Stripe = require("stripe");
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const CATALOG = {
  "Pain Division Shirt": 6000,
  "Rock & Roll Shirt": 4000,
  "No Tomorrow Shirt": 4000,
};

function calculateShipping(subtotal, shippingAddress) {
  return 1000; // $10.00 flat rate, in cents
}

async function getUnitAmount(item) {
  if (Object.prototype.hasOwnProperty.call(CATALOG, item.name)) {
    return CATALOG[item.name];
  }

  if (!item.priceId) {
    throw new Error("Unknown product");
  }

  const price = await stripe.prices.retrieve(item.priceId);
  return price.unit_amount;
}

module.exports = async (req, res) => {
  // CORS
  res.setHeader("Access-Control-Allow-Origin", "https://www.div1.online");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const { cart, shippingAddress } = req.body;

    if (!cart || !Array.isArray(cart) || cart.length === 0) {
      return res.status(400).json({ error: "Cart is empty" });
    }

    if (!shippingAddress || !shippingAddress.line1 || !shippingAddress.postal_code) {
      return res.status(400).json({ error: "Shipping address required" });
    }

    // Price from the server catalog first so checkout does not trust client amounts.
    let subtotal = 0;
    for (const item of cart) {
      const quantity = Math.max(1, Number.parseInt(item.quantity, 10) || 1);
      const unitAmount = await getUnitAmount(item);
      if (!unitAmount) {
        return res.status(400).json({ error: "Unknown product" });
      }
      subtotal += unitAmount * quantity;
    }

    const shippingCost = calculateShipping(subtotal, shippingAddress);
    const amount = subtotal + shippingCost;

    const paymentIntent = await stripe.paymentIntents.create({
      amount,
      currency: "usd",
      automatic_payment_methods: { enabled: true },
      shipping: {
        name: shippingAddress.name,
        address: {
          line1: shippingAddress.line1,
          line2: shippingAddress.line2 || undefined,
          city: shippingAddress.city,
          state: shippingAddress.state,
          postal_code: shippingAddress.postal_code,
          country: shippingAddress.country || "US",
        },
      },
      metadata: {
        cart: JSON.stringify(cart),
      },
    });

    return res.status(200).json({
      clientSecret: paymentIntent.client_secret,
      amount,
      shippingCost,
    });

  } catch (err) {
    console.error(err);
    return res.status(500).json({
      error: err.message,
    });
  }
};
