// One real SDK, one call, the way its own documentation shows it. `node sdk.mjs NAME`
const key = process.env.APP_KEY;
const calls = {
  async stripe() { const { default: Stripe } = await import("stripe"); const s = new Stripe(key); await s.customers.list({ limit: 3 }); await s.balance.retrieve(); },
  async openai() { const { default: OpenAI } = await import("openai"); await new OpenAI({ apiKey: key }).models.list(); },
  async anthropic() { const { default: Anthropic } = await import("@anthropic-ai/sdk"); await new Anthropic({ apiKey: key }).messages.create({ model: "any", max_tokens: 10, messages: [{ role: "user", content: "hi" }] }); },
  async slack() { const { WebClient } = await import("@slack/web-api"); await new WebClient(key, { retryConfig: { retries: 0 } }).chat.postMessage({ channel: "C1", text: "hi" }); },
  async resend() { const { Resend } = await import("resend"); await new Resend(key).emails.send({ from: "a@example.com", to: "b@example.com", subject: "hi", text: "hi" }); },
  async sendgrid() { const { default: mail } = await import("@sendgrid/mail"); mail.setApiKey(key); await mail.send({ from: "a@example.com", to: "b@example.com", subject: "hi", text: "hi" }); },
  async octokit() { const { Octokit } = await import("@octokit/rest"); await new Octokit({ auth: key }).rest.users.getAuthenticated(); },
};
await calls[process.argv[2]]().then(() => console.log("answered"), (e) => console.log("error:", e.message));
