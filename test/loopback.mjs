// Test-process-only routing. The SDK still constructs every endpoint, body and signature.
import axios from "axios";
const origin = new URL(process.env.TEST_OKX_ORIGIN);
if (origin.hostname !== "127.0.0.1" || origin.protocol !== "http:")
  throw new Error("Loopback fixture required");
axios.interceptors.request.use((config) => {
  const url = new URL(config.url);
  if (url.hostname !== "www.okx.com" || !url.pathname.startsWith("/api/v5/"))
    throw new Error("Unexpected SDK endpoint");
  config.url = origin.origin + url.pathname;
  config.proxy = false;
  return config;
});
