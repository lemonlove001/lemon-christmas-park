// A future adapter calls a first-party server with the snapshot and the rendered board.
// The server owns authentication, credentials, rate limits, and generation budgets.
export function createGenerationService({config, adapter} = {}) {
  const enabled = config?.enabled===true && config.transport==="server" && typeof adapter?.generate==="function";
  return Object.freeze({
    enabled,
    async generate({look,prompt,board,signal,onStatus}) {
      if (!enabled) throw new Error("AI 直連尚未啟用。");
      return adapter.generate({look,prompt,board,signal,onStatus});
    }
  });
}
