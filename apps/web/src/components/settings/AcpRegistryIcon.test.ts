import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vite-plus/test";

import { AcpRegistryAgentIcon } from "./AcpRegistryIcon";

it("renders a neutral provider glyph without loading unreviewed registry artwork", () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  try {
    const html = renderToStaticMarkup(
      createElement(AcpRegistryAgentIcon, {
        icon: "https://cdn.agentclientprotocol.com/example.svg",
      }),
    );
    expect(html).toContain("<svg");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("https://");
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    fetch.mockRestore();
  }
});
