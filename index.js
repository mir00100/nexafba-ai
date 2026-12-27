export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/analyze" && request.method === "POST") {
      if (!env.AI) return json({ error: "Workers AI binding is missing. Check wrangler.jsonc." }, 500);

      let body;
      try { body = await request.json(); }
      catch { return json({ error: "Send valid JSON in the request body." }, 400); }

      const product = String(body.product || "").trim();
      const sellingPrice = Number(body.sellingPrice || 0);
      const productCost = Number(body.productCost || 0);
      const amazonFees = Number(body.amazonFees || 0);
      const shipping = Number(body.shipping || 0);
      const marketplace = String(body.marketplace || "Amazon US").trim();

      if (!product) return json({ error: "Product name is required." }, 400);
      if ([sellingPrice, productCost, amazonFees, shipping].some(n => !Number.isFinite(n) || n < 0))
        return json({ error: "Price and cost fields must be non-negative numbers." }, 400);

      const profit = sellingPrice - productCost - amazonFees - shipping;
      const margin = sellingPrice > 0 ? profit / sellingPrice * 100 : 0;
      const prompt = `You are NexaFBA AI, a cautious Amazon FBA research assistant.
Analyze the user-entered product and estimates for ${marketplace}.
Product: ${product}; selling price: ${sellingPrice}; product cost: ${productCost};
Amazon/FBA fees estimate: ${amazonFees}; shipping/other: ${shipping};
calculated estimated profit per unit: ${profit.toFixed(2)};
calculated margin: ${margin.toFixed(2)}%.
Give a concise report: product use case, possible advantages and risks, live data the user must verify,
comments on this calculation, and a cautious next step.
Do not claim live demand, sales rank, competition, or supplier facts. Clearly say this is based on
user-entered estimates and general reasoning, not live Amazon or supplier data. Never promise profit
or recommend buying inventory without verification.`;

      try {
        const result = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
          messages: [
            { role: "system", content: "Be cautious, honest about uncertainty, and never fabricate live marketplace facts." },
            { role: "user", content: prompt }
          ],
          max_tokens: 900
        });
        return json({
          product,
          estimatedProfit: Number(profit.toFixed(2)),
          marginPercent: Number(margin.toFixed(2)),
          analysis: result?.response || result?.output_text || JSON.stringify(result),
          dataNotice: "Not live Amazon market research. Verify demand, competition, fees, supplier, compliance and shipping."
        });
      } catch (e) {
        return json({ error: "AI request failed. Check Workers AI model availability and deployment logs.", detail: String(e) }, 502);
      }
    }

    if (url.pathname.startsWith("/api/")) return json({ error: "API route not found." }, 404);
    return env.ASSETS.fetch(request);
  }
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}
